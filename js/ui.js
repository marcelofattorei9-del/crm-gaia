// Utilidades de interface: escape de HTML, datas no fuso de São Paulo, etiquetas e avisos.
import { CONFIG } from './config.js';

const TZ = CONFIG.TIMEZONE;

/** Escapa texto para uso seguro dentro de HTML. */
export function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function $(sel, raiz = document) { return raiz.querySelector(sel); }
export function $$(sel, raiz = document) { return Array.from(raiz.querySelectorAll(sel)); }

// ---------------------------------------------------------------------------
// Datas (sempre America/Sao_Paulo; Brasil sem horário de verão desde 2019: UTC−3)
// ---------------------------------------------------------------------------
const fmtDH = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtD = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtCurto = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const partes = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function dataDe(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

/** dd/mm/aaaa hh:mm */
export function dataHora(v) { const d = dataDe(v); return d ? fmtDH.format(d).replace(',', '') : ''; }
/** dd/mm/aaaa */
export function data(v) { const d = dataDe(v); return d ? fmtD.format(d) : ''; }
/** dd/mm hh:mm */
export function dataCurta(v) { const d = dataDe(v); return d ? fmtCurto.format(d).replace(',', '') : ''; }

function partesSP(d) {
  const o = {};
  partes.formatToParts(d).forEach((p) => { o[p.type] = p.value; });
  return o;
}

/** Chave yyyy-mm-dd do dia em São Paulo. */
export function diaSP(v) { const d = dataDe(v); if (!d) return ''; const p = partesSP(d); return `${p.year}-${p.month}-${p.day}`; }

/** Valor para <input type="datetime-local"> no horário de São Paulo. */
export function paraInputLocal(v) {
  const d = dataDe(v); if (!d) return '';
  const p = partesSP(d);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Converte o valor de um datetime-local (horário de São Paulo) em ISO. */
export function deInputLocal(valor) {
  if (!valor) return '';
  const s = valor.length === 16 ? valor + ':00' : valor;
  const d = new Date(s + '-03:00');
  return isNaN(d.getTime()) ? '' : d.toISOString();
}

/** Converte <input type="date"> em ISO (meio-dia em São Paulo, para não mudar de dia). */
export function deInputData(valor) { return valor ? new Date(valor + 'T12:00:00-03:00').toISOString() : ''; }

/** Atalho de agendamento: hoje + `dias`, às `hora`h (horário de São Paulo), como valor de datetime-local. */
export function atalho(dias, hora) {
  const p = partesSP(new Date());
  const u = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + dias, hora, 0));
  const pad = (n) => String(n).padStart(2, '0');
  return `${u.getUTCFullYear()}-${pad(u.getUTCMonth() + 1)}-${pad(u.getUTCDate())}T${pad(hora)}:00`;
}

/** "há 3 h", "há 2 dias" */
export function haQuanto(v) {
  const d = dataDe(v); if (!d) return '';
  const h = (Date.now() - d.getTime()) / 3600000;
  if (h < 1) return 'há menos de 1 h';
  if (h < 48) return `há ${Math.floor(h)} h`;
  return `há ${Math.floor(h / 24)} dias`;
}

