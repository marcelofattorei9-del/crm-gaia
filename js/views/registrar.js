// Formulário "Registrar contato" (o principal do sistema). O rascunho fica em memória por lead,
// então nada do que o atendente digitou se perde se der erro, se a sessão expirar ou se ele trocar de tela.
import { api } from '../api.js';
import * as store from '../store.js';
import { esc, opcoes, atalho, deInputLocal, deInputData, comBotao, etapaFechada, diaSP, tagDesistente as tagDesistenteLocal, $, $$ } from '../ui.js';

const rascunhos = new Map();

const ATALHOS = [
  { rotulo: 'Amanhã 9h', dias: 1, hora: 9 },
  { rotulo: 'Amanhã 19h', dias: 1, hora: 19 },
  { rotulo: 'Em 3 dias', dias: 3, hora: 10 },
  { rotulo: 'Próxima semana', dias: 7, hora: 10 }
];

function novoRascunho(lead, preset) {
  return {
    canal: '', resultado: '', objecoes: [], anotacao: '',
    novaEtapa: preset.etapa || lead.etapa || 'Novo',
    temperatura: lead.temperatura || '',
    curso: lead.curso || 'Ainda não sei', ingresso: lead.ingresso || '',
    motivoPerda: preset.motivoPerda || '', dataMatricula: '', mensalidadePaga: false,
    valorMatricula: valorTxt(lead.valorMatricula),
    dataPagamento: lead.dataPagamento ? diaSP(new Date(lead.dataPagamento)) : '',
    marketplace: lead.marketplaceMatricula || '',
    motivoDesistencia: '', dataDesistencia: diaSP(new Date()),
    proximaAcao: '', proximaData: ''
  };
}

