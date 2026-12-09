/**
 * setup(): cria as abas e cabeçalhos que faltarem, SEM apagar nada.
 * Pode ser rodado quantas vezes quiser (é idempotente).
 */
function setup() {
  const ss = ss_();
  const rel = [];
  limparCaches_();

  // ---- Leads: acrescenta as colunas novas no final
  let leads = ss.getSheetByName(ABA.LEADS);
  if (!leads) {
    leads = ss.insertSheet(ABA.LEADS);
    garantirCabecalhos_(leads, Object.keys(LEAD_COLS).map(function (k) { return LEAD_COLS[k][0]; }), rel);
  } else {
    garantirCabecalhos_(leads, LEAD_NOVAS.map(function (k) { return LEAD_COLS[k][0]; }), rel, LEAD_COLS);
  }
  preencherVaziosLeads_(rel);

  // ---- Abas novas
  garantirAba_(ABA.INT, specCabecalhos_(INT_COLS), rel);
  garantirAba_(ABA.USERS, specCabecalhos_(USER_COLS), rel);
  garantirAba_(ABA.LOG, specCabecalhos_(LOG_COLS), rel);
  garantirAba_(ABA.CURSOS, specCabecalhos_(CURSO_COLS), rel);
  garantirAba_(ABA.LISTAS, [], rel);

  semearUsuarios_(rel);
  semearCursos_(rel);
  semearListas_(rel);
  semearParametros_(rel);
  corrigirIngressos_(rel);
  preencherTurnoCursos_(rel);

  // ---- Fase 5: financeiro e desistência
  limparCaches_();
  garantirEtapaDesistente_(rel);
  garantirAba_(ABA_FIN, specCabecalhos_(FIN_COLS), rel);
  garantirAba_(ABA_REGRAS_DEV, specCabecalhos_(REGRA_DEV_COLS), rel);
  semearFinanceiro_(rel);

  // ---- Fase 6: perfil Acadêmico (Secretaria)
  limparCaches_();
  validarPerfis_(rel);
  renomearEtapaDocs_(rel);
  garantirMotivoReprovado_(rel);
  migrarDataPagamento_(rel);

  limparCaches_();
  SpreadsheetApp.flush();
  const msg = rel.length ? rel.join('\n') : 'Nada a fazer: a planilha já está no formato do CRM.';
  Logger.log(msg);
  return msg;
}

/**
 * Colunas de ingresso (Leads e Cursos) em formato texto; valores que a planilha
 * converteu em data (01/02/2027) voltam a ser "Fev/2027".
 */
function corrigirIngressos_(rel) {
  [[ABA.LEADS, LEAD_COLS], [ABA.CURSOS, CURSO_COLS]].forEach(function (par) {
    const t = tabela_(par[0], par[1]);
    const c = t.col.ingresso;
    if (c < 0 || t.sh.getMaxRows() < 2) return;
    const faixa = t.sh.getRange(2, c + 1, t.sh.getMaxRows() - 1, 1);
    const vals = faixa.getValues();
    let n = 0;
    const novos = vals.map(function (r) {
      if (r[0] instanceof Date) { n++; return [ingressoTxt_(r[0])]; }
      return [r[0]];
    });
    faixa.setNumberFormat('@');
    if (n) {
      faixa.setValues(novos);
      rel.push(par[0] + ': ' + n + ' ingresso(s) que tinham virado data voltaram a texto (ex.: Fev/2027)');
    }
  });
}

/** Linhas de Cursos sem turno recebem "Noturno" (turno das turmas de 2027 no roteiro do CRM). */
function preencherTurnoCursos_(rel) {
  const t = tabela_(ABA.CURSOS, CURSO_COLS);
  if (t.col.turno < 0) return;
  let n = 0;
  t.rows.forEach(function (r, i) {
    if (val_(t, r, 'curso') && val_(t, r, 'turno') === '') { escreverLinha_(t, i + 2, { turno: 'Noturno' }); n++; }
  });
  if (n) rel.push('Cursos: ' + n + ' linha(s) com Turno = Noturno (acrescente linhas de Matutino se houver turma)');
}

