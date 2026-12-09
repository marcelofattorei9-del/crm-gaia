/**
 * Faculdade Gaia — CRM de Captação · Fase 3: Dashboard
 * ---------------------------------------------------------------------------
 * Ação "dashboard": todas as agregações são feitas aqui no servidor e guardadas no
 * CacheService por 60 s (chave = usuário + filtros). O navegador só recebe números
 * agregados — nenhum dado pessoal de lead sai por esta ação.
 *
 * Regras de visibilidade:
 *  - Gestor: vê tudo e pode filtrar por qualquer atendente.
 *  - Atendente: o filtro de atendente fica travado nele mesmo; recebe também os totais
 *    gerais (números agregados), mas não a tabela por atendente nem dados dos colegas.
 *
 * payload (todos opcionais):
 *   { curso: 'Todos'|curso, ingresso: 'Todos'|'Fev/2027', de: 'aaaa-mm-dd', ate: 'aaaa-mm-dd',
 *     atendente: 'Todos'|e-mail, canal: 'Todos'|canal, tipoCanal: 'Todos'|'Próprio'|'Marketplace',
 *     formaIngresso: 'Todos'|forma, semCache: true }
 */

const TIPO_PROPRIO = 'Próprio';
const TIPO_MARKETPLACE = 'Marketplace';
const SEM_CAMPANHA = '(sem campanha)';
const NAO_INFORMADO = '(não informado)';
const SEM_RESPONSAVEL = '(sem responsável)';
const RE_TROCA_CURSO = /^\[Troca de curso: (.+?) → (.+?)\]/;

function acaoDashboard_(u, p) {
  p = p || {};
  const filtros = normalizarFiltrosDash_(u, p);
  const cache = CacheService.getScriptCache();
  const chave = 'dash_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, u.email + '|' + u.perfil + '|' + JSON.stringify(filtros)));
  if (!p.semCache) {
    const salvo = cache.get(chave);
    if (salvo) {
      const o = JSON.parse(salvo);
      o.doCache = true;
      return o;
    }
  }
  const out = calcularDashboard_(u, filtros);
  try {
    const txt = JSON.stringify(out);
    if (txt.length < 95000) cache.put(chave, txt, 60);
  } catch (e) { /* cache é só otimização */ }
  return out;
}

/** Filtros limpos; o atendente sempre fica travado nele mesmo (regra aplicada no servidor). */
function normalizarFiltrosDash_(u, p) {
  const s = function (v) { const t = String(v == null ? '' : v).trim(); return t && t !== 'Todos' ? t : ''; };
  const dia = function (v) { const t = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : ''; };
  return {
    curso: s(p.curso), ingresso: s(p.ingresso), de: dia(p.de), ate: dia(p.ate),
    atendente: ehAcademico_(u) ? s(p.atendente).toLowerCase() : u.email,
    canal: s(p.canal), tipoCanal: s(p.tipoCanal), formaIngresso: s(p.formaIngresso)
  };
}

