/**
 * Faculdade Gaia — CRM de Captação · Fase 5: Financeiro (só gestor)
 * ---------------------------------------------------------------------------
 * Aba "Financeiro": um lançamento por entrada ou saída de dinheiro ligada à captação.
 *   - Matrícula recebida (entrada): gerada quando o lead tem "Valor recebido na matrícula"; o financeiro
 *     confirma o crédito no banco (conciliação) — situação Efetivado + data do crédito.
 *   - Comissão (saída): gerada para o atendente responsável quando o lead chega a "Matriculado".
 *   - Devolução (saída): gerada para o aluno quando o lead vira "Desistente".
 * O valor é calculado pelas regras da planilha (regra de comissão na Config; regras de devolução
 * do edital na aba "Regras de devolução"). Enquanto a regra estiver [PREENCHER], o valor fica
 * vazio — o CRM não inventa valor. O gestor pode digitar o valor à mão (fica marcado como manual).
 *
 * Situação do lançamento: Pendente → Efetivado (com data do pagamento) ou Cancelado.
 * Nada é apagado; toda geração e alteração vai para o Log.
 */

const ABA_FIN = 'Financeiro';
const ABA_REGRAS_DEV = 'Regras de devolução';
const FIN_COLS = {
  id: ['ID do lançamento'], tipo: ['Tipo'], lead: ['ID do lead'], ref: ['Referência'], atendente: ['Atendente'],
  curso: ['Curso'], ingresso: ['Ingresso'], valor: ['Valor (R$)'], base: ['Base de cálculo'],
  previsto: ['Data prevista de pagamento'], dataPagamento: ['Data do pagamento'], situacao: ['Situação'],
  obs: ['Observação'], criadoEm: ['Criado em'], atualizadoEm: ['Atualizado em'],
  atualizadoPor: ['Atualizado por'], teste: ['Teste']
};
const REGRA_DEV_COLS = {
  curso: ['Curso'], ingresso: ['Ingresso'], ate: ['Desistência até (data)'], pct: ['% devolvido'],
  obs: ['Observação (edital)']
};
const TIPO_COMISSAO = 'Comissão';
const TIPO_DEVOLUCAO = 'Devolução';
const TIPO_RECEBIMENTO = 'Matrícula recebida';
const TIPOS_FIN = [TIPO_RECEBIMENTO, TIPO_COMISSAO, TIPO_DEVOLUCAO];
const BASE_RECEBIMENTO = 'Valor recebido na matrícula (ficha do lead)';
const SIT_PENDENTE = 'Pendente';
const SIT_EFETIVADO = 'Efetivado';
const SIT_CANCELADO = 'Cancelado';
const SITUACOES_FIN = [SIT_PENDENTE, SIT_EFETIVADO, SIT_CANCELADO];
const BASE_MANUAL = 'Valor informado pelo gestor';
const TODOS = 'Todos';

// Regra FIXA de devolução (vale antes das regras do edital): matrícula feita online — qualquer canal de
// origem que não seja "Balcão" — com desistência em até 7 dias úteis após o pagamento da matrícula
// ("Data do pagamento da matrícula"; leads antigos: "Data da matrícula") devolve 100% do valor recebido. Dias úteis = segunda a sexta (feriados não são
// descontados). Fora desse prazo, ou matrícula de balcão, valem as regras da aba "Regras de devolução".
const DEV_FIXA_DIAS_UTEIS = 7;
const DEV_FIXA_PCT = 1;
const DEV_FIXA_CANAL_PRESENCIAL = 'Balcão';

// ----------------------------------------------------------------------------
// Fase 6: situação do pagamento da matrícula (para a Secretaria liberar o "Matriculado")
// ----------------------------------------------------------------------------
/** Marketplace em que a matrícula foi paga ('' = paga à faculdade). */
function marketplaceDe_(lead) { return String(lead.marketplaceMatricula || '').trim(); }

/** Data do pagamento da matrícula (coluna nova; leads antigos usam a "Data da matrícula"). */
function dataPagamentoDe_(lead) { return parseData_(lead.dataPagamento) || parseData_(lead.dataMatricula) || ''; }

/** { idDoLead: recebimento não cancelado } lido da aba Financeiro (sem cache: muda durante a execução). */
function mapaRecebimentos_() {
  const m = {};
  if (!ss_().getSheetByName(ABA_FIN)) return m;
  const tf = tabela_(ABA_FIN, FIN_COLS);
  tf.rows.forEach(function (r) {
    if (String(val_(tf, r, 'tipo')) !== TIPO_RECEBIMENTO || String(val_(tf, r, 'situacao')) === SIT_CANCELADO) return;
    m[String(val_(tf, r, 'lead'))] = {
      id: String(val_(tf, r, 'id')), situacao: String(val_(tf, r, 'situacao')), valor: numOuNulo_(val_(tf, r, 'valor')),
      dataCredito: diaOuVazio_(val_(tf, r, 'dataPagamento'))
    };
  });
  return m;
}
function recebimentoDoLead_(id) { return mapaRecebimentos_()[String(id)] || null; }