function specCabecalhos_(spec) {
  return Object.keys(spec).map(function (k) { return spec[k][0]; });
}

function garantirAba_(nome, cabecalhos, rel) {
  let sh = ss_().getSheetByName(nome);
  if (!sh) {
    sh = ss_().insertSheet(nome);
    rel.push('Aba criada: ' + nome);
  }
  if (cabecalhos.length) garantirCabecalhos_(sh, cabecalhos, rel);
  return sh;
}

/**
 * Acrescenta no final da linha 1 os cabeçalhos que não existem.
 * Se `spec` for passado, um cabeçalho conta como existente quando qualquer nome alternativo existe.
 */
function garantirCabecalhos_(sh, cabecalhos, rel, spec) {
  const mapa = getColumnMap(sh);
  const alternativos = {};
  if (spec) Object.keys(spec).forEach(function (k) { alternativos[norm_(spec[k][0])] = spec[k]; });
  const faltam = cabecalhos.filter(function (h) {
    const nomes = alternativos[norm_(h)] || [h];
    return !nomes.some(function (n) { return mapa[norm_(n)] !== undefined; });
  });
  if (!faltam.length) return;
  const ultima = sh.getLastColumn();
  const precisa = ultima + faltam.length;
  if (sh.getMaxColumns() < precisa) sh.insertColumnsAfter(sh.getMaxColumns(), precisa - sh.getMaxColumns());
  sh.getRange(1, ultima + 1, 1, faltam.length).setValues([faltam]).setFontWeight('bold');
  if (sh.getFrozenRows() < 1) sh.setFrozenRows(1);
  rel.push('Aba ' + sh.getName() + ': colunas acrescentadas -> ' + faltam.join(', '));
}

/** Linhas antigas de Leads: preenche Versão, Etapa máxima, Data de entrada na etapa e Nº de tentativas vazios. */
function preencherVaziosLeads_(rel) {
  const t = tabela_(ABA.LEADS, LEAD_COLS);
  const etapas = lista_('Status do funil');
  let n = 0;
  t.rows.forEach(function (r, i) {
    if (!val_(t, r, 'id')) return;
    const v = {};
    if (val_(t, r, 'versao') === '') v.versao = 1;
    if (val_(t, r, 'etapaMax') === '') {
      const e = val_(t, r, 'etapa') || ETAPA_NOVO;
      v.etapaMax = etapaNegativa_(e) || etapas.indexOf(e) < 0 ? ETAPA_NOVO : e;
    }
    if (val_(t, r, 'dataEtapa') === '' && val_(t, r, 'dataHora') instanceof Date) v.dataEtapa = val_(t, r, 'dataHora');
    if (val_(t, r, 'tentativas') === '') v.tentativas = 0;
    if (Object.keys(v).length) { escreverLinha_(t, i + 2, v); n++; }
  });
  if (n) rel.push('Leads: ' + n + ' linha(s) antigas com Versão/Etapa máxima/Data da etapa/Tentativas preenchidas');
}

function semearUsuarios_(rel) {
  const t = tabela_(ABA.USERS, USER_COLS);
  if (t.rows.some(function (r) { return val_(t, r, 'email'); })) return;
  const dono = Session.getEffectiveUser().getEmail();
  if (!dono) return;
  escreverLinha_(t, 2, { email: dono.toLowerCase(), nome: '[PREENCHER: nome]', perfil: PERFIL_GESTOR, ativo: 'Sim' });
  const sh = t.sh;
  const regraPerfil = SpreadsheetApp.newDataValidation().requireValueInList(PERFIS, true).build();
  const regraSimNao = SpreadsheetApp.newDataValidation().requireValueInList(['Sim', 'Não'], true).build();
  sh.getRange(2, t.col.perfil + 1, 200, 1).setDataValidation(regraPerfil);
  sh.getRange(2, t.col.ativo + 1, 200, 1).setDataValidation(regraSimNao);
  rel.push('Usuarios: conta dona do script cadastrada como Gestor (complete o nome e cadastre a equipe)');
}

