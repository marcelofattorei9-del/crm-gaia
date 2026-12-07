// Administração (só gestor — o servidor também confere): usuários, redistribuição de leads,
// cursos/ingressos, listas, objeções, parâmetros da Config e pedido de exclusão LGPD.
import * as store from '../store.js';
import { api } from '../api.js';
import { tagsVencido } from './fila.js';
import { esc, carregando, opcoes, toast, comBotao, cursoTag, etapaBadge, data, moeda, etapaFechada, $, $$ } from '../ui.js';

const ABAS = [
  { id: 'usuarios', rotulo: 'Usuários' },
  { id: 'redistribuir', rotulo: 'Redistribuir leads' },
  { id: 'comissoes', rotulo: 'Comissões' },
  { id: 'financeiro', rotulo: 'Financeiro' },
  { id: 'cursos', rotulo: 'Cursos e ingressos' },
  { id: 'listas', rotulo: 'Listas' },
  { id: 'objecoes', rotulo: 'Objeções' },
  { id: 'parametros', rotulo: 'Parâmetros' },
  { id: 'lgpd', rotulo: 'Exclusão LGPD' }
];
const PARAMS_ETAPA = ['Etapa a partir da qual o curso é obrigatório', 'Etapa de início do processo seletivo'];

let aba = 'usuarios';
let dados = null;        // resposta de admin.dados
let editandoUsuario = null;
const red = { resp: '', curso: '', etapa: '', situacao: '', busca: '', marcados: new Set(), para: '' };
let lgpdBusca = '', lgpdAlvo = null;
let fin = null;          // resposta de admin.financeiro (carregada ao abrir Comissões/Financeiro)
const finF = { tipo: '', atendente: '', situacao: '', busca: '' };
let regrasRascunho = null;
let vivoAtual = () => true;

const ehPreencher = (v) => /\[PREENCHER/i.test(String(v || ''));
const nomeU = (u) => (u.nome && !ehPreencher(u.nome) ? u.nome : u.email);

export async function render(main, rota, vivo) {
  if (!store.ehGestor()) {
    main.innerHTML = '<h1>Administração</h1><p class="aviso">Esta área é só para o gestor.</p>';
    return;
  }
  if (ABAS.some((a) => a.id === rota.id)) aba = rota.id;
  vivoAtual = vivo;
  fin = null; // sempre recalcula o financeiro ao entrar na Administração
  regrasRascunho = null;
  main.innerHTML = carregando('Carregando a administração…');
  const [d, l, leads] = await Promise.all([api('admin.dados'), store.listas(), store.leads()]);
  if (!vivo()) return;
  dados = d;
  desenhar(main, l, leads);
}

function desenhar(main, l, leads) {
  const esperaFin = (aba === 'comissoes' || aba === 'financeiro') && !fin;
  const corpo = esperaFin ? carregando('Atualizando o financeiro…') : {
    usuarios: telaUsuarios, redistribuir: telaRedistribuir, comissoes: telaComissoes, financeiro: telaFinanceiro,
    cursos: telaCursos, listas: telaListas, objecoes: telaObjecoes, parametros: telaParametros, lgpd: telaLgpd
  }[aba](l, leads);
  main.innerHTML = `
    <div class="cabecalho-tela"><h1>Administração</h1></div>
    <p class="suave">Toda alteração feita aqui fica registrada no Log da planilha (quem, quando, antes → depois).</p>
    <div class="abas" role="tablist" aria-label="Seções da administração">
      ${ABAS.map((a) => `<button type="button" role="tab" id="aba-${a.id}" aria-controls="painel-adm" aria-selected="${a.id === aba}" tabindex="${a.id === aba ? 0 : -1}" data-aba="${a.id}">${esc(a.rotulo)}</button>`).join('')}
    </div>
    <section id="painel-adm" role="tabpanel" aria-labelledby="aba-${aba}" class="adm-painel">${corpo}</section>`;
  ligarAbas(main, l, leads);
  const sel = $('[aria-selected="true"]', main); // no celular as abas rolam de lado: mantém a atual visível
  if (sel) sel.parentElement.scrollLeft = Math.max(0, sel.offsetLeft - sel.parentElement.offsetLeft - 16);
  if (esperaFin) { carregarFin(main, l, leads); return; }
  ({ usuarios: ligarUsuarios, redistribuir: ligarRedistribuir, comissoes: ligarComissoes, financeiro: ligarFinanceiro,
    cursos: ligarCursos, listas: ligarListas, objecoes: ligarObjecoes, parametros: ligarParametros, lgpd: ligarLgpd })[aba](main, l, leads);
}

/** Comissões e Financeiro: busca admin.financeiro (o servidor gera os lançamentos que faltam). */
async function carregarFin(main, l, leads) {
  const pedida = aba;
  try {
    fin = await api('admin.financeiro');
    if (fin.sincronizacao && fin.sincronizacao.gerados) toast(`${fin.sincronizacao.gerados} lançamento(s) novo(s) gerado(s) a partir das matrículas e desistências.`);
  } catch (e) {
    toast(e.message, 'erro');
    const p = $('#painel-adm', main);
    if (p && aba === pedida) p.innerHTML = `<div class="erro-bloco" role="alert"><p>${esc(e.message)}</p></div>`;
    return;
  }
  if (!vivoAtual() || aba !== pedida) return; // o usuário saiu da tela ou trocou de aba
  const focoNaAba = document.activeElement && document.activeElement.getAttribute('role') === 'tab';
  desenhar(main, l, leads);
  if (focoNaAba) $('#aba-' + aba, main).focus();
}

function ligarAbas(main, l, leads) {
  const botoes = $$('[role="tab"]', main);
  botoes.forEach((b, i) => {
    b.addEventListener('click', () => { aba = b.dataset.aba; history.replaceState(null, '', '#/admin/' + aba); desenhar(main, l, leads); $('#aba-' + aba, main).focus(); });
    b.addEventListener('keydown', (ev) => {
      const passo = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: botoes.length - 1 - i }[ev.key];
      if (passo === undefined) return;
      ev.preventDefault();
      const alvo = botoes[(i + passo + botoes.length) % botoes.length];
      alvo.click();
    });
  });
}

/** Salva, recebe os dados novos e redesenha a aba atual. */
async function salvar(botao, acao, payload, main, l, leads, msg) {
  try {
    const r = await comBotao(botao, 'Salvando…', () => api(acao, payload));
    if (r && r.usuarios) dados = r;
    const l2 = await store.listas(true).catch(() => l);
    toast(msg || 'Alteração salva.');
    desenhar(main, l2, leads);
    return true;
  } catch (e) {
    toast(e.message, 'erro');
    return false;
  }
}