/**
 * Situação do pagamento mostrada na ficha e na fila da Secretaria:
 * marketplace | conciliado | a conciliar | null (sem pagamento informado).
 */
function situacaoPagamento_(lead, mapa) {
  const mk = marketplaceDe_(lead);
  if (mk) return { status: 'marketplace', marketplace: mk };
  const v = numOuNulo_(lead.valorMatricula);
  if (v === null) return null;
  const rec = mapa ? mapa[String(lead.id)] || null : recebimentoDoLead_(lead.id);
  const conciliado = !!rec && rec.situacao === SIT_EFETIVADO && igual_(rec.valor, v);
  return { status: conciliado ? 'conciliado' : 'a conciliar', valor: v, dataPagamento: diaOuVazio_(dataPagamentoDe_(lead)),
    dataCredito: conciliado ? rec.dataCredito : '' };
}

// ----------------------------------------------------------------------------
// Regras (lidas da planilha)
// ----------------------------------------------------------------------------
/** Regra de comissão aprovada na Config: 'a', 'b' ou '' (ainda [PREENCHER]) + valores. */
function regraComissao_() {
  const regraTxt = String(param_('Regra de comissão', ''));
  const r = norm_(regraTxt).replace(/[()\s]/g, '');
  const regra = /^a\b|^a$|^regraa/.test(r) ? 'a' : (/^b\b|^b$|^regrab/.test(r) ? 'b' : '');
  return {
    regra: regra, regraTxt: regraTxt,
    valorA: numOuNulo_(param_('Comissão (a): valor por matrícula de canal próprio (R$)', '')),
    valorB: numOuNulo_(param_('Comissão (b): valor na matrícula (R$)', ''))
  };
}

/** Comissão de uma matrícula pela regra aprovada. valor null = ainda não dá para calcular. */
function calcComissao_(lead, reg, marketplace) {
  if (!reg.regra) return { valor: null, base: '[PREENCHER: regra de comissão ainda não aprovada na Config]' };
  if (reg.regra === 'b') {
    return reg.valorB === null ? { valor: null, base: '[PREENCHER: valor da regra (b) na Config]' }
      : { valor: reg.valorB, base: 'Regra (b): valor na matrícula' };
  }
  if (marketplaceDe_(lead) || marketplace.indexOf(norm_(lead.origem)) >= 0) {
    return { valor: 0, base: 'Regra (a): matrícula de canal marketplace não gera comissão' };
  }
  return reg.valorA === null ? { valor: null, base: '[PREENCHER: valor da regra (a) na Config]' }
    : { valor: reg.valorA, base: 'Regra (a): canal próprio — paga só se a turma formar' };
}

/** Linhas da aba "Regras de devolução" (datas como Date, % como fração 0–1). */
function lerRegrasDevolucao_() {
  if (!ss_().getSheetByName(ABA_REGRAS_DEV)) return [];
  const t = tabela_(ABA_REGRAS_DEV, REGRA_DEV_COLS);
  return t.rows.filter(function (r) {
    return ['curso', 'ingresso', 'ate', 'pct', 'obs'].some(function (k) { return String(val_(t, r, k)).trim(); });
  }).map(function (r) {
    const ate = val_(t, r, 'ate');
    const pctBruto = val_(t, r, 'pct');
    let pct = typeof pctBruto === 'number' ? pctBruto : numOuNulo_(String(pctBruto).replace('%', '').trim());
    if (pct !== null && typeof pctBruto !== 'number') pct = pct / 100; // texto "40" ou "40%" = 40%
    else if (pct !== null && pct > 1) pct = pct / 100;                   // número 40 digitado sem formato %
    return {
      curso: String(val_(t, r, 'curso')).trim() || TODOS,
      ingresso: ingressoTxt_(val_(t, r, 'ingresso')) || TODOS,
      ate: ate instanceof Date ? ate : null, ateTxt: ate instanceof Date ? '' : String(ate || ''),
      pct: pct, pctTxt: pct === null ? String(pctBruto || '') : '',
      obs: String(val_(t, r, 'obs') || '')
    };
  });
}

/** Soma n dias úteis (segunda a sexta) a um dia 'yyyy-MM-dd'; devolve 'yyyy-MM-dd'. */
function somarDiasUteis_(dia, n) {
  const d = new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10)));
  let k = 0;
  while (k < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) k++;
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Regra fixa: matrícula online (canal ≠ Balcão) com desistência em até 7 dias úteis após o pagamento
 * da matrícula = devolução de 100%. Devolve null quando a regra não se aplica (segue para o edital).
 */
function devolucaoFixa_(lead, valorPago, d) {
  if (norm_(lead.origem) === norm_(DEV_FIXA_CANAL_PRESENCIAL)) return null;
  const pg = dataPagamentoDe_(lead);
  if (!pg) {
    return { valor: null, base: '[PREENCHER: data do pagamento da matrícula — matrícula online tem devolução de 100% ' +
      'se a desistência for em até ' + DEV_FIXA_DIAS_UTEIS + ' dias úteis após o pagamento]' };
  }
  const limite = somarDiasUteis_(diaSP_(pg), DEV_FIXA_DIAS_UTEIS);
  if (diaSP_(d) > limite) return null;
  const limiteTxt = limite.slice(8, 10) + '/' + limite.slice(5, 7) + '/' + limite.slice(0, 4);
  return {
    valor: Math.round(valorPago * DEV_FIXA_PCT * 100) / 100,
    base: Math.round(DEV_FIXA_PCT * 100) + '% de ' + fmtMoeda_(valorPago) + ' (regra fixa: matrícula online, desistência em ' +
      fmtDia_(d) + ' — até ' + DEV_FIXA_DIAS_UTEIS + ' dias úteis após o pagamento em ' + fmtDia_(pg) + ', prazo até ' + limiteTxt + ')'
  };
}