function semearCursos_(rel) {
  const t = tabela_(ABA.CURSOS, CURSO_COLS);
  if (t.rows.some(function (r) { return val_(t, r, 'curso'); })) return;
  const formasDireito = lista_('Forma de ingresso').filter(function (f) { return f !== CURSO_INDEFINIDO; }).join('; ');
  const limite = new Date(2027, 0, 31);
  const linhas = [
    { curso: 'Direito', ingresso: 'Fev/2027', ativo: 'Sim', vagas: 25, meta: 25, equilibrio: 21,
      dataLimite: limite, mensalidade: 2247.5, bolsa: 0.6, formas: formasDireito, edital: '[PREENCHER]' },
    { curso: 'Naturologia Aplicada', ingresso: 'Fev/2027', ativo: 'Sim', vagas: 25, meta: 25,
      equilibrio: '[PREENCHER]', dataLimite: limite, mensalidade: 2247.5, bolsa: 0.6,
      formas: '[PREENCHER: confirmar se são as mesmas do Direito]', edital: '[PREENCHER]' },
    { curso: 'Naturologia Aplicada', ingresso: 'Abr/2027', ativo: '[PREENCHER]', vagas: '[PREENCHER]',
      meta: '[PREENCHER]', equilibrio: '[PREENCHER]', dataLimite: '[PREENCHER]', mensalidade: 2247.5,
      bolsa: 0.6, formas: '[PREENCHER]', edital: '[PREENCHER]' }
  ];
  escreverLinhas_(t, 2, linhas);
  // Mensalidade com bolsa = fórmula (Mensalidade cheia × (1 − Bolsa))
  const cM = colLetra_(t.col.mensalidade), cB = colLetra_(t.col.bolsa);
  const formulas = linhas.map(function (_, i) {
    const r = i + 2;
    // fórmula sem separador de argumentos: funciona em planilha pt-BR (;) e en-US (,)
    return ['=' + cM + r + '*(1-' + cB + r + ')'];
  });
  t.sh.getRange(2, t.col.mensalidadeBolsa + 1, linhas.length, 1).setFormulas(formulas);
  t.sh.getRange(2, t.col.mensalidade + 1, 50, 1).setNumberFormat('"R$" #,##0.00');
  t.sh.getRange(2, t.col.mensalidadeBolsa + 1, 50, 1).setNumberFormat('"R$" #,##0.00');
  t.sh.getRange(2, t.col.bolsa + 1, 50, 1).setNumberFormat('0%');
  t.sh.getRange(2, t.col.dataLimite + 1, 50, 1).setNumberFormat('dd/mm/yyyy');
  rel.push('Cursos: linhas iniciais criadas (Direito Fev/2027; Naturologia Fev/2027 e Abr/2027 com [PREENCHER])');
}

