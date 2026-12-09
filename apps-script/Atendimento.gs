/**
 * Fase 2 — ações de atendimento: assumir lead, corrigir cadastro e criar lead manual.
 * Usa as funções e constantes de Code.gs (mesmo projeto Apps Script).
 */

// Campos do cadastro que o atendente pode corrigir na ficha (tudo vai para o Log).
const CAMPOS_EDITAVEIS = ['nome', 'email', 'whatsapp', 'cidade', 'turno', 'formaIngresso', 'origem',
  'tambem', 'observacoes'];

/** Canais de origem = "Como conheceu" (landing page) + canais só do CRM (marketplace, balcão, evento). */
function canaisOrigem_() {
  const out = [];
  lista_('Como conheceu').concat(lista_('Canais de origem do CRM')).forEach(function (c) {
    if (out.indexOf(c) < 0) out.push(c);
  });
  return out;
}

function travar_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw erro_('O sistema está ocupado. Tente de novo em alguns segundos.', 503);
  return lock;
}

function conferirVersao_(lead, versao) {
  const atual = Number(lead.versao || 0);
  if (Number(versao) === atual) return atual;
  const nomes = mapaNomes_();
  const quem = nomes[String(lead.atualizadoPor).toLowerCase()] || lead.atualizadoPor || 'outra pessoa';
  const hora = lead.atualizadoEm instanceof Date ? fmtData_(lead.atualizadoEm) : '';
  throw erro_('Este lead foi atualizado por ' + quem + (hora ? ' às ' + hora : '') +
    '. Recarregue para ver a versão atual.', 409);
}

function soDigitos_(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length > 11 && d.indexOf('55') === 0) d = d.slice(2); // tira o +55
  return d;
}

function validarContato_(d) {
  if (!d.nome) throw erro_('Informe o nome.');
  const fone = soDigitos_(d.whatsapp);
  if (fone.length < 10 || fone.length > 11) throw erro_('WhatsApp inválido: use DDD + número (ex.: 15 99999-0000).');
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw erro_('E-mail inválido.');
}