/**
 * Devolução de um desistente. Primeiro a regra fixa (online, até 7 dias úteis = 100%); senão, o % da
 * regra do edital cuja data-limite é a 1ª igual ou posterior à data da desistência.
 * Regras do curso/ingresso do aluno têm prioridade sobre as de "Todos".
 */
function calcDevolucao_(lead, regras) {
  const valorPago = numOuNulo_(lead.valorMatricula);
  const d = lead.dataDesistencia instanceof Date ? lead.dataDesistencia : parseData_(lead.dataDesistencia);
  if (valorPago === null) return { valor: null, base: '[PREENCHER: valor recebido na matrícula]' };
  if (!d) return { valor: null, base: '[PREENCHER: data da desistência]' };
  const fixa = devolucaoFixa_(lead, valorPago, d);
  if (fixa) return fixa;
  const validas = regras.filter(function (r) {
    return r.ate && r.pct !== null && (r.curso === TODOS || r.curso === lead.curso) &&
      (r.ingresso === TODOS || r.ingresso === lead.ingresso);
  });
  if (!validas.length) return { valor: null, base: '[PREENCHER: regras de devolução do edital]' };
  const esp = function (r) { return (r.curso !== TODOS ? 2 : 0) + (r.ingresso !== TODOS ? 1 : 0); };
  const max = Math.max.apply(null, validas.map(esp));
  const dia = diaSP_(d);
  const cand = validas.filter(function (r) { return esp(r) === max && diaSP_(r.ate) >= dia; })
    .sort(function (a, b) { return a.ate - b.ate; });
  if (!cand.length) {
    return { valor: null, base: '[PREENCHER: desistência em ' + fmtDia_(d) + ' é posterior à última data das regras do edital]' };
  }
  const r = cand[0];
  const valor = Math.round(valorPago * r.pct * 100) / 100;
  return {
    valor: valor,
    base: Math.round(r.pct * 1000) / 10 + '% de ' + fmtMoeda_(valorPago) + ' (desistência em ' + fmtDia_(d) +
      '; regra "até ' + fmtDia_(r.ate) + '"' + (r.curso !== TODOS ? ' · ' + r.curso : '') +
      (r.ingresso !== TODOS ? ' · ' + r.ingresso : '') + ')'
  };
}