function colLetra_(i0) {
  let n = i0 + 1, s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

const LISTAS_INICIAIS = {
  'Canais do contato': ['WhatsApp', 'Ligação', 'E-mail', 'Presencial', 'Outro'],
  'Resultados do contato': ['Sem resposta', 'Conversou', 'Deixou recado', 'Número errado', 'Pediu retorno',
    'Agendou visita ou entrevista', 'Inscreveu-se no processo seletivo', 'Matriculou', 'Desistiu'],
  'Temperaturas': ['Quente', 'Morno', 'Frio'],
  // canais de leads cadastrados à mão (os da landing page ficam em Config > "Como conheceu")
  'Canais de origem do CRM': ['Quero Bolsa', 'Educa Mais Brasil', 'Balcão', 'Evento'],
  // canais de origem contados como "Marketplace" no dashboard; os demais contam como "Próprio"
  'Canais marketplace': ['Quero Bolsa', 'Educa Mais Brasil'],
  // exigido quando o aluno passa para "Desistente" (editável em Administração > Listas)
  'Motivo da desistência': ['Questões financeiras', 'Mudança de cidade', 'Incompatibilidade de horário / trabalho',
    'Optou por outra instituição', 'Motivos pessoais ou de saúde', 'Não se identificou com o curso', 'Outro']
};
const OBJECOES_INICIAIS = [
  ['Ambos', ['Preço da mensalidade', 'Dúvida sobre a bolsa/edital', 'Horário das aulas', 'Distância/transporte',
    'Dúvida sobre autorização do MEC', 'Ainda não concluiu o ensino médio', 'Precisa consultar a família',
    'Prefere EAD', 'Comparando com outra faculdade', 'Receio de a turma não fechar',
    'Dúvida sobre transferência/aproveitamento de disciplinas', 'Outro']],
  ['Naturologia Aplicada', ['Não conhece a profissão de naturólogo', 'Dúvida sobre mercado de trabalho',
    'Dúvida sobre regulamentação da profissão', 'Formato modular não ficou claro']],
  ['Direito', ['Dúvida sobre exame da OAB (sem prometer aprovação)']]
];

function semearListas_(rel) {
  const sh = ss_().getSheetByName(ABA.LISTAS);
  Object.keys(LISTAS_INICIAIS).forEach(function (nome) {
    if (getColumnMap(sh)[norm_(nome)] !== undefined) return;
    const col = sh.getLastColumn() + 1;
    if (sh.getMaxColumns() < col) sh.insertColumnsAfter(sh.getMaxColumns(), col - sh.getMaxColumns());
    const vals = [nome].concat(LISTAS_INICIAIS[nome]).map(function (v) { return [v]; });
    sh.getRange(1, col, vals.length, 1).setValues(vals);
    sh.getRange(1, col).setFontWeight('bold');
    rel.push('Listas: lista "' + nome + '" criada');
  });
  if (getColumnMap(sh)[norm_('Objeção')] === undefined) {
    const col = sh.getLastColumn() + 1;
    if (sh.getMaxColumns() < col + 2) sh.insertColumnsAfter(sh.getMaxColumns(), col + 2 - sh.getMaxColumns());
    const vals = [['Objeção', 'Curso da objeção', 'Resposta sugerida']];
    OBJECOES_INICIAIS.forEach(function (g) {
      g[1].forEach(function (o) { vals.push([o, g[0], '']); });
    });
    sh.getRange(1, col, vals.length, 3).setValues(vals);
    sh.getRange(1, col, 1, 3).setFontWeight('bold');
    sh.getRange(2, col + 1, 200, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(['Ambos', 'Direito', 'Naturologia Aplicada'], true).build());
    rel.push('Listas: objeções iniciais criadas (coluna "Resposta sugerida" a preencher pelo gestor)');
  }
  if (sh.getFrozenRows() < 1) sh.setFrozenRows(1);
}

// ----------------------------------------------------------------------------
// Fase 6
// ----------------------------------------------------------------------------
/** Coluna Perfil da aba Usuarios aceita Atendente, Acadêmico e Gestor. */
function validarPerfis_(rel) {
  const t = tabela_(ABA.USERS, USER_COLS);
  if (t.col.perfil < 0) return;
  t.sh.getRange(2, t.col.perfil + 1, Math.max(200, t.sh.getMaxRows() - 1), 1)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(PERFIS, true).build());
}