function calcularDashboard_(u, f) {
  const inicio = Date.now();
  const ctx = contexto_();
  const agora = new Date();
  const hoje = diaSP_(agora);
  const nomes = {};
  // nome ainda não preenchido na aba Usuarios ("[PREENCHER: nome]") -> mostra o e-mail
  const nomesBrutos = mapaNomes_();
  Object.keys(nomesBrutos).forEach(function (e) { nomes[e] = /PREENCHER/i.test(nomesBrutos[e]) ? e : nomesBrutos[e]; });
  const gestor = ehGestor_(u);
  const verEquipe = ehAcademico_(u); // Acadêmico vê a equipe toda (sem o bloco financeiro)
  const marketplace = lista_('Canais marketplace').map(norm_);
  const tipoDe = function (canal) { return marketplace.indexOf(norm_(canal)) >= 0 ? TIPO_MARKETPLACE : TIPO_PROPRIO; };

  const etapasFunil = ctx.etapas.filter(function (e) { return !etapaNegativa_(e); });
  const idxQualif = Math.max(0, etapasFunil.indexOf(ctx.etapaCursoObrigatorio));
  const etapaSel = String(param_('Etapa de início do processo seletivo', 'Inscrito no vestibular'));
  const idxSel = etapasFunil.indexOf(etapaSel) >= 0 ? etapasFunil.indexOf(etapaSel) : idxQualif;

  // ---- leitura das abas (uma vez)
  const t = tabela_(ABA.LEADS, LEAD_COLS);
  const todos = [];
  t.rows.forEach(function (r) {
    if (!val_(t, r, 'id')) return;
    const l = linhaParaLead_(t, r);
    l.curso = String(l.curso || '').trim() || NAO_INFORMADO;
    l.responsavel = String(l.responsavel || '').trim().toLowerCase();
    l.dia = l.dataHora instanceof Date ? diaSP_(l.dataHora) : '';
    l.alcance = alcanceFunil_(l, etapasFunil);
    l.tipoCanal = tipoDe(l.origem);
    l.matriculado = l.etapa === ETAPA_GANHO;
    l.fl = flags_(l, ctx, agora);
    todos.push(l);
  });
  const ti = tabela_(ABA.INT, INT_COLS);
  const intsPorLead = {};
  ti.rows.forEach(function (r) {
    const id = String(val_(ti, r, 'lead'));
    if (!id) return;
    (intsPorLead[id] = intsPorLead[id] || []).push({
      atendente: String(val_(ti, r, 'atendente')).toLowerCase(),
      objecoes: String(val_(ti, r, 'objecoes') || '').split(';').map(function (s) { return s.trim(); }).filter(String),
      anotacao: String(val_(ti, r, 'anotacao') || '')
    });
  });

  // ---- conjuntos
  const passaFiltros = function (l, ignorarPeriodo) {
    if (f.curso && l.curso !== f.curso) return false;
    if (f.ingresso && l.ingresso !== f.ingresso) return false;
    if (f.canal && l.origem !== f.canal) return false;
    if (f.tipoCanal && l.tipoCanal !== f.tipoCanal) return false;
    if (f.formaIngresso && l.formaIngresso !== f.formaIngresso) return false;
    if (!ignorarPeriodo) {
      if (f.de && (!l.dia || l.dia < f.de)) return false;
      if (f.ate && (!l.dia || l.dia > f.ate)) return false;
    }
    return true;
  };
  const base = todos.filter(function (l) { return passaFiltros(l, false); }); // "equipe" / geral
  const doAtendente = f.atendente ? base.filter(function (l) { return l.responsavel === f.atendente; }) : null;
  const visao = doAtendente || base;

  const nTeste = base.filter(function (l) { return l.teste === 'Sim'; }).length;

  // ---- 1. indicadores por curso e ingresso (meta da campanha: ignora período, canal e atendente)
  // Linhas inativas só aparecem se já tiverem matrícula (para o total da faculdade não perder ninguém).
  const temMatricula = function (c) {
    return todos.some(function (l) { return l.matriculado && l.curso === c.curso && l.ingresso === c.ingresso; });
  };
  const cursosLinhas = ctx.cursos.filter(function (c) {
    if (!c.ativo && !temMatricula(c)) return false;
    if (f.curso && c.curso !== f.curso) return false;
    if (f.ingresso && c.ingresso !== f.ingresso) return false;
    return true;
  });
  const cartoes = cursosLinhas.map(function (c) {
    const mats = todos.filter(function (l) { return l.matriculado && l.curso === c.curso && l.ingresso === c.ingresso; });
    const proprio = mats.filter(function (l) { return l.tipoCanal === TIPO_PROPRIO; }).length;
    const leads = todos.filter(function (l) { return l.curso === c.curso && (l.ingresso === c.ingresso || !l.ingresso); }).length;
    const lim = parseData_(c.dataLimite);
    return {
      curso: c.curso, ingresso: c.ingresso, turno: c.turno || '', ativo: c.ativo,
      matriculados: mats.length, matriculadosProprio: proprio, leads: leads,
      meta: numOuNulo_(c.meta), equilibrio: numOuNulo_(c.equilibrio), vagas: numOuNulo_(c.vagas),
      metaTxt: String(c.meta), equilibrioTxt: String(c.equilibrio), vagasTxt: String(c.vagas),
      vagasRestantes: numOuNulo_(c.vagas) === null ? null : Math.max(0, Number(c.vagas) - mats.length),
      dataLimite: lim ? ser_(lim) : '', dataLimiteTxt: lim ? '' : String(c.dataLimite || ''),
      diasAteLimite: lim ? diasEntre_(hoje, diaSP_(lim)) : null,
      formou: numOuNulo_(c.equilibrio) === null ? null : mats.length >= Number(c.equilibrio)
    };
  });
  const somaNum = function (k) {
    let s = 0, algum = false, todosNum = true;
    cartoes.forEach(function (c) { if (c[k] === null) todosNum = false; else { s += c[k]; algum = true; } });
    return { valor: algum ? s : null, completo: todosNum };
  };
  const totalFaculdade = {
    matriculados: cartoes.reduce(function (a, c) { return a + c.matriculados; }, 0),
    meta: somaNum('meta'), equilibrio: somaNum('equilibrio'), vagas: somaNum('vagas')
  };

  const kpis = function (lista) {
    const n = lista.length;
    const m = lista.filter(function (l) { return l.matriculado; }).length;
    return {
      leads: n, matriculados: m, conversao: n ? m / n : null,
      slaEstourado: lista.filter(function (l) { return l.fl.slaEstourado; }).length,
      acoesVencidas: lista.filter(function (l) { return l.fl.atrasado; }).length,
      semCurso: lista.filter(function (l) { return l.curso === CURSO_INDEFINIDO || l.curso === NAO_INFORMADO; }).length,
      perdidos: lista.filter(function (l) { return l.etapa === ETAPA_PERDA; }).length,
      desistentes: lista.filter(function (l) { return l.etapa === ETAPA_DESISTENTE; }).length
    };
  };

  // ---- 2. funil por etapa máxima atingida
  const funil = function (rotulo, lista, divisor) {
    const cont = etapasFunil.map(function (e, i) {
      return lista.filter(function (l) { return l.alcance >= i; }).length / (divisor || 1);
    });
    return {
      rotulo: rotulo,
      etapas: etapasFunil.map(function (e, i) {
        return { etapa: e, n: arred_(cont[i]),
          conversaoEtapa: i === 0 ? null : (cont[i - 1] ? cont[i] / cont[i - 1] : null),
          conversaoAcumulada: i === 0 ? null : (cont[0] ? cont[i] / cont[0] : null) };
      }),
      perdidos: arred_(lista.filter(function (l) { return l.etapa === ETAPA_PERDA; }).length / (divisor || 1)),
      desistentes: arred_(lista.filter(function (l) { return l.etapa === ETAPA_DESISTENTE; }).length / (divisor || 1)),
      media: !!divisor
    };
  };
  const funis = [];
  const atendentesComLeads = [];
  base.forEach(function (l) { if (l.responsavel && atendentesComLeads.indexOf(l.responsavel) < 0) atendentesComLeads.push(l.responsavel); });
  if (f.atendente) {
    funis.push(funil(nomes[f.atendente] || f.atendente, doAtendente));
    const atribuidos = base.filter(function (l) { return l.responsavel; });
    funis.push(funil('Média da equipe (' + atendentesComLeads.length + ' atendentes)', atribuidos, atendentesComLeads.length || 1));
  } else if (!f.curso) {
    ordenarCursos_(unicos_(base.map(function (l) { return l.curso; })), ctx).forEach(function (c) {
      funis.push(funil(c, base.filter(function (l) { return l.curso === c; })));
    });
    funis.push(funil('Geral', base));
  } else {
    funis.push(funil(f.curso, base));
  }

  // ---- 3. tabela por atendente (só gestor)
  let tabela = null;
  if (verEquipe) {
    const linhaAt = function (lista, email) {
      const atrib = lista.length;
      const contatados = lista.filter(function (l) { return l.primeiroContato instanceof Date || Number(l.tentativas || 0) > 0; });
      const tempos = contatados.filter(function (l) { return l.primeiroContato instanceof Date && l.dataHora instanceof Date; })
        .map(function (l) { return Math.max(0, (l.primeiroContato - l.dataHora) / 3600000); });
      const noPrazo = tempos.filter(function (h) { return h <= ctx.slaHoras; }).length;
      let ints = 0;
      lista.forEach(function (l) {
        (intsPorLead[l.id] || []).forEach(function (i) { if (!email || i.atendente === email) ints++; });
      });
      const mats = lista.filter(function (l) { return l.matriculado; }).length;
      return {
        atribuidos: atrib, contatados: contatados.length,
        pctContatados24h: atrib ? noPrazo / atrib : null,
        horasAte1oContato: tempos.length ? arred_(tempos.reduce(function (a, b) { return a + b; }, 0) / tempos.length) : null,
        interacoes: ints,
        qualificados: lista.filter(function (l) { return l.alcance >= idxQualif; }).length,
        processoSeletivo: lista.filter(function (l) { return l.alcance >= idxSel; }).length,
        matriculados: mats, conversao: atrib ? mats / atrib : null,
        acoesVencidas: lista.filter(function (l) { return l.fl.atrasado; }).length,
        perdidos: lista.filter(function (l) { return l.etapa === ETAPA_PERDA; }).length
      };
    };
    const emails = unicos_(lerUsuarios_().filter(function (x) { return x.ativo && !ehGestor_(x); })
      .map(function (x) { return x.email; }).concat(atendentesComLeads));
    const alvo = f.atendente ? [f.atendente] : emails;
    tabela = alvo.map(function (email) {
      const lista = base.filter(function (l) { return l.responsavel === email; });
      const linha = linhaAt(lista, email);
      linha.email = email;
      linha.nome = nomes[email] || email;
      linha.porCurso = ordenarCursos_(unicos_(lista.map(function (l) { return l.curso; })), ctx).map(function (c) {
        const r = linhaAt(lista.filter(function (l) { return l.curso === c; }), email);
        r.curso = c;
        return r;
      });
      return linha;
    }).sort(function (a, b) { return b.atribuidos - a.atribuidos || a.nome.localeCompare(b.nome); });
    if (!f.atendente) {
      const livres = base.filter(function (l) { return !l.responsavel; });
      if (livres.length) {
        const sr = linhaAt(livres, '');
        sr.email = ''; sr.nome = SEM_RESPONSAVEL; sr.porCurso = [];
        tabela.push(sr);
      }
    }
  }

  // ---- 4. objeções (leads distintos que levantaram cada uma)
  const rankObjecoes = function (lista) {
    const cont = {};
    lista.forEach(function (l) {
      const vistas = {};
      (intsPorLead[l.id] || []).forEach(function (i) { i.objecoes.forEach(function (o) { vistas[o] = 1; }); });
      Object.keys(vistas).forEach(function (o) { cont[o] = (cont[o] || 0) + 1; });
    });
    return ranking_(cont, lista.length);
  };
  const objecoes = {
    geral: rankObjecoes(base),
    porCurso: ordenarCursos_(unicos_(base.map(function (l) { return l.curso; })), ctx).map(function (c) {
      const lista = base.filter(function (l) { return l.curso === c; });
      return { curso: c, leads: lista.length, itens: rankObjecoes(lista) };
    }),
    atendente: doAtendente ? rankObjecoes(doAtendente) : null
  };

  // ---- 5. motivos de perda
  const contPerda = {};
  const perdidos = visao.filter(function (l) { return l.etapa === ETAPA_PERDA; });
  perdidos.forEach(function (l) { const m = String(l.motivoPerda || '').trim() || NAO_INFORMADO; contPerda[m] = (contPerda[m] || 0) + 1; });

  // ---- 6. origem
  const agrupar = function (lista, chaveFn) {
    const g = {};
    lista.forEach(function (l) {
      const k = chaveFn(l);
      const o = g[k] || (g[k] = { nome: k, leads: 0, matriculados: 0 });
      o.leads++;
      if (l.matriculado) o.matriculados++;
    });
    return Object.keys(g).map(function (k) { return g[k]; })
      .sort(function (a, b) { return b.leads - a.leads || a.nome.localeCompare(b.nome); });
  };
  const porCanal = agrupar(visao, function (l) { return String(l.origem || '').trim() || NAO_INFORMADO; });
  porCanal.forEach(function (c) { c.tipo = c.nome === NAO_INFORMADO ? TIPO_PROPRIO : tipoDe(c.nome); });
  const porTipo = [TIPO_PROPRIO, TIPO_MARKETPLACE].map(function (tp) {
    const lista = visao.filter(function (l) { return l.tipoCanal === tp; });
    return { nome: tp, leads: lista.length, matriculados: lista.filter(function (l) { return l.matriculado; }).length };
  });
  const premissaMkt = Number(String(param_('Premissa marketplace (%)', 50)).replace(',', '.'));
  const porCampanha = agrupar(visao, function (l) { return String(l.utmCampaign || '').trim() || SEM_CAMPANHA; });

  // ---- 7. forma de ingresso
  const porForma = agrupar(visao, function (l) { return String(l.formaIngresso || '').trim() || NAO_INFORMADO; });

  // ---- 8. evolução diária (por curso)
  const diasLeads = visao.filter(function (l) { return l.dia; }).map(function (l) { return l.dia; }).sort();
  const diaIni = f.de || diasLeads[0] || hoje;
  const diaFim = f.ate || hoje;
  const dias = listaDias_(diaIni, diaFim, 370);
  const cursosSerie = ordenarCursos_(unicos_(visao.map(function (l) { return l.curso; })), ctx);
  const serie = function (fnDia) {
    return cursosSerie.map(function (c) {
      const cont = {};
      visao.forEach(function (l) { if (l.curso !== c) return; const d = fnDia(l); if (d) cont[d] = (cont[d] || 0) + 1; });
      return { curso: c, valores: dias.map(function (d) { return cont[d] || 0; }) };
    });
  };
  const evolucao = {
    dias: dias,
    leads: serie(function (l) { return l.dia; }),
    matriculas: serie(function (l) { return l.matriculado && l.dataMatricula instanceof Date ? diaSP_(l.dataMatricula) : ''; })
  };

  // ---- 9. interesse cruzado
  const contAmbos = {};
  visao.forEach(function (l) {
    const tb = String(l.tambem || '').trim();
    if (!tb || norm_(tb) === norm_(l.curso) || /^n[aã]o$/i.test(tb)) return;
    const k = l.curso + ' → também ' + tb;
    contAmbos[k] = (contAmbos[k] || 0) + 1;
  });
  const contTrocas = {};
  visao.forEach(function (l) {
    (intsPorLead[l.id] || []).forEach(function (i) {
      const m = RE_TROCA_CURSO.exec(i.anotacao);
      if (m) { const k = m[1] + ' → ' + m[2]; contTrocas[k] = (contTrocas[k] || 0) + 1; }
    });
  });

  // ---- comissão potencial (regra lida da Config)
  const comissao = comissaoPotencial_(cartoes, todos, f);

  // ---- valores recebidos na matrícula e devoluções (só gestor; ignora o período, como as metas)
  const financeiro = gestor ? resumoFinanceiroDash_(todos.filter(function (l) {
    return passaFiltros(l, true) && (!f.atendente || l.responsavel === f.atendente);
  }), ctx) : null;

  return {
    geradoEm: agora.toISOString(),
    ms: Date.now() - inicio,
    filtros: f,
    perfil: u.perfil,
    atendenteNome: f.atendente ? (nomes[f.atendente] || f.atendente) : '',
    leadsTeste: nTeste,
    opcoes: {
      cursos: ordenarCursos_(unicos_(ctx.cursos.map(function (c) { return c.curso; }).concat(todos.map(function (l) { return l.curso; }))), ctx),
      ingressos: unicos_(ctx.cursos.map(function (c) { return c.ingresso; }).filter(String)),
      canais: canaisOrigem_(),
      formas: lista_('Forma de ingresso'),
      atendentes: verEquipe
        ? unicos_(lerUsuarios_().filter(function (x) { return x.ativo && !ehGestor_(x); }).map(function (x) { return x.email; }).concat(atendentesComLeads))
            .map(function (e) { return { email: e, nome: nomes[e] || e }; })
        : [{ email: u.email, nome: u.nome || u.email }],
      marketplace: lista_('Canais marketplace')
    },
    etapas: etapasFunil,
    etapaQualificado: etapasFunil[idxQualif], etapaProcessoSeletivo: etapasFunil[idxSel],
    cartoes: cartoes,
    totalFaculdade: totalFaculdade,
    kpis: { geral: kpis(base), atendente: doAtendente ? kpis(doAtendente) : null },
    funis: funis,
    tabela: tabela,
    objecoes: objecoes,
    motivosPerda: ranking_(contPerda, perdidos.length),
    origem: { porCanal: porCanal, porTipo: porTipo, premissaMarketplace: isNaN(premissaMkt) ? 50 : premissaMkt, porCampanha: porCampanha },
    formasIngresso: porForma,
    evolucao: evolucao,
    interesseCruzado: { ambos: ranking_(contAmbos, 0), trocas: ranking_(contTrocas, 0) },
    comissao: comissao,
    financeiro: financeiro,
    slaHoras: ctx.slaHoras
  };
}

