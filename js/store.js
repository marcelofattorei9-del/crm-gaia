// Estado em memória (dados de leads nunca vão para o armazenamento do navegador) + cache de 60 s.
import { api } from './api.js';

const TTL = 60 * 1000;
const estado = {
  usuario: null,
  listas: null, listasEm: 0,
  leads: null, leadsEm: 0
};

export function usuario() { return estado.usuario; }
export function setUsuario(u) { estado.usuario = u; }
// Perfis em hierarquia: Gestor > Acadêmico (Secretaria) > Atendente (o servidor confere tudo de novo).
const NIVEL = { 'Atendente': 1, 'Acadêmico': 2, 'Gestor': 3 };
export function nivel() { return (estado.usuario && NIVEL[estado.usuario.perfil]) || 1; }
export function ehGestor() { return nivel() >= 3; }
export function ehAcademico() { return nivel() >= 2; }

export async function listas(forcar = false) {
  if (!forcar && estado.listas && Date.now() - estado.listasEm < TTL) return estado.listas;
  estado.listas = await api('listas');
  estado.listasEm = Date.now();
  return estado.listas;
}

/** Listas já carregadas (para uso síncrono depois do 1º carregamento). */
export function listasAtuais() { return estado.listas; }

export async function leads(forcar = false) {
  if (!forcar && estado.leads && Date.now() - estado.leadsEm < TTL) return estado.leads;
  const r = await api('listarLeads', {});
  estado.leads = r.leads;
  estado.leadsEm = Date.now();
  return estado.leads;
}

/** Depois de qualquer gravação: a próxima tela recarrega a lista. */
export function invalidarLeads() { estado.leads = null; estado.leadsEm = 0; }

// ---- preferências de tela (podem ficar no navegador: não são dados de leads)
const PREF = 'gaia.pref.';
export function pref(nome, padrao) {
  const v = localStorage.getItem(PREF + nome);
  return v === null ? padrao : v;
}
export function setPref(nome, valor) { localStorage.setItem(PREF + nome, valor); }

/** Filtro de curso lembrado entre as telas. */
export function filtroCurso() { return pref('curso', 'Todos'); }
export function setFiltroCurso(c) { setPref('curso', c); }

/** Cursos que aparecem nos filtros: os da aba Cursos (ativos ou não) + "Ainda não sei". */
export function cursosDoFiltro(l) {
  const out = [];
  (l.cursos || []).forEach((c) => { if (!out.includes(c.curso)) out.push(c.curso); });
  out.push('Ainda não sei');
  return out;
}