/** "Entrega de documentação" → "Documentação entregue" na lista de etapas, em Leads e no histórico. */
function renomearEtapaDocs_(rel) {
  const local = acharColunaLista_('Status do funil');
  if (!local) return;
  const etapas = lista_('Status do funil');
  if (etapas.indexOf(ETAPA_DOCS_ANTIGA) >= 0 && etapas.indexOf(ETAPA_DOCS) < 0) {
    const col = local.sh.getRange(1, local.col + 1, Math.max(1, local.sh.getLastRow()), 1).getValues();
    col.forEach(function (r, i) {
      if (i > 0 && String(r[0]).trim() === ETAPA_DOCS_ANTIGA) local.sh.getRange(i + 1, local.col + 1).setValue(ETAPA_DOCS);
    });
    rel.push('Etapas: "' + ETAPA_DOCS_ANTIGA + '" renomeada para "' + ETAPA_DOCS + '"');
  }
  let n = 0;
  [[ABA.LEADS, LEAD_COLS, ['etapa', 'etapaMax']], [ABA.INT, INT_COLS, ['etapaAntes', 'etapaDepois']]].forEach(function (x) {
    const t = tabela_(x[0], x[1]);
    x[2].forEach(function (k) {
      const c = t.col[k];
      if (c < 0 || !t.rows.length) return;
      let mudou = false;
      const vals = t.rows.map(function (r) {
        if (String(r[c]) === ETAPA_DOCS_ANTIGA) { mudou = true; n++; return [ETAPA_DOCS]; }
        return [r[c]];
      });
      if (mudou) t.sh.getRange(2, c + 1, vals.length, 1).setValues(vals);
    });
  });
  if (n) rel.push('Leads/Interacoes: ' + n + ' célula(s) com a etapa renomeada para "' + ETAPA_DOCS + '"');
  limparCaches_();
}

/** Motivo de perda "Reprovado no vestibular" (só o Acadêmico usa). */
function garantirMotivoReprovado_(rel) {
  const local = acharColunaLista_('Motivo da perda');
  if (!local) { rel.push('ATENÇÃO: lista "Motivo da perda" não encontrada'); return; }
  const motivos = lista_('Motivo da perda');
  if (motivos.indexOf(MOTIVO_REPROVADO) >= 0) return;
  const col = local.sh.getRange(1, local.col + 1, Math.max(1, local.sh.getLastRow()), 1).getValues();
  let ultima = 0; // última linha preenchida da coluna (0-based); escreve logo abaixo, sem sobrescrever nada
  col.forEach(function (r, i) { if (String(r[0]).trim()) ultima = i; });
  local.sh.getRange(ultima + 2, local.col + 1).setValue(MOTIVO_REPROVADO);
  limparCaches_();
  rel.push('Motivo da perda: "' + MOTIVO_REPROVADO + '" incluído (uso exclusivo do Acadêmico)');
}

/** Leads antigos com valor pago: "Data do pagamento da matrícula" = "Data da matrícula". */
function migrarDataPagamento_(rel) {
  const t = tabela_(ABA.LEADS, LEAD_COLS);
  if (t.col.dataPagamento < 0) return;
  t.sh.getRange(2, t.col.dataPagamento + 1, t.sh.getMaxRows() - 1, 1).setNumberFormat('dd/mm/yyyy');
  let n = 0;
  t.rows.forEach(function (r, i) {
    if (!val_(t, r, 'id') || val_(t, r, 'dataPagamento') !== '' || numOuNulo_(val_(t, r, 'valorMatricula')) === null) return;
    const d = val_(t, r, 'dataMatricula');
    if (!(d instanceof Date)) return;
    escreverLinha_(t, i + 2, { dataPagamento: d });
    n++;
  });
  if (n) rel.push('Leads: ' + n + ' linha(s) com a data do pagamento copiada da data da matrícula');
}

/** Acrescenta "Desistente" na lista de etapas, logo depois de "Matriculado" (antes de "Perdido"). */
function garantirEtapaDesistente_(rel) {
  const local = acharColunaLista_('Status do funil');
  if (!local) { rel.push('ATENÇÃO: lista "Status do funil" não encontrada'); return; }
  const etapas = lista_('Status do funil');
  if (etapas.indexOf(ETAPA_DESISTENTE) >= 0) return;
  const i = etapas.indexOf(ETAPA_GANHO);
  if (i < 0) { rel.push('ATENÇÃO: "Matriculado" não está na lista de etapas; "Desistente" não foi incluída'); return; }
  const nova = etapas.slice(0, i + 1).concat([ETAPA_DESISTENTE]).concat(etapas.slice(i + 1));
  local.sh.getRange(2, local.col + 1, nova.length, 1).setValues(nova.map(function (e) { return [e]; }));
  limparCaches_();
  rel.push('Etapas: "' + ETAPA_DESISTENTE + '" incluída depois de "' + ETAPA_GANHO + '"');
}

