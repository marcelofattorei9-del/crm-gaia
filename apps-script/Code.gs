/**
 * Faculdade Gaia — CRM de Captação (API do CRM)
 * ---------------------------------------------------------------------------
 * Projeto Apps Script SEPARADO do script da landing page.
 * O "Codigo.gs" da landing page continua sozinho no projeto dele, gravando os leads
 * na aba Leads como sempre; este projeto só lê e atualiza a mesma planilha.
 * Nenhuma linha deste arquivo deve ser colada no projeto da landing page.
 *
 * doPost aceita apenas chamadas do CRM: corpo JSON com "action" e ID token Google válido.
 *
 * Configuração (Configurações do projeto > Propriedades do script):
 *   SPREADSHEET_ID    -> ID da planilha CRM (obrigatório em projeto avulso)
 *   GOOGLE_CLIENT_ID  -> ID do cliente OAuth (Google Cloud)            [PREENCHER]
 *
 * Nada de dado pessoal ou segredo fica neste arquivo: ele pode ir para um repositório público.
 *
 * Funções para rodar no editor: setup(), seedTeste(), limparTeste(), testesFase1(), testesFase2(), testesFase3().
 */

// ============================================================================
// Constantes (nomes de abas e regras fixas do funil; números ficam na planilha)
// ============================================================================
const TZ = 'America/Sao_Paulo';
const ABA = {
  LEADS: 'Leads', INT: 'Interacoes', USERS: 'Usuarios', LISTAS: 'Listas',
  CONFIG: 'Config', LOG: 'Log', CURSOS: 'Cursos'
};
const ETAPA_NOVO = 'Novo';
const ETAPA_GANHO = 'Matriculado';
const ETAPA_PERDA = 'Perdido';
// Fase 5: aluno que pagou/matriculou e desistiu. Fica depois de "Matriculado" na lista de etapas,
// mas NÃO é avanço no funil (como "Perdido", não conta como etapa máxima atingida).
const ETAPA_DESISTENTE = 'Desistente';
// A partir desta etapa o lead já pagou algo e pode virar Desistente (se não existir na lista: Matriculado).
const ETAPA_PAGAMENTO = 'Pagamento';
const CURSO_INDEFINIDO = 'Ainda não sei';
// Fase 6: etapas que só o perfil Acadêmico (Secretaria) — ou o Gestor — pode marcar.
const ETAPA_APROVADO = 'Aprovado';
const ETAPA_DOCS = 'Documentação entregue';
const ETAPA_DOCS_ANTIGA = 'Entrega de documentação'; // nome até a Fase 5 (o setup() renomeia)
const ETAPAS_ACADEMICO = [ETAPA_APROVADO, ETAPA_DOCS, ETAPA_GANHO];
const MOTIVO_REPROVADO = 'Reprovado no vestibular'; // motivo de perda que só o Acadêmico usa
// Perfis em hierarquia: cada um acumula as funções dos de baixo (Gestor > Acadêmico > Atendente).
const PERFIL_GESTOR = 'Gestor';
const PERFIL_ACADEMICO = 'Acadêmico';
const PERFIL_ATENDENTE = 'Atendente';
const PERFIS = [PERFIL_ATENDENTE, PERFIL_ACADEMICO, PERFIL_GESTOR]; // do menor para o maior nível
const RESULTADO_SEM_RESPOSTA = 'Sem resposta';
const RESULTADO_CONVERSOU = 'Conversou';

// Colunas por NOME de cabeçalho. Chave lógica -> nomes aceitos (o 1º é o usado ao criar).
// A planilha atual usa "Status", "Curso", "Como conheceu" e "Próximo contato"; os nomes
// alternativos permitem renomear os cabeçalhos no futuro sem mexer no código.
const LEAD_COLS = {
  dataHora: ['Data/hora'], id: ['ID'], nome: ['Nome'], email: ['E-mail'], whatsapp: ['WhatsApp'],
  cidade: ['Cidade'], curso: ['Curso de interesse', 'Curso'], turno: ['Turno'],
  formaIngresso: ['Forma de ingresso'], origem: ['Canal de origem', 'Como conheceu'],
  utmSource: ['utm_source'], utmMedium: ['utm_medium'], utmCampaign: ['utm_campaign'],
  pagina: ['Página de origem'], lgpd: ['Aceite LGPD'], etapa: ['Etapa', 'Status'],
  responsavel: ['Responsável'], proximaData: ['Data/hora da próxima ação', 'Próximo contato'],
  motivoPerda: ['Motivo da perda'], observacoes: ['Observações'],
  // ---- colunas acrescentadas no final pelo setup() ----
  ingresso: ['Ingresso pretendido'], tambem: ['Também se interessa por'], temperatura: ['Temperatura'],
  etapaMax: ['Etapa máxima atingida'], dataEtapa: ['Data de entrada na etapa atual'],
  primeiroContato: ['Data do 1º contato'], tentativas: ['Nº de tentativas de contato'],
  proximaAcao: ['Próxima ação'], dataMatricula: ['Data da matrícula'],
  mensalidadePaga: ['1ª mensalidade paga'], atualizadoEm: ['Atualizado em'],
  atualizadoPor: ['Atualizado por'], versao: ['Versão'], teste: ['Teste'],
  // ---- Fase 5 (financeiro), também acrescentadas no final
  valorMatricula: ['Valor recebido na matrícula (R$)'], dataDesistencia: ['Data da desistência'],
  motivoDesistencia: ['Motivo da desistência'],
  // ---- Fase 6 (perfil Acadêmico), também no final
  dataPagamento: ['Data do pagamento da matrícula'], marketplaceMatricula: ['Marketplace da matrícula']
};
const LEAD_NOVAS = ['ingresso', 'tambem', 'temperatura', 'etapaMax', 'dataEtapa', 'primeiroContato',
  'tentativas', 'proximaAcao', 'dataMatricula', 'mensalidadePaga', 'atualizadoEm', 'atualizadoPor',
  'versao', 'teste', 'valorMatricula', 'dataDesistencia', 'motivoDesistencia', 'dataPagamento', 'marketplaceMatricula'];

const INT_COLS = {
  id: ['ID da interação'], lead: ['ID do lead'], dataHora: ['Data/hora'], atendente: ['Atendente'],
  canal: ['Canal do contato'], resultado: ['Resultado'], etapaAntes: ['Etapa antes'],
  etapaDepois: ['Etapa depois'], objecoes: ['Objeções'], anotacao: ['Anotação'],
  proximaAcao: ['Próxima ação'], proximaData: ['Data/hora da próxima ação'], teste: ['Teste']
};
const USER_COLS = {
  email: ['E-mail Google'], nome: ['Nome'], perfil: ['Perfil'], ativo: ['Ativo'],
  meta: ['Meta individual de matrículas'], cursoRestrito: ['Curso restrito']
};
const CURSO_COLS = {
  curso: ['Curso'], ingresso: ['Ingresso'], ativo: ['Ativo'], vagas: ['Vagas'],
  meta: ['Meta de matrículas'], equilibrio: ['Ponto de equilíbrio'],
  dataLimite: ['Data-limite de captação'], mensalidade: ['Mensalidade cheia'],
  bolsa: ['Bolsa padrão (%)'], mensalidadeBolsa: ['Mensalidade com bolsa'],
  formas: ['Formas de ingresso aceitas'], edital: ['Link do edital'],
  turno: ['Turno'], mensagemWhats: ['Mensagem WhatsApp (modelo)']
};
const LOG_COLS = {
  dataHora: ['Data/hora'], usuario: ['Usuário'], lead: ['ID do lead'], acao: ['Ação'],
  campo: ['Campo'], antes: ['Antes'], depois: ['Depois']
};