// ---------------------------------------------------------------------------
// Usuários
// ---------------------------------------------------------------------------
function telaUsuarios() {
  const u = editandoUsuario;
  const cursos = dados.cursosNomes;
  const linhas = dados.usuarios.map((x) => `<tr>
      <th scope="row">${esc(nomeU(x))}${ehPreencher(x.nome) ? ' <span class="preencher">[PREENCHER nome]</span>' : ''}<br><span class="suave">${esc(x.email)}</span></th>
      <td>${esc(x.perfil)}</td>
      <td>${x.ativo ? '<span class="status status-bom"><span aria-hidden="true">●</span> Ativo</span>' : '<span class="status status-neutro"><span aria-hidden="true">○</span> Inativo</span>'}</td>
      <td>${x.meta === null || x.meta === '' ? '—' : esc(x.meta)}</td>
      <td>${esc(x.cursoRestrito || 'Todos')}</td>
      <td><button type="button" class="btn btn-pequeno" data-editar="${esc(x.email)}" aria-label="Editar ${esc(nomeU(x))}">Editar</button></td>
    </tr>`).join('');
  return `
    <h2>Usuários</h2>
    <p class="suave">Ninguém é apagado: para tirar o acesso, desmarque "Ativo". O e-mail é a conta Google usada no login.</p>
    <div class="tabela-rolagem"><table class="dash-tabela adm-tabela">
      <caption class="sr">Usuários do CRM</caption>
      <thead><tr><th scope="col">Nome / e-mail</th><th scope="col">Perfil</th><th scope="col">Situação</th><th scope="col">Meta individual</th><th scope="col">Curso restrito</th><th scope="col"><span class="sr">Ações</span></th></tr></thead>
      <tbody>${linhas}</tbody>
    </table></div>
    <form class="painel adm-form" id="form-usuario" novalidate>
      <h3>${u ? 'Editar usuário' : 'Cadastrar usuário'}</h3>
      <div class="grade-2">
        <label class="campo">E-mail Google <input type="email" name="email" required autocomplete="off" value="${esc(u ? u.email : '')}" ${u ? 'readonly aria-readonly="true"' : ''}></label>
        <label class="campo">Nome <input type="text" name="nome" required maxlength="80" value="${esc(u && !ehPreencher(u.nome) ? u.nome : '')}"></label>
        <label class="campo">Perfil <select name="perfil">${opcoes(dados.perfis, u ? u.perfil : 'Atendente')}</select></label>
        <label class="campo">Meta individual de matrículas <input type="number" name="meta" min="0" step="1" inputmode="numeric" value="${esc(u && u.meta !== null ? u.meta : '')}"></label>
        <label class="campo">Restringir a um curso <select name="cursoRestrito">${opcoes(cursos, u ? u.cursoRestrito : '', 'Todos os cursos')}</select></label>
        <label class="campo campo-check"><input type="checkbox" name="ativo" ${!u || u.ativo ? 'checked' : ''}> Ativo (pode entrar no CRM)</label>
      </div>
      <div class="acoes-form">
        <button type="submit" class="btn btn-primario">${u ? 'Salvar alterações' : 'Cadastrar'}</button>
        ${u ? '<button type="button" class="btn btn-texto" data-acao="cancelar">Cancelar edição</button>' : ''}
      </div>
    </form>`;
}

function ligarUsuarios(main, l, leads) {
  $$('[data-editar]', main).forEach((b) => b.addEventListener('click', () => {
    editandoUsuario = dados.usuarios.find((x) => x.email === b.dataset.editar) || null;
    desenhar(main, l, leads);
    $('#form-usuario [name="nome"]', main).focus();
  }));
  const cancelar = $('[data-acao="cancelar"]', main);
  if (cancelar) cancelar.addEventListener('click', () => { editandoUsuario = null; desenhar(main, l, leads); });
  $('#form-usuario', main).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget;
    const payload = {
      novo: !editandoUsuario, email: f.email.value.trim(), nome: f.nome.value.trim(), perfil: f.perfil.value,
      meta: f.meta.value === '' ? '' : Number(f.meta.value), cursoRestrito: f.cursoRestrito.value, ativo: f.ativo.checked
    };
    if (!payload.email || !payload.nome) { toast('Preencha e-mail e nome.', 'erro'); return; }
    const ok = await salvar(f.querySelector('[type="submit"]'), 'admin.salvarUsuario', payload, main, l, leads,
      editandoUsuario ? 'Usuário atualizado.' : 'Usuário cadastrado.');
    if (ok) { editandoUsuario = null; desenhar(main, store.listasAtuais() || l, leads); }
  });
}

// ---------------------------------------------------------------------------
// Redistribuir leads
// ---------------------------------------------------------------------------
function leadsFiltrados(leads) {
  const b = red.busca.trim().toLowerCase();
  return leads.filter((x) => {
    const resp = String(x.responsavel || '').toLowerCase();
    if (red.resp === '__sem' ? resp : red.resp && resp !== red.resp) return false;
    if (red.curso && (x.curso || 'Ainda não sei') !== red.curso) return false;
    if (red.etapa === '__abertos' ? etapaFechada(x.etapa) : red.etapa && x.etapa !== red.etapa) return false;
    if (red.situacao === 'vencidos' && !(x.flags && (x.flags.slaEstourado || x.flags.atrasado))) return false;
    if (red.situacao === 'sla' && !(x.flags && x.flags.slaEstourado)) return false;
    if (red.situacao === 'atrasado' && !(x.flags && x.flags.atrasado)) return false;
    if (b && ![x.nome, x.id].join(' ').toLowerCase().includes(b)) return false;
    return true;
  }).sort((a, c) => peso(c) - peso(a) || String(a.dataHora).localeCompare(String(c.dataHora)));
}

/** SLA vencido primeiro, depois ação vencida, depois o resto (mais antigos primeiro). */
function peso(x) { const f = x.flags || {}; return (f.slaEstourado ? 2 : 0) + (f.atrasado ? 1 : 0); }