// ----------------------------------------------------------------------------
// Sincronização: gera lançamentos que faltam e recalcula os pendentes automáticos
// (chamada com a trava do script já obtida)
// ----------------------------------------------------------------------------
function sincronizarFinanceiro_(u) {
  const tf = tabela_(ABA_FIN, FIN_COLS);
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  const porId = {};
  tl.rows.forEach(function (r) { const id = String(val_(tl, r, 'id')); if (id) porId[id] = linhaParaLead_(tl, r); });
  const reg = regraComissao_();
  const regras = lerRegrasDevolucao_();
  const marketplace = lista_('Canais marketplace').map(norm_);
  const agora = new Date();
  const logs = [];

  // lançamentos já existentes (em qualquer situação: um cancelado pelo gestor não é gerado de novo).
  // Comissão: uma por lead. Devolução: uma por desistência (referência = data da desistência).
  const existe = {};
  tf.rows.forEach(function (r) {
    existe[String(val_(tf, r, 'lead')) + '|' + String(val_(tf, r, 'tipo')) + '|' + refTxt_(val_(tf, r, 'ref'))] = true;
  });
  const refComissao = function () { return 'Matrícula'; };
  const refRecebimento = function () { return 'Matrícula'; };
  const refDevolucao = function (l) {
    const d = l.dataDesistencia instanceof Date ? l.dataDesistencia : parseData_(l.dataDesistencia);
    return 'Desistência ' + (d ? fmtDia_(d) : 's/ data');
  };
  const dataMat = function (l) { return dataPagamentoDe_(l); };

  // 1) recalcula/cancela pendentes
  let alterados = 0;
  tf.rows.forEach(function (r, i) {
    if (String(val_(tf, r, 'situacao')) !== SIT_PENDENTE) return;
    const lead = porId[String(val_(tf, r, 'lead'))];
    if (!lead) return;
    const tipo = String(val_(tf, r, 'tipo'));
    const id = String(val_(tf, r, 'id'));
    if ((tipo === TIPO_RECEBIMENTO || tipo === TIPO_DEVOLUCAO) && marketplaceDe_(lead)) {
      const obsM = (String(val_(tf, r, 'obs') || '') + ' Cancelado automaticamente em ' + fmtDia_(agora) +
        ': matrícula paga via marketplace (' + marketplaceDe_(lead) + '), sem movimento no caixa da faculdade.').trim();
      escreverLinha_(tf, i + 2, { situacao: SIT_CANCELADO, obs: obsM, atualizadoEm: agora, atualizadoPor: u.email });
      logs.push({ usuario: u.email, lead: lead.id, acao: 'financeiro.cancelar', campo: id + ' · Situação', antes: SIT_PENDENTE, depois: SIT_CANCELADO });
      alterados++;
      return;
    }
    if (tipo === TIPO_RECEBIMENTO) {
      const vLead = numOuNulo_(lead.valorMatricula);
      if (vLead === null) {
        const obs = (String(val_(tf, r, 'obs') || '') + ' Cancelado automaticamente em ' + fmtDia_(agora) +
          ': o valor recebido foi retirado da ficha do lead.').trim();
        escreverLinha_(tf, i + 2, { situacao: SIT_CANCELADO, obs: obs, atualizadoEm: agora, atualizadoPor: u.email });
        logs.push({ usuario: u.email, lead: lead.id, acao: 'financeiro.cancelar', campo: id + ' · Situação', antes: SIT_PENDENTE, depois: SIT_CANCELADO });
        alterados++;
        return;
      }
      const muda = {};
      if (String(val_(tf, r, 'base')) !== BASE_MANUAL && !igual_(val_(tf, r, 'valor'), vLead)) {
        logs.push({ usuario: u.email, lead: lead.id, acao: 'financeiro.recalcular', campo: id + ' · Valor (R$)', antes: txt_(val_(tf, r, 'valor')), depois: txt_(vLead) });
        muda.valor = vLead;
      }
      if (diaOuVazio_(val_(tf, r, 'previsto')) !== diaOuVazio_(dataMat(lead))) muda.previsto = dataMat(lead);
      if (Object.keys(muda).length) {
        muda.atualizadoEm = agora; muda.atualizadoPor = u.email;
        escreverLinha_(tf, i + 2, muda);
        alterados++;
      }
      return;
    }
    if (tipo === TIPO_DEVOLUCAO && lead.etapa !== ETAPA_DESISTENTE) {
      const obs = (String(val_(tf, r, 'obs') || '') + ' Cancelado automaticamente em ' + fmtDia_(agora) +
        ': o aluno saiu de "Desistente".').trim();
      escreverLinha_(tf, i + 2, { situacao: SIT_CANCELADO, obs: obs, atualizadoEm: agora, atualizadoPor: u.email });
      logs.push({ usuario: u.email, lead: lead.id, acao: 'financeiro.cancelar', campo: id + ' · Situação', antes: SIT_PENDENTE, depois: SIT_CANCELADO });
      alterados++;
      return;
    }
    if (String(val_(tf, r, 'base')) === BASE_MANUAL) return;
    const c = tipo === TIPO_COMISSAO ? calcComissao_(lead, reg, marketplace) : calcDevolucao_(lead, regras);
    const valorAntes = val_(tf, r, 'valor');
    const valorNovo = c.valor === null ? '' : c.valor;
    if (igual_(valorAntes, valorNovo) && String(val_(tf, r, 'base')) === c.base) return;
    escreverLinha_(tf, i + 2, { valor: valorNovo, base: c.base, atualizadoEm: agora, atualizadoPor: u.email });
    if (!igual_(valorAntes, valorNovo)) {
      logs.push({ usuario: u.email, lead: lead.id, acao: 'financeiro.recalcular', campo: id + ' · Valor (R$)', antes: txt_(valorAntes), depois: txt_(valorNovo) + ' (' + c.base + ')' });
    }
    alterados++;
  });

  // 2) gera os que faltam
  let max = 0;
  tf.rows.forEach(function (r) { const m = /^FIN-(\d+)$/.exec(String(val_(tf, r, 'id'))); if (m) max = Math.max(max, Number(m[1])); });
  const novos = [];
  const novoId = function () { max++; return 'FIN-' + ('0000' + max).slice(-Math.max(5, String(max).length)); };
  Object.keys(porId).forEach(function (id) {
    const l = porId[id];
    const matriculou = l.etapa === ETAPA_GANHO || (l.dataMatricula instanceof Date && l.etapa === ETAPA_DESISTENTE);
    const linhas = [];
    const vMat = numOuNulo_(l.valorMatricula);
    const viaMarketplace = !!marketplaceDe_(l); // taxa paga à plataforma: sem recebimento nem devolução
    if (vMat !== null && !viaMarketplace && !existe[id + '|' + TIPO_RECEBIMENTO + '|' + refRecebimento()]) {
      linhas.push([TIPO_RECEBIMENTO, { valor: vMat, base: BASE_RECEBIMENTO }, refRecebimento(), dataMat(l)]);
    }
    if (matriculou && !existe[id + '|' + TIPO_COMISSAO + '|' + refComissao()]) {
      linhas.push([TIPO_COMISSAO, calcComissao_(l, reg, marketplace), refComissao()]);
    }
    if (l.etapa === ETAPA_DESISTENTE && !viaMarketplace && !existe[id + '|' + TIPO_DEVOLUCAO + '|' + refDevolucao(l)]) {
      linhas.push([TIPO_DEVOLUCAO, calcDevolucao_(l, regras), refDevolucao(l)]);
    }
    linhas.forEach(function (x) {
      const o = {
        id: novoId(), tipo: x[0], lead: id, ref: x[2], atendente: String(l.responsavel || '').toLowerCase(), curso: l.curso,
        ingresso: l.ingresso, valor: x[1].valor === null ? '' : x[1].valor, base: x[1].base, previsto: x[3] || '',
        dataPagamento: '', situacao: SIT_PENDENTE, obs: '', criadoEm: agora, atualizadoEm: agora,
        atualizadoPor: u.email, teste: l.teste === 'Sim' ? 'Sim' : ''
      };
      novos.push(o);
      logs.push({ usuario: u.email, lead: id, acao: 'financeiro.gerar', campo: o.id + ' · ' + x[0], antes: '', depois: txt_(o.valor) + ' (' + o.base + ')' });
    });
  });
  if (novos.length) {
    const linha = proximaLinhaVazia_(tf, 'id');
    escreverLinhas_(tf, linha, novos);
    formatarFinanceiro_(tf, linha, novos.length);
  }
  registrarLog_(logs);
  if (novos.length || alterados) SpreadsheetApp.flush();
  return { gerados: novos.length, alterados: alterados };
}

