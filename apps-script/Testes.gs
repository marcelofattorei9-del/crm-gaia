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
  const etapas = ctx.etapas;
  const iPerda = etapas.indexOf(ETAPA_PERDA), iGanho = etapas.indexOf(ETAPA_GANHO);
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
  const pesos = etapas.length === 8 ? [6, 10, 9, 6, 5, 3, 6, 5] : etapas.map(function () { return 0; });
  if (etapas.length !== 8) for (let i = 0; i < 50; i++) pesos[i % etapas.length]++;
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

/** Remove de Leads e Interacoes todas as linhas com Teste = Sim. O Log (auditoria) é mantido. */
function limparTeste() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const total = [ABA.LEADS, ABA.INT].map(function (aba) {
      const t = tabela_(aba, aba === ABA.LEADS ? LEAD_COLS : INT_COLS);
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
  const etapasF = ctx.etapas.filter(function (e) { return e !== ETAPA_PERDA; });
  const G = { email: 'gestor@teste.invalid', nome: 'G', perfil: PERFIL_GESTOR, ativo: true, cursoRestrito: '' };

  // ---- contagem manual, linha a linha da aba Leads
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  const manual = tl.rows.filter(function (r) { return val_(tl, r, 'id'); }).map(function (r) {
    const etapa = String(val_(tl, r, 'etapa'));
    let max = String(val_(tl, r, 'etapaMax')) || (etapa !== ETAPA_PERDA ? etapa : ETAPA_NOVO);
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