function telaRedistribuir(l, leads) {
  const usuarios = dados.usuarios.map((u) => ({ valor: u.email, rotulo: nomeU(u) + (u.ativo ? '' : ' (inativo)') }));
  const ativos = dados.usuarios.filter((u) => u.ativo).map((u) => ({ valor: u.email, rotulo: nomeU(u) + (u.cursoRestrito ? ' · só ' + u.cursoRestrito : '') }));
  const lista = leadsFiltrados(leads);
  const visiveis = new Set(lista.map((x) => x.id));
  [...red.marcados].forEach((id) => { if (!visiveis.has(id)) red.marcados.delete(id); });
  const n = red.marcados.size;
  const todosMarcados = lista.length > 0 && lista.every((x) => red.marcados.has(x.id));
  const nomes = Object.fromEntries(dados.usuarios.map((u) => [u.email, nomeU(u)]));
  return `
    <h2>Redistribuir leads</h2>
    <p class="suave">Marque um ou mais leads e escolha quem passa a atendê-los. Só leads na etapa "Novo" podem voltar para a fila sem responsável.</p>
    <div class="filtros">
      <label>Responsável atual<select data-r="resp">${opcoes([{ valor: '__sem', rotulo: 'Sem responsável' }].concat(usuarios), red.resp, 'Todos')}</select></label>
      <label>Curso<select data-r="curso">${opcoes(store.cursosDoFiltro(l), red.curso, 'Todos')}</select></label>
      <label>Situação<select data-r="situacao">${opcoes([{ valor: 'vencidos', rotulo: 'Vencidos (SLA ou ação)' }, { valor: 'sla', rotulo: 'SLA vencido' }, { valor: 'atrasado', rotulo: 'Ação vencida' }], red.situacao, 'Todas')}</select></label>
      <label>Etapa<select data-r="etapa">${opcoes([{ valor: '__abertos', rotulo: 'Em aberto (não fechados)' }].concat(l.etapas || []), red.etapa, 'Todas')}</select></label>
      <label>Buscar nome ou ID<input type="search" data-r="busca" value="${esc(red.busca)}" autocomplete="off"></label>
    </div>
    <div class="painel adm-barra-lote">
      <label class="campo-check"><input type="checkbox" id="marcar-todos" ${todosMarcados ? 'checked' : ''} ${lista.length ? '' : 'disabled'}> Marcar os ${lista.length} lead(s) listados</label>
      <label class="filtro-inline">Passar para<select id="red-para">${opcoes([{ valor: '__fila', rotulo: 'Devolver para a fila (sem responsável)' }].concat(ativos), red.para, 'Escolha…')}</select></label>
      <button type="button" class="btn btn-primario" id="red-aplicar" ${n ? '' : 'disabled'}>Redistribuir ${n} lead(s)</button>
    </div>
    ${lista.length ? `<ul class="adm-leads">${lista.slice(0, 300).map((x) => `<li>
        <label class="adm-lead">
          <input type="checkbox" data-id="${esc(x.id)}" ${red.marcados.has(x.id) ? 'checked' : ''}>
          <span class="adm-lead-nome">${esc(x.nome)} <span class="suave">${esc(x.id)}</span></span>
          <span class="cartao-tags">${tagsVencido(x)}${cursoTag(x.curso, x.ingresso)} ${etapaBadge(x.etapa, l.etapas)}</span>
          <span class="suave">${x.responsavel ? esc(nomes[String(x.responsavel).toLowerCase()] || x.responsavel) : 'Sem responsável'}</span>
        </label></li>`).join('')}</ul>
      ${lista.length > 300 ? '<p class="aviso">Mostrando os 300 primeiros. Use os filtros para reduzir a lista.</p>' : ''}`
      : '<p class="vazio">Nenhum lead com esses filtros.</p>'}`;
}

function ligarRedistribuir(main, l, leads) {
  $$('[data-r]', main).forEach((s) => s.addEventListener(s.tagName === 'INPUT' ? 'input' : 'change', () => {
    red[s.dataset.r] = s.value;
    const foco = s.tagName === 'INPUT' ? s.selectionStart : null;
    desenhar(main, l, leads);
    if (foco !== null) { const i = $('[data-r="busca"]', main); i.focus(); i.setSelectionRange(foco, foco); }
  }));
  $$('[data-id]', main).forEach((c) => c.addEventListener('change', () => {
    if (c.checked) red.marcados.add(c.dataset.id); else red.marcados.delete(c.dataset.id);
    atualizarLote(main, leads);
  }));
  $('#marcar-todos', main).addEventListener('change', (ev) => {
    const lista = leadsFiltrados(leads).slice(0, 300);
    lista.forEach((x) => { if (ev.target.checked) red.marcados.add(x.id); else red.marcados.delete(x.id); });
    $$('[data-id]', main).forEach((c) => { c.checked = red.marcados.has(c.dataset.id); });
    atualizarLote(main, leads);
  });
  $('#red-para', main).addEventListener('change', (ev) => { red.para = ev.target.value; });
  $('#red-aplicar', main).addEventListener('click', async (ev) => {
    if (!red.para) { toast('Escolha para quem passar os leads.', 'erro'); $('#red-para', main).focus(); return; }
    try {
      const r = await comBotao(ev.currentTarget, 'Redistribuindo…', () =>
        api('admin.redistribuir', { ids: [...red.marcados], para: red.para === '__fila' ? '' : red.para }));
      red.marcados.clear();
      store.invalidarLeads();
      const novos = await store.leads(true);
      toast(`${r.movidos} lead(s) redistribuído(s).` + (r.ignorados.length ? ` ${r.ignorados.length} não mudaram: ${r.ignorados.slice(0, 3).join(', ')}${r.ignorados.length > 3 ? '…' : ''}` : ''),
        r.ignorados.length ? 'erro' : 'ok');
      desenhar(main, l, novos);
    } catch (e) {
      toast(e.message, 'erro');
    }
  });
}

function atualizarLote(main, leads) {
  const n = red.marcados.size;
  const b = $('#red-aplicar', main);
  b.disabled = !n;
  b.textContent = `Redistribuir ${n} lead(s)`;
  const lista = leadsFiltrados(leads).slice(0, 300);
  $('#marcar-todos', main).checked = lista.length > 0 && lista.every((x) => red.marcados.has(x.id));
}