export function diasDesde(v) {
  const d = dataDe(v); if (!d) return 0;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

export function moeda(n) {
  return Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ---------------------------------------------------------------------------
// Etiquetas (cores com texto #141414 — contraste AA no tema escuro)
// ---------------------------------------------------------------------------
const CORES_ETAPA = {
  'Novo': '#91A3AD', 'Em contato': '#4FC3F7', 'Interessado': '#00EEEE', 'Visita agendada': '#B39DDB',
  'Inscrito no vestibular': '#FFB74D', 'Aprovado': '#FFD54F',
  'Pagamento': '#F48FB1', 'Documentação entregue': '#80CBC4', 'Entrega de documentação': '#80CBC4', 'Matriculado': '#61CE70',
  'Desistente': '#FF9E80', 'Perdido': '#EF7B7B'
};

/** Etapas sem próxima ação (o lead saiu do atendimento). */
export const ETAPAS_FECHADAS = ['Matriculado', 'Desistente', 'Perdido'];
export const etapaFechada = (e) => ETAPAS_FECHADAS.includes(e);

/** Etiqueta de aluno desistente (ícone + texto, não só cor). */
export function tagDesistente() {
  return '<span class="tag tag-desistente"><span aria-hidden="true">↩</span> DESISTENTE</span>';
}
const CORES_EXTRA = ['#80CBC4', '#F48FB1', '#AED581', '#90CAF9'];

export function corEtapa(etapa, etapas = []) {
  if (CORES_ETAPA[etapa]) return CORES_ETAPA[etapa];
  const i = Math.max(0, etapas.indexOf(etapa));
  return CORES_EXTRA[i % CORES_EXTRA.length];
}

export function etapaBadge(etapa, etapas) {
  if (!etapa) return '';
  if (etapa === 'Desistente') return tagDesistente();
  return `<span class="badge" style="--cor:${corEtapa(etapa, etapas)}">${esc(etapa)}</span>`;
}

export function classeCurso(curso) {
  if (curso === 'Direito') return 'curso-direito';
  if (curso === 'Naturologia Aplicada') return 'curso-naturologia';
  return 'curso-indefinido';
}

export function cursoTag(curso, ingresso) {
  const txt = (curso || 'Sem curso') + (ingresso ? ' · ' + ingresso : '');
  return `<span class="tag ${classeCurso(curso)}">${esc(txt)}</span>`;
}

export function tempTag(t) {
  if (!t) return '';
  const cls = { Quente: 'temp-quente', Morno: 'temp-morno', Frio: 'temp-frio' }[t] || '';
  return `<span class="temp ${cls}" title="Temperatura">${esc(t)}</span>`;
}

export function opcoes(lista, selecionado, vazio) {
  const ops = vazio !== undefined ? [`<option value="">${esc(vazio)}</option>`] : [];
  lista.forEach((v) => {
    const valor = typeof v === 'object' ? v.valor : v;
    const rotulo = typeof v === 'object' ? v.rotulo : v;
    ops.push(`<option value="${esc(valor)}"${valor === selecionado ? ' selected' : ''}>${esc(rotulo)}</option>`);
  });
  return ops.join('');
}

// ---------------------------------------------------------------------------
// Avisos e carregamento
// ---------------------------------------------------------------------------
export function toast(msg, tipo = 'ok') {
  const area = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.textContent = msg;
  area.appendChild(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 7000 : 3500);
}

export function carregando(msg = 'Carregando…') {
  return `<div class="carregando" role="status"><span class="spinner" aria-hidden="true"></span>${esc(msg)}</div>`;
}

export function erroBloco(msg, rotuloBotao = 'Tentar de novo') {
  return `<div class="erro-bloco" role="alert"><p>${esc(msg)}</p><button type="button" class="btn" data-acao="tentar">${esc(rotuloBotao)}</button></div>`;
}

/** Desabilita o botão durante uma operação e mostra o texto de espera. */
export async function comBotao(botao, textoEspera, fn) {
  const original = botao.innerHTML;
  botao.disabled = true;
  botao.setAttribute('aria-busy', 'true');
  botao.innerHTML = `<span class="spinner" aria-hidden="true"></span>${esc(textoEspera)}`;
  try { return await fn(); } finally {
    botao.disabled = false;
    botao.removeAttribute('aria-busy');
    botao.innerHTML = original;
  }
}

/** Número para wa.me: só dígitos, com 55 na frente. */
export function foneWhats(fone) {
  let d = String(fone || '').replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  return d ? '55' + d : '';
}

export function foneTel(fone) {
  const d = String(fone || '').replace(/\D/g, '');
  return d ? (d.length > 11 ? '+' + d : '+55' + d) : '';
}