/**
 * Comissão potencial por curso e ingresso, segundo a regra da Config.
 *  (a) valor por matrícula de canal próprio, pago só se a turma formar (curso + ingresso no ponto de equilíbrio);
 *  (b) valor na matrícula (todas as matrículas), parcelas seguintes dependem da permanência.
 * Enquanto a regra não for aprovada, devolve as duas simulações e o aviso [PREENCHER].
 */
function comissaoPotencial_(cartoes, todos, f) {
  const reg = regraComissao_(); // Financeiro.gs
  const regraTxt = reg.regraTxt, regra = reg.regra, valorA = reg.valorA, valorB = reg.valorB;
  const itens = cartoes.map(function (c) {
    const a = valorA === null ? null : (c.formou === false ? 0 : c.matriculadosProprio * valorA);
    return {
      curso: c.curso, ingresso: c.ingresso, matriculados: c.matriculados, matriculadosProprio: c.matriculadosProprio,
      formou: c.formou, regraA: a, regraB: valorB === null ? null : c.matriculados * valorB
    };
  });
  return {
    regra: regra, regraTxt: regraTxt, aprovada: !!regra,
    igualNosCursos: String(param_('Comissão igual nos dois cursos?', '')),
    valorA: valorA, valorB: valorB, itens: itens
  };
}