// ---------------------------------------------------------------------------
// Comissões (resumo por atendente) e Financeiro (lançamentos a pagar)
// ---------------------------------------------------------------------------
const reais = (v) => (v === null || v === undefined ? '<span class="preencher">[PREENCHER]</span>' : esc(moeda(v)));
const SIT_ICONE = { Pendente: ['status-aviso', '▲'], Efetivado: ['status-bom', '✓'], Cancelado: ['status-neutro', '○'] };
const situacaoTag = (s) => { const [c, i] = SIT_ICONE[s] || SIT_ICONE.Pendente; return `<span class="status ${c}"><span aria-hidden="true">${i}</span> ${esc(s)}</span>`; };
const realTxt = (v) => (v === null || v === undefined ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function regraComissaoTxt() {
  const r = fin.regraComissao;
  if (!r.regra) {
    return `<p class="aviso" role="note">Regra de comissão ainda não aprovada: <span class="preencher">${esc(r.regraTxt || '[PREENCHER]')}</span>.
      As comissões são geradas <strong>sem valor</strong> a cada matrícula. Quando a direção aprovar, defina “Regra de comissão” (a ou b) em Parâmetros —
      os valores pendentes são calculados sozinhos — ou digite o valor de cada lançamento na aba Financeiro.</p>`;
  }
  const txt = r.regra === 'a'
    ? `Regra (a): ${reais(r.valorA)} por matrícula de canal próprio, paga se a turma formar (marketplace não gera comissão).`
    : `Regra (b): ${reais(r.valorB)} na matrícula.`;
  return `<p class="suave">${txt} Valores digitados à mão na aba Financeiro prevalecem sobre a regra.</p>`;
}

function telaComissoes() {
  const c = fin.comissoes;
  const tot = c.reduce((s, a) => ({ m: s.m + a.matriculas, r: s.r + a.aReceber, p: s.p + a.pago, sv: s.sv + a.semValor }), { m: 0, r: 0, p: 0, sv: 0 });
  const semValor = (n) => (n ? ` <span class="preencher" title="Lançamentos ainda sem valor">+${n} sem valor</span>` : '');
  return `
    <h2>Comissões por atendente</h2>
    ${regraComissaoTxt()}
    <p class="suave">Uma comissão por matrícula, para o atendente responsável pelo lead. Lançamentos cancelados não entram na conta.
      Para marcar pagamentos, use a aba <a href="#/admin/financeiro" data-ir-fin="">Financeiro</a>.</p>
    <div class="tabela-rolagem"><table class="dash-tabela adm-tabela">
      <caption class="sr">Comissões a pagar por atendente</caption>
      <thead><tr><th scope="col">Atendente</th><th scope="col">Matrículas</th><th scope="col">Valor a receber</th><th scope="col">Valor pago</th><th scope="col">Saldo a pagar</th><th scope="col"><span class="sr">Ações</span></th></tr></thead>
      <tbody>${c.map((a) => `<tr>
          <th scope="row">${esc(a.nome || '(sem responsável)')}${a.email && a.nome !== a.email ? `<br><span class="suave">${esc(a.email)}</span>` : ''}</th>
          <td>${a.matriculas}</td>
          <td>${esc(moeda(a.aReceber))}${semValor(a.semValor)}</td>
          <td>${esc(moeda(a.pago))}</td>
          <td><strong>${esc(moeda(a.saldo))}</strong></td>
          <td>${a.matriculas ? `<button type="button" class="btn btn-pequeno" data-ver-at="${esc(a.email)}" aria-label="Ver lançamentos de ${esc(a.nome || a.email)}">Lançamentos</button>` : ''}</td>
        </tr>`).join('') || '<tr><td colspan="6" class="suave">Nenhum atendente ativo.</td></tr>'}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${tot.m}</td><td>${esc(moeda(tot.r))}${semValor(tot.sv)}</td><td>${esc(moeda(tot.p))}</td><td><strong>${esc(moeda(tot.r - tot.p))}</strong></td><td></td></tr></tfoot>
    </table></div>`;
}

function ligarComissoes(main, l, leads) {
  const irFin = (atendente) => {
    Object.assign(finF, { tipo: 'Comissão', atendente, situacao: '', busca: '' });
    aba = 'financeiro';
    history.replaceState(null, '', '#/admin/financeiro');
    desenhar(main, l, leads);
    $('#aba-financeiro', main).focus();
  };
  $$('[data-ver-at]', main).forEach((b) => b.addEventListener('click', () => irFin(b.dataset.verAt)));
  $$('[data-ir-fin]', main).forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); irFin(''); }));
}

function lancamentosFiltrados() {
  const b = finF.busca.trim().toLowerCase();
  return fin.lancamentos.filter((x) => {
    if (finF.tipo && x.tipo !== finF.tipo) return false;
    if (finF.atendente && x.atendente !== finF.atendente) return false;
    if (finF.situacao && x.situacao !== finF.situacao) return false;
    if (b && ![x.aluno, x.lead, x.id].join(' ').toLowerCase().includes(b)) return false;
    return true;
  }).sort((a, c) => (a.situacao === 'Pendente' ? 0 : 1) - (c.situacao === 'Pendente' ? 0 : 1) || c.id.localeCompare(a.id));
}

function totaisFin() {
  const t = { Comissão: { pend: 0, pago: 0, nPend: 0, sem: 0 }, Devolução: { pend: 0, pago: 0, nPend: 0, sem: 0 } };
  fin.lancamentos.forEach((x) => {
    const o = t[x.tipo]; if (!o || x.situacao === 'Cancelado') return;
    if (x.valor === null) { o.sem++; return; }
    if (x.situacao === 'Efetivado') o.pago += x.valor; else { o.pend += x.valor; o.nPend++; }
  });
  return t;
}

function itemLancamento(x, l) {
  return `<li><form class="painel adm-form fin-item${x.situacao === 'Cancelado' ? ' fin-cancelado' : ''}" data-fin="${esc(x.id)}" novalidate>
    <h3>${esc(x.tipo)} · ${esc(x.id)} ${situacaoTag(x.situacao)}${x.teste ? ' <span class="tag">TESTE</span>' : ''}</h3>
    <p>${x.tipo === 'Devolução' ? 'Aluno' : 'Matrícula de'}: <a href="#/lead/${encodeURIComponent(x.lead)}">${esc(x.aluno)}</a>
      <span class="suave">${esc(x.lead)}${x.ref ? ' · ' + esc(x.ref) : ''}</span></p>
    <p class="cartao-tags">${cursoTag(x.curso, x.ingresso)} ${x.etapaAtual ? etapaBadge(x.etapaAtual, l.etapas) : ''}
      <span class="suave">${x.tipo === 'Comissão' ? 'Atendente' : 'Responsável'}: ${esc(x.atendenteNome)}</span></p>
    ${x.tipo === 'Comissão' && x.etapaAtual === 'Desistente' && x.situacao === 'Pendente' ? '<p class="aviso">O aluno desistiu depois da matrícula. Confira se a comissão continua devida (se não, cancele com o motivo).</p>' : ''}
    <p class="suave">Base de cálculo: ${/PREENCHER/i.test(x.base) ? `<span class="preencher">${esc(x.base)}</span>` : esc(x.base || '—')}</p>
    <div class="grade-2">
      <label class="campo">Valor (R$)${x.valor === null ? ' <span class="preencher">[PREENCHER]</span>' : ''}
        <input type="text" name="valor" inputmode="decimal" autocomplete="off" placeholder="Ex.: 300,00" value="${esc(realTxt(x.valor))}"></label>
      <label class="campo">Situação <select name="situacao">${opcoes(fin.situacoes, x.situacao)}</select></label>
      <label class="campo">Data prevista de pagamento <input type="date" name="previsto" value="${esc(x.previsto)}"></label>
      <label class="campo">Data do pagamento <input type="date" name="dataPagamento" value="${esc(x.dataPagamento)}"></label>
    </div>
    <label class="campo">Observação <input type="text" name="obs" maxlength="500" value="${esc(x.obs)}"></label>
    <div class="acoes-form"><button type="submit" class="btn btn-primario">Salvar lançamento</button></div>
  </form></li>`;
}