function formatarFinanceiro_(tf, linha, n) {
  const f = function (k, fmt) { if (tf.col[k] >= 0) tf.sh.getRange(linha, tf.col[k] + 1, n, 1).setNumberFormat(fmt); };
  f('valor', '"R$" #,##0.00');
  f('previsto', 'dd/mm/yyyy');
  f('dataPagamento', 'dd/mm/yyyy');
  f('criadoEm', 'dd/mm/yyyy hh:mm');
  f('atualizadoEm', 'dd/mm/yyyy hh:mm');
}

// ----------------------------------------------------------------------------
// admin.financeiro — lançamentos, resumo de comissões por atendente e regras
// ----------------------------------------------------------------------------
function acaoAdminFinanceiro_(u) {
  exigirGestor_(u);
  const lock = travar_();
  let sinc;
  try {
    sinc = sincronizarFinanceiro_(u);
  } finally {
    lock.releaseLock();
  }
  return montarFinanceiro_(sinc);
}

function montarFinanceiro_(sinc) {
  const tf = tabela_(ABA_FIN, FIN_COLS);
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  const leads = {};
  let matriculadosSemValor = 0;
  tl.rows.forEach(function (r) {
    const id = String(val_(tl, r, 'id'));
    if (!id) return;
    leads[id] = { nome: String(val_(tl, r, 'nome')), etapa: String(val_(tl, r, 'etapa')) };
    if (leads[id].etapa === ETAPA_GANHO && numOuNulo_(val_(tl, r, 'valorMatricula')) === null) matriculadosSemValor++;
  });
  const nomes = mapaNomes_();
  const nomeAt = function (e) { const n = nomes[e]; return n && !/PREENCHER/i.test(n) ? n : e; };
  const lancamentos = tf.rows.filter(function (r) { return val_(tf, r, 'id'); }).map(function (r) {
    const o = linhaParaObj_(tf, r, FIN_COLS, true);
    const lead = leads[String(o.lead)] || {};
    const valor = numOuNulo_(o.valor);
    return {
      id: String(o.id), tipo: String(o.tipo), lead: String(o.lead), ref: refTxt_(o.ref), aluno: lead.nome || '(lead não encontrado)',
      etapaAtual: lead.etapa || '', atendente: String(o.atendente || '').toLowerCase(),
      atendenteNome: o.atendente ? nomeAt(String(o.atendente).toLowerCase()) : '(sem responsável)',
      curso: String(o.curso || ''), ingresso: ingressoTxt_(o.ingresso), valor: valor,
      base: String(o.base || ''), manual: String(o.base) === BASE_MANUAL,
      previsto: diaOuVazio_(o.previsto), dataPagamento: diaOuVazio_(o.dataPagamento),
      situacao: SITUACOES_FIN.indexOf(String(o.situacao)) >= 0 ? String(o.situacao) : SIT_PENDENTE,
      obs: String(o.obs || ''), teste: o.teste === 'Sim'
    };
  });

  // resumo de comissões por atendente (cancelados ficam fora)
  const porAt = {};
  lerUsuarios_().filter(function (x) { return x.ativo && !ehGestor_(x); }).forEach(function (x) {
    porAt[x.email] = { email: x.email, nome: nomeAt(x.email), matriculas: 0, aReceber: 0, pago: 0, saldo: 0, semValor: 0 };
  });
  lancamentos.forEach(function (x) {
    if (x.tipo !== TIPO_COMISSAO || x.situacao === SIT_CANCELADO) return;
    const k = x.atendente || '';
    const a = porAt[k] || (porAt[k] = { email: k, nome: x.atendenteNome, matriculas: 0, aReceber: 0, pago: 0, saldo: 0, semValor: 0 });
    a.matriculas++;
    if (x.valor === null) { a.semValor++; return; }
    a.aReceber += x.valor;
    if (x.situacao === SIT_EFETIVADO) a.pago += x.valor;
  });
  const comissoes = Object.keys(porAt).map(function (k) {
    const a = porAt[k];
    a.aReceber = centavos_(a.aReceber); a.pago = centavos_(a.pago); a.saldo = centavos_(a.aReceber - a.pago);
    return a;
  }).sort(function (a, b) { return b.saldo - a.saldo || a.nome.localeCompare(b.nome); });

  const ctx = contexto_();
  const reg = regraComissao_();
  return {
    lancamentos: lancamentos,
    comissoes: comissoes,
    regraComissao: { regra: reg.regra, regraTxt: reg.regraTxt, valorA: reg.valorA, valorB: reg.valorB,
      igualNosCursos: String(param_('Comissão igual nos dois cursos?', '')) },
    regrasDevolucao: lerRegrasDevolucao_().map(function (r) {
      return { curso: r.curso, ingresso: r.ingresso, ate: r.ate ? Utilities.formatDate(r.ate, TZ, 'yyyy-MM-dd') : '',
        ateTxt: r.ateTxt, pct: r.pct === null ? null : Math.round(r.pct * 1000) / 10, pctTxt: r.pctTxt, obs: r.obs };
    }),
    cursosNomes: unicos_(ctx.cursos.map(function (c) { return c.curso; })),
    ingressos: unicos_(ctx.cursos.map(function (c) { return c.ingresso; }).filter(String)),
    situacoes: SITUACOES_FIN,
    tipos: { recebimento: TIPO_RECEBIMENTO, comissao: TIPO_COMISSAO, devolucao: TIPO_DEVOLUCAO },
    matriculadosSemValor: matriculadosSemValor,
    sincronizacao: sinc || { gerados: 0, alterados: 0 }
  };
}