// ----------------------------------------------------------------------------
// assumirLead
// ----------------------------------------------------------------------------
function acaoAssumirLead_(u, p) {
  const lock = travar_();
  try {
    const ctx = contexto_();
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    const achado = acharLead_(t, p.id);
    if (!achado) throw erro_('Lead não encontrado.', 404);
    const lead = achado.lead;
    if (lead.responsavel) {
      if (String(lead.responsavel).toLowerCase() === u.email) return montarFicha_(lead, ctx);
      const nomes = mapaNomes_();
      throw erro_('Este lead já foi assumido por ' + (nomes[String(lead.responsavel).toLowerCase()] ||
        lead.responsavel) + '.', 409);
    }
    if (!podeVer_(u, lead, ctx)) throw erro_('Lead não encontrado ou sem acesso.', 404);
    const agora = new Date();
    const novo = { responsavel: u.email, atualizadoEm: agora, atualizadoPor: u.email,
      versao: Number(lead.versao || 0) + 1 };
    aplicarMudancas_(t, achado.linha, lead, novo);
    registrarLog_([{ usuario: u.email, lead: lead.id, acao: 'assumirLead', campo: 'Responsável',
      antes: '', depois: u.email }]);
    SpreadsheetApp.flush();
    const atualizado = Object.assign({}, lead, novo);
    return montarFicha_(atualizado, ctx);
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// atualizarLead — correções de cadastro (o curso só muda por registrarInteracao, com anotação)
// payload: { id, versao, campos: { nome?, email?, whatsapp?, cidade?, turno?, formaIngresso?,
//            origem?, tambem?, observacoes? } }
// ----------------------------------------------------------------------------
function acaoAtualizarLead_(u, p) {
  const campos = p.campos || {};
  const chaves = Object.keys(campos).filter(function (k) { return CAMPOS_EDITAVEIS.indexOf(k) >= 0; });
  if (!chaves.length) throw erro_('Nada para salvar.');
  const lock = travar_();
  try {
    const ctx = contexto_();
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    const achado = acharLead_(t, p.id);
    if (!achado || !podeVer_(u, achado.lead, ctx)) throw erro_('Lead não encontrado ou sem acesso.', 404);
    const lead = achado.lead;
    if (!ehAcademico_(u) && String(lead.responsavel).toLowerCase() !== u.email) {
      throw erro_('Assuma o lead antes de editar o cadastro.', 403);
    }
    const versao = conferirVersao_(lead, p.versao);

    const novo = {};
    chaves.forEach(function (k) {
      novo[k] = clean_(campos[k], k === 'observacoes' ? 2000 : 200);
    });
    if (novo.email !== undefined) novo.email = novo.email.toLowerCase();
    const final = {};
    CAMPOS_EDITAVEIS.forEach(function (k) { final[k] = novo[k] !== undefined ? novo[k] : lead[k]; });
    validarContato_(final);
    if (novo.turno && lista_('Turno').indexOf(novo.turno) < 0) throw erro_('Turno inválido.');
    if (novo.formaIngresso && lista_('Forma de ingresso').indexOf(novo.formaIngresso) < 0) {
      throw erro_('Forma de ingresso inválida.');
    }
    if (novo.origem && canaisOrigem_().indexOf(novo.origem) < 0) throw erro_('Canal de origem inválido.');
    if (novo.tambem) {
      if (ctx.cursosAtivos.indexOf(novo.tambem) < 0) throw erro_('Curso inválido em "Também se interessa por".');
      if (novo.tambem === lead.curso) throw erro_('"Também se interessa por" deve ser o outro curso.');
    }

    const agora = new Date();
    novo.atualizadoEm = agora;
    novo.atualizadoPor = u.email;
    novo.versao = versao + 1;
    const mudancas = aplicarMudancas_(t, achado.linha, lead, novo);
    const logs = mudancas.filter(function (m) {
      return ['atualizadoEm', 'atualizadoPor', 'versao'].indexOf(m.chave) < 0;
    }).map(function (m) {
      return { usuario: u.email, lead: lead.id, acao: 'atualizarLead', campo: m.campo, antes: m.antes, depois: m.depois };
    });
    registrarLog_(logs);
    SpreadsheetApp.flush();
    return montarFicha_(Object.assign({}, lead, novo), ctx);
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------
// criarLeadManual — marketplace, balcão, evento, indicação
// payload: { dados: { nome, whatsapp, email, cidade, curso, ingresso, turno, formaIngresso, origem,
//            lgpd ('Sim'|'Não'), observacoes, responsavel (só gestor) }, confirmarDuplicado }
// Se houver lead com o mesmo WhatsApp ou e-mail e confirmarDuplicado != true, NÃO grava e devolve
// { duplicados: [...] } para a tela mostrar. Duplicado confirmado é gravado e marcado (nunca bloqueado).
// ----------------------------------------------------------------------------
function acaoCriarLeadManual_(u, p) {
  const ctx = contexto_();
  const e = p.dados || {};
  const d = {
    nome: clean_(e.nome, 120), whatsapp: clean_(e.whatsapp, 30), email: clean_(e.email, 120).toLowerCase(),
    cidade: clean_(e.cidade, 80), curso: String(e.curso || ''), ingresso: String(e.ingresso || ''),
    turno: String(e.turno || ''), formaIngresso: String(e.formaIngresso || ''), origem: String(e.origem || ''),
    lgpd: e.lgpd === 'Sim' ? 'Sim' : 'Não', observacoes: clean_(e.observacoes, 2000)
  };
  validarContato_(d);
  if (!d.curso) throw erro_('Escolha o curso de interesse (ou "Ainda não sei").');
  if (d.curso !== CURSO_INDEFINIDO && ctx.cursosAtivos.indexOf(d.curso) < 0) throw erro_('Curso indisponível: ' + d.curso);
  if (d.curso === CURSO_INDEFINIDO) d.ingresso = '';
  if (d.ingresso && !ctx.cursos.some(function (c) { return c.curso === d.curso && c.ingresso === d.ingresso && c.ativo; })) {
    throw erro_('O ingresso ' + d.ingresso + ' não está aberto para ' + d.curso + '.');
  }
  if (!d.origem || canaisOrigem_().indexOf(d.origem) < 0) throw erro_('Escolha o canal de origem.');
  if (d.turno && lista_('Turno').indexOf(d.turno) < 0) throw erro_('Turno inválido.');
  if (d.formaIngresso && lista_('Forma de ingresso').indexOf(d.formaIngresso) < 0) throw erro_('Forma de ingresso inválida.');

  let responsavel = '';
  if (ehGestor_(u)) {
    if (e.responsavel) {
      const r = buscarUsuario_(e.responsavel);
      if (!r || !r.ativo) throw erro_('Responsável inválido.');
      responsavel = r.email;
    }
  } else {
    responsavel = u.email;
  }

  const lock = travar_();
  try {
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    const fone = soDigitos_(d.whatsapp);
    const nomes = mapaNomes_();
    const dups = [];
    t.rows.forEach(function (r) {
      if (!val_(t, r, 'id')) return;
      const mesmoFone = soDigitos_(val_(t, r, 'whatsapp')) === fone;
      const mesmoEmail = d.email && String(val_(t, r, 'email')).toLowerCase() === d.email;
      if (!mesmoFone && !mesmoEmail) return;
      const l = linhaParaLead_(t, r);
      dups.push({ id: l.id, nome: l.nome, curso: l.curso, etapa: l.etapa,
        responsavelNome: nomes[String(l.responsavel).toLowerCase()] || l.responsavel || '',
        motivo: mesmoFone ? 'mesmo WhatsApp' : 'mesmo e-mail', podeAbrir: podeVer_(u, l, ctx) });
    });
    if (dups.length && p.confirmarDuplicado !== true) return { duplicados: dups };

    const agora = new Date();
    const id = 'G27-' + Utilities.formatDate(agora, TZ, 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 90 + 10);
    let obs = d.observacoes;
    if (dups.length) obs = ('Possível duplicado de ' + dups.map(function (x) { return x.id; }).join(', ') +
      (obs ? '. ' + obs : '')).slice(0, 2000);
    const valores = {
      dataHora: agora, id: id, nome: d.nome, email: d.email, whatsapp: d.whatsapp, cidade: d.cidade,
      curso: d.curso, turno: d.turno, formaIngresso: d.formaIngresso, origem: d.origem,
      utmSource: '', utmMedium: '', utmCampaign: '', pagina: 'CRM (cadastro manual)', lgpd: d.lgpd,
      etapa: ETAPA_NOVO, responsavel: responsavel, proximaData: '', motivoPerda: '', observacoes: obs,
      ingresso: d.ingresso, etapaMax: ETAPA_NOVO, dataEtapa: agora, tentativas: 0,
      atualizadoEm: agora, atualizadoPor: u.email, versao: 1
    };
    acrescentarLead_(t, valores);
    registrarLog_([{ usuario: u.email, lead: id, acao: 'criarLeadManual', campo: 'Lead',
      antes: '', depois: d.nome + ' · ' + d.curso + ' · ' + d.origem + (dups.length ? ' · duplicado confirmado' : '') }]);
    SpreadsheetApp.flush();
    const novo = acharLead_(tabela_(ABA.LEADS, LEAD_COLS), id);
    return montarFicha_(novo.lead, ctx);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Acrescenta um lead com appendRow (operação atômica do Google), como faz o script da landing page.
 * Os dois projetos têm travas separadas: calcular "última linha + 1" aqui poderia sobrescrever um
 * lead que a landing page gravasse no mesmo instante. O appendRow cobre só as colunas iniciais
 * (A até a última antes da 1ª coluna sem cabeçalho conhecido, ex.: "Dias desde o cadastro");
 * o restante é gravado depois, na linha localizada pelo ID.
 */
function acrescentarLead_(t, valores) {
  const chavePorCol = {};
  Object.keys(t.col).forEach(function (k) { if (t.col[k] >= 0) chavePorCol[t.col[k]] = k; });
  let n = 0;
  while (chavePorCol[n] !== undefined) n++;
  const prefixo = [];
  for (let c = 0; c < n; c++) {
    const v = valores[chavePorCol[c]];
    prefixo.push(v === undefined || v === null ? '' : v);
  }
  t.sh.appendRow(prefixo);
  const resto = {};
  Object.keys(valores).forEach(function (k) { if (t.col[k] >= n) resto[k] = valores[k]; });
  if (!Object.keys(resto).length) return;
  const ultima = t.sh.getLastRow();
  const ini = Math.max(2, ultima - 30);
  const ids = t.sh.getRange(ini, t.col.id + 1, ultima - ini + 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]) === valores.id) { escreverLinha_(t, ini + i, resto); return; }
  }
  throw new Error('Lead gravado, mas a linha não foi localizada para completar as colunas do CRM: ' + valores.id);
}