function telaRegras() {
  if (!regrasRascunho) {
    regrasRascunho = fin.regrasDevolucao.filter((r) => r.ate && r.pct !== null).map((r) => ({ ...r }));
  }
  const pendente = !regrasRascunho.length;
  const cursos = ['Todos'].concat(fin.cursosNomes);
  const ingressos = ['Todos'].concat(fin.ingressos);
  return `<details class="painel adm-regras"${pendente ? ' open' : ''}>
    <summary><h3>Regras de devolução (edital)${pendente ? ' <span class="preencher">[PREENCHER]</span>' : ''}</h3></summary>
    <p class="suave">Para cada desistência vale a <strong>1ª regra cuja data-limite é igual ou posterior à data da desistência</strong>;
      o % é aplicado sobre o valor recebido na matrícula. Regras de um curso/ingresso específico têm prioridade sobre “Todos”.
      Desistência depois da última data fica <span class="preencher">[PREENCHER]</span> — se o edital disser que não há devolução, crie uma regra com 0%.
      Use exatamente as datas e percentuais do edital.</p>
    <form id="form-regras" novalidate>
      <ol class="adm-objecoes">${regrasRascunho.map((r, i) => `<li class="painel">
        <div class="grade-2">
          <label class="campo">Curso <select data-rg="curso" data-i="${i}">${opcoes(cursos, r.curso)}</select></label>
          <label class="campo">Ingresso <select data-rg="ingresso" data-i="${i}">${opcoes(ingressos, r.ingresso)}</select></label>
          <label class="campo">Desistência até (data) <input type="date" data-rg="ate" data-i="${i}" value="${esc(r.ate)}"></label>
          <label class="campo">% devolvido <input type="number" min="0" max="100" step="0.1" inputmode="decimal" data-rg="pct" data-i="${i}" value="${esc(r.pct === null ? '' : r.pct)}"></label>
        </div>
        <label class="campo">Observação (ex.: item do edital) <input type="text" maxlength="300" data-rg="obs" data-i="${i}" value="${esc(r.obs)}"></label>
        <button type="button" class="btn btn-texto" data-rg-remover="${i}" aria-label="Remover a regra ${i + 1}">Remover</button>
      </li>`).join('')}</ol>
      ${pendente ? '<p class="vazio">Nenhuma regra cadastrada: as devoluções ficam sem valor até o edital ser lançado aqui.</p>' : ''}
      <div class="acoes-form">
        <button type="button" class="btn" data-acao="incluir-regra">＋ Incluir regra</button>
        <button type="submit" class="btn btn-primario">Salvar regras</button>
        <button type="button" class="btn btn-texto" data-acao="descartar-regras">Descartar alterações</button>
      </div>
    </form>
  </details>`;
}

function telaFinanceiro(l) {
  const lista = lancamentosFiltrados();
  const t = totaisFin();
  const ats = fin.comissoes.filter((a) => a.email).map((a) => ({ valor: a.email, rotulo: a.nome }));
  const sem = (n) => (n ? `<span class="kpi-sub"><span class="preencher">+${n} sem valor</span></span>` : '');
  return `
    <h2>Financeiro</h2>
    <p class="suave">Pagamentos que a faculdade deve fazer: <strong>comissões</strong> dos atendentes (uma por matrícula) e <strong>devoluções</strong> a alunos desistentes.
      Os lançamentos são gerados sozinhos a partir das matrículas e desistências; aqui você marca a data e se o pagamento foi efetivado.</p>
    <div class="kpis">
      <div class="kpi"><span class="kpi-rotulo">Comissões a pagar (${t['Comissão'].nPend})</span><span class="kpi-valor">${esc(moeda(t['Comissão'].pend))}</span>${sem(t['Comissão'].sem)}</div>
      <div class="kpi"><span class="kpi-rotulo">Comissões pagas</span><span class="kpi-valor">${esc(moeda(t['Comissão'].pago))}</span></div>
      <div class="kpi${t['Devolução'].pend > 0 ? ' kpi-alerta' : ''}"><span class="kpi-rotulo">Devoluções a pagar (${t['Devolução'].nPend})</span><span class="kpi-valor">${esc(moeda(t['Devolução'].pend))}</span>${sem(t['Devolução'].sem)}</div>
      <div class="kpi"><span class="kpi-rotulo">Devoluções efetivadas</span><span class="kpi-valor">${esc(moeda(t['Devolução'].pago))}</span></div>
    </div>
    ${telaRegras()}
    <div class="filtros">
      <label>Tipo<select data-ff="tipo">${opcoes(['Comissão', 'Devolução'], finF.tipo, 'Todos')}</select></label>
      <label>Atendente<select data-ff="atendente">${opcoes(ats, finF.atendente, 'Todos')}</select></label>
      <label>Situação<select data-ff="situacao">${opcoes(fin.situacoes, finF.situacao, 'Todas')}</select></label>
      <label>Buscar aluno, ID do lead ou lançamento<input type="search" data-ff="busca" value="${esc(finF.busca)}" autocomplete="off"></label>
    </div>
    <p class="suave" role="status">${lista.length} lançamento(s)${lista.length > 200 ? ' — mostrando os 200 primeiros (pendentes primeiro)' : ''}.</p>
    ${lista.length ? `<ul class="fin-lista">${lista.slice(0, 200).map((x) => itemLancamento(x, l)).join('')}</ul>`
      : '<p class="vazio">Nenhum lançamento com esses filtros. Eles aparecem quando um lead chega a “Matriculado” ou vira “Desistente”.</p>'}`;
}

async function salvarFin(botao, acao, payload, main, l, leads, msg) {
  try {
    fin = await comBotao(botao, 'Salvando…', () => api(acao, payload));
    toast(msg);
    desenhar(main, l, leads);
    return true;
  } catch (e) {
    toast(e.message, 'erro');
    return false;
  }
}

