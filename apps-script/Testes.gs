/**
 * Dados fictícios de TESTE e testes automáticos da Fase 1.
 * Rodar no editor do Apps Script, nesta ordem: setup() -> seedTeste() -> testesFase1() -> limparTeste().
 * Todo registro criado aqui tem "Teste = Sim" e nome/e-mail claramente fictícios (domínio .invalid).
 */

const ATENDENTES_FICTICIOS = ['atendente1@teste.invalid', 'atendente2@teste.invalid', 'atendente3@teste.invalid'];

function seedTeste() {
  const ctx = contexto_();
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  if (tl.col.teste < 0) throw new Error('Rode setup() antes de seedTeste().');
  if (tl.rows.some(function (r) { return val_(tl, r, 'teste') === 'Sim'; })) {
    throw new Error('Já existem dados de TESTE. Rode limparTeste() antes.');
  }
  // "Desistente" não entra na massa de teste (é testada à parte em testesFase5)
  const etapas = ctx.etapas.filter(function (e) { return e !== ETAPA_DESISTENTE; });
  const iPerda = etapas.indexOf(ETAPA_PERDA), iGanho = etapas.indexOf(ETAPA_GANHO);
  const comPagamento = etapasComPagamento_(etapas);
  if (iPerda < 0 || iGanho < 0 || etapas[0] !== ETAPA_NOVO) {
    throw new Error('A lista "Status do funil" precisa começar em Novo e conter Matriculado e Perdido.');
  }
  const rnd = rng_(20270131);
  const pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
  const sorteia = function (a, b) { return a + Math.floor(rnd() * (b - a + 1)); };

  let atendentes = lerUsuarios_().filter(function (u) { return u.ativo && u.perfil === PERFIL_ATENDENTE; })
    .map(function (u) { return u.email; });
  if (!atendentes.length) atendentes = ATENDENTES_FICTICIOS;

  const canais = lista_('Canais do contato');
  const origens = canaisOrigem_(); // inclui os canais do CRM (marketplaces, Balcão, Evento)
  const formas = lista_('Forma de ingresso');
  const motivos = lista_('Motivo da perda');
  const temps = lista_('Temperaturas');
  const resultadosNeutros = ['Sem resposta', 'Deixou recado', 'Pediu retorno', 'Conversou', 'Sem resposta'];
  const resultadoPorEtapa = {
    'Visita agendada': 'Agendou visita ou entrevista', 'Inscrito no vestibular': 'Inscreveu-se no processo seletivo',
    'Matriculado': 'Matriculou', 'Perdido': 'Desistiu'
  };
  const nomes = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabi', 'Heitor', 'Iara', 'João', 'Kátia', 'Lucas'];
  const sobrenomes = ['Silva', 'Souza', 'Lima', 'Costa', 'Rocha', 'Alves', 'Pires', 'Melo'];
  const cidades = ['Sorocaba', 'Votorantim', 'Itu', 'Salto', 'Piedade'];

  // ---- plano: 30 Direito Fev, 12 Naturologia Fev, 8 Naturologia Abr, 10 "Ainda não sei"
  const plano = [];
  const add = function (n, curso, ingresso) { for (let i = 0; i < n; i++) plano.push({ curso: curso, ingresso: ingresso }); };
  add(30, 'Direito', 'Fev/2027');
  add(12, 'Naturologia Aplicada', 'Fev/2027');
  add(8, 'Naturologia Aplicada', 'Abr/2027');
  add(10, CURSO_INDEFINIDO, '');

  // etapas finais: cursos definidos seguem pesos; "Ainda não sei" fica em Novo/Em contato/Perdido
  const PESOS = { 8: [6, 10, 9, 6, 5, 3, 6, 5], 10: [6, 9, 8, 5, 4, 3, 2, 2, 6, 5] };
  const pesos = PESOS[etapas.length] ? PESOS[etapas.length].slice() : etapas.map(function () { return 0; });
  if (!PESOS[etapas.length]) for (let i = 0; i < 50; i++) pesos[i % etapas.length]++;
  const finaisDefinidos = [];
  pesos.forEach(function (p, i) { for (let k = 0; k < p; k++) finaisDefinidos.push(etapas[i]); });
  embaralhar_(finaisDefinidos, rnd);
  const finaisIndef = [ETAPA_NOVO, ETAPA_NOVO, ETAPA_NOVO, ETAPA_NOVO, etapas[1], etapas[1], etapas[1], etapas[1], ETAPA_PERDA, ETAPA_PERDA];
  let iDef = 0, iInd = 0;
  plano.forEach(function (p) {
    p.final = p.curso === CURSO_INDEFINIDO ? finaisIndef[iInd++] : finaisDefinidos[iDef++];
    if (p.final === ETAPA_NOVO) { p.k = 0; return; }
    if (p.final === ETAPA_PERDA) {
      p.alcance = p.curso === CURSO_INDEFINIDO ? 1 : sorteia(1, iGanho - 1);
      p.k = p.alcance + 1;
    } else {
      p.k = etapas.indexOf(p.final);
    }
  });
  // ajusta para exatamente 180 interações
  let soma = plano.reduce(function (s, p) { return s + p.k; }, 0);
  const comContato = plano.filter(function (p) { return p.k > 0; });
  while (soma < 180) { pick(comContato).k++; soma++; }
  while (soma > 180) { const p = pick(comContato); if (p.k > 1) { p.k--; soma--; } }

  const agora = new Date();
  const dia = 86400000;
  const leads = [], ints = [];
  let nInt = Number(proximoIdInteracao_(tabela_(ABA.INT, INT_COLS)).slice(4)) - 1;
  let novosSemDono = 0;

  plano.forEach(function (p, idx) {
    const n = idx + 1;
    const criado = new Date(agora.getTime() - sorteia(2, 65) * dia - sorteia(0, 23) * 3600000);
    let resp = pick(atendentes);
    if (p.k === 0 && novosSemDono < 5) { resp = ''; novosSemDono++; }
    const lead = {
      dataHora: criado, id: 'TESTE-' + ('000' + n).slice(-4),
      nome: 'TESTE ' + pick(nomes) + ' ' + pick(sobrenomes),
      email: 'teste.lead' + ('00' + n).slice(-3) + '@exemplo.invalid',
      whatsapp: '(15) 90000-' + ('0000' + n).slice(-4),
      cidade: pick(cidades), curso: p.curso, turno: 'Noturno', formaIngresso: pick(formas),
      origem: pick(origens), utmSource: '', utmMedium: '',
      utmCampaign: rnd() < 0.5 ? pick(['teste-campanha-a', 'teste-campanha-b']) : '',
      pagina: 'TESTE', lgpd: 'Sim', etapa: ETAPA_NOVO, responsavel: resp, proximaData: '',
      motivoPerda: '', observacoes: 'Registro fictício de TESTE', ingresso: p.ingresso,
      tambem: p.curso !== CURSO_INDEFINIDO && rnd() < 0.1 ? (p.curso === 'Direito' ? 'Naturologia Aplicada' : 'Direito') : '',
      temperatura: '', etapaMax: ETAPA_NOVO, dataEtapa: criado, primeiroContato: '', tentativas: p.k,
      proximaAcao: '', dataMatricula: '', mensalidadePaga: '', atualizadoEm: criado,
      atualizadoPor: resp || 'landing-page', versao: 1 + p.k, teste: 'Sim'
    };

    // sequência de etapas das interações
    const seq = [];
    if (p.final === ETAPA_PERDA) {
      for (let j = 0; j < p.k - 1; j++) seq.push(etapas[Math.max(1, Math.ceil((j + 1) * p.alcance / (p.k - 1)))]);
      seq.push(ETAPA_PERDA);
    } else if (p.k > 0) {
      const f = etapas.indexOf(p.final);
      for (let j = 0; j < p.k; j++) seq.push(etapas[Math.max(1, Math.ceil((j + 1) * f / p.k))]);
    }
    const objecoesCurso = ctx.objecoes.filter(function (o) { return o.curso === 'Ambos' || o.curso === p.curso; })
      .map(function (o) { return o.objecao; });
    const janela = (agora.getTime() - criado.getTime()) * 0.9;
    let etapa = ETAPA_NOVO, max = 0;
    seq.forEach(function (depois, j) {
      const quando = new Date(criado.getTime() + janela * (j + 1) / (seq.length + 1));
      const mudou = depois !== etapa;
      let resultado = mudou ? (resultadoPorEtapa[depois] || 'Conversou') : pick(resultadosNeutros);
      const fechada = depois === ETAPA_GANHO || depois === ETAPA_PERDA;
      const ultima = j === seq.length - 1;
      let prox = '';
      if (!fechada) {
        if (!ultima) prox = new Date(criado.getTime() + janela * (j + 2) / (seq.length + 1));
        else {
          const s = rnd();
          prox = s < 0.25 ? new Date(agora.getTime() - sorteia(1, 3) * dia)
            : s < 0.5 ? new Date(agora.getTime() + 3600000)
              : new Date(agora.getTime() + sorteia(1, 7) * dia);
        }
      }
      const objs = rnd() < 0.4 ? sortearVarios_(objecoesCurso, sorteia(1, 2), rnd) : [];
      ints.push({
        id: 'INT-' + ('0000' + (++nInt)).slice(-5), lead: lead.id, dataHora: quando, atendente: resp || pick(atendentes),
        canal: pick(canais), resultado: resultado, etapaAntes: etapa, etapaDepois: depois,
        objecoes: objs.join('; '), anotacao: 'Anotação fictícia de TESTE (' + (j + 1) + ')',
        proximaAcao: fechada ? '' : 'Retornar contato (TESTE)', proximaData: prox, teste: 'Sim'
      });
      if (j === 0) lead.primeiroContato = quando;
      if (mudou) lead.dataEtapa = quando;
      if (depois !== ETAPA_PERDA) max = Math.max(max, etapas.indexOf(depois));
      etapa = depois;
      lead.atualizadoEm = quando;
      if (ultima) {
        lead.proximaAcao = fechada ? '' : 'Retornar contato (TESTE)';
        lead.proximaData = prox;
        if (depois === ETAPA_GANHO) { lead.dataMatricula = quando; lead.mensalidadePaga = 'Sim'; }
        if (depois === ETAPA_PERDA) lead.motivoPerda = pick(motivos);
      }
    });
    if (p.k > 0) {
      if (!resp) { lead.responsavel = ints[ints.length - 1].atendente; }
      lead.temperatura = pick(temps);
      lead.atualizadoPor = lead.responsavel;
    }
    lead.etapa = etapa;
    lead.etapaMax = etapas[max];
    if (comPagamento.indexOf(etapa) >= 0) {
      lead.valorMatricula = 500 + 10 * sorteia(0, 20); // valor fictício
      lead.dataPagamento = lead.dataMatricula || lead.dataEtapa;
    }
    leads.push(lead);
  });

  escreverLinhas_(tl, tl.sh.getLastRow() + 1, leads);
  const ti = tabela_(ABA.INT, INT_COLS);
  escreverLinhas_(ti, ti.sh.getLastRow() + 1, ints);
  SpreadsheetApp.flush();
  const msg = 'seedTeste: ' + leads.length + ' leads e ' + ints.length + ' interações de TESTE criados. ' +
    'Atendentes: ' + atendentes.join(', ');
  Logger.log(msg);
  return msg;
}

