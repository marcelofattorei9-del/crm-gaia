/**
 * Faculdade Gaia — CRM de Captação · Fase 4: Administração (só gestor)
 * ---------------------------------------------------------------------------
 * Todas as ações "admin.*" exigem perfil Gestor (verificado aqui no servidor), usam a trava
 * do script e registram cada alteração no Log (quem, quando, o quê, antes → depois).
 * O CRM nunca apaga leads nem usuários: usuário é desativado; pedido LGPD é anonimizado.
 */

// Listas que o gestor pode editar pela tela (as estruturais — etapas, cursos, turnos, formas de
// ingresso e "Como conheceu", usada pela landing page — continuam só na planilha).
const LISTAS_EDITAVEIS = ['Motivo da perda', 'Motivo da desistência', 'Canais de origem do CRM', 'Canais marketplace'];
const ANONIMO = 'Anonimizado (LGPD)';
const CONFIRMA_ANONIMIZAR = 'ANONIMIZAR';

function exigirGestor_(u) {
  if (!ehGestor_(u)) throw erro_('Somente o gestor pode usar a Administração.', 403);
}

/** Registro no Log das ações de administração que não são de um lead. */
function logAdmin_(u, acao, campo, antes, depois, lead) {
  return { usuario: u.email, lead: lead || '', acao: acao, campo: campo, antes: txt_(antes), depois: txt_(depois) };
}

// ----------------------------------------------------------------------------
// admin.dados — tudo o que a tela de Administração precisa, numa chamada
// ----------------------------------------------------------------------------
function acaoAdminDados_(u) {
  exigirGestor_(u);
  const ctx = contexto_();
  return {
    usuarios: lerUsuarios_().map(function (x) {
      return { email: x.email, nome: x.nome, perfil: x.perfil, ativo: x.ativo, meta: x.meta, cursoRestrito: x.cursoRestrito };
    }),
    cursos: lerCursosAdmin_(),
    cursosNomes: unicos_(ctx.cursos.map(function (c) { return c.curso; })),
    turnos: lista_('Turno').filter(function (t) { return t !== CURSO_INDEFINIDO; }),
    formasIngresso: lista_('Forma de ingresso').filter(function (f) { return f !== CURSO_INDEFINIDO; }),
    listas: LISTAS_EDITAVEIS.map(function (n) { return { nome: n, valores: lista_(n) }; }),
    objecoes: ctx.objecoes,
    parametros: lerParametros_(),
    perfis: [PERFIL_ATENDENTE, PERFIL_GESTOR]
  };
}