function ligarFinanceiro(main, l, leads) {
  $$('[data-ff]', main).forEach((s) => s.addEventListener(s.tagName === 'INPUT' ? 'input' : 'change', () => {
    finF[s.dataset.ff] = s.value;
    const foco = s.tagName === 'INPUT' ? s.selectionStart : null;
    desenhar(main, l, leads);
    if (foco !== null) { const i = $('[data-ff="busca"]', main); i.focus(); i.setSelectionRange(foco, foco); }
  }));
  $$('[data-fin]', main).forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const situacao = f.situacao.value;
    if (situacao === 'Efetivado' && (!f.valor.value.trim() || !f.dataPagamento.value)) {
      toast('Para marcar como efetivado, informe o valor e a data do pagamento.', 'erro');
      (f.valor.value.trim() ? f.dataPagamento : f.valor).focus();
      return;
    }
    if (situacao === 'Cancelado' && !f.obs.value.trim()) { toast('Para cancelar, explique o motivo na observação.', 'erro'); f.obs.focus(); return; }
    const valor = f.valor.value.trim();
    await salvarFin(f.querySelector('[type="submit"]'), 'admin.salvarLancamento', {
      id: f.dataset.fin, valor, situacao, previsto: f.previsto.value, dataPagamento: f.dataPagamento.value, obs: f.obs.value.trim()
    }, main, l, leads, `Lançamento ${f.dataset.fin} salvo.`);
  }));

  // regras de devolução
  $$('[data-rg]', main).forEach((c) => c.addEventListener(c.tagName === 'SELECT' ? 'change' : 'input', () => {
    const r = regrasRascunho[Number(c.dataset.i)];
    r[c.dataset.rg] = c.dataset.rg === 'pct' ? (c.value === '' ? null : Number(c.value)) : c.value;
  }));
  $$('[data-rg-remover]', main).forEach((b) => b.addEventListener('click', () => {
    regrasRascunho.splice(Number(b.dataset.rgRemover), 1);
    desenhar(main, l, leads);
    $('.adm-regras', main).open = true;
    toast('Regra removida do rascunho. Clique em "Salvar regras" para gravar.');
  }));
  $('[data-acao="incluir-regra"]', main).addEventListener('click', () => {
    regrasRascunho.push({ curso: 'Todos', ingresso: 'Todos', ate: '', pct: null, obs: '' });
    desenhar(main, l, leads);
    $('.adm-regras', main).open = true;
    const datas = $$('[data-rg="ate"]', main); datas[datas.length - 1].focus();
  });
  $('[data-acao="descartar-regras"]', main).addEventListener('click', () => { regrasRascunho = null; desenhar(main, l, leads); });
  $('#form-regras', main).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const falta = regrasRascunho.findIndex((r) => !r.ate || r.pct === null || isNaN(r.pct) || r.pct < 0 || r.pct > 100);
    if (falta >= 0) { toast(`Regra ${falta + 1}: preencha a data e um % entre 0 e 100.`, 'erro'); return; }
    const rascunho = regrasRascunho;
    regrasRascunho = null;
    const ok = await salvarFin(ev.currentTarget.querySelector('[type="submit"]'), 'admin.salvarRegrasDevolucao',
      { regras: rascunho.map(({ curso, ingresso, ate, pct, obs }) => ({ curso, ingresso, ate, pct, obs })) }, main, l, leads,
      'Regras de devolução salvas. Devoluções pendentes recalculadas.');
    if (!ok) regrasRascunho = rascunho;
  });
}

// ---------------------------------------------------------------------------
// Cursos e ingressos
// ---------------------------------------------------------------------------
function campoCurso(c, k, rotulo, attrs = '') {
  let v = c ? c[k] : '';
  if (k === 'mensalidade' && typeof v === 'number') v = v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `<label class="campo">${esc(rotulo)}${ehPreencher(v) ? ' <span class="preencher">[PREENCHER]</span>' : ''}
    <input type="text" name="${k}" value="${esc(v === null || v === undefined ? '' : v)}" ${attrs}></label>`;
}

function formCurso(c, i) {
  const novo = !c;
  const turnos = dados.turnos;
  const dataLim = c && /^\d{4}-\d{2}-\d{2}$/.test(c.dataLimite) ? c.dataLimite : '';
  return `<form class="painel adm-form adm-curso" data-curso-form="${novo ? 'novo' : i}" novalidate>
    <h3>${novo ? 'Novo curso ou ingresso' : `${esc(c.curso)} · ${esc(c.ingresso)} <span class="status ${c.ativo ? 'status-bom' : 'status-neutro'}"><span aria-hidden="true">${c.ativo ? '●' : '○'}</span> ${c.ativo ? 'Ativo' : 'Inativo'}</span>`}</h3>
    ${novo ? `<div class="grade-2">
      <label class="campo">Curso <input type="text" name="curso" list="lista-cursos" required maxlength="80"></label>
      <label class="campo">Ingresso (Mês/Ano) <input type="text" name="ingresso" required placeholder="Fev/2027" pattern="[A-Z][a-z]{2}/[0-9]{4}"></label>
    </div>
    <datalist id="lista-cursos">${dados.cursosNomes.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>` : ''}
    <label class="campo campo-check"><input type="checkbox" name="ativo" ${c && c.ativo ? 'checked' : ''}> Ativo (aparece na captação e nos filtros)</label>
    <div class="grade-2">
      ${campoCurso(c, 'vagas', 'Vagas', 'inputmode="numeric"')}
      ${campoCurso(c, 'meta', 'Meta de matrículas', 'inputmode="numeric"')}
      ${campoCurso(c, 'equilibrio', 'Ponto de equilíbrio', 'inputmode="numeric"')}
      <label class="campo">Data-limite de captação${c && ehPreencher(c.dataLimite) ? ' <span class="preencher">[PREENCHER]</span>' : ''}<input type="date" name="dataLimite" value="${esc(dataLim)}"></label>
      ${campoCurso(c, 'mensalidade', 'Mensalidade cheia (R$)', 'inputmode="decimal"')}
      ${campoCurso(c, 'bolsa', 'Bolsa padrão (%)', 'inputmode="decimal"')}
      <label class="campo">Turno<select name="turno">${opcoes(turnos, c ? c.turno : '', '—')}</select></label>
      ${campoCurso(c, 'formas', 'Formas de ingresso aceitas', 'maxlength="300"')}
    </div>
    ${campoCurso(c, 'edital', 'Link do edital', 'inputmode="url" placeholder="https://"')}
    <label class="campo">Mensagem padrão de WhatsApp${!c || !c.mensagemWhats ? ' <span class="preencher">[PREENCHER]</span>' : ''}
      <textarea name="mensagemWhats" rows="3" maxlength="1000">${esc(c ? c.mensagemWhats : '')}</textarea></label>
    ${c ? `<p class="suave">Mensalidade com bolsa (calculada na planilha): ${esc(typeof c.mensalidadeBolsa === 'number' ? moeda(c.mensalidadeBolsa) : (c.mensalidadeBolsa || '—'))}</p>` : ''}
    <div class="acoes-form"><button type="submit" class="btn btn-primario">${novo ? 'Criar' : 'Salvar'}</button></div>
  </form>`;
}

function telaCursos() {
  return `
    <h2>Cursos e ingressos</h2>
    <p class="suave">Valores da aba Cursos. Campos com <span class="preencher">[PREENCHER]</span> aguardam a direção — deixe como estão até ter o dado oficial.
      Nome do curso e ingresso de uma linha não mudam (os leads apontam para eles): para um novo ingresso, crie uma linha.</p>
    <div class="adm-cursos">${dados.cursos.map((c, i) => formCurso(c, i)).join('')}</div>
    <details class="adm-novo"><summary class="btn">＋ Novo curso ou ingresso</summary>${formCurso(null)}</details>`;
}

function ligarCursos(main, l, leads) {
  $$('[data-curso-form]', main).forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const novo = f.dataset.cursoForm === 'novo';
    const c = novo ? null : dados.cursos[Number(f.dataset.cursoForm)];
    const d = {
      ativo: f.ativo.checked, vagas: f.vagas.value.trim(), meta: f.meta.value.trim(), equilibrio: f.equilibrio.value.trim(),
      mensalidade: f.mensalidade.value.trim(), bolsa: f.bolsa.value.trim(), turno: f.turno.value, formas: f.formas.value.trim(),
      edital: f.edital.value.trim(), mensagemWhats: f.mensagemWhats.value
    };
    // data-limite: só envia se mudou (preserva "[PREENCHER]" quando o campo de data fica vazio)
    const dataOrig = c && /^\d{4}-\d{2}-\d{2}$/.test(c.dataLimite) ? c.dataLimite : '';
    if (novo || f.dataLimite.value !== dataOrig) d.dataLimite = f.dataLimite.value;
    const payload = novo ? { novo: true, curso: f.curso.value.trim(), ingresso: f.ingresso.value.trim(), dados: d }
      : { curso: c.curso, ingresso: c.ingresso, dados: d };
    await salvar(f.querySelector('[type="submit"]'), 'admin.salvarCurso', payload, main, l, leads,
      novo ? 'Curso/ingresso criado.' : 'Curso atualizado.');
  }));
}