// Parâmetros acrescentados na tabela "Parâmetro | Valor" da aba Config (se não existirem).
const CONFIG_PARAMS = [
  ['SLA do 1º contato (horas)', 24],
  ['Limite de tentativas sem resposta', 5],
  ['Etapa a partir da qual o curso é obrigatório', 'Interessado'],
  ['Regra de comissão', '[PREENCHER: regra aprovada (a) ou (b)]'],
  ['Comissão igual nos dois cursos?', '[PREENCHER]'],
  // Fase 3 (dashboard) — valores tirados das regras em discussão no documento do projeto
  ['Etapa de início do processo seletivo', 'Inscrito no vestibular'],
  ['Premissa marketplace (%)', 50],
  ['Comissão (a): valor por matrícula de canal próprio (R$)', 300],
  ['Comissão (b): valor na matrícula (R$)', 100]
];

// ============================================================================
// Entradas HTTP
// ============================================================================
function doGet() {
  return json_({ ok: true, status: 'online' });
}

function doPost(e) {
  const req = lerCorpoCrm_(e);
  if (!req) return json_({ ok: false, error: 'Requisição inválida.', code: 400 });
  return json_(rotearCrm_(req));
}

/** Devolve o corpo JSON da chamada do CRM (tem "action"); senão null. */
function lerCorpoCrm_(e) {
  try {
    const txt = e && e.postData && e.postData.contents;
    if (!txt || txt.charAt(0) !== '{') return null;
    const obj = JSON.parse(txt);
    return obj && typeof obj.action === 'string' && obj.action ? obj : null;
  } catch (err) {
    return null;
  }
}

// ============================================================================
// Roteador do CRM
// ============================================================================
const ACOES = {
  me: function (u) { return publicoUsuario_(u); },
  listas: function (u) { return acaoListas_(u); },
  listarLeads: function (u, p) { return acaoListarLeads_(u, p); },
  obterLead: function (u, p) { return acaoObterLead_(u, p); },
  registrarInteracao: function (u, p) { return acaoRegistrarInteracao_(u, p); },
  // Fase 2 (arquivo Atendimento.gs)
  assumirLead: function (u, p) { return acaoAssumirLead_(u, p); },
  atualizarLead: function (u, p) { return acaoAtualizarLead_(u, p); },
  criarLeadManual: function (u, p) { return acaoCriarLeadManual_(u, p); },
  // Fase 3 (arquivo Dashboard.gs)
  dashboard: function (u, p) { return acaoDashboard_(u, p); },
  // Fase 4 (arquivo Admin.gs) — todas exigem perfil Gestor
  'admin.dados': function (u) { return acaoAdminDados_(u); },
  'admin.salvarUsuario': function (u, p) { return acaoAdminSalvarUsuario_(u, p); },
  'admin.redistribuir': function (u, p) { return acaoAdminRedistribuir_(u, p); },
  'admin.salvarLista': function (u, p) { return acaoAdminSalvarLista_(u, p); },
  'admin.salvarObjecoes': function (u, p) { return acaoAdminSalvarObjecoes_(u, p); },
  'admin.salvarCurso': function (u, p) { return acaoAdminSalvarCurso_(u, p); },
  'admin.salvarParametro': function (u, p) { return acaoAdminSalvarParametro_(u, p); },
  'admin.anonimizar': function (u, p) { return acaoAdminAnonimizar_(u, p); },
  // Fase 5 (arquivo Financeiro.gs) — só gestor
  'admin.financeiro': function (u) { return acaoAdminFinanceiro_(u); },
  'admin.salvarLancamento': function (u, p) { return acaoAdminSalvarLancamento_(u, p); },
  'admin.conciliarRecebimentos': function (u, p) { return acaoAdminConciliarRecebimentos_(u, p); },
  'admin.salvarRegrasDevolucao': function (u, p) { return acaoAdminSalvarRegrasDevolucao_(u, p); }
};

function rotearCrm_(req) {
  try {
    const fn = ACOES[req.action];
    if (!fn) throw erro_('Ação desconhecida: ' + req.action);
    const user = autenticar_(req.token);
    return { ok: true, data: fn(user, req.payload || {}) };
  } catch (err) {
    if (err && err.publico) return { ok: false, error: err.message, code: err.code || 400 };
    console.error(err && err.stack || err);
    return { ok: false, error: 'Erro inesperado no servidor. Tente de novo.', code: 500 };
  }
}

function erro_(msg, code) {
  const e = new Error(msg);
  e.publico = true;
  e.code = code || 400;
  return e;
}

// ============================================================================
// Autenticação (Google Identity Services -> ID token)
// ============================================================================
function autenticar_(token) {
  if (!token) throw erro_('Sessão expirada. Entre novamente.', 401);
  const cache = CacheService.getScriptCache();
  const chave = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token)));
  let email = cache.get(chave);
  if (!email) {
    const clientId = PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID');
    if (!clientId) throw erro_('CRM ainda não configurado (falta GOOGLE_CLIENT_ID). Fale com a coordenação.', 500);
    const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' +
      encodeURIComponent(token), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw erro_('Sessão inválida ou expirada. Entre novamente.', 401);
    const info = JSON.parse(r.getContentText());
    const emissorOk = info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com';
    if (info.aud !== clientId || !emissorOk || String(info.email_verified) !== 'true' || !info.email) {
      throw erro_('Sessão inválida. Entre novamente.', 401);
    }
    const ttl = Math.floor(Math.min(300, (Number(info.exp) * 1000 - Date.now()) / 1000));
    if (ttl <= 0) throw erro_('Sessão expirada. Entre novamente.', 401);
    email = String(info.email).toLowerCase();
    cache.put(chave, email, ttl);
  }
  const u = buscarUsuario_(email);
  if (!u || !u.ativo) throw erro_('Seu acesso ainda não foi liberado. Fale com a coordenação.', 403);
  return u;
}