/** Remove de Leads, Interacoes e Financeiro todas as linhas com Teste = Sim. O Log (auditoria) é mantido. */
function limparTeste() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const specs = {};
    specs[ABA.LEADS] = LEAD_COLS; specs[ABA.INT] = INT_COLS; specs[ABA_FIN] = FIN_COLS;
    const total = [ABA.LEADS, ABA.INT, ABA_FIN].filter(function (aba) { return ss_().getSheetByName(aba); }).map(function (aba) {
      const t = tabela_(aba, specs[aba]);
      if (t.col.teste < 0) return aba + ': 0';
      const linhas = [];
      t.rows.forEach(function (r, i) { if (val_(t, r, 'teste') === 'Sim') linhas.push(i + 2); });
      // apaga de baixo para cima, agrupando linhas consecutivas
      let i = linhas.length - 1;
      while (i >= 0) {
        let j = i;
        while (j - 1 >= 0 && linhas[j - 1] === linhas[j] - 1) j--;
        t.sh.deleteRows(linhas[j], linhas[i] - linhas[j] + 1);
        i = j - 1;
      }
      return aba + ': ' + linhas.length;
    });
    const msg = 'limparTeste: linhas removidas -> ' + total.join(' | ');
    Logger.log(msg);
    return msg;
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// Testes automáticos da Fase 1 (usa só dados de TESTE)
// ============================================================================
function testesFase1() {
  const res = [];
  const ok = function (nome, cond, detalhe) { res.push((cond ? 'OK    ' : 'FALHOU') + ' — ' + nome + (detalhe ? ' (' + detalhe + ')' : '')); };
  const falha = function (fn) { try { fn(); return null; } catch (e) { return e; } };

  setup();
  const tl0 = tabela_(ABA.LEADS, LEAD_COLS);
  if (!tl0.rows.some(function (r) { return val_(tl0, r, 'teste') === 'Sim'; })) seedTeste();
  const ctx = contexto_();

  // setup idempotente
  const colsAntes = tabela_(ABA.LEADS, LEAD_COLS).headers.length;
  setup();
  ok('setup() é idempotente (não duplica colunas)', tabela_(ABA.LEADS, LEAD_COLS).headers.length === colsAntes);

  // massa de teste
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  const leadsT = tl.rows.filter(function (r) { return val_(tl, r, 'teste') === 'Sim'; }).map(function (r) { return linhaParaLead_(tl, r); });
  const ti = tabela_(ABA.INT, INT_COLS);
  const intsT = ti.rows.filter(function (r) { return val_(ti, r, 'teste') === 'Sim'; });
  ok('seed: 60 leads de teste', leadsT.length >= 60, leadsT.length);
  ok('seed: 180 interações de teste', intsT.length >= 180, intsT.length);

  const donos = [];
  leadsT.forEach(function (l) { if (l.responsavel && donos.indexOf(l.responsavel) < 0) donos.push(l.responsavel); });
  const A = { email: donos[0], nome: 'A', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  const B = { email: donos[1], nome: 'B', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  const G = { email: 'gestor@teste.invalid', nome: 'G', perfil: PERFIL_GESTOR, ativo: true, cursoRestrito: '' };

  // visibilidade
  const vistosA = acaoListarLeads_(A, {}).leads;
  const indevido = vistosA.filter(function (l) {
    return !(String(l.responsavel).toLowerCase() === A.email || (!l.responsavel && l.etapa === ETAPA_NOVO));
  });
  ok('atendente só lista os próprios leads + Novos sem responsável', indevido.length === 0, vistosA.length + ' vistos');
  const doB = leadsT.filter(function (l) { return l.responsavel === B.email; })[0];
  ok('atendente NÃO abre lead de outro atendente', !!falha(function () { acaoObterLead_(A, { id: doB.id }); }));
  ok('gestor abre qualquer lead', !falha(function () { acaoObterLead_(G, { id: doB.id }); }));
  const filtrado = acaoListarLeads_(G, { curso: 'Direito' }).leads;
  ok('filtro de curso no servidor', filtrado.length > 0 && filtrado.every(function (l) { return l.curso === 'Direito'; }));

  // validações de registrarInteracao
  const alvo = leadsT.filter(function (l) {
    return l.responsavel === A.email && l.curso === 'Direito' && l.etapa === ctx.etapas[1];
  })[0] || leadsT.filter(function (l) { return l.responsavel === A.email && l.etapa === ctx.etapas[1]; })[0];
  const base = function (extra) {
    const atual = acaoObterLead_(A, { id: alvo.id }).lead;
    const p = { id: alvo.id, versao: atual.versao, canal: 'WhatsApp', resultado: 'Conversou',
      anotacao: 'Teste automático', novaEtapa: atual.etapa, proximaAcao: 'Ligar de novo',
      proximaData: new Date(Date.now() + 86400000).toISOString() };
    Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
    return p;
  };
  let e = falha(function () { acaoRegistrarInteracao_(A, base({ proximaAcao: '', proximaData: '' })); });
  ok('bloqueia contato sem próxima ação agendada', e && /próxima ação/i.test(e.message), e && e.message);
  e = falha(function () { acaoRegistrarInteracao_(A, base({ novaEtapa: ETAPA_PERDA, proximaAcao: '', proximaData: '' })); });
  ok('bloqueia "Perdido" sem motivo', e && /motivo da perda/i.test(e.message), e && e.message);
  e = falha(function () { acaoRegistrarInteracao_(A, base({ anotacao: '' })); });
  ok('bloqueia "Conversou" sem anotação', e && /anotação/i.test(e.message), e && e.message);
  e = falha(function () { acaoRegistrarInteracao_(A, base({ novaEtapa: ETAPA_GANHO, proximaAcao: '', proximaData: '' })); });
  ok('bloqueia "Matriculado" sem data/mensalidade', !!e, e && e.message);
  e = falha(function () { acaoRegistrarInteracao_(A, base({ curso: 'Naturologia Aplicada', anotacao: '' , resultado: 'Pediu retorno' })); });
  ok('troca de curso exige anotação', e && /troca de curso/i.test(e.message), e && e.message);

  // gravação válida
  const antes = acaoObterLead_(A, { id: alvo.id });
  const nInt = tabela_(ABA.INT, INT_COLS).rows.length;
  const nLog = tabela_(ABA.LOG, LOG_COLS).rows.length;
  const payloadValido = base({ temperatura: 'Quente', objecoes: ['Preço da mensalidade'] });
  limparCaches_(); // mede como numa requisição real: listas, Config e usuários lidos do zero
  const t0 = Date.now();
  const r = acaoRegistrarInteracao_(A, payloadValido);
  const ms = Date.now() - t0;
  ok('registrarInteracao grava Interacoes', tabela_(ABA.INT, INT_COLS).rows.length === nInt + 1);
  ok('registrarInteracao grava Log', tabela_(ABA.LOG, LOG_COLS).rows.length > nLog);
  ok('registrarInteracao incrementa Versão', Number(r.lead.versao) === Number(antes.lead.versao) + 1);
  ok('registrarInteracao incrementa Nº de tentativas', Number(r.lead.tentativas) === antes.interacoes.length + 1);
  ok('registrarInteracao em menos de 4 s', ms < 4000, ms + ' ms');
  ok('linha do tempo começa pela interação nova', r.interacoes[0].id === r.interacaoId);

  // edição simultânea
  e = falha(function () {
    const p = base();
    p.versao = antes.lead.versao; // versão velha
    acaoRegistrarInteracao_(A, p);
  });
  ok('versão antiga é recusada com aviso', e && /foi atualizado por/i.test(e.message), e && e.message);

  // curso indefinido não passa para a etapa que exige curso
  const indef = leadsT.filter(function (l) { return l.curso === CURSO_INDEFINIDO && l.etapa !== ETAPA_PERDA; })[0];
  e = falha(function () {
    const l = acaoObterLead_(G, { id: indef.id }).lead;
    acaoRegistrarInteracao_(G, { id: indef.id, versao: l.versao, canal: 'Ligação', resultado: 'Conversou',
      anotacao: 'teste', novaEtapa: ctx.etapaCursoObrigatorio, proximaAcao: 'x',
      proximaData: new Date(Date.now() + 86400000).toISOString() });
  });
  ok('"Ainda não sei" não avança para "' + ctx.etapaCursoObrigatorio + '"', e && /curso de interesse/i.test(e.message), e && e.message);

  // troca de curso válida vai para a linha do tempo
  const troca = acaoRegistrarInteracao_(G, (function () {
    const l = acaoObterLead_(G, { id: indef.id }).lead;
    return { id: indef.id, versao: l.versao, canal: 'Ligação', resultado: 'Conversou', anotacao: 'Decidiu por Direito',
      novaEtapa: ctx.etapaCursoObrigatorio, curso: 'Direito', ingresso: 'Fev/2027', proximaAcao: 'Enviar edital',
      proximaData: new Date(Date.now() + 86400000).toISOString() };
  })());
  ok('troca de curso fica na linha do tempo', /Troca de curso/.test(troca.interacoes[0].anotacao) && troca.lead.curso === 'Direito');

  // roteador / autenticação
  ok('API recusa chamada sem token', rotearCrm_({ action: 'me' }).ok === false);
  ok('API recusa token inválido', rotearCrm_({ action: 'listarLeads', token: 'token-invalido' }).ok === false);
  ok('API recusa ação desconhecida', rotearCrm_({ action: 'apagarTudo', token: 'x' }).ok === false);
  const nLeadsAntes = tabela_(ABA.LEADS, LEAD_COLS).rows.length;
  const respForm = JSON.parse(doPost({ parameter: { nome: 'x', email: 'x@exemplo.invalid', whatsapp: '1' },
    postData: { contents: 'nome=x&email=x%40exemplo.invalid&whatsapp=1', type: 'application/x-www-form-urlencoded' } }).getContent());
  ok('envio de formulário na URL do CRM é recusado e não grava lead',
    respForm.ok === false && tabela_(ABA.LEADS, LEAD_COLS).rows.length === nLeadsAntes);

  // lead gravado pelo script da landing page (projeto separado): colunas do CRM ficam em branco
  const tl2 = tabela_(ABA.LEADS, LEAD_COLS);
  const idLanding = 'G27-TESTE-' + Date.now();
  escreverLinha_(tl2, tl2.sh.getLastRow() + 1, {
    dataHora: new Date(Date.now() - 30 * 3600000), id: idLanding, nome: 'TESTE Landing',
    email: 'teste.landing@exemplo.invalid', whatsapp: '(15) 90000-9999', cidade: 'Sorocaba', curso: 'Direito',
    turno: 'Noturno', formaIngresso: 'Vestibular', origem: 'Instagram', pagina: 'TESTE', lgpd: 'Sim',
    etapa: ETAPA_NOVO, teste: 'Sim' // "Teste" só para limparTeste() remover depois
  });
  const daLanding = acaoListarLeads_(G, {}).leads.filter(function (l) { return l.id === idLanding; })[0];
  ok('lead da landing aparece no CRM (versão 0, SLA estourado)',
    daLanding && daLanding.versao === 0 && daLanding.flags.slaEstourado, daLanding && JSON.stringify(daLanding.flags));
  e = falha(function () {
    const r2 = acaoRegistrarInteracao_(A, { id: idLanding, versao: 0, canal: 'WhatsApp', resultado: 'Conversou',
      anotacao: '1º contato', novaEtapa: ctx.etapas[1], proximaAcao: 'Enviar edital',
      proximaData: new Date(Date.now() + 86400000).toISOString() });
    if (Number(r2.lead.versao) !== 1 || r2.lead.etapaMax !== ctx.etapas[1] || r2.lead.responsavel !== A.email ||
        Number(r2.lead.tentativas) !== 1 || !r2.lead.primeiroContato) {
      throw new Error('campos automáticos incorretos: ' + JSON.stringify(r2.lead));
    }
  });
  ok('1º contato num lead da landing preenche as colunas do CRM e atribui o atendente', !e, e && e.message);

  const falhas = res.filter(function (s) { return s.indexOf('FALHOU') === 0; }).length;
  const msg = res.join('\n') + '\n\n' + (res.length - falhas) + ' de ' + res.length + ' testes OK.';
  Logger.log(msg);
  return msg;
}

// ============================================================================
// Testes automáticos da Fase 2 (assumir, corrigir cadastro, lead manual)
// ============================================================================
function testesFase2() {
  const res = [];
  const ok = function (nome, cond, detalhe) { res.push((cond ? 'OK    ' : 'FALHOU') + ' — ' + nome + (detalhe ? ' (' + detalhe + ')' : '')); };
  const falha = function (fn) { try { fn(); return null; } catch (e) { return e; } };

  setup();
  const tl0 = tabela_(ABA.LEADS, LEAD_COLS);
  if (!tl0.rows.some(function (r) { return val_(tl0, r, 'teste') === 'Sim'; })) seedTeste();
  const ctx = contexto_();
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  const leadsT = tl.rows.filter(function (r) { return val_(tl, r, 'teste') === 'Sim'; }).map(function (r) { return linhaParaLead_(tl, r); });
  const donos = [];
  leadsT.forEach(function (l) { if (l.responsavel && donos.indexOf(l.responsavel) < 0) donos.push(l.responsavel); });
  const A = { email: donos[0], nome: 'A', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  const B = { email: donos[1], nome: 'B', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  const G = { email: 'gestor@teste.invalid', nome: 'G', perfil: PERFIL_GESTOR, ativo: true, cursoRestrito: '' };

  // assumir: só um consegue
  const livre = leadsT.filter(function (l) { return !l.responsavel && l.etapa === ETAPA_NOVO; })[0];
  ok('existe lead Novo sem responsável na massa de teste', !!livre);
  if (livre) {
    const r1 = falha(function () { acaoAssumirLead_(A, { id: livre.id }); });
    const r2 = falha(function () { acaoAssumirLead_(B, { id: livre.id }); });
    ok('1º atendente assume o lead', !r1, r1 && r1.message);
    ok('2º atendente recebe aviso de que o lead já foi assumido', r2 && /já foi assumido/.test(r2.message), r2 && r2.message);
    const f = acaoObterLead_(A, { id: livre.id });
    ok('lead assumido fica com o 1º atendente', f.lead.responsavel === A.email);
    ok('lead assumido some da lista do 2º atendente',
      !acaoListarLeads_(B, {}).leads.some(function (l) { return l.id === livre.id; }));
  }

  // atualizarLead
  const meu = leadsT.filter(function (l) { return l.responsavel === A.email; })[0];
  let f0 = acaoObterLead_(A, { id: meu.id });
  let e = falha(function () { acaoAtualizarLead_(B, { id: meu.id, versao: f0.lead.versao, campos: { cidade: 'Itu' } }); });
  ok('atendente não corrige cadastro de lead de outro', !!e, e && e.message);
  e = falha(function () { acaoAtualizarLead_(A, { id: meu.id, versao: f0.lead.versao, campos: { whatsapp: '123' } }); });
  ok('recusa WhatsApp inválido', e && /WhatsApp/.test(e.message), e && e.message);
  const nLog = tabela_(ABA.LOG, LOG_COLS).rows.length;
  const f1 = acaoAtualizarLead_(A, { id: meu.id, versao: f0.lead.versao, campos: { cidade: 'Itu', observacoes: 'Corrigido no teste' } });
  ok('correção de cadastro grava e incrementa a versão', f1.lead.cidade === 'Itu' && Number(f1.lead.versao) === Number(f0.lead.versao) + 1);
  ok('correção de cadastro vai para o Log', tabela_(ABA.LOG, LOG_COLS).rows.length >= nLog + 2);
  e = falha(function () { acaoAtualizarLead_(A, { id: meu.id, versao: f0.lead.versao, campos: { cidade: 'Salto' } }); });
  ok('correção com versão antiga é recusada', e && /foi atualizado por/.test(e.message), e && e.message);

  // criarLeadManual
  const base = { nome: 'TESTE Manual', whatsapp: '(15) 90000-8888', email: 'teste.manual@exemplo.invalid',
    cidade: 'Sorocaba', curso: 'Direito', ingresso: 'Fev/2027', turno: 'Noturno', formaIngresso: 'Vestibular',
    origem: 'Balcão', lgpd: 'Sim' };
  e = falha(function () { acaoCriarLeadManual_(A, { dados: Object.assign({}, base, { curso: '' }) }); });
  ok('lead manual exige curso', e && /curso/i.test(e.message), e && e.message);
  e = falha(function () { acaoCriarLeadManual_(A, { dados: Object.assign({}, base, { origem: '' }) }); });
  ok('lead manual exige canal de origem', e && /origem/i.test(e.message), e && e.message);
  const c1 = acaoCriarLeadManual_(A, { dados: base });
  const id1 = c1.lead && c1.lead.id;
  ok('lead manual criado com o atendente como responsável', c1.lead && c1.lead.responsavel === A.email &&
    c1.lead.etapa === ETAPA_NOVO && Number(c1.lead.versao) === 1 && c1.lead.ingresso === 'Fev/2027', id1);
  const c2 = acaoCriarLeadManual_(A, { dados: Object.assign({}, base, { whatsapp: '+55 15 90000-8888', email: '' }) });
  ok('mesmo WhatsApp: mostra o lead existente e não grava', c2.duplicados && c2.duplicados.some(function (x) { return x.id === id1; }));
  const c3 = acaoCriarLeadManual_(A, { dados: Object.assign({}, base, { curso: 'Naturologia Aplicada' }), confirmarDuplicado: true });
  ok('duplicado confirmado é gravado e marcado', c3.lead && /Possível duplicado de/.test(c3.lead.observacoes));
  [id1, c3.lead && c3.lead.id].forEach(function (id) {
    const a = id && acharLead_(tabela_(ABA.LEADS, LEAD_COLS), id);
    if (a) escreverLinha_(tabela_(ABA.LEADS, LEAD_COLS), a.linha, { teste: 'Sim' });
  });

  // listas
  const L = acaoListas_(G);
  ok('listas trazem canais do CRM (Quero Bolsa, Balcão...)', L.canaisOrigem.indexOf('Quero Bolsa') >= 0 && L.canaisOrigem.indexOf('Instagram') >= 0);
  ok('cursos trazem turno', L.cursos.every(function (c) { return c.turno; }));

  const falhas = res.filter(function (s) { return s.indexOf('FALHOU') === 0; }).length;
  const msg = res.join('\n') + '\n\n' + (res.length - falhas) + ' de ' + res.length + ' testes OK.';
  Logger.log(msg);
  return msg;
}

/**
 * Fase 3 — confere o dashboard contra contagens feitas direto na planilha (sem usar o código do dashboard).
 */
function testesFase3() {
  const res = [];
  const ok = function (nome, cond, detalhe) { res.push((cond ? 'OK    ' : 'FALHOU') + ' — ' + nome + (detalhe ? ' (' + detalhe + ')' : '')); };

  setup();
  const tl0 = tabela_(ABA.LEADS, LEAD_COLS);
  if (!tl0.rows.some(function (r) { return val_(tl0, r, 'teste') === 'Sim'; })) seedTeste();
  const ctx = contexto_();
  const etapasF = ctx.etapas.filter(function (e) { return e !== ETAPA_PERDA && e !== ETAPA_DESISTENTE; });
  const G = { email: 'gestor@teste.invalid', nome: 'G', perfil: PERFIL_GESTOR, ativo: true, cursoRestrito: '' };

  // ---- contagem manual, linha a linha da aba Leads
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  const manual = tl.rows.filter(function (r) { return val_(tl, r, 'id'); }).map(function (r) {
    const etapa = String(val_(tl, r, 'etapa'));
    let max = String(val_(tl, r, 'etapaMax')) || (etapa !== ETAPA_PERDA && etapa !== ETAPA_DESISTENTE ? etapa : ETAPA_NOVO);
    let i = etapasF.indexOf(max);
    if (etapasF.indexOf(etapa) > i) i = etapasF.indexOf(etapa);
    return { curso: String(val_(tl, r, 'curso')), ingresso: ingressoTxt_(val_(tl, r, 'ingresso')), etapa: etapa,
      resp: String(val_(tl, r, 'responsavel')).toLowerCase(), alc: Math.max(0, i) };
  });
  const funilManual = function (lista) {
    return etapasF.map(function (e, i) { return lista.filter(function (l) { return l.alc >= i; }).length; });
  };

  const d = acaoDashboard_(G, { semCache: true });
  const geral = d.funis.filter(function (f) { return f.rotulo === 'Geral'; })[0];
  const esperado = funilManual(manual);
  ok('funil geral bate com a contagem manual', geral && geral.etapas.every(function (e, i) { return e.n === esperado[i]; }),
    esperado.join('/') + ' × ' + (geral ? geral.etapas.map(function (e) { return e.n; }).join('/') : '-'));
  ok('funil começa com todos os leads (Novo = total)', geral && geral.etapas[0].n === manual.length);
  ok('funil por etapa máxima: perdidos contam nas etapas por onde passaram',
    manual.filter(function (l) { return l.etapa === ETAPA_PERDA && l.alc > 0; }).length === 0 || geral.etapas[1].n >
      manual.filter(function (l) { return etapasF.indexOf(l.etapa) >= 1; }).length);
  ok('com "Todos", há um funil por curso + o geral', d.funis.length >= 2);

  // ---- atendente
  const donos = [];
  manual.forEach(function (l) { if (l.resp && donos.indexOf(l.resp) < 0) donos.push(l.resp); });
  const A = { email: donos[0], nome: 'A', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  const dg = acaoDashboard_(G, { atendente: A.email, semCache: true });
  const espA = funilManual(manual.filter(function (l) { return l.resp === A.email; }));
  ok('funil de um atendente bate com a contagem manual', dg.funis[0].etapas.every(function (e, i) { return e.n === espA[i]; }),
    espA.join('/') + ' × ' + dg.funis[0].etapas.map(function (e) { return e.n; }).join('/'));
  ok('funil do atendente vem ao lado da média da equipe', dg.funis.length === 2 && /Média da equipe/.test(dg.funis[1].rotulo));

  const da = acaoDashboard_(A, { atendente: donos[1] || 'outro@teste.invalid', semCache: true });
  ok('atendente fica travado nele mesmo (servidor ignora outro atendente)', da.filtros.atendente === A.email);
  ok('atendente não recebe a tabela dos colegas', da.tabela === null);
  ok('atendente recebe os totais gerais', da.kpis.geral.leads === manual.length);

  // ---- matriculados × meta por curso e ingresso
  const cartoesOk = d.cartoes.every(function (c) {
    const n = manual.filter(function (l) { return l.etapa === ETAPA_GANHO && l.curso === c.curso && l.ingresso === c.ingresso; }).length;
    return n === c.matriculados;
  });
  ok('matriculados por curso e ingresso batem com a planilha', cartoesOk && d.cartoes.length > 0,
    d.cartoes.map(function (c) { return c.curso + ' ' + c.ingresso + ': ' + c.matriculados; }).join('; '));
  ok('total da faculdade = soma dos cursos', d.totalFaculdade.matriculados ===
    d.cartoes.reduce(function (s, c) { return s + c.matriculados; }, 0));
  ok('[PREENCHER] não vira número (meta/equilíbrio)', d.cartoes.every(function (c) {
    return c.equilibrio === null ? /PREENCHER|^$/.test(c.equilibrioTxt) : typeof c.equilibrio === 'number';
  }));

  // ---- filtro de curso
  const dd = acaoDashboard_(G, { curso: 'Direito', semCache: true });
  ok('filtro de curso: só Direito', dd.kpis.geral.leads === manual.filter(function (l) { return l.curso === 'Direito'; }).length &&
    dd.funis.length === 1 && dd.funis[0].rotulo === 'Direito');

  // ---- consistência das seções
  ok('origem: Próprio + Marketplace = total de leads', d.origem.porTipo[0].leads + d.origem.porTipo[1].leads === d.kpis.geral.leads);
  ok('existem leads de marketplace na massa de teste', d.origem.porTipo[1].leads > 0);
  const somaEvol = d.evolucao.leads.reduce(function (s, c) { return s + c.valores.reduce(function (a, b) { return a + b; }, 0); }, 0);
  ok('evolução diária soma o total de leads', somaEvol === d.kpis.geral.leads, somaEvol + ' × ' + d.kpis.geral.leads);
  ok('objeções: % entre 0 e 100', d.objecoes.geral.every(function (o) { return o.pct > 0 && o.pct <= 1; }) && d.objecoes.geral.length > 0);
  ok('motivos de perda somam os perdidos', d.motivosPerda.reduce(function (s, m) { return s + m.n; }, 0) === d.kpis.geral.perdidos);
  ok('tabela por atendente soma os leads atribuídos', d.tabela.reduce(function (s, l) { return s + l.atribuidos; }, 0) === d.kpis.geral.leads);
  ok('comissão: sem regra aprovada, mostra as duas simulações', d.comissao.aprovada || (d.comissao.itens.length > 0 &&
    d.comissao.itens.every(function (i) { return 'regraA' in i && 'regraB' in i; })));

  // ---- privacidade e desempenho
  const txt = JSON.stringify(d);
  ok('dashboard não leva dados pessoais de leads', !/exemplo\.invalid|90000-|TESTE [A-Z]/.test(txt));
  const t0 = Date.now();
  const c2 = acaoDashboard_(G, {});
  const c3 = acaoDashboard_(G, {});
  ok('2ª chamada vem do cache de 60 s', c3.doCache === true, (Date.now() - t0) + ' ms');
  ok('dashboard calculado em menos de 6 s', d.ms < 6000, d.ms + ' ms');

  const falhas = res.filter(function (s) { return s.indexOf('FALHOU') === 0; }).length;
  const msg = res.join('\n') + '\n\n' + (res.length - falhas) + ' de ' + res.length + ' testes OK.';
  Logger.log(msg);
  return msg;
}

/**
 * Fase 4 — Administração. Usa só dados de TESTE e devolve listas, objeções e parâmetros ao valor
 * original no fim. O usuário e o curso de teste criados aqui são removidos da planilha ao final.
 * O Log (auditoria) guarda tudo o que o teste fez.
 */
function testesFase4() {
  const res = [];
  const ok = function (nome, cond, detalhe) { res.push((cond ? 'OK    ' : 'FALHOU') + ' — ' + nome + (detalhe ? ' (' + detalhe + ')' : '')); };
  const falha = function (fn) { try { fn(); return null; } catch (e) { return e; } };
  const EMAIL_T = 'teste.fase4@exemplo.invalid';
  const CURSO_T = 'TESTE Curso Fase 4';

  setup();
  const tl0 = tabela_(ABA.LEADS, LEAD_COLS);
  if (!tl0.rows.some(function (r) { return val_(tl0, r, 'teste') === 'Sim'; })) seedTeste();
  const leadsT = function () {
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    return t.rows.filter(function (r) { return val_(t, r, 'teste') === 'Sim'; }).map(function (r) { return linhaParaLead_(t, r); });
  };
  const donos = [];
  leadsT().forEach(function (l) { if (l.responsavel && donos.indexOf(l.responsavel) < 0) donos.push(l.responsavel); });
  const A = { email: donos[0], nome: 'A', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  const B = { email: donos[1], nome: 'B', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  const G = { email: 'gestor@teste.invalid', nome: 'G', perfil: PERFIL_GESTOR, ativo: true, cursoRestrito: '' };
  const nLog = function () { return tabela_(ABA.LOG, LOG_COLS).rows.length; };

  // ---- só o gestor
  ['admin.dados', 'admin.salvarUsuario', 'admin.redistribuir', 'admin.salvarLista', 'admin.salvarObjecoes',
    'admin.salvarCurso', 'admin.salvarParametro', 'admin.anonimizar'].forEach(function (a) {
    const e = falha(function () { ACOES[a](A, {}); });
    ok('atendente é barrado em ' + a, e && e.code === 403, e && e.message);
  });
  const dados = acaoAdminDados_(G);
  ok('admin.dados traz usuários, cursos, listas, objeções e parâmetros',
    dados.usuarios.length > 0 && dados.cursos.length > 0 && dados.listas.length === LISTAS_EDITAVEIS.length && dados.parametros.length > 0);

  // ---- usuários
  try {
    let e = falha(function () { acaoAdminSalvarUsuario_(G, { novo: true, email: 'invalido', nome: 'X' }); });
    ok('recusa e-mail inválido', !!e, e && e.message);
    let L0 = nLog();
    acaoAdminSalvarUsuario_(G, { novo: true, email: EMAIL_T, nome: 'Teste Fase 4', perfil: PERFIL_ATENDENTE, ativo: true, meta: 3, cursoRestrito: 'Direito' });
    limparCaches_();
    let u = buscarUsuario_(EMAIL_T);
    ok('cadastra usuário (restrito a um curso)', u && u.ativo && u.cursoRestrito === 'Direito' && u.meta === 3);
    ok('cadastro vai para o Log', nLog() > L0);
    e = falha(function () { acaoAdminSalvarUsuario_(G, { novo: true, email: EMAIL_T, nome: 'Dup' }); });
    ok('não cadastra o mesmo e-mail duas vezes', e && /já está cadastrado/.test(e.message), e && e.message);
    acaoAdminSalvarUsuario_(G, { email: EMAIL_T, nome: 'Teste Fase 4', perfil: PERFIL_ATENDENTE, ativo: false, meta: 3, cursoRestrito: 'Direito' });
    limparCaches_();
    u = buscarUsuario_(EMAIL_T);
    ok('desativa usuário (a linha continua na planilha)', u && !u.ativo);
    const gestores = lerUsuarios_().filter(function (x) { return x.ativo && x.perfil === PERFIL_GESTOR; });
    if (gestores.length) {
      const g = gestores[0];
      e = falha(function () { acaoAdminSalvarUsuario_(g, { email: g.email, nome: g.nome || 'Gestor', perfil: PERFIL_GESTOR, ativo: false }); });
      ok('gestor não desativa a própria conta', !!e, e && e.message);
    }
  } finally {
    apagarLinhasOnde_(ABA.USERS, USER_COLS, 'email', function (v) { return String(v).toLowerCase() === EMAIL_T; });
  }

  // ---- redistribuir
  const deA = leadsT().filter(function (l) { return l.responsavel === A.email && l.etapa !== ETAPA_NOVO; }).slice(0, 3);
  const L1 = nLog();
  const r1 = acaoAdminRedistribuir_(G, { ids: deA.map(function (l) { return l.id; }), para: B.email });
  let agora = leadsT();
  const movidos = deA.filter(function (l) {
    const n = agora.filter(function (x) { return x.id === l.id; })[0];
    return n && n.responsavel === B.email && Number(n.versao) === Number(l.versao || 0) + 1;
  });
  ok('redistribui em lote (responsável e versão)', r1.movidos === deA.length && movidos.length === deA.length, r1.movidos + '/' + deA.length);
  ok('redistribuição vai para o Log (1 linha por lead)', nLog() - L1 === deA.length);
  const r2 = acaoAdminRedistribuir_(G, { ids: [deA[0].id], para: '' });
  ok('lead fora da etapa Novo não volta para a fila', r2.movidos === 0 && r2.ignorados.length === 1);
  const eInat = falha(function () { acaoAdminRedistribuir_(G, { ids: [deA[0].id], para: EMAIL_T }); });
  ok('não passa leads para usuário inexistente/inativo', !!eInat);
  acaoAdminRedistribuir_(G, { ids: deA.map(function (l) { return l.id; }), para: A.email }); // devolve

  // ---- listas
  const motivos0 = lista_('Motivo da perda').slice();
  try {
    acaoAdminSalvarLista_(G, { nome: 'Motivo da perda', valores: motivos0.concat(['TESTE motivo', ' ', 'teste MOTIVO']) });
    limparCaches_();
    const m1 = lista_('Motivo da perda');
    ok('edita lista (ignora vazios e repetidos)', m1.length === motivos0.length + 1 && m1.indexOf('TESTE motivo') >= 0, m1.join(' | '));
    let e = falha(function () { acaoAdminSalvarLista_(G, { nome: 'Status do funil', valores: ['X'] }); });
    ok('etapas do funil não são editáveis pela tela', !!e);
    e = falha(function () { acaoAdminSalvarLista_(G, { nome: 'Canais marketplace', valores: ['Canal Inexistente'] }); });
    ok('marketplace só aceita canais de origem existentes', !!e, e && e.message);
  } finally {
    acaoAdminSalvarLista_(G, { nome: 'Motivo da perda', valores: motivos0 });
    limparCaches_();
  }
  ok('lista restaurada', lista_('Motivo da perda').join('|') === motivos0.join('|'));

  // ---- objeções
  const obj0 = lerObjecoes_().map(function (o) { return { objecao: o.objecao, curso: o.curso, resposta: o.resposta }; });
  try {
    acaoAdminSalvarObjecoes_(G, { itens: obj0.concat([{ objecao: 'TESTE objeção', curso: 'Direito', resposta: 'Resposta de teste' }]) });
    limparCaches_();
    const o1 = lerObjecoes_();
    ok('inclui objeção com resposta sugerida', o1.length === obj0.length + 1 &&
      o1.some(function (o) { return o.objecao === 'TESTE objeção' && o.curso === 'Direito' && o.resposta === 'Resposta de teste'; }));
    const e = falha(function () { acaoAdminSalvarObjecoes_(G, { itens: [{ objecao: 'X', curso: 'Curso que não existe' }] }); });
    ok('recusa objeção com curso inválido', !!e);
  } finally {
    acaoAdminSalvarObjecoes_(G, { itens: obj0 });
    limparCaches_();
  }
  ok('objeções restauradas', JSON.stringify(lerObjecoes_()) === JSON.stringify(obj0));

  // ---- parâmetros
  const sla0 = param_('SLA do 1º contato (horas)', 24);
  try {
    acaoAdminSalvarParametro_(G, { nome: 'SLA do 1º contato (horas)', valor: '36' });
    limparCaches_();
    ok('edita parâmetro (número)', param_('SLA do 1º contato (horas)', 0) === 36);
    let e = falha(function () { acaoAdminSalvarParametro_(G, { nome: 'Etapa de início do processo seletivo', valor: 'Etapa inventada' }); });
    ok('parâmetro de etapa só aceita etapa do funil', !!e);
    e = falha(function () { acaoAdminSalvarParametro_(G, { nome: 'Regra de comissão', valor: 'c' }); });
    ok('regra de comissão só aceita a, b ou [PREENCHER]', !!e);
  } finally {
    acaoAdminSalvarParametro_(G, { nome: 'SLA do 1º contato (horas)', valor: sla0 });
    limparCaches_();
  }
  ok('parâmetro restaurado', String(param_('SLA do 1º contato (horas)', '')) === String(sla0));

  // ---- cursos
  try {
    let e = falha(function () { acaoAdminSalvarCurso_(G, { novo: true, curso: CURSO_T, ingresso: '2/2099', dados: {} }); });
    ok('ingresso precisa ser Mês/Ano', !!e);
    acaoAdminSalvarCurso_(G, { novo: true, curso: CURSO_T, ingresso: 'Fev/2099',
      dados: { ativo: false, vagas: '10', meta: '8', equilibrio: '6', mensalidade: '1.234,50', bolsa: '50', dataLimite: '2099-01-31', edital: '[PREENCHER]' } });
    limparCaches_();
    let c = lerCursos_().filter(function (x) { return x.curso === CURSO_T; })[0];
    ok('cria curso/ingresso (inativo, ingresso como texto)', c && !c.ativo && c.ingresso === 'Fev/2099' && c.meta === 8 && c.mensalidade === 1234.5 && Math.abs(c.bolsa - 0.5) < 1e-9);
    ok('mantém [PREENCHER] no edital', c && c.edital === '[PREENCHER]');
    acaoAdminSalvarCurso_(G, { curso: CURSO_T, ingresso: 'Fev/2099', dados: { ativo: true, meta: '9', mensagemWhats: 'Olá! (teste)' } });
    limparCaches_();
    c = lerCursos_().filter(function (x) { return x.curso === CURSO_T; })[0];
    ok('ativa curso e edita meta e mensagem', c && c.ativo && c.meta === 9 && c.mensagemWhats === 'Olá! (teste)' && c.vagas === 10);
    e = falha(function () { acaoAdminSalvarCurso_(G, { curso: CURSO_T, ingresso: 'Fev/2099', dados: { edital: 'javascript:alert(1)' } }); });
    ok('link do edital precisa ser https', !!e);
  } finally {
    apagarLinhasOnde_(ABA.CURSOS, CURSO_COLS, 'curso', function (v) { return v === CURSO_T; });
    limparCaches_();
  }

  // ---- LGPD
  const alvo = leadsT().filter(function (l) { return l.nome !== ANONIMO; })[0];
  let e = falha(function () { acaoAdminAnonimizar_(G, { id: alvo.id, motivo: 'teste', confirmacao: 'sim' }); });
  ok('anonimização exige digitar ANONIMIZAR', !!e);
  const rA = acaoAdminAnonimizar_(G, { id: alvo.id, motivo: 'teste automático', confirmacao: 'ANONIMIZAR' });
  const depois = acharLead_(tabela_(ABA.LEADS, LEAD_COLS), alvo.id).lead;
  ok('anonimiza nome, e-mail, WhatsApp e cidade', depois.nome === ANONIMO && !depois.email && !depois.whatsapp && !depois.cidade);
  ok('lead continua na planilha com etapa e curso', depois.etapa === alvo.etapa && depois.curso === alvo.curso);
  const ti = tabela_(ABA.INT, INT_COLS);
  const anot = ti.rows.filter(function (r) { return String(val_(ti, r, 'lead')) === String(alvo.id) && val_(ti, r, 'anotacao'); });
  ok('anotações das interações anonimizadas', anot.every(function (r) { return /anonimizada/.test(val_(ti, r, 'anotacao')); }), rA.interacoes + ' anotações');
  const tlog = tabela_(ABA.LOG, LOG_COLS);
  const vaza = tlog.rows.some(function (r) {
    return String(val_(tlog, r, 'lead')) === String(alvo.id) &&
      [val_(tlog, r, 'antes'), val_(tlog, r, 'depois')].some(function (v) {
        return (alvo.nome && String(v).indexOf(alvo.nome) >= 0) || (alvo.whatsapp && String(v).indexOf(String(alvo.whatsapp)) >= 0);
      });
  });
  ok('Log do lead não guarda mais nome/WhatsApp', !vaza);
  e = falha(function () { acaoAdminAnonimizar_(G, { id: alvo.id, motivo: 'de novo', confirmacao: 'ANONIMIZAR' }); });
  ok('não anonimiza duas vezes', !!e);

  const falhas = res.filter(function (s) { return s.indexOf('FALHOU') === 0; }).length;
  const msg = res.join('\n') + '\n\n' + (res.length - falhas) + ' de ' + res.length + ' testes OK.';
  Logger.log(msg);
  return msg;
}

/**
 * Fase 5 — Desistente, valor da matrícula, comissões e devoluções. Usa só dados de TESTE.
 * As regras de devolução voltam ao que eram no fim; os lançamentos de teste saem com limparTeste().
 */
function testesFase5() {
  const res = [];
  const ok = function (nome, cond, detalhe) { res.push((cond ? 'OK    ' : 'FALHOU') + ' — ' + nome + (detalhe ? ' (' + detalhe + ')' : '')); };
  const falha = function (fn) { try { fn(); return null; } catch (e) { return e; } };
  const amanha = new Date(Date.now() + 86400000).toISOString();
  const diaMais = function (n) { return Utilities.formatDate(new Date(Date.now() + n * 86400000), TZ, 'yyyy-MM-dd'); };

  setup();
  const tl0 = tabela_(ABA.LEADS, LEAD_COLS);
  if (!tl0.rows.some(function (r) { return val_(tl0, r, 'teste') === 'Sim'; })) seedTeste();
  limparCaches_();
  const ctx = contexto_();
  const G = { email: 'gestor@teste.invalid', nome: 'G', perfil: PERFIL_GESTOR, ativo: true, cursoRestrito: '' };
  const leadsT = function () {
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    return t.rows.filter(function (r) { return val_(t, r, 'teste') === 'Sim'; }).map(function (r) { return linhaParaLead_(t, r); });
  };
  const lead = function (id) { return acharLead_(tabela_(ABA.LEADS, LEAD_COLS), id).lead; };
  const registrar = function (id, extra) {
    const l = acaoObterLead_(G, { id: id }).lead;
    const p = { id: id, versao: l.versao, canal: 'WhatsApp', resultado: 'Conversou', anotacao: 'Teste automático fase 5',
      novaEtapa: l.etapa, proximaAcao: 'Retornar (TESTE)', proximaData: amanha };
    Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
    return acaoRegistrarInteracao_(G, p);
  };
  const desistir = function (id, extra) {
    const p = { novaEtapa: ETAPA_DESISTENTE, motivoDesistencia: lista_('Motivo da desistência')[0],
      dataDesistencia: new Date().toISOString(), proximaAcao: '', proximaData: '' };
    Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
    return registrar(id, p);
  };

  // ---- estrutura
  const iG = ctx.etapas.indexOf(ETAPA_GANHO), iD = ctx.etapas.indexOf(ETAPA_DESISTENTE), iP = ctx.etapas.indexOf(ETAPA_PERDA);
  ok('etapa "Desistente" logo depois de "Matriculado" e antes de "Perdido"', iD === iG + 1 && iP > iD, ctx.etapas.join(' > '));
  ok('lista "Motivo da desistência" existe', lista_('Motivo da desistência').length > 0);
  ok('abas Financeiro e Regras de devolução existem', !!ss_().getSheetByName(ABA_FIN) && !!ss_().getSheetByName(ABA_REGRAS_DEV));
  const A = { email: leadsT().filter(function (l) { return l.responsavel; })[0].responsavel, nome: 'A', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
  ['admin.financeiro', 'admin.salvarLancamento', 'admin.salvarRegrasDevolucao', 'admin.conciliarRecebimentos'].forEach(function (a) {
    const e = falha(function () { ACOES[a](A, {}); });
    ok('atendente é barrado em ' + a, e && e.code === 403, e && e.message);
  });

  // ---- regra fixa: matrícula online, desistência em até 7 dias úteis após o pagamento = 100%
  // (cálculo puro, com datas fixas: pagamento na segunda 01/02/2027 → prazo até quarta 10/02/2027)
  const dSP = function (dia) { return new Date(dia + 'T12:00:00-03:00'); };
  const edital = [{ curso: TODOS, ingresso: TODOS, ate: dSP('2027-12-31'), pct: 0.5 }];
  const lf = function (extra) {
    const l = { curso: 'Direito', ingresso: 'Fev/2027', origem: 'Instagram', valorMatricula: 1000,
      dataMatricula: dSP('2027-02-01'), dataDesistencia: dSP('2027-02-10') };
    Object.keys(extra || {}).forEach(function (k) { l[k] = extra[k]; });
    return calcDevolucao_(l, edital);
  };
  ok('dias úteis pulam o fim de semana (sexta + 1 = segunda)', somarDiasUteis_('2027-02-05', 1) === '2027-02-08');
  ok('pagamento 01/02 + 7 dias úteis = 10/02', somarDiasUteis_('2027-02-01', DEV_FIXA_DIAS_UTEIS) === '2027-02-10');
  let fx = lf();
  ok('online, desistência no 7º dia útil: devolve 100%', fx.valor === 1000 && /regra fixa/.test(fx.base), fx.valor + ' · ' + fx.base);
  fx = lf({ dataDesistencia: dSP('2027-02-11') });
  ok('online, desistência no 8º dia útil: vale o edital (50%)', fx.valor === 500 && !/regra fixa/.test(fx.base), fx.valor + ' · ' + fx.base);
  fx = lf({ origem: 'Balcão', dataDesistencia: dSP('2027-02-02') });
  ok('balcão não tem a regra fixa: vale o edital (50%)', fx.valor === 500, fx.valor + ' · ' + fx.base);
  fx = lf({ origem: 'Quero Bolsa' });
  ok('marketplace conta como online (100%)', fx.valor === 1000, fx.valor);
  fx = lf({ dataMatricula: '' });
  ok('online sem data do pagamento: valor fica [PREENCHER]', fx.valor === null && /PREENCHER/.test(fx.base), fx.base);

  // ---- regras de devolução (guarda as atuais para devolver no fim)
  const regras0 = lerRegrasDevolucao_().filter(function (r) { return r.ate && r.pct !== null; }).map(function (r) {
    return { curso: r.curso, ingresso: r.ingresso, ate: Utilities.formatDate(r.ate, TZ, 'yyyy-MM-dd'), pct: Math.round(r.pct * 1000) / 10, obs: r.obs };
  });
  try {
    let e = falha(function () { acaoAdminSalvarRegrasDevolucao_(G, { regras: [{ curso: TODOS, ingresso: TODOS, ate: diaMais(5), pct: 150 }] }); });
    ok('regra de devolução recusa % acima de 100', !!e, e && e.message);
    e = falha(function () { acaoAdminSalvarRegrasDevolucao_(G, { regras: [{ curso: TODOS, ingresso: TODOS, ate: '31/12/2099', pct: 10 }] }); });
    ok('regra de devolução exige data válida', !!e, e && e.message);
    acaoAdminSalvarRegrasDevolucao_(G, { regras: [
      { curso: TODOS, ingresso: TODOS, ate: diaMais(10), pct: 80, obs: 'TESTE' },
      { curso: TODOS, ingresso: TODOS, ate: diaMais(30), pct: 50, obs: 'TESTE' }] });
    const rr = lerRegrasDevolucao_();
    ok('grava as regras de devolução (data e %)', rr.length === 2 && Math.abs(rr[0].pct - 0.8) < 1e-9 && rr[0].ate instanceof Date);

    // ---- desistência: validações
    const pagos = leadsT().filter(function (l) { return etapasComPagamento_(ctx.etapas).indexOf(l.etapa) >= 0; });
    const cedo = leadsT().filter(function (l) { return l.etapa === ctx.etapas[1] && l.curso !== CURSO_INDEFINIDO; })[0];
    e = falha(function () { desistir(cedo.id, { valorMatricula: 100 }); });
    ok('quem não pagou não vira Desistente (vai para Perdido)', e && /Só vira "Desistente"/.test(e.message), e && e.message);
    const alvo = pagos.filter(function (l) { return l.etapa === ETAPA_GANHO; })[0] || pagos[0];
    e = falha(function () { desistir(alvo.id, { motivoDesistencia: '' }); });
    ok('Desistente exige motivo', e && /motivo da desistência/i.test(e.message), e && e.message);
    e = falha(function () { desistir(alvo.id, { dataDesistencia: '' }); });
    ok('Desistente exige data da desistência', e && /data da desistência/i.test(e.message), e && e.message);
    e = falha(function () { desistir(alvo.id, { anotacao: '' }); });
    ok('Desistente exige anotação', e && /anotação/i.test(e.message), e && e.message);

    // ---- desistência válida (origem Balcão: a regra fixa dos 7 dias úteis não se aplica e vale o edital)
    const balcao = function (id) {
      const t = tabela_(ABA.LEADS, LEAD_COLS);
      escreverLinha_(t, acharLead_(t, id).linha, { origem: DEV_FIXA_CANAL_PRESENCIAL });
    };
    balcao(alvo.id);
    const antes = lead(alvo.id);
    const r = desistir(alvo.id, { valorMatricula: '1.000,00' });
    const dep = lead(alvo.id);
    ok('lead vira Desistente com motivo, data e valor', dep.etapa === ETAPA_DESISTENTE && dep.motivoDesistencia &&
      dep.dataDesistencia instanceof Date && Number(dep.valorMatricula) === 1000, dep.etapa + ' · ' + dep.valorMatricula);
    ok('Desistente não vira "etapa máxima atingida"', dep.etapaMax === antes.etapaMax, antes.etapaMax + ' → ' + dep.etapaMax);
    ok('Desistente não tem próxima ação nem fica atrasado', !dep.proximaData && !r.lead.flags.atrasado);
    ok('mudança vai para a linha do tempo', r.interacoes[0].etapaDepois === ETAPA_DESISTENTE);

    // ---- Matriculado exige valor recebido
    const semValor = leadsT().filter(function (l) {
      return l.id !== alvo.id && l.etapa !== ETAPA_GANHO && etapasComPagamento_(ctx.etapas).indexOf(l.etapa) >= 0;
    })[0];
    if (semValor) {
      e = falha(function () {
        registrar(semValor.id, { novaEtapa: ETAPA_GANHO, valorMatricula: 'abc', dataMatricula: new Date().toISOString(), mensalidadePaga: 'Sim',
          ingresso: semValor.ingresso, proximaAcao: '', proximaData: '' });
      });
      ok('valor recebido inválido é recusado', e && /valor recebido/i.test(e.message), e && e.message);
    }

    // ---- financeiro: geração automática
    const f1 = acaoAdminFinanceiro_(G);
    const devAlvo = f1.lancamentos.filter(function (x) { return x.lead === alvo.id && x.tipo === TIPO_DEVOLUCAO; });
    ok('gera a devolução do desistente (80% de R$ 1.000 = R$ 800)', devAlvo.length === 1 && devAlvo[0].valor === 800 &&
      devAlvo[0].situacao === SIT_PENDENTE, devAlvo.length ? devAlvo[0].valor + ' · ' + devAlvo[0].base : 'nenhuma');
    const matT = leadsT().filter(function (l) { return l.etapa === ETAPA_GANHO || (l.etapa === ETAPA_DESISTENTE && l.dataMatricula instanceof Date); });
    const comT = f1.lancamentos.filter(function (x) { return x.teste && x.tipo === TIPO_COMISSAO; });
    ok('gera uma comissão por matrícula', comT.length === matT.length, comT.length + ' × ' + matT.length);
    const reg = regraComissao_();
    ok('sem regra de comissão aprovada, o valor fica vazio ([PREENCHER])', reg.regra ? true :
      comT.every(function (x) { return x.valor === null && /PREENCHER/.test(x.base); }));
    const f2 = acaoAdminFinanceiro_(G);
    ok('atualizar de novo não duplica lançamentos', f2.sincronizacao.gerados === 0 && f2.lancamentos.length === f1.lancamentos.length);

    // ---- efetivar pagamentos
    e = falha(function () { acaoAdminSalvarLancamento_(G, { id: devAlvo[0].id, valor: 800, situacao: SIT_EFETIVADO }); });
    ok('efetivado exige data do pagamento', e && /data do pagamento/i.test(e.message), e && e.message);
    e = falha(function () { acaoAdminSalvarLancamento_(G, { id: devAlvo[0].id, valor: 800, situacao: SIT_CANCELADO, obs: '' }); });
    ok('cancelar exige observação', e && /motivo/i.test(e.message), e && e.message);
    const nLog = tabela_(ABA.LOG, LOG_COLS).rows.length;
    const f3 = acaoAdminSalvarLancamento_(G, { id: devAlvo[0].id, valor: 800, previsto: diaMais(0), dataPagamento: diaMais(0), situacao: SIT_EFETIVADO, obs: 'TESTE' });
    const d3 = f3.lancamentos.filter(function (x) { return x.id === devAlvo[0].id; })[0];
    ok('marca devolução como efetivada com data', d3.situacao === SIT_EFETIVADO && d3.dataPagamento === diaMais(0));
    ok('alteração do lançamento vai para o Log', tabela_(ABA.LOG, LOG_COLS).rows.length > nLog);

    const com = comT[0];
    const f4 = acaoAdminSalvarLancamento_(G, { id: com.id, valor: '123,45', dataPagamento: diaMais(0), situacao: SIT_EFETIVADO, obs: '' });
    const c4 = f4.lancamentos.filter(function (x) { return x.id === com.id; })[0];
    ok('valor digitado pelo gestor fica marcado como manual', c4.valor === 123.45 && c4.manual);
    const at = f4.comissoes.filter(function (a) { return a.email === com.atendente; })[0];
    ok('resumo por atendente: saldo = a receber − pago', at && at.pago >= 123.45 && Math.abs(at.saldo - (at.aReceber - at.pago)) < 0.005,
      at && (at.aReceber + ' − ' + at.pago + ' = ' + at.saldo));
    acaoAdminFinanceiro_(G);
    const c5 = montarFinanceiro_().lancamentos.filter(function (x) { return x.id === com.id; })[0];
    ok('sincronização não sobrescreve valor manual', c5.valor === 123.45);

    // ---- matrículas recebidas: geração e conciliação bancária
    const recT = montarFinanceiro_().lancamentos.filter(function (x) { return x.teste && x.tipo === TIPO_RECEBIMENTO && x.situacao !== SIT_CANCELADO; });
    const comValor = leadsT().filter(function (l) { return numOuNulo_(l.valorMatricula) !== null && !marketplaceDe_(l); });
    ok('gera um recebimento por lead com valor recebido na matrícula (exceto via marketplace)', recT.length === comValor.length, recT.length + ' × ' + comValor.length);
    const recAlvo = recT.filter(function (x) { return x.lead === alvo.id; })[0];
    ok('recebimento do desistente = R$ 1.000, a confirmar', recAlvo && recAlvo.valor === 1000 && recAlvo.situacao === SIT_PENDENTE,
      recAlvo && recAlvo.valor + ' · ' + recAlvo.situacao);
    e = falha(function () { acaoAdminConciliarRecebimentos_(G, { itens: [{ id: recAlvo.id, confirmado: true, data: '' }] }); });
    ok('confirmar no banco exige a data do crédito', e && /data do crédito/i.test(e.message), e && e.message);
    e = falha(function () { acaoAdminConciliarRecebimentos_(G, { itens: [{ id: com.id, confirmado: true, data: diaMais(0) }] }); });
    ok('conciliação só aceita recebimentos', e && /não é um recebimento/i.test(e.message), e && e.message);
    e = falha(function () { acaoAdminConciliarRecebimentos_(A, { itens: [{ id: recAlvo.id, confirmado: true, data: diaMais(0) }] }); });
    ok('atendente não concilia recebimentos', e && e.code === 403, e && e.message);
    const nLogC = tabela_(ABA.LOG, LOG_COLS).rows.length;
    const fc1 = acaoAdminConciliarRecebimentos_(G, { itens: [{ id: recAlvo.id, confirmado: true, data: diaMais(0) }] });
    const rc1 = fc1.lancamentos.filter(function (x) { return x.id === recAlvo.id; })[0];
    ok('caixa marcada = Efetivado com a data do crédito', rc1.situacao === SIT_EFETIVADO && rc1.dataPagamento === diaMais(0));
    ok('conciliação vai para o Log', tabela_(ABA.LOG, LOG_COLS).rows.length > nLogC);
    const fc2 = acaoAdminConciliarRecebimentos_(G, { itens: [{ id: recAlvo.id, confirmado: false }] });
    const rc2 = fc2.lancamentos.filter(function (x) { return x.id === recAlvo.id; })[0];
    ok('desmarcar volta para Pendente sem data', rc2.situacao === SIT_PENDENTE && !rc2.dataPagamento);
    acaoAdminConciliarRecebimentos_(G, { itens: [{ id: recAlvo.id, confirmado: true, data: diaMais(0) }] });

    // ---- saiu de Desistente: devolução pendente é cancelada
    const outro = leadsT().filter(function (l) {
      const rc = recebimentoDoLead_(l.id); // fora os já conciliados (ex.: pelos testes da fase 6)
      return l.id !== alvo.id && l.etapa === ETAPA_GANHO && !marketplaceDe_(l) && !(rc && rc.situacao === SIT_EFETIVADO);
    })[0];
    if (outro) {
      balcao(outro.id);
      desistir(outro.id, { valorMatricula: 600 });
      const f5 = acaoAdminFinanceiro_(G);
      const dv = f5.lancamentos.filter(function (x) { return x.lead === outro.id && x.tipo === TIPO_DEVOLUCAO; })[0];
      ok('segunda devolução calculada (80% de R$ 600 = R$ 480)', dv && dv.valor === 480, dv && dv.valor);
      const rcO = f5.lancamentos.filter(function (x) { return x.lead === outro.id && x.tipo === TIPO_RECEBIMENTO && x.situacao === SIT_PENDENTE; })[0];
      ok('recebimento pendente acompanha o valor da ficha (R$ 600)', rcO && rcO.valor === 600, rcO && rcO.valor);
      e = falha(function () { registrar(outro.id, { novaEtapa: ETAPA_GANHO, anotacao: '', resultado: 'Pediu retorno', proximaAcao: '', proximaData: '',
        dataMatricula: new Date().toISOString(), mensalidadePaga: 'Sim', ingresso: outro.ingresso }); });
      ok('sair de Desistente exige anotação', e && /anotação/i.test(e.message), e && e.message);
      // Fase 6: voltar a "Matriculado" exige o pagamento conciliado
      e = falha(function () { registrar(outro.id, { novaEtapa: ETAPA_GANHO, proximaAcao: '', proximaData: '', dataMatricula: new Date().toISOString(),
        mensalidadePaga: 'Sim', ingresso: outro.ingresso }); });
      ok('Matriculado exige o pagamento conciliado', e && /conciliado/i.test(e.message), e && e.message);
      if (rcO) acaoAdminConciliarRecebimentos_(G, { itens: [{ id: rcO.id, confirmado: true, data: diaMais(0) }] });
      registrar(outro.id, { novaEtapa: ETAPA_GANHO, proximaAcao: '', proximaData: '', dataMatricula: new Date().toISOString(),
        mensalidadePaga: 'Sim', ingresso: outro.ingresso });
      const volta = lead(outro.id);
      ok('voltou a Matriculado limpa motivo e data da desistência', volta.etapa === ETAPA_GANHO && !volta.motivoDesistencia && !volta.dataDesistencia);
      const f6 = acaoAdminFinanceiro_(G);
      const dv6 = f6.lancamentos.filter(function (x) { return x.id === dv.id; })[0];
      ok('devolução pendente é cancelada automaticamente', dv6.situacao === SIT_CANCELADO, dv6.obs);
    }

    // ---- dashboard
    const dsh = acaoDashboard_(G, { semCache: true });
    const fin = dsh.financeiro;
    const somaValores = leadsT().reduce(function (s, l) { const v = numOuNulo_(l.valorMatricula); return s + (v === null ? 0 : v); }, 0);
    ok('dashboard traz valores recebidos por curso e total', fin && fin.itens.length > 0 && Math.abs(fin.total.recebido -
      fin.itens.reduce(function (s, c) { return s + c.recebido; }, 0)) < 0.01);
    ok('total recebido inclui os valores de teste', fin.total.recebido >= somaValores - 0.01, fin.total.recebido + ' ≥ ' + somaValores);
    ok('dashboard: devolução efetivada conta em "devolvido"', fin.total.devolvido >= 800, fin.total.devolvido);
    ok('dashboard: líquido = recebido − devolvido − a devolver',
      Math.abs(fin.total.liquido - (fin.total.recebido - fin.total.devolvido - fin.total.aDevolver)) < 0.01);
    ok('funil não tem a etapa Desistente', dsh.etapas.indexOf(ETAPA_DESISTENTE) < 0);
    ok('KPI de desistentes', dsh.kpis.geral.desistentes >= 1, dsh.kpis.geral.desistentes);
    ok('atendente não recebe o financeiro', acaoDashboard_(A, { semCache: true }).financeiro === null);
    ok('dashboard financeiro sem dados pessoais', !/exemplo\.invalid|90000-|TESTE [A-Z]/.test(JSON.stringify(fin)));
  } finally {
    acaoAdminSalvarRegrasDevolucao_(G, { regras: regras0 });
    limparCaches_();
  }
  ok('regras de devolução restauradas', lerRegrasDevolucao_().filter(function (r) { return r.ate && r.pct !== null; }).length === regras0.length);

  const falhas = res.filter(function (s) { return s.indexOf('FALHOU') === 0; }).length;
  const msg = res.join('\n') + '\n\n' + (res.length - falhas) + ' de ' + res.length + ' testes OK.';
  Logger.log(msg);
  return msg;
}

/**
 * Fase 6 — perfil Acadêmico (Secretaria), hierarquia de perfis, matrícula só com pagamento conciliado
 * e matrícula via marketplace. Usa só dados de TESTE (rodar seedTeste antes; limparTeste depois).
 */
function testesFase6() {
  const res = [];
  const ok = function (nome, cond, detalhe) { res.push((cond ? 'OK    ' : 'FALHOU') + ' — ' + nome + (detalhe ? ' (' + detalhe + ')' : '')); };
  const falha = function (fn) { try { fn(); return null; } catch (e) { return e; } };
  const amanha = new Date(Date.now() + 86400000).toISOString();
  const hoje = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');

  setup();
  const tl0 = tabela_(ABA.LEADS, LEAD_COLS);
  if (!tl0.rows.some(function (r) { return val_(tl0, r, 'teste') === 'Sim'; })) seedTeste();
  limparCaches_();
  const ctx = contexto_();
  const leadsT = function () {
    const t = tabela_(ABA.LEADS, LEAD_COLS);
    return t.rows.filter(function (r) { return val_(t, r, 'teste') === 'Sim'; }).map(function (r) { return linhaParaLead_(t, r); });
  };
  const lead = function (id) { return acharLead_(tabela_(ABA.LEADS, LEAD_COLS), id).lead; };
  const G = { email: 'gestor@teste.invalid', nome: 'G', perfil: PERFIL_GESTOR, ativo: true, cursoRestrito: '' };
  const AC = { email: 'academico@teste.invalid', nome: 'AC', perfil: PERFIL_ACADEMICO, ativo: true, cursoRestrito: '' };
  const etapaSel = etapaProcessoSeletivo_(ctx);
  const fechadas = function (e) { return etapaFechada_(e); };
  const reg = function (u, id, extra) {
    const l = lead(id);
    const p = { id: id, versao: Number(l.versao || 0), canal: 'WhatsApp', resultado: 'Conversou', anotacao: 'Teste automático fase 6',
      novaEtapa: l.etapa, proximaAcao: 'Retornar (TESTE)', proximaData: amanha };
    Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
    if (fechadas(p.novaEtapa)) { p.proximaAcao = ''; p.proximaData = ''; }
    return acaoRegistrarInteracao_(u, p);
  };
  const matricular = function (u, id, extra) {
    const p = { novaEtapa: ETAPA_GANHO, dataMatricula: new Date().toISOString(), mensalidadePaga: 'Sim', ingresso: lead(id).ingresso };
    Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
    return reg(u, id, p);
  };

  // ---- hierarquia e estrutura
  ok('hierarquia: Gestor ⊃ Acadêmico ⊃ Atendente', ehGestor_(G) && ehAcademico_(G) && ehAcademico_(AC) && !ehGestor_(AC) &&
    !ehAcademico_({ perfil: PERFIL_ATENDENTE }));
  ok('perfil "academico" (sem acento) é lido como Acadêmico', perfilValido_('academico') === PERFIL_ACADEMICO);
  ok('etapa renomeada para "' + ETAPA_DOCS + '"', ctx.etapas.indexOf(ETAPA_DOCS) >= 0 && ctx.etapas.indexOf(ETAPA_DOCS_ANTIGA) < 0, ctx.etapas.join(' > '));
  ok('motivo "' + MOTIVO_REPROVADO + '" na lista de perdas', lista_('Motivo da perda').indexOf(MOTIVO_REPROVADO) >= 0);
  ok('coluna "Data do pagamento da matrícula" existe', tabela_(ABA.LEADS, LEAD_COLS).col.dataPagamento >= 0);
  ok('Administração oferece o perfil Acadêmico', acaoAdminDados_(G).perfis.indexOf(PERFIL_ACADEMICO) >= 0);
  const e0 = falha(function () { ACOES['admin.financeiro'](AC, {}); });
  ok('Acadêmico não entra na Administração/Financeiro', e0 && e0.code === 403, e0 && e0.message);

  // ---- visibilidade do Acadêmico: leads de todos a partir do processo seletivo
  const iSel = ctx.etapas.indexOf(etapaSel);
  const vistos = acaoListarLeads_(AC, {}).leads;
  const idsVistos = {};
  vistos.forEach(function (l) { idsVistos[l.id] = true; });
  const deveVer = leadsT().filter(function (l) { return alcanceLead_(l, ctx) >= iSel; });
  const naoDeveVer = leadsT().filter(function (l) { return l.responsavel && alcanceLead_(l, ctx) < iSel; });
  ok('Acadêmico vê os leads de todos a partir de "' + etapaSel + '"', deveVer.length > 0 && deveVer.every(function (l) { return idsVistos[l.id]; }),
    deveVer.length + ' esperados');
  ok('Acadêmico não vê leads de outros antes do processo seletivo', naoDeveVer.every(function (l) { return !idsVistos[l.id]; }));
  ok('lista traz a situação do pagamento', vistos.some(function (l) { return l.pagamento && l.pagamento.status; }));

  // ---- fluxo com pagamento conciliado
  const mkts = lista_('Canais marketplace').map(norm_);
  const cands = leadsT().filter(function (l) { return l.etapa === etapaSel && l.responsavel && l.curso !== CURSO_INDEFINIDO && l.ingresso &&
    mkts.indexOf(norm_(l.origem)) < 0; }); // canal próprio: "Pagamento" exige valor e data
  if (cands.length < 2) { ok('massa de teste tem 2 leads em "' + etapaSel + '"', false, cands.length); }
  else {
    const x = cands[0], y = cands[1];
    const A = { email: x.responsavel, nome: 'A', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
    const Ay = { email: y.responsavel, nome: 'Ay', perfil: PERFIL_ATENDENTE, ativo: true, cursoRestrito: '' };
    let e = falha(function () { reg(A, x.id, { novaEtapa: ETAPA_APROVADO }); });
    ok('atendente não marca "Aprovado"', e && e.code === 403, e && e.message);
    e = falha(function () { reg(A, x.id, { novaEtapa: ETAPA_PAGAMENTO, valorMatricula: 700, dataPagamento: new Date().toISOString() }); });
    ok('"Pagamento" só depois de "Aprovado"', e && /só depois de/.test(e.message), e && e.message);
    e = falha(function () { reg(A, x.id, { novaEtapa: ETAPA_PERDA, motivoPerda: MOTIVO_REPROVADO }); });
    ok('atendente não registra "' + MOTIVO_REPROVADO + '"', e && e.code === 403, e && e.message);

    const r1 = reg(AC, x.id, { novaEtapa: ETAPA_APROVADO });
    ok('Acadêmico marca "Aprovado" em lead de outro atendente (responsável continua o mesmo)',
      r1.lead.etapa === ETAPA_APROVADO && String(r1.lead.responsavel).toLowerCase() === A.email.toLowerCase());
    e = falha(function () { reg(A, x.id, { novaEtapa: etapaSel }); });
    ok('atendente não volta um lead aprovado', e && e.code === 403, e && e.message);
    e = falha(function () { reg(A, x.id, { novaEtapa: ETAPA_PAGAMENTO }); });
    ok('"Pagamento" exige valor e data do pagamento', e && /valor pago/i.test(e.message), e && e.message);
    reg(A, x.id, { novaEtapa: ETAPA_PAGAMENTO, valorMatricula: 700, dataPagamento: new Date().toISOString() });
    const recX = recebimentoDoLead_(x.id);
    ok('ao informar o pagamento, o recebimento é criado na hora (a conciliar)', recX && recX.valor === 700 && recX.situacao === SIT_PENDENTE,
      recX && (recX.valor + ' · ' + recX.situacao));
    e = falha(function () { reg(A, x.id, { novaEtapa: ETAPA_DOCS }); });
    ok('atendente não marca "' + ETAPA_DOCS + '"', e && e.code === 403, e && e.message);
    reg(AC, x.id, { novaEtapa: ETAPA_DOCS });
    e = falha(function () { matricular(A, x.id); });
    ok('atendente não marca "Matriculado"', e && e.code === 403, e && e.message);
    e = falha(function () { matricular(AC, x.id); });
    ok('"Matriculado" bloqueado sem conciliação', e && /conciliado/i.test(e.message), e && e.message);
    acaoAdminConciliarRecebimentos_(G, { itens: [{ id: recX.id, confirmado: true, data: hoje }] });
    const r2 = matricular(AC, x.id);
    ok('com o pagamento conciliado, o Acadêmico matricula', r2.lead.etapa === ETAPA_GANHO && r2.lead.pagamento &&
      r2.lead.pagamento.status === 'conciliado', r2.lead.pagamento && r2.lead.pagamento.status);
    e = falha(function () { matricular(A, x.id, { valorMatricula: 800 }); });
    ok('pagamento conciliado: atendente não altera o valor', e && e.code === 403, e && e.message);
    e = falha(function () { reg(A, x.id, { novaEtapa: ETAPA_PAGAMENTO, valorMatricula: 700 }); });
    ok('atendente não tira um aluno de "Matriculado" (exceto Desistente)', e && e.code === 403, e && e.message);
    const comX = montarFinanceiro_().lancamentos.filter(function (l) { return l.lead === x.id && l.tipo === TIPO_COMISSAO; });
    ok('comissão da matrícula gerada na hora para o atendente responsável', comX.length === 1 &&
      comX[0].atendente === A.email.toLowerCase(), comX.length + ' · ' + (comX[0] && comX[0].atendente));

    // ---- matrícula via marketplace (taxa paga à plataforma): sem conciliação e sem efeito no caixa
    reg(AC, y.id, { novaEtapa: ETAPA_APROVADO });
    reg(Ay, y.id, { novaEtapa: ETAPA_PAGAMENTO, valorMatricula: 500, dataPagamento: new Date().toISOString() });
    ok('recebimento do 2º aluno criado', !!recebimentoDoLead_(y.id));
    e = falha(function () { reg(Ay, y.id, { marketplace: lista_('Canais marketplace')[0] }); });
    ok('atendente não marca a matrícula via marketplace', e && e.code === 403, e && e.message);
    const mk = lista_('Canais marketplace')[0];
    reg(AC, y.id, { novaEtapa: ETAPA_DOCS, marketplace: mk });
    ok('marcar marketplace cancela o recebimento a conciliar', !recebimentoDoLead_(y.id));
    e = falha(function () { matricular(AC, y.id, { mensalidadePaga: '' }); });
    ok('marketplace: "Matriculado" exige a 1ª mensalidade paga', e && /mensalidade/i.test(e.message), e && e.message);
    const r3 = matricular(AC, y.id);
    ok('marketplace: matricula sem conciliação', r3.lead.etapa === ETAPA_GANHO && r3.lead.pagamento &&
      r3.lead.pagamento.status === 'marketplace', r3.lead.pagamento && JSON.stringify(r3.lead.pagamento));
    reg(Ay, y.id, { novaEtapa: ETAPA_DESISTENTE, motivoDesistencia: lista_('Motivo da desistência')[0],
      dataDesistencia: new Date().toISOString() });
    const devY = montarFinanceiro_().lancamentos.filter(function (l) { return l.lead === y.id && l.tipo === TIPO_DEVOLUCAO && l.situacao !== SIT_CANCELADO; });
    ok('marketplace: desistência não gera devolução pela faculdade', devY.length === 0, devY.length);
  }

  // ---- dashboard do Acadêmico: equipe toda, sem o financeiro
  const d = acaoDashboard_(AC, { semCache: true });
  ok('Acadêmico vê a tabela por atendente no dashboard', Array.isArray(d.tabela) && d.tabela.length > 0);
  ok('Acadêmico não recebe o bloco financeiro do dashboard', d.financeiro === null);

  const falhas = res.filter(function (s) { return s.indexOf('FALHOU') === 0; }).length;
  const msg = res.join('\n') + '\n\n' + (res.length - falhas) + ' de ' + res.length + ' testes OK.';
  Logger.log(msg);
  return msg;
}

/** Só para os testes: apaga as linhas criadas por eles (o CRM em si nunca apaga linhas). */
function apagarLinhasOnde_(aba, spec, chave, cond) {
  const t = tabela_(aba, spec);
  for (let i = t.rows.length - 1; i >= 0; i--) if (cond(val_(t, t.rows[i], chave))) t.sh.deleteRow(i + 2);
  SpreadsheetApp.flush();
  limparCaches_();
}

// ---- utilitários de teste
function rng_(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function embaralhar_(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const x = a[i]; a[i] = a[j]; a[j] = x;
  }
  return a;
}

function sortearVarios_(lista, n, rnd) {
  return embaralhar_(lista.slice(), rnd).slice(0, Math.min(n, lista.length));
}