// ----------------------------------------------------------------------------
// Usuários
// payload: { email, nome, perfil, ativo (bool), meta (número|''), cursoRestrito, novo (bool) }
// ----------------------------------------------------------------------------
function acaoAdminSalvarUsuario_(u, p) {
  exigirGestor_(u);
  const email = String(p.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw erro_('E-mail Google inválido.');
  const nome = clean_(p.nome, 80);
  if (!nome) throw erro_('Informe o nome.');
  const perfil = p.perfil === PERFIL_GESTOR ? PERFIL_GESTOR : PERFIL_ATENDENTE;
  const ativo = p.ativo === false || p.ativo === 'Não' ? 'Não' : 'Sim';
  let meta = '';
  if (p.meta !== '' && p.meta !== null && p.meta !== undefined) {
    meta = Number(p.meta);
    if (!isFinite(meta) || meta < 0 || Math.floor(meta) !== meta) throw erro_('Meta individual: use um número inteiro.');
  }
  const ctx = contexto_();
  const cursoRestrito = String(p.cursoRestrito || '');
  if (cursoRestrito && !ctx.cursos.some(function (c) { return c.curso === cursoRestrito; })) {
    throw erro_('Curso restrito inválido.');
  }
  if (email === u.email && (ativo === 'Não' || perfil !== PERFIL_GESTOR)) {
    throw erro_('Você não pode desativar nem tirar o perfil de gestor da sua própria conta.');
  }

  const lock = travar_();
  try {
    const t = tabela_(ABA.USERS, USER_COLS);
    let linha = -1, antes = null;
    t.rows.forEach(function (r, i) {
      if (String(val_(t, r, 'email')).trim().toLowerCase() === email) { linha = i + 2; antes = linhaParaObj_(t, r, USER_COLS, true); }
    });
    if (p.novo && linha > 0) throw erro_('Este e-mail já está cadastrado.');
    if (!p.novo && linha < 0) throw erro_('Usuário não encontrado.', 404);
    const novo = { email: email, nome: nome, perfil: perfil, ativo: ativo, meta: meta, cursoRestrito: cursoRestrito };
    const eraGestorAtivo = antes && String(antes.perfil).trim() === PERFIL_GESTOR && norm_(antes.ativo) === 'sim';
    if (eraGestorAtivo && (perfil !== PERFIL_GESTOR || ativo === 'Não')) {
      const outrosGestores = lerUsuarios_().filter(function (x) { return x.ativo && x.perfil === PERFIL_GESTOR && x.email !== email; });
      if (!outrosGestores.length) throw erro_('O CRM precisa de pelo menos um gestor ativo.');
    }
    const logs = [];
    if (linha < 0) {
      linha = proximaLinhaVazia_(t, 'email');
      escreverLinha_(t, linha, novo);
      logs.push(logAdmin_(u, 'admin.usuario', 'Usuário criado', '', email + ' · ' + nome + ' · ' + perfil + ' · ativo ' + ativo));
    } else {
      const muda = {};
      Object.keys(novo).forEach(function (k) {
        if (!igual_(antes[k], novo[k])) {
          muda[k] = novo[k];
          logs.push(logAdmin_(u, 'admin.usuario', email + ' · ' + t.headers[t.col[k]], antes[k], novo[k]));
        }
      });
      if (!Object.keys(muda).length) return acaoAdminDados_(u);
      escreverLinha_(t, linha, muda);
    }
    registrarLog_(logs);
    SpreadsheetApp.flush();
    limparCaches_();
    return acaoAdminDados_(u);
  } finally {
    lock.releaseLock();
  }
}

/** 1ª linha sem valor na coluna `chave` (depois da última preenchida), para não pular linhas vazias no meio. */
function proximaLinhaVazia_(t, chave) {
  let ultima = 1;
  t.rows.forEach(function (r, i) { if (String(val_(t, r, chave)).trim()) ultima = i + 2; });
  return ultima + 1;
}

// ----------------------------------------------------------------------------
// Redistribuir leads (individual ou em lote)
// payload: { ids: [...], para: e-mail do novo responsável ('' = devolver para a fila, só leads "Novo") }
// ----------------------------------------------------------------------------
function acaoAdminRedistribuir_(u, p) {
  exigirGestor_(u);
  const ids = (Array.isArray(p.ids) ? p.ids : []).map(String).filter(String);
  if (!ids.length) throw erro_('Selecione pelo menos um lead.');
  if (ids.length > 300) throw erro_('Redistribua no máximo 300 leads por vez.');
  let para = String(p.para || '').trim().toLowerCase();
  if (para) {
    const dest = buscarUsuario_(para);
    if (!dest || !dest.ativo) throw erro_('Escolha um usuário ativo para receber os leads.');
    para = dest.email;
  }
  const lock = travar_();
  try {
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    const porId = {};
    t.rows.forEach(function (r, i) { const id = String(val_(t, r, 'id')); if (id) porId[id] = i; });
    const agora = new Date();
    const logs = [], ignorados = [];
    let movidos = 0;
    ids.forEach(function (id) {
      const i = porId[id];
      if (i === undefined) { ignorados.push(id + ' (não encontrado)'); return; }
      const lead = linhaParaLead_(t, t.rows[i]);
      const atual = String(lead.responsavel || '').toLowerCase();
      if (atual === para) return;
      if (!para && lead.etapa !== ETAPA_NOVO) { ignorados.push(id + ' (só leads "Novo" voltam para a fila)'); return; }
      const novo = { responsavel: para, atualizadoEm: agora, atualizadoPor: u.email, versao: Number(lead.versao || 0) + 1 };
      aplicarMudancas_(t, i + 2, lead, novo);
      logs.push({ usuario: u.email, lead: id, acao: 'admin.redistribuir', campo: 'Responsável', antes: atual, depois: para || '(sem responsável)' });
      movidos++;
    });
    registrarLog_(logs);
    SpreadsheetApp.flush();
    return { movidos: movidos, ignorados: ignorados };
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// Listas simples (motivos de perda, canais do CRM, canais marketplace)
// payload: { nome, valores: [...] }
// ----------------------------------------------------------------------------
function acaoAdminSalvarLista_(u, p) {
  exigirGestor_(u);
  const nome = String(p.nome || '');
  if (LISTAS_EDITAVEIS.indexOf(nome) < 0) throw erro_('Esta lista não pode ser editada pela tela.');
  const valores = [];
  (Array.isArray(p.valores) ? p.valores : []).forEach(function (v) {
    const s = clean_(v, 80);
    if (s && valores.map(norm_).indexOf(norm_(s)) < 0) valores.push(s);
  });
  if (!valores.length) throw erro_('A lista não pode ficar vazia.');
  if (nome === 'Canais marketplace') {
    const canais = canaisOrigem_().map(norm_);
    valores.forEach(function (v) { if (canais.indexOf(norm_(v)) < 0) throw erro_('"' + v + '" não é um canal de origem.'); });
  }
  const lock = travar_();
  try {
    const local = acharColunaLista_(nome);
    if (!local) throw erro_('Lista "' + nome + '" não encontrada. Rode setup().', 500);
    const antes = lista_(nome);
    escreverColuna_(local.sh, local.col, valores.map(function (v) { return [v]; }), 1);
    registrarLog_([logAdmin_(u, 'admin.lista', nome, antes.join('; '), valores.join('; '))]);
    SpreadsheetApp.flush();
    limparCaches_();
    return acaoAdminDados_(u);
  } finally {
    lock.releaseLock();
  }
}

/** Coluna (0-based) da lista na aba Listas ou, se não houver, na aba Config. */
function acharColunaLista_(nome) {
  const abas = [ABA.LISTAS, ABA.CONFIG];
  for (let a = 0; a < abas.length; a++) {
    const sh = ss_().getSheetByName(abas[a]);
    if (!sh) continue;
    const c = getColumnMap(sh)[norm_(nome)];
    if (c !== undefined) return { sh: sh, col: c };
  }
  return null;
}

/** Regrava `largura` colunas a partir da linha 2 (limpa o que havia abaixo do cabeçalho nessas colunas). */
function escreverColuna_(sh, col0, matriz, largura) {
  const ultima = sh.getLastRow();
  if (ultima >= 2) sh.getRange(2, col0 + 1, ultima - 1, largura).clearContent();
  if (matriz.length) sh.getRange(2, col0 + 1, matriz.length, largura).setValues(matriz);
}

// ----------------------------------------------------------------------------
// Objeções e respostas sugeridas
// payload: { itens: [{ objecao, curso ('Ambos'|curso), resposta }] }
// ----------------------------------------------------------------------------
function acaoAdminSalvarObjecoes_(u, p) {
  exigirGestor_(u);
  const ctx = contexto_();
  const cursosOk = ['Ambos'].concat(unicos_(ctx.cursos.map(function (c) { return c.curso; })));
  const itens = [], vistos = [];
  (Array.isArray(p.itens) ? p.itens : []).forEach(function (o) {
    const objecao = clean_(o.objecao, 120);
    if (!objecao) return;
    const curso = String(o.curso || 'Ambos');
    if (cursosOk.indexOf(curso) < 0) throw erro_('Curso inválido na objeção "' + objecao + '".');
    const chave = norm_(objecao) + '|' + curso;
    if (vistos.indexOf(chave) >= 0) throw erro_('Objeção repetida: "' + objecao + '" (' + curso + ').');
    vistos.push(chave);
    itens.push([objecao, curso, clean_(o.resposta, 1000)]);
  });
  if (!itens.length) throw erro_('A lista de objeções não pode ficar vazia.');
  const lock = travar_();
  try {
    const sh = ss_().getSheetByName(ABA.LISTAS);
    const mapa = getColumnMap(sh);
    const c = mapa[norm_('Objeção')];
    if (c === undefined || mapa[norm_('Curso da objeção')] !== c + 1 || mapa[norm_('Resposta sugerida')] !== c + 2) {
      throw erro_('As colunas "Objeção | Curso da objeção | Resposta sugerida" precisam estar lado a lado na aba Listas.', 500);
    }
    const antes = ctx.objecoes;
    escreverColuna_(sh, c, itens, 3);
    const logs = [];
    const fmt = function (o) { return o.objecao + ' [' + o.curso + ']'; };
    const antesTxt = antes.map(fmt), depoisTxt = itens.map(function (i) { return i[0] + ' [' + i[1] + ']'; });
    const incluidas = depoisTxt.filter(function (x) { return antesTxt.indexOf(x) < 0; });
    const removidas = antesTxt.filter(function (x) { return depoisTxt.indexOf(x) < 0; });
    if (incluidas.length) logs.push(logAdmin_(u, 'admin.objecoes', 'Objeções incluídas', '', incluidas.join('; ')));
    if (removidas.length) logs.push(logAdmin_(u, 'admin.objecoes', 'Objeções removidas', removidas.join('; '), ''));
    itens.forEach(function (i) {
      const a = antes.filter(function (o) { return o.objecao === i[0] && o.curso === i[1]; })[0];
      if (a && a.resposta !== i[2]) logs.push(logAdmin_(u, 'admin.objecoes', 'Resposta sugerida · ' + i[0], a.resposta, i[2]));
    });
    registrarLog_(logs);
    SpreadsheetApp.flush();
    limparCaches_();
    return acaoAdminDados_(u);
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// Cursos e ingressos (aba Cursos)
// payload: { novo (bool), curso, ingresso, dados: { ativo, vagas, meta, equilibrio, dataLimite (aaaa-mm-dd),
//            mensalidade, bolsa (0–100), formas, edital, turno, mensagemWhats } }
// Curso e ingresso de uma linha existente não mudam (os leads apontam para eles): crie uma linha nova.
// ----------------------------------------------------------------------------
function acaoAdminSalvarCurso_(u, p) {
  exigirGestor_(u);
  const curso = clean_(p.curso, 80);
  const ingresso = ingressoTxt_(clean_(p.ingresso, 20));
  if (!curso || curso === CURSO_INDEFINIDO) throw erro_('Informe o nome do curso.');
  if (!/^(Jan|Fev|Mar|Abr|Mai|Jun|Jul|Ago|Set|Out|Nov|Dez)\/\d{4}$/.test(ingresso)) throw erro_('Ingresso no formato Mês/Ano, ex.: Fev/2027.');
  const d = p.dados || {};
  const novo = {};
  if (d.ativo !== undefined) novo.ativo = d.ativo === true || d.ativo === 'Sim' ? 'Sim' : 'Não';
  ['vagas', 'meta', 'equilibrio'].forEach(function (k) {
    if (d[k] === undefined) return;
    novo[k] = numeroOuTexto_(d[k], true, k === 'vagas' ? 'Vagas' : k === 'meta' ? 'Meta de matrículas' : 'Ponto de equilíbrio');
  });
  if (d.mensalidade !== undefined) novo.mensalidade = numeroOuTexto_(d.mensalidade, false, 'Mensalidade cheia');
  if (d.bolsa !== undefined) {
    const b = numeroOuTexto_(d.bolsa, false, 'Bolsa padrão (%)');
    if (typeof b === 'number' && (b < 0 || b > 100)) throw erro_('Bolsa padrão entre 0 e 100%.');
    novo.bolsa = typeof b === 'number' ? b / 100 : b;
  }
  if (d.dataLimite !== undefined) {
    const s = String(d.dataLimite || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) novo.dataLimite = new Date(s + 'T12:00:00-03:00');
    else if (!s || /PREENCHER/i.test(s)) novo.dataLimite = s;
    else throw erro_('Data-limite inválida.');
  }
  if (d.formas !== undefined) novo.formas = clean_(d.formas, 300);
  if (d.edital !== undefined) {
    const e = clean_(d.edital, 500);
    if (e && !/^https?:\/\//i.test(e) && !/PREENCHER/i.test(e)) throw erro_('Link do edital deve começar com https://');
    novo.edital = e;
  }
  if (d.turno !== undefined) {
    if (d.turno && lista_('Turno').indexOf(String(d.turno)) < 0) throw erro_('Turno inválido.');
    novo.turno = String(d.turno || '');
  }
  if (d.mensagemWhats !== undefined) novo.mensagemWhats = clean_(d.mensagemWhats, 1000);

  const lock = travar_();
  try {
    const t = tabela_(ABA.CURSOS, CURSO_COLS);
    let linha = -1, antes = null;
    t.rows.forEach(function (r, i) {
      if (String(val_(t, r, 'curso')).trim() === curso && ingressoTxt_(val_(t, r, 'ingresso')) === ingresso) {
        linha = i + 2; antes = linhaParaObj_(t, r, CURSO_COLS, true);
      }
    });
    if (p.novo && linha > 0) throw erro_(curso + ' · ' + ingresso + ' já existe na aba Cursos.');
    if (!p.novo && linha < 0) throw erro_('Curso/ingresso não encontrado.', 404);
    const logs = [];
    if (linha < 0) {
      linha = proximaLinhaVazia_(t, 'curso');
      const valores = Object.assign({ curso: curso, ingresso: ingresso }, novo);
      if (valores.ativo === undefined) valores.ativo = 'Não';
      escreverLinha_(t, linha, valores);
      if (t.col.mensalidadeBolsa >= 0 && t.col.mensalidade >= 0 && t.col.bolsa >= 0) {
        t.sh.getRange(linha, t.col.mensalidadeBolsa + 1).setFormula(
          '=' + colLetra_(t.col.mensalidade) + linha + '*(1-' + colLetra_(t.col.bolsa) + linha + ')');
      }
      formatarLinhaCurso_(t, linha);
      logs.push(logAdmin_(u, 'admin.curso', 'Curso/ingresso criado', '', curso + ' · ' + ingresso + ' · ativo ' + valores.ativo));
    } else {
      const muda = {};
      Object.keys(novo).forEach(function (k) {
        if (!igual_(antes[k], novo[k])) {
          muda[k] = novo[k];
          logs.push(logAdmin_(u, 'admin.curso', curso + ' · ' + ingresso + ' · ' + t.headers[t.col[k]], antes[k], novo[k]));
        }
      });
      if (!Object.keys(muda).length) return acaoAdminDados_(u);
      escreverLinha_(t, linha, muda);
      formatarLinhaCurso_(t, linha);
    }
    registrarLog_(logs);
    SpreadsheetApp.flush();
    limparCaches_();
    return acaoAdminDados_(u);
  } finally {
    lock.releaseLock();
  }
}

function formatarLinhaCurso_(t, linha) {
  const f = function (k, fmt) { if (t.col[k] >= 0) t.sh.getRange(linha, t.col[k] + 1).setNumberFormat(fmt); };
  f('mensalidade', '"R$" #,##0.00');
  f('mensalidadeBolsa', '"R$" #,##0.00');
  f('bolsa', '0%');
  f('dataLimite', 'dd/mm/yyyy');
}

/** Número (aceita "1.234,56"), vazio, ou o texto "[PREENCHER]" (que nunca vira número). */
function numeroOuTexto_(v, inteiro, rotulo) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v === 'number') {
    if (!isFinite(v) || v < 0 || (inteiro && Math.floor(v) !== v)) throw erro_(rotulo + ': número inválido.');
    return v;
  }
  const s = String(v).trim();
  if (/PREENCHER/i.test(s)) return s;
  const n = numOuNulo_(s.replace(/^R\$\s*/i, '').replace(/%$/, ''));
  if (n === null || n < 0 || (inteiro && Math.floor(n) !== n)) throw erro_(rotulo + ': número inválido.');
  return n;
}

/** Linhas da aba Cursos para a tela de Administração (valores crus, datas em aaaa-mm-dd). */
function lerCursosAdmin_() {
  const t = tabela_(ABA.CURSOS, CURSO_COLS);
  return t.rows.filter(function (r) { return val_(t, r, 'curso'); }).map(function (r) {
    const o = linhaParaObj_(t, r, CURSO_COLS, true);
    o.ingresso = ingressoTxt_(o.ingresso);
    o.ativo = norm_(o.ativo) === 'sim';
    o.dataLimite = o.dataLimite instanceof Date ? Utilities.formatDate(o.dataLimite, TZ, 'yyyy-MM-dd') : String(o.dataLimite || '');
    o.bolsa = typeof o.bolsa === 'number' ? Math.round(o.bolsa * 1000) / 10 : String(o.bolsa || '');
    Object.keys(o).forEach(function (k) { o[k] = ser_(o[k]); });
    return o;
  });
}

// ----------------------------------------------------------------------------
// Parâmetros da Config (tabela "Parâmetro | Valor")
// payload: { nome, valor }
// ----------------------------------------------------------------------------
function lerParametros_() {
  const v = valoresAba_(ABA.CONFIG);
  const i = (v[0] || []).map(norm_).indexOf(norm_('Parâmetro'));
  if (i < 0) return [];
  const out = [];
  for (let r = 1; r < v.length; r++) {
    const nome = String(v[r][i]).trim();
    if (!nome) continue;
    // linhas só de anotação (sem valor e com texto longo) aparecem como observação
    out.push({ nome: nome, valor: ser_(v[r][i + 1]), nota: v[r][i + 1] === '' && nome.length > 60 });
  }
  return out;
}

function acaoAdminSalvarParametro_(u, p) {
  exigirGestor_(u);
  const nome = String(p.nome || '').trim();
  let valor = p.valor;
  const lock = travar_();
  try {
    const sh = ss_().getSheetByName(ABA.CONFIG);
    const v = sh.getDataRange().getValues();
    const i = (v[0] || []).map(norm_).indexOf(norm_('Parâmetro'));
    if (i < 0) throw erro_('Tabela "Parâmetro | Valor" não encontrada na Config.', 500);
    let linha = -1;
    for (let r = 1; r < v.length; r++) if (norm_(v[r][i]) === norm_(nome)) { linha = r; break; }
    if (linha < 0) throw erro_('Parâmetro não encontrado: ' + nome, 404);
    const antes = v[linha][i + 1];
    if (typeof valor === 'string') {
      valor = clean_(valor, 300);
      const n = /^-?\d+([.,]\d+)?$/.test(valor) ? Number(valor.replace(',', '.')) : null;
      if (n !== null) valor = n;
    }
    if (norm_(nome) === norm_('Etapa a partir da qual o curso é obrigatório') ||
        norm_(nome) === norm_('Etapa de início do processo seletivo')) {
      if (lista_('Status do funil').indexOf(String(valor)) < 0) throw erro_('Escolha uma etapa do funil.');
    }
    if (norm_(nome) === norm_('Regra de comissão') && !/^(a|b)$/i.test(String(valor)) && !/PREENCHER/i.test(String(valor))) {
      throw erro_('Regra de comissão: escreva "a" ou "b" (ou deixe [PREENCHER] até a aprovação).');
    }
    if (igual_(antes, valor)) return acaoAdminDados_(u);
    sh.getRange(linha + 1, i + 2).setValue(valor);
    registrarLog_([logAdmin_(u, 'admin.parametro', nome, antes, valor)]);
    SpreadsheetApp.flush();
    limparCaches_();
    return acaoAdminDados_(u);
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// Pedido de exclusão LGPD: anonimiza os dados pessoais (o lead e o histórico de números ficam)
// payload: { id, confirmacao: 'ANONIMIZAR', motivo }
// ----------------------------------------------------------------------------
const CAMPOS_PESSOAIS = ['nome', 'email', 'whatsapp', 'cidade', 'observacoes'];

function acaoAdminAnonimizar_(u, p) {
  exigirGestor_(u);
  if (p.confirmacao !== CONFIRMA_ANONIMIZAR) throw erro_('Digite ' + CONFIRMA_ANONIMIZAR + ' para confirmar.');
  const motivo = clean_(p.motivo, 300);
  if (!motivo) throw erro_('Informe o motivo/protocolo do pedido do titular.');
  const lock = travar_();
  try {
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    const achado = acharLead_(t, p.id);
    if (!achado) throw erro_('Lead não encontrado.', 404);
    const lead = achado.lead;
    if (lead.nome === ANONIMO) throw erro_('Este lead já foi anonimizado.');
    const agora = new Date();
    const novo = {
      nome: ANONIMO, email: '', whatsapp: '', cidade: '',
      observacoes: 'Dados pessoais anonimizados em ' + fmtData_(agora) + ' a pedido do titular (LGPD).',
      atualizadoEm: agora, atualizadoPor: u.email, versao: Number(lead.versao || 0) + 1
    };
    aplicarMudancas_(t, achado.linha, lead, novo);

    // anotações das interações (podem citar dados pessoais)
    const ti = tabela_(ABA.INT, INT_COLS);
    let nInt = 0;
    if (ti.col.anotacao >= 0) {
      ti.rows.forEach(function (r, i) {
        if (String(val_(ti, r, 'lead')) !== String(lead.id) || !val_(ti, r, 'anotacao')) return;
        ti.sh.getRange(i + 2, ti.col.anotacao + 1).setValue('[anotação anonimizada — LGPD]');
        nInt++;
      });
    }

    // valores antigos de campos pessoais registrados no Log deste lead
    const tl = tabela_(ABA.LOG, LOG_COLS);
    const camposTxt = CAMPOS_PESSOAIS.map(function (k) { return norm_(t.headers[t.col[k]] || ''); });
    let nLog = 0;
    if (tl.col.antes >= 0 && tl.col.depois >= 0) {
      tl.rows.forEach(function (r, i) {
        if (String(val_(tl, r, 'lead')) !== String(lead.id)) return;
        const campo = norm_(val_(tl, r, 'campo'));
        const pessoal = camposTxt.indexOf(campo) >= 0 || campo === 'lead';
        if (!pessoal) return;
        tl.sh.getRange(i + 2, tl.col.antes + 1).setValue(val_(tl, r, 'antes') ? '[anonimizado]' : '');
        tl.sh.getRange(i + 2, tl.col.depois + 1).setValue(val_(tl, r, 'depois') ? '[anonimizado]' : '');
        nLog++;
      });
    }
    registrarLog_([{ usuario: u.email, lead: lead.id, acao: 'admin.anonimizarLGPD', campo: 'Dados pessoais',
      antes: '', depois: 'anonimizados · motivo: ' + motivo + ' · ' + nInt + ' anotação(ões) e ' + nLog + ' registro(s) do Log' }]);
    SpreadsheetApp.flush();
    return { id: lead.id, interacoes: nInt, logs: nLog };
  } finally {
    lock.releaseLock();
  }
}