function lerUsuarios_() {
  if (lerUsuarios_._c) return lerUsuarios_._c;
  const t = tabela_(ABA.USERS, USER_COLS);
  return (lerUsuarios_._c = t.rows.map(function (r) {
    return {
      email: String(val_(t, r, 'email')).trim().toLowerCase(),
      nome: String(val_(t, r, 'nome')).trim(),
      perfil: perfilValido_(val_(t, r, 'perfil')),
      ativo: norm_(val_(t, r, 'ativo')) === 'sim',
      meta: val_(t, r, 'meta') === '' ? null : Number(val_(t, r, 'meta')),
      cursoRestrito: String(val_(t, r, 'cursoRestrito')).trim()
    };
  }).filter(function (u) { return u.email; }));
}

function buscarUsuario_(email) {
  email = String(email || '').toLowerCase();
  return lerUsuarios_().filter(function (u) { return u.email === email; })[0] || null;
}

function publicoUsuario_(u) {
  return { email: u.email, nome: u.nome, perfil: u.perfil, cursoRestrito: u.cursoRestrito, meta: u.meta };
}

// ============================================================================
// Regras de acesso (aplicadas no servidor)
// ============================================================================
/** Texto da planilha → um dos PERFIS (sem acento/maiúscula; desconhecido = Atendente). */
function perfilValido_(v) {
  const n = norm_(v);
  for (let i = 0; i < PERFIS.length; i++) if (norm_(PERFIS[i]) === n) return PERFIS[i];
  return PERFIL_ATENDENTE;
}
/** Nível do perfil: Atendente 1, Acadêmico 2, Gestor 3. */
function nivel_(u) { return PERFIS.indexOf(u && u.perfil) + 1; }
function ehGestor_(u) { return nivel_(u) >= 3; }
function ehAcademico_(u) { return nivel_(u) >= 2; } // Acadêmico ou Gestor

/** Etapa de início do processo seletivo (a partir dela o Acadêmico vê os leads de todos). */
function etapaProcessoSeletivo_(ctx) {
  const e = String(param_('Etapa de início do processo seletivo', 'Inscrito no vestibular'));
  return ctx.etapas.indexOf(e) >= 0 ? e : ETAPA_APROVADO;
}

/** Maior posição no funil que o lead já atingiu (etapa atual ou etapa máxima). */
function alcanceLead_(lead, ctx) {
  return Math.max(ctx.etapas.indexOf(lead.etapa), ctx.etapas.indexOf(lead.etapaMax));
}

/** Lead "Novo" sem responsável que o atendente pode ver/assumir. */
function livreParaAssumir_(u, lead, ctx) {
  if (lead.responsavel || lead.etapa !== ETAPA_NOVO) return false;
  if (u.cursoRestrito && lead.curso !== u.cursoRestrito) return false;
  return !cursoDesativado_(lead.curso, ctx);
}

function podeVer_(u, lead, ctx) {
  if (ehGestor_(u)) return true;
  if (String(lead.responsavel).toLowerCase() === u.email) return true;
  // Acadêmico (Secretaria): vê os leads de todos a partir do processo seletivo
  if (ehAcademico_(u) && ctx.etapas.indexOf(etapaProcessoSeletivo_(ctx)) >= 0 &&
      alcanceLead_(lead, ctx) >= ctx.etapas.indexOf(etapaProcessoSeletivo_(ctx))) return true;
  return livreParaAssumir_(u, lead, ctx);
}

// ============================================================================
// Ações
// ============================================================================
function acaoListas_(u) {
  const ctx = contexto_();
  return {
    etapas: ctx.etapas,
    motivosPerda: lista_('Motivo da perda'),
    motivosDesistencia: lista_('Motivo da desistência'),
    etapasComPagamento: etapasComPagamento_(ctx.etapas),
    etapasAcademico: ETAPAS_ACADEMICO.filter(function (e) { return ctx.etapas.indexOf(e) >= 0; }),
    etapaAprovado: ETAPA_APROVADO, etapaPagamento: ETAPA_PAGAMENTO, etapaDocs: ETAPA_DOCS,
    etapaProcessoSeletivo: etapaProcessoSeletivo_(ctx),
    motivoReprovado: MOTIVO_REPROVADO,
    canaisMarketplace: lista_('Canais marketplace'),
    canaisOrigem: canaisOrigem_(),
    formasIngresso: lista_('Forma de ingresso'),
    turnos: lista_('Turno'),
    canaisContato: lista_('Canais do contato'),
    resultados: lista_('Resultados do contato'),
    temperaturas: lista_('Temperaturas'),
    objecoes: ctx.objecoes,
    cursos: ctx.cursos.map(function (c) {
      return { curso: c.curso, ingresso: c.ingresso, ativo: c.ativo, vagas: c.vagas, meta: c.meta,
        equilibrio: c.equilibrio, dataLimite: ser_(c.dataLimite), mensalidade: c.mensalidade,
        bolsa: c.bolsa, mensalidadeBolsa: c.mensalidadeBolsa, formas: c.formas, edital: c.edital,
        turno: c.turno, mensagemWhats: c.mensagemWhats };
    }),
    cursosAtivos: ctx.cursosAtivos,
    params: {
      slaHoras: ctx.slaHoras, limiteTentativas: ctx.limiteTentativas,
      etapaCursoObrigatorio: ctx.etapaCursoObrigatorio
    },
    usuarios: ehAcademico_(u) ? lerUsuarios_().map(publicoUsuario_) : []
  };
}

function acaoListarLeads_(u, p) {
  const ctx = contexto_();
  const t = tabela_(ABA.LEADS, LEAD_COLS);
  const agora = new Date();
  const nomes = mapaNomes_();
  const recs = mapaRecebimentos_(); // situação do pagamento (conciliado / a conciliar / marketplace)
  const out = [];
  t.rows.forEach(function (r) {
    if (!val_(t, r, 'id')) return;
    const lead = linhaParaLead_(t, r);
    if (!podeVer_(u, lead, ctx)) return;
    if (p.curso && p.curso !== 'Todos' && lead.curso !== p.curso) return;
    const res = resumoLead_(lead, ctx, agora, nomes);
    res.pagamento = situacaoPagamento_(lead, recs);
    out.push(res);
  });
  return { leads: out, geradoEm: agora.toISOString() };
}

function acaoObterLead_(u, p) {
  const ctx = contexto_();
  const t = tabela_(ABA.LEADS, LEAD_COLS);
  const achado = acharLead_(t, p.id);
  if (!achado || !podeVer_(u, achado.lead, ctx)) throw erro_('Lead não encontrado ou sem acesso.', 404);
  return montarFicha_(achado.lead, ctx);
}

/**
 * Ficha do lead + linha do tempo. `ti` (aba Interacoes já lida) e `extras` (interações recém-gravadas,
 * já como objetos) são opcionais: evitam reler a planilha logo depois de gravar.
 */