// ----------------------------------------------------------------------------
// admin.salvarLancamento
// payload: { id, valor ('' | número), previsto ('aaaa-mm-dd'|''), dataPagamento ('aaaa-mm-dd'|''),
//            situacao (Pendente|Efetivado|Cancelado), obs }
// ----------------------------------------------------------------------------
function acaoAdminSalvarLancamento_(u, p) {
  exigirGestor_(u);
  const situacao = String(p.situacao || '');
  if (SITUACOES_FIN.indexOf(situacao) < 0) throw erro_('Situação inválida.');
  const lerDia = function (v, rotulo) {
    const s = String(v || '').trim();
    if (!s) return '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw erro_(rotulo + ' inválida.');
    return new Date(s + 'T12:00:00-03:00');
  };
  const previsto = lerDia(p.previsto, 'Data prevista');
  const dataPagamento = lerDia(p.dataPagamento, 'Data do pagamento');
  let valor = '';
  if (p.valor !== undefined && p.valor !== null && String(p.valor).trim() !== '') {
    valor = numOuNulo_(String(p.valor).replace(/^R\$\s*/i, '').trim());
    if (valor === null || valor < 0) throw erro_('Valor inválido.');
    valor = centavos_(valor);
  }
  if (situacao === SIT_EFETIVADO) {
    if (valor === '') throw erro_('Para marcar como efetivado, informe o valor pago.');
    if (!dataPagamento) throw erro_('Para marcar como efetivado, informe a data do pagamento.');
  }
  const obs = clean_(p.obs, 500);
  if (situacao === SIT_CANCELADO && !obs) throw erro_('Para cancelar, explique o motivo na observação.');

  const lock = travar_();
  try {
    const tf = tabela_(ABA_FIN, FIN_COLS);
    let linha = -1, antes = null;
    tf.rows.forEach(function (r, i) { if (String(val_(tf, r, 'id')) === String(p.id)) { linha = i + 2; antes = linhaParaObj_(tf, r, FIN_COLS, true); } });
    if (linha < 0) throw erro_('Lançamento não encontrado.', 404);
    const novo = { valor: valor, previsto: previsto, dataPagamento: dataPagamento, situacao: situacao, obs: obs };
    if (!igual_(antes.valor, valor)) novo.base = BASE_MANUAL;
    const muda = {}, logs = [];
    Object.keys(novo).forEach(function (k) {
      if (igual_(antes[k], novo[k])) return;
      muda[k] = novo[k];
      logs.push({ usuario: u.email, lead: String(antes.lead), acao: 'admin.financeiro', campo: antes.id + ' · ' + tf.headers[tf.col[k]],
        antes: txt_(antes[k]), depois: txt_(novo[k]) });
    });
    if (logs.length) {
      muda.atualizadoEm = new Date();
      muda.atualizadoPor = u.email;
      escreverLinha_(tf, linha, muda);
      formatarFinanceiro_(tf, linha, 1);
      registrarLog_(logs);
      SpreadsheetApp.flush();
    }
  } finally {
    lock.releaseLock();
  }
  return acaoAdminFinanceiro_(u);
}