// ---------------------------------------------------------------------------
// Listas simples
// ---------------------------------------------------------------------------
function telaListas() {
  const ajuda = {
    'Motivo da perda': 'Opções ao marcar um lead como Perdido.',
    'Motivo da desistência': 'Opções (obrigatórias) ao marcar um aluno que já pagou como Desistente.',
    'Canais de origem do CRM': 'Canais oferecidos no cadastro manual de lead.',
    'Canais marketplace': 'Quais canais de origem contam como marketplace no dashboard (precisam existir nos canais de origem).'
  };
  return `
    <h2>Listas</h2>
    <p class="suave">Um item por linha. Leads antigos que usam um item removido continuam com o valor gravado.
      Etapas do funil, turnos, formas de ingresso e "Como conheceu" (usada pela landing page) são editadas só na planilha.</p>
    ${dados.listas.map((li, i) => `<form class="painel adm-form" data-lista="${i}">
      <label class="campo"><strong>${esc(li.nome)}</strong><span class="suave">${esc(ajuda[li.nome] || '')}</span>
        <textarea name="valores" rows="${Math.min(10, li.valores.length + 2)}">${esc(li.valores.join('\n'))}</textarea></label>
      <div class="acoes-form"><button type="submit" class="btn btn-primario">Salvar lista</button></div>
    </form>`).join('')}`;
}

function ligarListas(main, l, leads) {
  $$('[data-lista]', main).forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const li = dados.listas[Number(f.dataset.lista)];
    const valores = f.valores.value.split('\n').map((s) => s.trim()).filter(Boolean);
    await salvar(f.querySelector('[type="submit"]'), 'admin.salvarLista', { nome: li.nome, valores }, main, l, leads, 'Lista salva.');
  }));
}

// ---------------------------------------------------------------------------
// Objeções e respostas sugeridas
// ---------------------------------------------------------------------------
let objRascunho = null;

function telaObjecoes() {
  if (!objRascunho) objRascunho = dados.objecoes.map((o) => ({ ...o }));
  const cursos = ['Ambos'].concat(dados.cursosNomes);
  return `
    <h2>Objeções e respostas sugeridas</h2>
    <p class="suave">A resposta sugerida aparece para o atendente quando ele marca a objeção na ficha. "Ambos" vale para todos os cursos.</p>
    <form id="form-obj" novalidate>
      <ol class="adm-objecoes">${objRascunho.map((o, i) => `<li class="painel">
        <div class="grade-2">
          <label class="campo">Objeção <input type="text" data-o="objecao" data-i="${i}" maxlength="120" value="${esc(o.objecao)}"></label>
          <label class="campo">Curso <select data-o="curso" data-i="${i}">${opcoes(cursos, o.curso || 'Ambos')}</select></label>
        </div>
        <label class="campo">Resposta sugerida${!o.resposta || ehPreencher(o.resposta) ? ' <span class="preencher">[PREENCHER]</span>' : ''}
          <textarea data-o="resposta" data-i="${i}" rows="3" maxlength="1000">${esc(o.resposta)}</textarea></label>
        <button type="button" class="btn btn-texto" data-remover="${i}" aria-label="Remover a objeção ${esc(o.objecao || (i + 1))}">Remover</button>
      </li>`).join('')}</ol>
      <div class="acoes-form">
        <button type="button" class="btn" data-acao="incluir">＋ Incluir objeção</button>
        <button type="submit" class="btn btn-primario">Salvar objeções</button>
        <button type="button" class="btn btn-texto" data-acao="descartar">Descartar alterações</button>
      </div>
    </form>`;
}

function ligarObjecoes(main, l, leads) {
  $$('[data-o]', main).forEach((c) => c.addEventListener('input', () => { objRascunho[Number(c.dataset.i)][c.dataset.o] = c.value; }));
  $$('[data-remover]', main).forEach((b) => b.addEventListener('click', () => {
    objRascunho.splice(Number(b.dataset.remover), 1); desenhar(main, l, leads);
    toast('Objeção removida do rascunho. Clique em "Salvar objeções" para gravar.');
  }));
  $('[data-acao="incluir"]', main).addEventListener('click', () => {
    objRascunho.push({ objecao: '', curso: 'Ambos', resposta: '' });
    desenhar(main, l, leads);
    const campos = $$('[data-o="objecao"]', main); campos[campos.length - 1].focus();
  });
  $('[data-acao="descartar"]', main).addEventListener('click', () => { objRascunho = null; desenhar(main, l, leads); });
  $('#form-obj', main).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const itens = objRascunho.filter((o) => o.objecao.trim());
    const rascunho = objRascunho;
    objRascunho = null;
    const ok = await salvar(ev.currentTarget.querySelector('[type="submit"]'), 'admin.salvarObjecoes', { itens }, main, l, leads, 'Objeções salvas.');
    if (!ok) { objRascunho = rascunho; }
  });
}