function montarFicha_(lead, ctx, ti, extras) {
  const nomes = mapaNomes_();
  ti = ti || tabela_(ABA.INT, INT_COLS);
  const objs = ti.rows.filter(function (r) { return val_(ti, r, 'lead') === lead.id; })
    .map(function (r) { return linhaParaObj_(ti, r, INT_COLS); })
    .concat(extras || []);
  const interacoes = objs
    .map(function (o) {
      o.atendenteNome = nomes[String(o.atendente).toLowerCase()] || o.atendente;
      o.objecoes = o.objecoes ? String(o.objecoes).split(';').map(function (s) { return s.trim(); }).filter(String) : [];
      return o;
    })
    .sort(function (a, b) { return String(b.dataHora).localeCompare(String(a.dataHora)); });
  const l = serObj_(lead);
  l.responsavelNome = nomes[String(lead.responsavel).toLowerCase()] || lead.responsavel;
  l.atualizadoPorNome = nomes[String(lead.atualizadoPor).toLowerCase()] || lead.atualizadoPor;
  l.flags = flags_(lead, ctx, new Date());
  l.pagamento = situacaoPagamento_(lead);
  delete l._linha;
  return { lead: l, interacoes: interacoes };
}

/**
 * Registra um contato: grava Interacoes, atualiza Leads e o Log numa única chamada.
 * payload: { id, versao, canal, resultado, objecoes[], anotacao, novaEtapa, temperatura,
 *            proximaAcao, proximaData (ISO), motivoPerda, dataMatricula (ISO), mensalidadePaga,
 *            curso, ingresso }
 */