// ----------------------------------------------------------------------------
// admin.conciliarRecebimentos — confirmação bancária das matrículas recebidas (caixa de seleção)
// payload: { itens: [{ id, confirmado (bool), data ('aaaa-mm-dd' = data do crédito no banco) }] }
// Confirmado = situação Efetivado + data do crédito; desmarcar volta para Pendente.
// ----------------------------------------------------------------------------
function acaoAdminConciliarRecebimentos_(u, p) {
  exigirGestor_(u);
  const itens = Array.isArray(p.itens) ? p.itens : [];
  if (!itens.length) throw erro_('Nenhuma alteração para salvar.');
  if (itens.length > 500) throw erro_('Concilie no máximo 500 recebimentos por vez.');
  const lock = travar_();
  try {
    const tf = tabela_(ABA_FIN, FIN_COLS);
    const porId = {};
    tf.rows.forEach(function (r, i) {
      const id = String(val_(tf, r, 'id'));
      if (id) porId[id] = { linha: i + 2, o: linhaParaObj_(tf, r, FIN_COLS, true) };
    });
    const agora = new Date();
    const logs = [], gravar = [];
    itens.forEach(function (it) {
      const a = porId[String(it.id)];
      if (!a) throw erro_('Lançamento ' + it.id + ' não encontrado.', 404);
      const o = a.o;
      if (String(o.tipo) !== TIPO_RECEBIMENTO) throw erro_(o.id + ' não é um recebimento de matrícula.');
      if (String(o.situacao) === SIT_CANCELADO) throw erro_(o.id + ' está cancelado e não pode ser conciliado.');
      let muda;
      if (it.confirmado) {
        const s = String(it.data || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw erro_(o.id + ': informe a data do crédito no banco.');
        if (numOuNulo_(o.valor) === null) throw erro_(o.id + ': lançamento sem valor — informe o valor recebido.');
        if (String(o.situacao) === SIT_EFETIVADO && diaOuVazio_(o.dataPagamento) === s) return;
        muda = { situacao: SIT_EFETIVADO, dataPagamento: new Date(s + 'T12:00:00-03:00') };
      } else {
        if (String(o.situacao) !== SIT_EFETIVADO) return;
        muda = { situacao: SIT_PENDENTE, dataPagamento: '' };
      }
      Object.keys(muda).forEach(function (k) {
        if (igual_(o[k], muda[k])) return;
        logs.push({ usuario: u.email, lead: String(o.lead), acao: 'admin.conciliacao', campo: o.id + ' · ' + tf.headers[tf.col[k]],
          antes: txt_(o[k]), depois: txt_(muda[k]) });
      });
      muda.atualizadoEm = agora;
      muda.atualizadoPor = u.email;
      gravar.push({ linha: a.linha, muda: muda });
    });
    gravar.forEach(function (g) { escreverLinha_(tf, g.linha, g.muda); formatarFinanceiro_(tf, g.linha, 1); });
    registrarLog_(logs);
    if (gravar.length) SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return acaoAdminFinanceiro_(u);
}

// ----------------------------------------------------------------------------
// admin.salvarRegrasDevolucao — regras do edital (data-limite da desistência → % devolvido)
// payload: { regras: [{ curso ('Todos'|curso), ingresso ('Todos'|'Fev/2027'), ate: 'aaaa-mm-dd', pct: 0–100, obs }] }
// ----------------------------------------------------------------------------
function acaoAdminSalvarRegrasDevolucao_(u, p) {
  exigirGestor_(u);
  const ctx = contexto_();
  const cursos = [TODOS].concat(unicos_(ctx.cursos.map(function (c) { return c.curso; })));
  const ingressos = [TODOS].concat(unicos_(ctx.cursos.map(function (c) { return c.ingresso; }).filter(String)));
  const linhas = [], chaves = [];
  (Array.isArray(p.regras) ? p.regras : []).forEach(function (r, n) {
    const curso = String(r.curso || TODOS), ingresso = String(r.ingresso || TODOS);
    const ate = String(r.ate || '').trim();
    const rot = 'Regra ' + (n + 1);
    if (cursos.indexOf(curso) < 0) throw erro_(rot + ': curso inválido.');
    if (ingressos.indexOf(ingresso) < 0) throw erro_(rot + ': ingresso inválido.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ate)) throw erro_(rot + ': informe a data-limite da desistência.');
    const pct = numOuNulo_(String(r.pct === undefined || r.pct === null ? '' : r.pct).replace('%', '').trim());
    if (pct === null || pct < 0 || pct > 100) throw erro_(rot + ': % devolvido entre 0 e 100.');
    const chave = curso + '|' + ingresso + '|' + ate;
    if (chaves.indexOf(chave) >= 0) throw erro_(rot + ': regra repetida (mesmo curso, ingresso e data).');
    chaves.push(chave);
    linhas.push({ curso: curso, ingresso: ingresso, ate: new Date(ate + 'T12:00:00-03:00'), pct: pct / 100, obs: clean_(r.obs, 300) });
  });
  linhas.sort(function (a, b) { return a.curso.localeCompare(b.curso) || a.ingresso.localeCompare(b.ingresso) || a.ate - b.ate; });
  const lock = travar_();
  try {
    const t = tabela_(ABA_REGRAS_DEV, REGRA_DEV_COLS);
    const antes = lerRegrasDevolucao_();
    const fmt = function (r) {
      return r.curso + ' · ' + r.ingresso + ' · até ' + (r.ate ? fmtDia_(r.ate) : r.ateTxt) + ' · ' +
        (r.pct === null ? r.pctTxt : Math.round(r.pct * 1000) / 10 + '%');
    };
    const ultima = t.sh.getLastRow();
    const largura = t.headers.length;
    if (ultima >= 2) t.sh.getRange(2, 1, ultima - 1, largura).clearContent();
    const gravar = linhas.length ? linhas : [{ curso: TODOS, ingresso: TODOS, ate: '[PREENCHER]', pct: '[PREENCHER]',
      obs: '[PREENCHER: datas e % de devolução definidos no edital]' }];
    escreverLinhas_(t, 2, gravar);
    if (t.col.ate >= 0) t.sh.getRange(2, t.col.ate + 1, gravar.length, 1).setNumberFormat('dd/mm/yyyy');
    if (t.col.pct >= 0) t.sh.getRange(2, t.col.pct + 1, gravar.length, 1).setNumberFormat('0.##%');
    registrarLog_([logAdmin_(u, 'admin.regrasDevolucao', 'Regras de devolução', antes.map(fmt).join('; '),
      linhas.length ? linhas.map(fmt).join('; ') : '[PREENCHER]')]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return acaoAdminFinanceiro_(u); // recalcula as devoluções pendentes automáticas com as regras novas
}

// ----------------------------------------------------------------------------
// Resumo financeiro do dashboard (só números agregados por curso)
// `lista` = leads já filtrados (objetos de linhaParaLead_)
// ----------------------------------------------------------------------------
function resumoFinanceiroDash_(lista, ctx) {
  const lanc = {};
  if (ss_().getSheetByName(ABA_FIN)) {
    const tf = tabela_(ABA_FIN, FIN_COLS);
    tf.rows.forEach(function (r) {
      if (String(val_(tf, r, 'tipo')) !== TIPO_DEVOLUCAO || String(val_(tf, r, 'situacao')) === SIT_CANCELADO) return;
      lanc[String(val_(tf, r, 'lead'))] = { valor: numOuNulo_(val_(tf, r, 'valor')), situacao: String(val_(tf, r, 'situacao')) };
    });
  }
  const regras = lerRegrasDevolucao_();
  const porCurso = {};
  const novo = function (c) {
    return { curso: c, pagantes: 0, recebido: 0, desistentes: 0, aDevolver: 0, devolvido: 0, semRegra: 0, matriculadosSemValor: 0 };
  };
  lista.forEach(function (l) {
    const v = numOuNulo_(l.valorMatricula);
    const desist = l.etapa === ETAPA_DESISTENTE;
    const semValorMat = l.etapa === ETAPA_GANHO && v === null;
    if (v === null && !desist && !semValorMat) return;
    const c = porCurso[l.curso] || (porCurso[l.curso] = novo(l.curso));
    if (semValorMat) c.matriculadosSemValor++;
    if (v !== null) { c.pagantes++; c.recebido += v; }
    if (!desist) return;
    c.desistentes++;
    let dev = lanc[l.id];
    if (!dev) { const calc = calcDevolucao_(l, regras); dev = { valor: calc.valor, situacao: SIT_PENDENTE }; }
    if (dev.valor === null) { c.semRegra++; return; }
    if (dev.situacao === SIT_EFETIVADO) c.devolvido += dev.valor; else c.aDevolver += dev.valor;
  });
  const itens = ordenarCursos_(Object.keys(porCurso), ctx).map(function (k) {
    const c = porCurso[k];
    c.recebido = centavos_(c.recebido); c.aDevolver = centavos_(c.aDevolver); c.devolvido = centavos_(c.devolvido);
    c.liquido = centavos_(c.recebido - c.devolvido - c.aDevolver);
    return c;
  });
  const total = novo('Total');
  itens.forEach(function (c) {
    ['pagantes', 'recebido', 'desistentes', 'aDevolver', 'devolvido', 'semRegra', 'matriculadosSemValor'].forEach(function (k) { total[k] += c[k]; });
  });
  ['recebido', 'aDevolver', 'devolvido'].forEach(function (k) { total[k] = centavos_(total[k]); });
  total.liquido = centavos_(total.recebido - total.devolvido - total.aDevolver);
  return { itens: itens, total: total, regrasDefinidas: regras.some(function (r) { return r.ate && r.pct !== null; }) };
}

// ---- utilitários ----------------------------------------------------------------
/** Referência como texto (a planilha pode ter convertido "Desistência 05/02/2027" — mantém como veio). */
function refTxt_(v) { return v instanceof Date ? 'Desistência ' + fmtDia_(v) : String(v == null ? '' : v).trim(); }

function centavos_(n) { return Math.round(Number(n || 0) * 100) / 100; }
function fmtDia_(d) { return Utilities.formatDate(d, TZ, 'dd/MM/yyyy'); }
function diaOuVazio_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : ''; }
function fmtMoeda_(n) {
  const p = centavos_(n).toFixed(2).split('.');
  return 'R$ ' + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + p[1];
}