/** Número da planilha → "1.234,56" para o campo de texto. */
function valorTxt(v) {
  if (v === '' || v === null || v === undefined || isNaN(Number(v))) return '';
  return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "1.234,56" / "1234.56" / "R$ 1.234" → número (ou null). */
function valorNum(s) {
  let t = String(s || '').replace(/^R\$\s*/i, '').trim();
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

const DESISTENTE = 'Desistente';
/** Etapas em que o aluno já pagou (de "Pagamento" até "Matriculado"). */
const comPagamento = (l) => l.etapasComPagamento || ['Matriculado'];
const pedeValor = (r, l) => comPagamento(l).includes(r.novaEtapa) || r.novaEtapa === DESISTENTE;
/** Lead que chegou por um canal marketplace (Quero Bolsa etc.). */
const origemMarketplace = (lead, l) => (l.canaisMarketplace || []).includes(lead.origem);
/** Pagamento já conciliado pelo financeiro: só o gestor altera valor e data. */
const pagamentoTravado = (lead) => !store.ehGestor() && lead.pagamento && lead.pagamento.status === 'conciliado';

/** Etapas: as da Secretaria (Aprovado, Documentação entregue, Matriculado) ficam desabilitadas para o atendente. */
function opcoesEtapa(l, r, lead) {
  const sec = l.etapasAcademico || [];
  const podeSec = store.ehAcademico();
  // atendente também não tira o aluno de "Matriculado" (só para "Desistente")
  const travadoMat = !podeSec && lead.etapa === 'Matriculado';
  return (l.etapas || []).map((e) => {
    const bloq = e !== lead.etapa && ((!podeSec && sec.includes(e)) || (travadoMat && e !== DESISTENTE));
    return `<option value="${esc(e)}"${e === r.novaEtapa ? ' selected' : ''}${bloq ? ' disabled' : ''}>${esc(e)}${!podeSec && sec.includes(e) ? ' (Secretaria)' : ''}</option>`;
  }).join('');
}

/** Situação do pagamento da matrícula, como o servidor calculou (ficha). */
function avisoPagamento(lead) {
  const p = lead.pagamento;
  if (!p) return '<p class="aviso">Pagamento da matrícula ainda não informado.</p>';
  if (p.status === 'marketplace') return `<p class="ok-pag">✓ Matrícula paga via ${esc(p.marketplace)} (sem conciliação).</p>`;
  if (p.status === 'conciliado') return `<p class="ok-pag">✓ Pagamento conciliado pelo financeiro${p.dataCredito ? ' (crédito em ' + esc(p.dataCredito.split('-').reverse().join('/')) + ')' : ''}.</p>`;
  return '<p class="aviso">⏳ Pagamento informado, aguardando a conciliação do financeiro. Sem ela não dá para marcar "Matriculado" (exceto matrícula via marketplace).</p>';
}

/** Rascunho do lead (cria se não existir). `preset.etapa` vem do Funil (mudança de etapa pelo cartão). */
export function rascunho(lead, preset = {}) {
  let r = rascunhos.get(lead.id);
  if (!r) { r = novoRascunho(lead, preset); rascunhos.set(lead.id, r); }
  else {
    if (preset.etapa) r.novaEtapa = preset.etapa;
    if (preset.motivoPerda) r.motivoPerda = preset.motivoPerda;
  }
  return r;
}

const fechada = etapaFechada;

function validar(r, lead, l) {
  const erros = [];
  const trocouCurso = r.curso !== (lead.curso || 'Ainda não sei');
  if (!r.canal) erros.push(['canal', 'Escolha o canal do contato.']);
  if (!r.resultado) erros.push(['resultado', 'Escolha o resultado do contato.']);
  if (!r.anotacao.trim()) {
    if (r.resultado === 'Conversou') erros.push(['anotacao', 'Escreva uma anotação sobre a conversa.']);
    else if (trocouCurso) erros.push(['anotacao', 'Explique na anotação o motivo da troca de curso.']);
    else if (lead.etapa === 'Perdido' && r.novaEtapa !== 'Perdido') erros.push(['anotacao', 'Para reabrir um lead perdido, escreva uma anotação.']);
    else if (r.novaEtapa === DESISTENTE) erros.push(['anotacao', 'Descreva na anotação como foi a desistência.']);
    else if (lead.etapa === DESISTENTE) erros.push(['anotacao', 'Para tirar um aluno de "Desistente", escreva uma anotação.']);
  }
  if (r.novaEtapa === DESISTENTE) {
    if (lead.etapa !== DESISTENTE && !comPagamento(l).includes(lead.etapa)) {
      erros.push(['novaEtapa', `Só vira "Desistente" quem já chegou a "${comPagamento(l)[0]}" ou depois. Quem desistiu antes de pagar vai para "Perdido".`]);
    }
    if (!r.motivoDesistencia) erros.push(['motivoDesistencia', 'Informe o motivo da desistência.']);
    if (!r.dataDesistencia) erros.push(['dataDesistencia', 'Informe a data da desistência.']);
  }
  if (pedeValor(r, l) && r.valorMatricula.trim() && valorNum(r.valorMatricula) === null) {
    erros.push(['valorMatricula', 'Valor recebido na matrícula inválido (ex.: 1.250,00).']);
  }
  const mk = !!r.marketplace;
  const entraPag = r.novaEtapa === l.etapaPagamento && lead.etapa !== l.etapaPagamento;
  if (!mk && ((r.novaEtapa === 'Matriculado' && lead.etapa !== 'Matriculado') || (entraPag && !origemMarketplace(lead, l)) ||
      (r.novaEtapa === DESISTENTE && lead.etapa !== DESISTENTE))) {
    if (!r.valorMatricula.trim()) erros.push(['valorMatricula', 'Informe o valor pago na matrícula (R$).']);
    if (r.novaEtapa !== DESISTENTE && !r.dataPagamento) erros.push(['dataPagamento', 'Informe a data do pagamento da matrícula.']);
  }
  if (!store.ehAcademico()) {
    const sec = l.etapasAcademico || [];
    if (r.novaEtapa !== lead.etapa && sec.includes(r.novaEtapa)) erros.push(['novaEtapa', `"${r.novaEtapa}" só pode ser marcado pela Secretaria (perfil Acadêmico).`]);
    if (r.novaEtapa === 'Perdido' && r.motivoPerda === l.motivoReprovado) erros.push(['motivoPerda', 'A reprovação no vestibular só pode ser registrada pela Secretaria.']);
  }
  const iObrig = l.etapas.indexOf(l.params.etapaCursoObrigatorio);
  if (r.novaEtapa !== 'Perdido' && iObrig >= 0 && l.etapas.indexOf(r.novaEtapa) >= iObrig && (!r.curso || r.curso === 'Ainda não sei')) {
    erros.push(['curso', `Defina o curso de interesse antes de passar para "${r.novaEtapa}".`]);
  }
  if (r.novaEtapa === 'Perdido' && !r.motivoPerda) erros.push(['motivoPerda', 'Informe o motivo da perda.']);
  if (r.novaEtapa === 'Matriculado') {
    if (!r.dataMatricula) erros.push(['dataMatricula', 'Informe a data da matrícula.']);
    if (!r.mensalidadePaga) erros.push(['mensalidadePaga', 'Para "Matriculado", a 1ª mensalidade precisa estar paga.']);
    if (!r.ingresso) erros.push(['ingresso', 'Informe o ingresso da matrícula.']);
  }
  if (!fechada(r.novaEtapa)) {
    if (!r.proximaAcao.trim()) erros.push(['proximaAcao', 'Diga qual é a próxima ação.']);
    if (!r.proximaData) erros.push(['proximaData', 'Agende a data e a hora da próxima ação.']);
  }
  return erros;
}

export function html(lead, l, preset = {}) {
  const r = rascunho(lead, preset);
  const cursosOp = (l.cursosAtivos || []).slice();
  if (lead.curso && !cursosOp.includes(lead.curso) && lead.curso !== 'Ainda não sei') cursosOp.push(lead.curso);
  cursosOp.push('Ainda não sei');
  const ingressos = (l.cursos || []).filter((c) => c.curso === r.curso && (c.ativo || c.ingresso === lead.ingresso)).map((c) => c.ingresso);
  const objs = (l.objecoes || []).filter((o) => o.curso === 'Ambos' || o.curso === r.curso);
  const trocou = r.curso !== (lead.curso || 'Ainda não sei');
  return `<form class="form-registrar" novalidate>
    <div class="erros" role="alert" hidden></div>

    <fieldset class="campo"><legend>Canal do contato <span class="obrig">*</span></legend>
      <div class="chips">${(l.canaisContato || []).map((c) => `<label class="chip"><input type="radio" name="canal" value="${esc(c)}"${r.canal === c ? ' checked' : ''}><span>${esc(c)}</span></label>`).join('')}</div>
    </fieldset>

    <label class="campo">Resultado <span class="obrig">*</span>
      <select name="resultado">${opcoes(l.resultados || [], r.resultado, 'Selecione')}</select></label>

    <fieldset class="campo"><legend>Objeções levantadas</legend>
      ${objs.length ? `<div class="chips">${objs.map((o) => `<label class="chip"><input type="checkbox" name="objecoes" value="${esc(o.objecao)}"${r.objecoes.includes(o.objecao) ? ' checked' : ''}><span>${esc(o.objecao)}</span></label>`).join('')}</div>` : '<p class="suave">Nenhuma objeção cadastrada para este curso.</p>'}
      <div class="respostas">${objs.filter((o) => r.objecoes.includes(o.objecao)).map((o) => `<p class="resposta"><strong>${esc(o.objecao)}:</strong> ${o.resposta ? esc(o.resposta) : '<span class="suave">resposta sugerida ainda não cadastrada pela coordenação</span>'}</p>`).join('')}</div>
    </fieldset>

    <label class="campo">Anotação ${r.resultado === 'Conversou' || trocou || r.novaEtapa === DESISTENTE || (lead.etapa === DESISTENTE && r.novaEtapa !== DESISTENTE) ? '<span class="obrig">*</span>' : ''}
      <textarea name="anotacao" rows="3" maxlength="2000" placeholder="O que foi conversado, interesse, dúvidas…">${esc(r.anotacao)}</textarea></label>

    <div class="grade-2">
      <label class="campo">Etapa
        <select name="novaEtapa">${opcoesEtapa(l, r, lead)}</select></label>
      <fieldset class="campo"><legend>Temperatura</legend>
        <div class="chips">${(l.temperaturas || []).map((t) => `<label class="chip"><input type="radio" name="temperatura" value="${esc(t)}"${r.temperatura === t ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>
      </fieldset>
    </div>

    <div class="grade-2">
      <label class="campo">Curso de interesse
        <select name="curso">${opcoes(cursosOp, r.curso)}</select></label>
      <label class="campo">Ingresso pretendido
        <select name="ingresso">${opcoes(ingressos, r.ingresso, ingressos.length ? 'Selecione' : '—')}</select></label>
    </div>
    ${trocou ? `<p class="aviso">Troca de curso: ${esc(lead.curso || 'sem curso')} → ${esc(r.curso)}. Explique o motivo na anotação.</p>` : ''}

    ${r.novaEtapa === 'Perdido' ? `<label class="campo">Motivo da perda <span class="obrig">*</span>
      <select name="motivoPerda">${opcoes((l.motivosPerda || []).filter((m) => store.ehAcademico() || m !== l.motivoReprovado || m === r.motivoPerda), r.motivoPerda, 'Selecione')}</select></label>` : ''}

    ${r.novaEtapa === 'Matriculado' ? `<div class="grade-2">
      <label class="campo">Data da matrícula <span class="obrig">*</span>
        <input type="date" name="dataMatricula" value="${esc(r.dataMatricula)}"></label>
      <label class="campo campo-check"><input type="checkbox" name="mensalidadePaga"${r.mensalidadePaga ? ' checked' : ''}> 1ª mensalidade paga <span class="obrig">*</span></label>
    </div>` : ''}

    ${r.novaEtapa === DESISTENTE ? `<div class="painel aviso-desistente">
      <p>${tagDesistenteLocal()} O aluno desistiu depois de pagar. A devolução é calculada pelas regras do edital (datas e %) e aparece para o gestor em Administração › Financeiro.</p>
      <div class="grade-2">
        <label class="campo">Motivo da desistência <span class="obrig">*</span>
          <select name="motivoDesistencia">${opcoes(l.motivosDesistencia || [], r.motivoDesistencia, 'Selecione')}</select></label>
        <label class="campo">Data da desistência <span class="obrig">*</span>
          <input type="date" name="dataDesistencia" value="${esc(r.dataDesistencia)}"></label>
      </div>
    </div>` : ''}

    ${pedeValor(r, l) ? (() => {
      const obrig = !r.marketplace && (r.novaEtapa === 'Matriculado' || (r.novaEtapa === l.etapaPagamento && !origemMarketplace(lead, l)) ||
        (r.novaEtapa === DESISTENTE && lead.etapa !== DESISTENTE));
      const trava = pagamentoTravado(lead) ? ' readonly title="Pagamento já conciliado: só o gestor altera"' : '';
      const mkOps = l.canaisMarketplace || [];
      return `<fieldset class="campo painel-pagamento"><legend>Pagamento da matrícula</legend>
      ${lead.pagamento || comPagamento(l).includes(lead.etapa) ? avisoPagamento(lead) : ''}
      ${store.ehAcademico() ? `<label class="campo">Matrícula paga em marketplace?
        <select name="marketplace">${opcoes(mkOps, r.marketplace, 'Não, paga à faculdade')}</select>
        <span class="dica">Comissão da plataforma: sem recebimento nem devolução no caixa da faculdade.</span></label>` :
        (r.marketplace ? `<p class="suave">Matrícula paga via ${esc(r.marketplace)} (marcado pela Secretaria).</p>` : '')}
      ${r.marketplace ? '' : `<div class="grade-2">
        <label class="campo">Valor pago (R$)${obrig ? ' <span class="obrig">*</span>' : ''}
          <input type="text" name="valorMatricula" inputmode="decimal" autocomplete="off" placeholder="Ex.: 1.250,00" value="${esc(r.valorMatricula)}"${trava}></label>
        <label class="campo">Data do pagamento${obrig && r.novaEtapa !== DESISTENTE ? ' <span class="obrig">*</span>' : ''}
          <input type="date" name="dataPagamento" value="${esc(r.dataPagamento)}"${trava}></label>
      </div>`}
    </fieldset>`;
    })() : ''}

    ${!fechada(r.novaEtapa) ? `<fieldset class="campo proxima"><legend>Próxima ação <span class="obrig">*</span></legend>
      <input type="text" name="proximaAcao" maxlength="200" placeholder="Ex.: enviar o edital da bolsa e ligar" value="${esc(r.proximaAcao)}" aria-label="O que fazer">
      <div class="atalhos">${ATALHOS.map((a, i) => `<button type="button" class="btn btn-pequeno" data-atalho="${i}">${esc(a.rotulo)}</button>`).join('')}</div>
      <input type="datetime-local" name="proximaData" value="${esc(r.proximaData)}" aria-label="Data e hora da próxima ação">
    </fieldset>` : ''}

    <div class="acoes-form">
      <button type="submit" class="btn btn-primario">Salvar contato</button>
      <button type="button" class="btn btn-texto" data-acao="descartar">Limpar formulário</button>
    </div>
  </form>`;
}

/**
 * Liga os eventos. `redesenhar()` recria o formulário (mudança de etapa/curso);
 * `aoSalvar(ficha)` recebe a ficha atualizada; `aoConflito()` recarrega a ficha mantendo o rascunho.
 */
export function ligar(form, lead, l, { redesenhar, aoSalvar, aoConflito }) {
  const r = rascunho(lead);
  const ler = () => {
    const fd = new FormData(form);
    r.canal = fd.get('canal') || '';
    r.resultado = fd.get('resultado') || '';
    r.objecoes = fd.getAll('objecoes');
    r.anotacao = fd.get('anotacao') || '';
    r.novaEtapa = fd.get('novaEtapa') || r.novaEtapa;
    r.temperatura = fd.get('temperatura') || '';
    r.curso = fd.get('curso') || r.curso;
    r.ingresso = fd.get('ingresso') || '';
    if (form.motivoPerda) r.motivoPerda = fd.get('motivoPerda') || '';
    if (form.dataMatricula) r.dataMatricula = fd.get('dataMatricula') || '';
    if (form.mensalidadePaga) r.mensalidadePaga = form.mensalidadePaga.checked;
    if (form.valorMatricula) r.valorMatricula = fd.get('valorMatricula') || '';
    if (form.dataPagamento) r.dataPagamento = fd.get('dataPagamento') || '';
    if (form.marketplace) r.marketplace = fd.get('marketplace') || '';
    if (form.motivoDesistencia) r.motivoDesistencia = fd.get('motivoDesistencia') || '';
    if (form.dataDesistencia) r.dataDesistencia = fd.get('dataDesistencia') || '';
    if (form.proximaAcao) r.proximaAcao = fd.get('proximaAcao') || '';
    if (form.proximaData) r.proximaData = fd.get('proximaData') || '';
  };
  form.addEventListener('input', ler);
  form.addEventListener('change', (ev) => {
    ler();
    const n = ev.target.name;
    if (n === 'novaEtapa' || n === 'curso' || n === 'objecoes' || n === 'resultado' || n === 'marketplace') {
      if (n === 'curso') {
        const ok = (l.cursos || []).some((c) => c.curso === r.curso && c.ingresso === r.ingresso);
        if (!ok) r.ingresso = '';
        r.objecoes = r.objecoes.filter((o) => (l.objecoes || []).some((x) => x.objecao === o && (x.curso === 'Ambos' || x.curso === r.curso)));
      }
      redesenhar(n, ev.target.value);
    }
  });
  $$('[data-atalho]', form).forEach((b) => b.addEventListener('click', () => {
    const a = ATALHOS[Number(b.dataset.atalho)];
    form.proximaData.value = atalho(a.dias, a.hora);
    ler();
  }));
  $('[data-acao="descartar"]', form).addEventListener('click', () => {
    rascunhos.delete(lead.id);
    redesenhar();
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ler();
    const caixa = $('.erros', form);
    $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
    const erros = validar(r, lead, l);
    if (erros.length) {
      caixa.hidden = false;
      caixa.innerHTML = `<p><strong>Confira antes de salvar:</strong></p><ul>${erros.map((e) => `<li>${esc(e[1])}</li>`).join('')}</ul>`;
      erros.forEach(([nome]) => { const el = form.elements[nome]; if (el && el.setAttribute) el.setAttribute('aria-invalid', 'true'); });
      caixa.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    caixa.hidden = true;
    const payload = {
      id: lead.id, versao: lead.versao, canal: r.canal, resultado: r.resultado, objecoes: r.objecoes,
      anotacao: r.anotacao, novaEtapa: r.novaEtapa, temperatura: r.temperatura,
      proximaAcao: fechada(r.novaEtapa) ? '' : r.proximaAcao,
      proximaData: fechada(r.novaEtapa) ? '' : deInputLocal(r.proximaData),
      motivoPerda: r.novaEtapa === 'Perdido' ? r.motivoPerda : '',
      dataMatricula: r.novaEtapa === 'Matriculado' ? deInputData(r.dataMatricula) : '',
      mensalidadePaga: r.novaEtapa === 'Matriculado' && r.mensalidadePaga ? 'Sim' : '',
      motivoDesistencia: r.novaEtapa === DESISTENTE ? r.motivoDesistencia : '',
      dataDesistencia: r.novaEtapa === DESISTENTE ? deInputData(r.dataDesistencia) : ''
    };
    if (pedeValor(r, l) && r.valorMatricula.trim() && r.valorMatricula !== valorTxt(lead.valorMatricula)) {
      payload.valorMatricula = valorNum(r.valorMatricula);
    }
    const dataPag0 = lead.dataPagamento ? diaSP(new Date(lead.dataPagamento)) : '';
    if (pedeValor(r, l) && !r.marketplace && r.dataPagamento && r.dataPagamento !== dataPag0) {
      payload.dataPagamento = deInputData(r.dataPagamento);
    }
    if (store.ehAcademico() && pedeValor(r, l) && r.marketplace !== (lead.marketplaceMatricula || '')) payload.marketplace = r.marketplace;
    if (r.curso !== (lead.curso || 'Ainda não sei')) payload.curso = r.curso;
    if (r.ingresso !== (lead.ingresso || '')) payload.ingresso = r.ingresso;
    const botao = $('button[type="submit"]', form);
    try {
      const ficha = await comBotao(botao, 'Salvando…', () => api('registrarInteracao', payload));
      rascunhos.delete(lead.id);
      store.invalidarLeads();
      aoSalvar(ficha);
    } catch (e) {
      caixa.hidden = false;
      if (e.code === 409) {
        caixa.innerHTML = `<p>${esc(e.message)}</p><p>O que você digitou continua aqui.</p><button type="button" class="btn" data-acao="recarregar-ficha">Recarregar a ficha</button>`;
        $('[data-acao="recarregar-ficha"]', caixa).addEventListener('click', aoConflito);
      } else {
        caixa.innerHTML = `<p>${esc(e.message)}</p><p>O que você digitou continua aqui. Clique em “Tentar de novo”.</p>`;
        botao.textContent = 'Tentar de novo';
      }
      caixa.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

export function temRascunho(id) { return rascunhos.has(id); }