function acaoRegistrarInteracao_(u, p) {
  const inicio = Date.now();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw erro_('O sistema está ocupado. Tente de novo em alguns segundos.', 503);
  try {
    const ctx = contexto_();
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    const achado = acharLead_(t, p.id);
    if (!achado || !podeVer_(u, achado.lead, ctx)) throw erro_('Lead não encontrado ou sem acesso.', 404);
    const lead = achado.lead;

    // --- controle de edição simultânea
    const versaoAtual = Number(lead.versao || 0);
    if (Number(p.versao) !== versaoAtual) {
      const nomes = mapaNomes_();
      const quem = nomes[String(lead.atualizadoPor).toLowerCase()] || lead.atualizadoPor || 'outra pessoa';
      const hora = lead.atualizadoEm instanceof Date ? fmtData_(lead.atualizadoEm) : '';
      throw erro_('Este lead foi atualizado por ' + quem + (hora ? ' às ' + hora : '') +
        '. Recarregue para ver a versão atual.', 409);
    }

    // --- validação
    const canal = String(p.canal || '');
    const resultado = String(p.resultado || '');
    const anotacao = clean_(p.anotacao, 2000);
    const etapaAtual = lead.etapa || ETAPA_NOVO;
    const novaEtapa = String(p.novaEtapa || etapaAtual);
    if (lista_('Canais do contato').indexOf(canal) < 0) throw erro_('Escolha o canal do contato.');
    if (lista_('Resultados do contato').indexOf(resultado) < 0) throw erro_('Escolha o resultado do contato.');
    if (ctx.etapas.indexOf(novaEtapa) < 0) throw erro_('Etapa inválida: ' + novaEtapa);
    if (resultado === RESULTADO_CONVERSOU && !anotacao) throw erro_('Escreva uma anotação sobre a conversa.');

    const cursoNovo = p.curso ? String(p.curso) : lead.curso;
    const trocouCurso = !!p.curso && p.curso !== lead.curso;
    if (trocouCurso) {
      if (ctx.cursosAtivos.indexOf(cursoNovo) < 0 && cursoNovo !== CURSO_INDEFINIDO) {
        throw erro_('Curso indisponível: ' + cursoNovo);
      }
      if (!anotacao) throw erro_('Explique na anotação o motivo da troca de curso.');
    }
    const ingressoNovo = p.ingresso !== undefined ? String(p.ingresso || '') : lead.ingresso;
    if (ingressoNovo && cursoNovo !== CURSO_INDEFINIDO) {
      const ok = ctx.cursos.some(function (c) { return c.curso === cursoNovo && c.ingresso === ingressoNovo; });
      if (!ok) throw erro_('O ingresso ' + ingressoNovo + ' não existe para ' + cursoNovo + '.');
    }

    const fechada = etapaFechada_(novaEtapa);
    const proximaAcao = clean_(p.proximaAcao, 200);
    let proximaData = '';
    if (!fechada) {
      if (!proximaAcao || !p.proximaData) throw erro_('Agende a próxima ação (o que fazer e quando).');
      proximaData = parseData_(p.proximaData);
      if (!proximaData) throw erro_('Data/hora da próxima ação inválida.');
    }

    const idxObrig = ctx.etapas.indexOf(ctx.etapaCursoObrigatorio);
    if (novaEtapa !== ETAPA_PERDA && idxObrig >= 0 && ctx.etapas.indexOf(novaEtapa) >= idxObrig &&
        (!cursoNovo || cursoNovo === CURSO_INDEFINIDO)) {
      throw erro_('Defina o curso de interesse antes de passar para "' + novaEtapa + '".');
    }

    // --- perfis: etapas da Secretaria (Aprovado, Documentação entregue, Matriculado) só pelo Acadêmico/Gestor
    const mudouEtapa = novaEtapa !== etapaAtual;
    const idx = function (e) { return ctx.etapas.indexOf(e); };
    if (mudouEtapa && !ehAcademico_(u)) {
      if (ETAPAS_ACADEMICO.indexOf(novaEtapa) >= 0) {
        throw erro_('Só o Acadêmico (Secretaria) pode marcar "' + novaEtapa + '".', 403);
      }
      if (etapaAtual === ETAPA_GANHO && novaEtapa !== ETAPA_DESISTENTE) {
        throw erro_('Aluno matriculado só pode ir para "' + ETAPA_DESISTENTE + '". Outras mudanças ficam com a Secretaria.', 403);
      }
      if (ETAPAS_ACADEMICO.indexOf(etapaAtual) >= 0 && !etapaNegativa_(novaEtapa) && idx(novaEtapa) < idx(etapaAtual)) {
        throw erro_('Voltar um lead de "' + etapaAtual + '" para "' + novaEtapa + '" só pode ser feito pela Secretaria.', 403);
      }
    }
    // Pagamento, documentação e matrícula só depois da aprovação no vestibular
    if (mudouEtapa && idx(ETAPA_APROVADO) >= 0 && !etapaNegativa_(novaEtapa) && idx(novaEtapa) > idx(ETAPA_APROVADO) &&
        alcanceLead_(lead, ctx) < idx(ETAPA_APROVADO)) {
      throw erro_('"' + novaEtapa + '" só depois de "' + ETAPA_APROVADO + '" (a Secretaria marca a aprovação no vestibular).');
    }

    let motivoPerda = lead.motivoPerda;
    if (novaEtapa === ETAPA_PERDA) {
      motivoPerda = String(p.motivoPerda || '');
      if (lista_('Motivo da perda').indexOf(motivoPerda) < 0) throw erro_('Informe o motivo da perda.');
      if (motivoPerda === MOTIVO_REPROVADO && motivoPerda !== lead.motivoPerda && !ehAcademico_(u)) {
        throw erro_('Só o Acadêmico (Secretaria) pode registrar "' + MOTIVO_REPROVADO + '".', 403);
      }
    } else if (etapaAtual === ETAPA_PERDA) {
      if (!anotacao) throw erro_('Para reabrir um lead perdido, escreva uma anotação.');
      motivoPerda = '';
    }

    let dataMatricula = lead.dataMatricula;
    let mensalidadePaga = lead.mensalidadePaga;
    if (novaEtapa === ETAPA_GANHO) {
      dataMatricula = parseData_(p.dataMatricula);
      if (!dataMatricula) throw erro_('Informe a data da matrícula.');
      if (p.mensalidadePaga !== 'Sim') throw erro_('Para "Matriculado", a 1ª mensalidade precisa estar paga.');
      mensalidadePaga = 'Sim';
      if (!ingressoNovo) throw erro_('Informe o ingresso (ex.: Fev/2027) da matrícula.');
    }

    // --- desistência (aluno que já pagou): motivo, data e anotação obrigatórios
    let motivoDesistencia = lead.motivoDesistencia;
    let dataDesistencia = lead.dataDesistencia;
    if (novaEtapa === ETAPA_DESISTENTE) {
      if (etapaAtual !== ETAPA_DESISTENTE && etapasComPagamento_(ctx.etapas).indexOf(etapaAtual) < 0) {
        throw erro_('Só vira "Desistente" quem já chegou a "' + (etapasComPagamento_(ctx.etapas)[0] || ETAPA_GANHO) +
          '" ou depois. Quem desistiu antes de pagar vai para "Perdido".');
      }
      motivoDesistencia = String(p.motivoDesistencia || '');
      if (lista_('Motivo da desistência').indexOf(motivoDesistencia) < 0) throw erro_('Informe o motivo da desistência.');
      dataDesistencia = parseData_(p.dataDesistencia);
      if (!dataDesistencia) throw erro_('Informe a data da desistência.');
      if (!anotacao) throw erro_('Descreva na anotação como foi a desistência.');
    } else if (etapaAtual === ETAPA_DESISTENTE) {
      if (!anotacao) throw erro_('Para tirar um aluno de "Desistente", escreva uma anotação.');
      motivoDesistencia = '';
      dataDesistencia = '';
    }

    // --- matrícula paga via marketplace (a taxa fica com a plataforma): só o Acadêmico marca
    let marketplaceMatricula = String(lead.marketplaceMatricula || '');
    if (p.marketplace !== undefined && String(p.marketplace || '') !== marketplaceMatricula) {
      if (!ehAcademico_(u)) throw erro_('Só o Acadêmico (Secretaria) pode marcar a matrícula via marketplace.', 403);
      const mk = String(p.marketplace || '');
      if (mk && lista_('Canais marketplace').indexOf(mk) < 0) throw erro_('Marketplace inválido: ' + mk);
      marketplaceMatricula = mk;
    }
    const origemMarketplace = lista_('Canais marketplace').map(norm_).indexOf(norm_(lead.origem)) >= 0;

    // --- valor e data do pagamento da matrícula (base do recebimento, da conciliação e da devolução)
    let valorMatricula = lead.valorMatricula;
    if (p.valorMatricula !== undefined && p.valorMatricula !== null && String(p.valorMatricula).trim() !== '') {
      const v = numOuNulo_(String(p.valorMatricula).replace(/^R\$\s*/i, ''));
      if (v === null || v < 0) throw erro_('Valor recebido na matrícula inválido.');
      valorMatricula = Math.round(v * 100) / 100;
    }
    let dataPagamento = lead.dataPagamento;
    if (p.dataPagamento) {
      dataPagamento = parseData_(p.dataPagamento);
      if (!dataPagamento) throw erro_('Data do pagamento da matrícula inválida.');
    }
    const semValor = numOuNulo_(valorMatricula) === null;
    const temDataPag = !!(dataPagamento || dataPagamentoDe_(lead)); // leads antigos: data da matrícula
    if (mudouEtapa && novaEtapa === ETAPA_PAGAMENTO && !marketplaceMatricula && !origemMarketplace &&
        (semValor || !temDataPag)) {
      throw erro_('Informe o valor pago na matrícula e a data do pagamento.');
    }
    if (novaEtapa === ETAPA_DESISTENTE && etapaAtual !== ETAPA_DESISTENTE && !marketplaceMatricula && semValor) {
      throw erro_('Informe o valor recebido na matrícula (R$).');
    }
    // pagamento já conciliado pelo financeiro: valor e data só mudam pelo gestor
    const mudouPagamento = !igual_(numOuNulo_(valorMatricula), numOuNulo_(lead.valorMatricula)) ||
      diaOuVazio_(dataPagamento) !== diaOuVazio_(lead.dataPagamento);
    const rec = (mudouPagamento || (mudouEtapa && novaEtapa === ETAPA_GANHO)) ? recebimentoDoLead_(lead.id) : null;
    if (mudouPagamento && rec && rec.situacao === SIT_EFETIVADO && !ehGestor_(u)) {
      throw erro_('O pagamento desta matrícula já foi conciliado pelo financeiro: só o gestor altera o valor ou a data.', 403);
    }
    // Matriculado: pagamento preenchido e conciliado — ou matrícula via marketplace com a 1ª mensalidade paga
    if (mudouEtapa && novaEtapa === ETAPA_GANHO && !marketplaceMatricula) {
      if (semValor || !temDataPag) throw erro_('Para "Matriculado", informe o valor e a data do pagamento da matrícula.');
      if (!rec || rec.situacao !== SIT_EFETIVADO || !igual_(numOuNulo_(rec.valor), numOuNulo_(valorMatricula))) {
        throw erro_('O pagamento da matrícula ainda não foi conciliado pelo financeiro (Administração › Financeiro › ' +
          'Matrículas recebidas). Se a matrícula foi paga numa plataforma, marque o marketplace.');
      }
    }

    const objecoesValidas = ctx.objecoes.filter(function (o) {
      return o.curso === 'Ambos' || o.curso === cursoNovo;
    }).map(function (o) { return o.objecao; });
    const objecoes = (Array.isArray(p.objecoes) ? p.objecoes : []).map(String);
    objecoes.forEach(function (o) {
      if (objecoesValidas.indexOf(o) < 0) throw erro_('Objeção inválida para este curso: ' + o);
    });

    let temperatura = lead.temperatura;
    if (p.temperatura !== undefined && p.temperatura !== '') {
      if (lista_('Temperaturas').indexOf(String(p.temperatura)) < 0) throw erro_('Temperatura inválida.');
      temperatura = String(p.temperatura);
    }

    // --- cálculo
    const agora = new Date();
    const etapaMaxAnt = lead.etapaMax || (!etapaNegativa_(etapaAtual) ? etapaAtual : ETAPA_NOVO);
    let etapaMax = etapaMaxAnt;
    if (!etapaNegativa_(novaEtapa) && ctx.etapas.indexOf(novaEtapa) > ctx.etapas.indexOf(etapaMaxAnt)) {
      etapaMax = novaEtapa;
    }
    const ti = tabela_(ABA.INT, INT_COLS);
    const anteriores = ti.rows.filter(function (r) { return val_(ti, r, 'lead') === lead.id; });
    const semResposta = anteriores.filter(function (r) {
      return val_(ti, r, 'resultado') === RESULTADO_SEM_RESPOSTA;
    }).length + (resultado === RESULTADO_SEM_RESPOSTA ? 1 : 0);

    let textoAnot = anotacao;
    if (trocouCurso) textoAnot = '[Troca de curso: ' + (lead.curso || '—') + ' → ' + cursoNovo + '] ' + anotacao;

    // --- grava Interacoes
    const idInt = proximoIdInteracao_(ti);
    const novaInt = {
      id: idInt, lead: lead.id, dataHora: agora, atendente: u.email, canal: canal, resultado: resultado,
      etapaAntes: etapaAtual, etapaDepois: novaEtapa, objecoes: objecoes.join('; '), anotacao: textoAnot,
      proximaAcao: fechada ? '' : proximaAcao, proximaData: fechada ? '' : proximaData,
      teste: lead.teste === 'Sim' ? 'Sim' : ''
    };
    escreverLinha_(ti, ti.sh.getLastRow() + 1, novaInt);

    // --- atualiza Leads (só as células que mudam)
    const novo = {
      etapa: novaEtapa, etapaMax: etapaMax,
      dataEtapa: novaEtapa !== etapaAtual ? agora : (lead.dataEtapa || agora),
      primeiroContato: lead.primeiroContato || agora,
      tentativas: anteriores.length + 1,
      proximaAcao: fechada ? '' : proximaAcao, proximaData: fechada ? '' : proximaData,
      temperatura: temperatura, motivoPerda: motivoPerda, dataMatricula: dataMatricula,
      mensalidadePaga: mensalidadePaga, curso: cursoNovo, ingresso: ingressoNovo,
      valorMatricula: valorMatricula, dataDesistencia: dataDesistencia, motivoDesistencia: motivoDesistencia,
      dataPagamento: dataPagamento, marketplaceMatricula: marketplaceMatricula,
      responsavel: lead.responsavel || u.email, // 1º registro num lead livre = assume o lead
      atualizadoEm: agora, atualizadoPor: u.email, versao: versaoAtual + 1
    };
    const mudancas = aplicarMudancas_(t, achado.linha, lead, novo);

    const logs = [{ usuario: u.email, lead: lead.id, acao: 'registrarInteracao', campo: 'Interação',
      antes: '', depois: idInt + ' · ' + canal + ' · ' + resultado }];
    mudancas.forEach(function (m) {
      if (m.chave === 'atualizadoEm' || m.chave === 'atualizadoPor' || m.chave === 'versao') return;
      logs.push({ usuario: u.email, lead: lead.id, acao: m.chave === 'curso' ? 'trocaDeCurso' : 'registrarInteracao',
        campo: m.campo, antes: m.antes, depois: m.depois });
    });
    registrarLog_(logs);
    SpreadsheetApp.flush();

    // financeiro na hora: o recebimento aparece para conciliação assim que o pagamento é informado
    const afetaFin = mudouPagamento || marketplaceMatricula !== String(lead.marketplaceMatricula || '') ||
      (mudouEtapa && (novaEtapa === ETAPA_GANHO || novaEtapa === ETAPA_DESISTENTE || etapaAtual === ETAPA_DESISTENTE));
    if (afetaFin) {
      try { sincronizarFinanceiro_(u); } catch (errFin) { console.error('sincronizarFinanceiro_: ' + (errFin && errFin.stack || errFin)); }
    }

    // resposta montada em memória (sem reler Leads e Interacoes)
    const atualizado = {};
    Object.keys(lead).forEach(function (k) { atualizado[k] = lead[k]; });
    Object.keys(novo).forEach(function (k) { atualizado[k] = novo[k]; });
    const ficha = montarFicha_(atualizado, ctx, ti, [serObj_(novaInt)]);
    ficha.interacaoId = idInt;
    ficha.sugerirPerdido = resultado === RESULTADO_SEM_RESPOSTA && !etapaFechada_(novaEtapa) &&
      semResposta >= ctx.limiteTentativas;
    ficha.ms = Date.now() - inicio;
    return ficha;
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// Contexto (listas, cursos e parâmetros lidos da planilha)
// ============================================================================
function contexto_() {
  const etapas = lista_('Status do funil');
  const cursos = lerCursos_();
  const ativos = [];
  cursos.forEach(function (c) { if (c.ativo && ativos.indexOf(c.curso) < 0) ativos.push(c.curso); });
  return {
    etapas: etapas,
    cursos: cursos,
    cursosAtivos: ativos,
    objecoes: lerObjecoes_(),
    slaHoras: Number(param_('SLA do 1º contato (horas)', 24)),
    limiteTentativas: Number(param_('Limite de tentativas sem resposta', 5)),
    etapaCursoObrigatorio: String(param_('Etapa a partir da qual o curso é obrigatório', 'Interessado'))
  };
}

function cursoDesativado_(curso, ctx) {
  const linhas = ctx.cursos.filter(function (c) { return c.curso === curso; });
  return linhas.length > 0 && linhas.every(function (c) { return !c.ativo; });
}

function lerCursos_() {
  const t = tabela_(ABA.CURSOS, CURSO_COLS);
  return t.rows.filter(function (r) { return val_(t, r, 'curso'); }).map(function (r) {
    const o = linhaParaObj_(t, r, CURSO_COLS, true);
    o.ativo = norm_(o.ativo) === 'sim';
    o.ingresso = ingressoTxt_(o.ingresso);
    return o;
  });
}

/**
 * Valores de uma aba de configuração (Listas, Config), lidos UMA vez por execução.
 * Abas que o CRM grava durante a requisição (Leads, Interacoes, Log) não passam por aqui.
 */
function valoresAba_(nome) {
  const c = valoresAba_._c || (valoresAba_._c = {});
  if (!c[nome]) {
    const sh = ss_().getSheetByName(nome);
    c[nome] = sh ? sh.getDataRange().getValues() : [[]];
  }
  return c[nome];
}

/** Zera os caches da execução (usado pelo setup, que altera Listas/Config/Cursos/Usuarios). */
function limparCaches_() {
  valoresAba_._c = null;
  lista_._c = null;
  param_._c = null;
  lerUsuarios_._c = null;
}

function lerObjecoes_() {
  const v = valoresAba_(ABA.LISTAS);
  const h = (v[0] || []).map(norm_);
  const iO = h.indexOf(norm_('Objeção')), iC = h.indexOf(norm_('Curso da objeção')), iR = h.indexOf(norm_('Resposta sugerida'));
  if (iO < 0) return [];
  return v.slice(1).filter(function (r) { return String(r[iO]).trim(); }).map(function (r) {
    return {
      objecao: String(r[iO]).trim(),
      curso: iC < 0 ? 'Ambos' : (String(r[iC]).trim() || 'Ambos'),
      resposta: iR < 0 ? '' : String(r[iR]).trim()
    };
  });
}

/** Lista = valores abaixo do cabeçalho `nome` na aba Listas (ou, se não houver, na aba Config). */
function lista_(nome) {
  const cache = lista_._c || (lista_._c = {});
  if (cache[nome]) return cache[nome];
  const abas = [ABA.LISTAS, ABA.CONFIG];
  for (let a = 0; a < abas.length; a++) {
    const v = valoresAba_(abas[a]);
    const i = (v[0] || []).map(norm_).indexOf(norm_(nome));
    if (i < 0) continue;
    return (cache[nome] = v.slice(1).map(function (r) { return String(r[i]).trim(); }).filter(String));
  }
  return (cache[nome] = []);
}

/** Valor da tabela "Parâmetro | Valor" da aba Config. */
function param_(nome, padrao) {
  if (!param_._c) {
    const v = valoresAba_(ABA.CONFIG);
    param_._c = { v: v, i: (v[0] || []).map(norm_).indexOf(norm_('Parâmetro')) };
  }
  const v = param_._c.v, i = param_._c.i;
  if (i < 0) return padrao;
  for (let r = 1; r < v.length; r++) {
    if (norm_(v[r][i]) === norm_(nome)) return v[r][i + 1] === '' ? padrao : v[r][i + 1];
  }
  return padrao;
}

function mapaNomes_() {
  const m = {};
  lerUsuarios_().forEach(function (u) { m[u.email] = u.nome || u.email; });
  return m;
}

// ============================================================================
// Leads: leitura, resumo e gravação
// ============================================================================
function linhaParaLead_(t, r) {
  const o = linhaParaObj_(t, r, LEAD_COLS, true);
  o.ingresso = ingressoTxt_(o.ingresso);
  return o;
}

function acharLead_(t, id) {
  if (!id) return null;
  for (let i = 0; i < t.rows.length; i++) {
    if (String(val_(t, t.rows[i], 'id')) === String(id)) {
      const lead = linhaParaLead_(t, t.rows[i]);
      return { lead: lead, linha: i + 2 };
    }
  }
  return null;
}

/** Etapas sem próxima ação (o lead saiu do fluxo de atendimento). */
function etapaFechada_(e) { return e === ETAPA_GANHO || e === ETAPA_PERDA || e === ETAPA_DESISTENTE; }

/** Etapas que não contam como avanço no funil (não viram "etapa máxima atingida"). */
function etapaNegativa_(e) { return e === ETAPA_PERDA || e === ETAPA_DESISTENTE; }

/** Etapas em que o aluno já pagou: de "Pagamento" (ou "Matriculado", se não existir) até "Matriculado". */
function etapasComPagamento_(etapas) {
  const iG = etapas.indexOf(ETAPA_GANHO);
  const iP = etapas.indexOf(ETAPA_PAGAMENTO);
  const ini = iP >= 0 && iP <= iG ? iP : iG;
  return ini < 0 ? [] : etapas.slice(ini, iG + 1);
}

function flags_(lead, ctx, agora) {
  const aberto = !etapaFechada_(lead.etapa);
  const prox = lead.proximaData instanceof Date ? lead.proximaData : null;
  const hoje = Utilities.formatDate(agora, TZ, 'yyyyMMdd');
  const semContato = lead.etapa === ETAPA_NOVO && !Number(lead.tentativas || 0);
  const entrada = lead.dataHora instanceof Date ? lead.dataHora : null;
  const horas = entrada ? (agora - entrada) / 3600000 : 0;
  return {
    semContato: semContato,
    slaEstourado: semContato && horas > ctx.slaHoras,
    horasDesdeEntrada: Math.round(horas),
    atrasado: aberto && !!prox && prox < agora,
    hoje: aberto && !!prox && Utilities.formatDate(prox, TZ, 'yyyyMMdd') === hoje,
    semResponsavel: !lead.responsavel
  };
}

function resumoLead_(lead, ctx, agora, nomes) {
  return {
    id: lead.id, nome: lead.nome, whatsapp: lead.whatsapp, email: lead.email, cidade: lead.cidade,
    curso: lead.curso, ingresso: lead.ingresso, etapa: lead.etapa, etapaMax: lead.etapaMax,
    temperatura: lead.temperatura, responsavel: lead.responsavel,
    responsavelNome: nomes[String(lead.responsavel).toLowerCase()] || lead.responsavel,
    origem: lead.origem, formaIngresso: lead.formaIngresso, utmCampaign: lead.utmCampaign,
    dataHora: ser_(lead.dataHora), proximaAcao: lead.proximaAcao, proximaData: ser_(lead.proximaData),
    tentativas: Number(lead.tentativas || 0), versao: Number(lead.versao || 0),
    teste: lead.teste === 'Sim', flags: flags_(lead, ctx, agora)
  };
}

// Colunas de Leads que só o CRM escreve: podem ser regravadas com o valor lido para juntar blocos.
const LEAD_COLS_DO_CRM = LEAD_NOVAS.concat(['etapa', 'responsavel', 'proximaData', 'motivoPerda']);

/**
 * Grava as células que mudaram, juntando colunas vizinhas num só bloco (menos chamadas à planilha).
 * Entre duas mudanças, só "pula" colunas do próprio CRM (regravando o valor lido); colunas do
 * formulário e colunas de fórmula (Dias, Alerta) nunca são regravadas.
 * Devolve a lista de mudanças para o Log.
 */
function aplicarMudancas_(t, linha, antes, depois) {
  const row = t.rows[linha - 2].slice();
  if (t.col.ingresso >= 0) row[t.col.ingresso] = ingressoTxt_(row[t.col.ingresso]); // nunca regravar como data
  const chavePorCol = {};
  Object.keys(t.col).forEach(function (k) { if (t.col[k] >= 0) chavePorCol[t.col[k]] = k; });
  const mudancas = [], cols = [];
  Object.keys(depois).forEach(function (k) {
    const c = t.col[k];
    if (c === undefined || c < 0) return;
    const a = antes[k], d = depois[k];
    if (igual_(a, d)) return;
    row[c] = d === undefined || d === null ? '' : d;
    cols.push(c);
    mudancas.push({ chave: k, campo: t.headers[c], antes: txt_(a), depois: txt_(d) });
  });
  cols.sort(function (a, b) { return a - b; });
  const podePular = function (c) { return LEAD_COLS_DO_CRM.indexOf(chavePorCol[c]) >= 0; };
  let i = 0;
  while (i < cols.length) {
    const ini = cols[i];
    let fim = ini;
    while (i + 1 < cols.length) {
      let livre = true;
      for (let c = fim + 1; c < cols[i + 1]; c++) if (!podePular(c)) { livre = false; break; }
      if (!livre) break;
      fim = cols[++i];
    }
    const faixa = t.sh.getRange(linha, ini + 1, 1, fim - ini + 1);
    for (let c = ini; c <= fim; c++) {
      if (COLUNAS_TEXTO.indexOf(chavePorCol[c]) >= 0) faixa.offset(0, c - ini, 1, 1).setNumberFormat('@');
    }
    faixa.setValues([row.slice(ini, fim + 1)]);
    i++;
  }
  return mudancas;
}

function proximoIdInteracao_(ti) {
  let max = 0;
  ti.rows.forEach(function (r) {
    const m = /^INT-(\d+)$/.exec(String(val_(ti, r, 'id')));
    if (m) max = Math.max(max, Number(m[1]));
  });
  return 'INT-' + ('0000' + (max + 1)).slice(-Math.max(5, String(max + 1).length));
}

function registrarLog_(entradas) {
  if (!entradas.length) return;
  const t = cabecalho_(ABA.LOG, LOG_COLS); // o Log só cresce: lê apenas o cabeçalho
  const agora = new Date();
  const rows = entradas.map(function (e) {
    return { dataHora: agora, usuario: e.usuario, lead: e.lead, acao: e.acao, campo: e.campo,
      antes: e.antes, depois: e.depois + (e.detalhe ? ' (' + e.detalhe + ')' : '') };
  });
  escreverLinhas_(t, t.sh.getLastRow() + 1, rows);
}

// ============================================================================
// Acesso genérico às abas (colunas pelo NOME do cabeçalho)
// ============================================================================
function ss_() {
  if (ss_._c) return ss_._c;
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Planilha não encontrada: defina a propriedade SPREADSHEET_ID.');
  return (ss_._c = ss);
}

/** Mapa {cabeçalho normalizado: índice 0-based} da linha 1. Cabeçalhos repetidos: vale o 1º. */
function getColumnMap(sheet) {
  const n = sheet.getLastColumn();
  const m = {};
  if (!n) return m;
  sheet.getRange(1, 1, 1, n).getValues()[0].forEach(function (h, i) {
    const k = norm_(h);
    if (!k) return;
    if (m[k] === undefined) m[k] = i;
    else console.warn('Cabeçalho repetido na aba ' + sheet.getName() + ': "' + h + '" (usando a 1ª coluna)');
  });
  return m;
}

function resolverColunas_(mapa, spec) {
  const col = {};
  Object.keys(spec).forEach(function (k) {
    col[k] = -1;
    for (let i = 0; i < spec[k].length; i++) {
      const idx = mapa[norm_(spec[k][i])];
      if (idx !== undefined) { col[k] = idx; break; }
    }
  });
  return col;
}

function tabela_(nome, spec) {
  const sh = ss_().getSheetByName(nome);
  if (!sh) throw erro_('A aba "' + nome + '" não existe. Peça à coordenação para rodar setup().', 500);
  const values = sh.getDataRange().getValues();
  const headers = (values[0] || []).map(String);
  const mapa = {};
  headers.forEach(function (h, i) { const k = norm_(h); if (k && mapa[k] === undefined) mapa[k] = i; });
  return { sh: sh, headers: headers, col: resolverColunas_(mapa, spec), rows: values.slice(1) };
}

/** Como tabela_, mas lê só a linha de cabeçalho (para abas em que apenas se acrescentam linhas). */
function cabecalho_(nome, spec) {
  const sh = ss_().getSheetByName(nome);
  if (!sh) throw erro_('A aba "' + nome + '" não existe. Peça à coordenação para rodar setup().', 500);
  const n = sh.getLastColumn();
  const headers = n ? sh.getRange(1, 1, 1, n).getValues()[0].map(String) : [];
  const mapa = {};
  headers.forEach(function (h, i) { const k = norm_(h); if (k && mapa[k] === undefined) mapa[k] = i; });
  return { sh: sh, headers: headers, col: resolverColunas_(mapa, spec), rows: [] };
}

function val_(t, row, chave) {
  const i = t.col[chave];
  return i === undefined || i < 0 ? '' : row[i];
}

function linhaParaObj_(t, row, spec, manterDatas) {
  const o = {};
  Object.keys(spec).forEach(function (k) {
    const v = val_(t, row, k);
    o[k] = manterDatas ? v : ser_(v);
  });
  return o;
}

/** Escreve uma linha preenchendo só as colunas informadas (não toca em colunas de fórmula). */
function escreverLinha_(t, linha, valores) { escreverLinhas_(t, linha, [valores]); }

function escreverLinhas_(t, linhaInicial, lista) {
  if (!lista.length) return;
  const idxs = [];
  Object.keys(lista[0]).forEach(function (k) {
    const c = t.col[k];
    if (c !== undefined && c >= 0) idxs.push({ k: k, c: c });
  });
  idxs.sort(function (a, b) { return a.c - b.c; });
  // agrupa colunas consecutivas para gravar em blocos
  let i = 0;
  while (i < idxs.length) {
    let j = i;
    while (j + 1 < idxs.length && idxs[j + 1].c === idxs[j].c + 1) j++;
    const bloco = idxs.slice(i, j + 1);
    const matriz = lista.map(function (v) {
      return bloco.map(function (b) { return v[b.k] === undefined || v[b.k] === null ? '' : v[b.k]; });
    });
    const faixa = t.sh.getRange(linhaInicial, bloco[0].c + 1, matriz.length, bloco.length);
    bloco.forEach(function (b, n) { // formato texto antes de gravar, para "Fev/2027" não virar data
      if (COLUNAS_TEXTO.indexOf(b.k) >= 0) faixa.offset(0, n, matriz.length, 1).setNumberFormat('@');
    });
    faixa.setValues(matriz);
    i = j + 1;
  }
}

// ============================================================================
// Utilidades
// ============================================================================
function norm_(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Evita injeção de fórmula e limita o tamanho dos campos. */
function clean_(v, max) {
  let s = String(v == null ? '' : v).trim().slice(0, max || 300);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function ser_(v) { return v instanceof Date ? v.toISOString() : (v == null ? '' : v); }

function serObj_(o) {
  const r = {};
  Object.keys(o).forEach(function (k) { r[k] = ser_(o[k]); });
  return r;
}

function txt_(v) { return v instanceof Date ? fmtData_(v) : String(v == null ? '' : v); }

function igual_(a, b) {
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  return String(a == null ? '' : a) === String(b == null ? '' : b);
}

function parseData_(v) {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? '' : d;
}

// Colunas gravadas como texto puro: a planilha em português converte "Fev/2027" em data.
const COLUNAS_TEXTO = ['ingresso'];
const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/** "Fev/2027" mesmo se a célula tiver virado data (01/02/2027). */
function ingressoTxt_(v) {
  if (!(v instanceof Date)) return v == null ? '' : String(v).trim();
  return MESES_ABREV[Number(Utilities.formatDate(v, TZ, 'M')) - 1] + '/' + Utilities.formatDate(v, TZ, 'yyyy');
}

function fmtData_(d) { return Utilities.formatDate(d, TZ, 'dd/MM/yyyy HH:mm'); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