/** Formatos e validações das abas do financeiro; regra de devolução inicial = [PREENCHER]. */
function semearFinanceiro_(rel) {
  const tl = tabela_(ABA.LEADS, LEAD_COLS);
  if (tl.col.valorMatricula >= 0) tl.sh.getRange(2, tl.col.valorMatricula + 1, tl.sh.getMaxRows() - 1, 1).setNumberFormat('"R$" #,##0.00');
  if (tl.col.dataDesistencia >= 0) tl.sh.getRange(2, tl.col.dataDesistencia + 1, tl.sh.getMaxRows() - 1, 1).setNumberFormat('dd/mm/yyyy');

  const tf = tabela_(ABA_FIN, FIN_COLS);
  if (tf.col.situacao < 0 || tf.col.tipo < 0 || tf.col.ingresso < 0) return;
  const n = Math.max(500, tf.sh.getMaxRows() - 1);
  if (tf.sh.getMaxRows() < n + 1) tf.sh.insertRowsAfter(tf.sh.getMaxRows(), n + 1 - tf.sh.getMaxRows());
  tf.sh.getRange(2, tf.col.situacao + 1, n, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(SITUACOES_FIN, true).build());
  tf.sh.getRange(2, tf.col.tipo + 1, n, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(TIPOS_FIN, true).build());
  tf.sh.getRange(2, tf.col.ingresso + 1, n, 1).setNumberFormat('@');
  formatarFinanceiro_(tf, 2, n);
  if (tf.sh.getFrozenRows() < 1) tf.sh.setFrozenRows(1);

  const tr = tabela_(ABA_REGRAS_DEV, REGRA_DEV_COLS);
  if (tr.sh.getFrozenRows() < 1) tr.sh.setFrozenRows(1);
  if (!tr.rows.some(function (r) { return r.some(function (c) { return String(c).trim(); }); })) {
    tr.sh.getRange(2, tr.col.ingresso + 1, 50, 1).setNumberFormat('@');
    escreverLinha_(tr, 2, { curso: TODOS, ingresso: TODOS, ate: '[PREENCHER]', pct: '[PREENCHER]',
      obs: '[PREENCHER: datas e % de devolução definidos no edital]' });
    rel.push('Regras de devolução: aba criada com [PREENCHER] (preencha pela Administração > Financeiro)');
  }
}

function semearParametros_(rel) {
  const sh = ss_().getSheetByName(ABA.CONFIG);
  if (!sh) { rel.push('ATENÇÃO: aba Config não encontrada'); return; }
  const mapa = getColumnMap(sh);
  let iP = mapa[norm_('Parâmetro')];
  if (iP === undefined) {
    iP = sh.getLastColumn() + 1; // deixa uma coluna em branco de separação
    sh.getRange(1, iP + 1, 1, 2).setValues([['Parâmetro', 'Valor']]).setFontWeight('bold');
  }
  const v = sh.getDataRange().getValues();
  const existentes = v.map(function (r) { return norm_(r[iP]); });
  let ultima = 1;
  for (let r = 1; r < v.length; r++) if (String(v[r][iP]).trim()) ultima = r + 1;
  const novos = CONFIG_PARAMS.filter(function (p) { return existentes.indexOf(norm_(p[0])) < 0; });
  if (!novos.length) return;
  sh.getRange(ultima + 1, iP + 1, novos.length, 2).setValues(novos);
  rel.push('Config: parâmetros acrescentados -> ' + novos.map(function (p) { return p[0]; }).join(', '));
}