// ---------------------------------------------------------------------------
// Parâmetros da Config
// ---------------------------------------------------------------------------
function telaParametros(l) {
  return `
    <h2>Parâmetros</h2>
    <p class="suave">Tabela "Parâmetro | Valor" da aba Config. Valores com <span class="preencher">[PREENCHER]</span> aguardam a direção.</p>
    <ul class="adm-params">${dados.parametros.map((p, i) => p.nota
      ? `<li class="painel suave">${esc(p.nome)}</li>`
      : `<li class="painel"><form data-param="${i}" class="adm-param">
        <label class="campo">${esc(p.nome)}${ehPreencher(p.valor) ? ' <span class="preencher">[PREENCHER]</span>' : ''}
          ${PARAMS_ETAPA.includes(p.nome)
            ? `<select name="valor">${opcoes(l.etapas || [], String(p.valor))}</select>`
            : `<input type="text" name="valor" value="${esc(p.valor)}" maxlength="300">`}</label>
        <button type="submit" class="btn btn-pequeno">Salvar</button>
      </form></li>`).join('')}</ul>`;
}

function ligarParametros(main, l, leads) {
  $$('[data-param]', main).forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const p = dados.parametros[Number(f.dataset.param)];
    await salvar(f.querySelector('[type="submit"]'), 'admin.salvarParametro', { nome: p.nome, valor: f.valor.value.trim() }, main, l, leads,
      'Parâmetro salvo.');
  }));
}

// ---------------------------------------------------------------------------
// Exclusão LGPD (anonimização)
// ---------------------------------------------------------------------------
function telaLgpd(l, leads) {
  const b = lgpdBusca.trim().toLowerCase();
  const bDig = b.replace(/\D/g, '');
  const achados = b.length >= 3 ? leads.filter((x) => {
    const alvo = [x.nome, x.email, x.id].join(' ').toLowerCase();
    const fone = String(x.whatsapp || '').replace(/\D/g, '');
    return alvo.includes(b) || (bDig.length >= 4 && fone.includes(bDig));
  }).slice(0, 20) : [];
  return `
    <h2>Pedido de exclusão (LGPD)</h2>
    <p>Quando o titular pede a exclusão dos dados, o CRM <strong>anonimiza</strong> o lead: apaga nome, e-mail, WhatsApp, cidade e observações,
      as anotações das interações e os valores pessoais registrados no Log. Os números (etapa, curso, origem, datas) continuam, para não distorcer os relatórios.
      <strong>Não dá para desfazer.</strong></p>
    <label class="campo">Buscar o lead (nome, e-mail, WhatsApp ou ID)
      <input type="search" id="lgpd-busca" value="${esc(lgpdBusca)}" autocomplete="off"></label>
    ${b.length >= 3 ? (achados.length ? `<ul class="adm-leads">${achados.map((x) => `<li class="adm-lead">
        <span class="adm-lead-nome">${esc(x.nome)} <span class="suave">${esc(x.id)} · entrou em ${esc(data(x.dataHora))}</span></span>
        <span class="cartao-tags">${cursoTag(x.curso, x.ingresso)} ${etapaBadge(x.etapa, l.etapas)}</span>
        <button type="button" class="btn btn-pequeno" data-lgpd="${esc(x.id)}" ${x.nome === 'Anonimizado (LGPD)' ? 'disabled' : ''}>${x.nome === 'Anonimizado (LGPD)' ? 'Já anonimizado' : 'Escolher'}</button>
      </li>`).join('')}</ul>` : '<p class="vazio">Nenhum lead encontrado.</p>') : '<p class="suave">Digite pelo menos 3 letras.</p>'}
    ${lgpdAlvo ? `<form class="painel adm-form adm-perigo" id="form-lgpd" novalidate>
      <h3>Anonimizar ${esc(lgpdAlvo.nome)} (${esc(lgpdAlvo.id)})</h3>
      <label class="campo">Motivo / protocolo do pedido <input type="text" name="motivo" required maxlength="300" placeholder="Ex.: pedido por e-mail em 05/12/2026"></label>
      <label class="campo">Para confirmar, digite ANONIMIZAR <input type="text" name="confirmacao" required autocomplete="off" autocapitalize="characters"></label>
      <div class="acoes-form">
        <button type="submit" class="btn btn-perigo">Anonimizar definitivamente</button>
        <button type="button" class="btn btn-texto" data-acao="cancelar-lgpd">Cancelar</button>
      </div>
    </form>` : ''}`;
}

function ligarLgpd(main, l, leads) {
  const busca = $('#lgpd-busca', main);
  busca.addEventListener('input', () => {
    lgpdBusca = busca.value;
    const pos = busca.selectionStart;
    desenhar(main, l, leads);
    const nova = $('#lgpd-busca', main); nova.focus(); nova.setSelectionRange(pos, pos);
  });
  $$('[data-lgpd]', main).forEach((b) => b.addEventListener('click', () => {
    lgpdAlvo = leads.find((x) => x.id === b.dataset.lgpd) || null;
    desenhar(main, l, leads);
    $('#form-lgpd [name="motivo"]', main).focus();
  }));
  const cancelar = $('[data-acao="cancelar-lgpd"]', main);
  if (cancelar) cancelar.addEventListener('click', () => { lgpdAlvo = null; desenhar(main, l, leads); });
  const f = $('#form-lgpd', main);
  if (f) f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!f.motivo.value.trim()) { toast('Informe o motivo/protocolo do pedido.', 'erro'); f.motivo.focus(); return; }
    if (f.confirmacao.value.trim() !== 'ANONIMIZAR') { toast('Digite ANONIMIZAR (em maiúsculas) para confirmar.', 'erro'); f.confirmacao.focus(); return; }
    try {
      const r = await comBotao(f.querySelector('[type="submit"]'), 'Anonimizando…', () =>
        api('admin.anonimizar', { id: lgpdAlvo.id, motivo: f.motivo.value.trim(), confirmacao: 'ANONIMIZAR' }));
      toast(`Lead ${r.id} anonimizado (${r.interacoes} anotação(ões), ${r.logs} registro(s) do Log).`);
      lgpdAlvo = null; lgpdBusca = '';
      store.invalidarLeads();
      desenhar(main, l, await store.leads(true));
    } catch (e) {
      toast(e.message, 'erro');
    }
  });
}