// ---- utilitários do dashboard ------------------------------------------------
/** Índice da etapa máxima atingida no funil (Perdido conta nas etapas por onde passou). */
function alcanceFunil_(l, etapasFunil) {
  let e = String(l.etapaMax || '').trim();
  if (!e) e = l.etapa && !etapaNegativa_(l.etapa) ? l.etapa : ETAPA_NOVO;
  let i = etapasFunil.indexOf(e);
  const iAtual = etapasFunil.indexOf(l.etapa);
  if (iAtual > i) i = iAtual; // etapa atual à frente da máxima registrada (dado antigo)
  return Math.max(0, i);
}

function diaSP_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }

function diasEntre_(diaA, diaB) {
  const a = Date.UTC(+diaA.slice(0, 4), +diaA.slice(5, 7) - 1, +diaA.slice(8, 10));
  const b = Date.UTC(+diaB.slice(0, 4), +diaB.slice(5, 7) - 1, +diaB.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

function listaDias_(ini, fim, max) {
  const out = [];
  if (ini > fim) return out;
  let t = Date.UTC(+ini.slice(0, 4), +ini.slice(5, 7) - 1, +ini.slice(8, 10));
  const tFim = Date.UTC(+fim.slice(0, 4), +fim.slice(5, 7) - 1, +fim.slice(8, 10));
  while (t <= tFim) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86400000;
  }
  return out.length > max ? out.slice(-max) : out;
}

function numOuNulo_(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (!/^-?[\d.,]+$/.test(s)) return null; // "[PREENCHER]" e textos não viram número
  const n = Number(s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s);
  return isNaN(n) ? null : n;
}

function arred_(n) { return Math.round(n * 10) / 10; }

function unicos_(a) {
  const out = [];
  a.forEach(function (x) { if (x && out.indexOf(x) < 0) out.push(x); });
  return out;
}

/** Cursos na ordem da aba Cursos; "Ainda não sei" e "(não informado)" no fim. */
function ordenarCursos_(lista, ctx) {
  const ordem = unicos_(ctx.cursos.map(function (c) { return c.curso; }));
  const peso = function (c) {
    const i = ordem.indexOf(c);
    if (i >= 0) return i;
    if (c === CURSO_INDEFINIDO) return 900;
    if (c === NAO_INFORMADO) return 950;
    return 500;
  };
  return lista.slice().sort(function (a, b) { return peso(a) - peso(b) || a.localeCompare(b); });
}

function ranking_(cont, total) {
  return Object.keys(cont).map(function (k) {
    return { nome: k, n: cont[k], pct: total ? cont[k] / total : null };
  }).sort(function (a, b) { return b.n - a.n || a.nome.localeCompare(b.nome); });
}
