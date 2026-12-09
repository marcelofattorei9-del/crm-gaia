// Inicialização, roteamento por hash e casca da aplicação.
import { iniciar, sair } from './auth.js';
import { api } from './api.js';
import * as store from './store.js';
import { esc, erroBloco } from './ui.js';
import * as fila from './views/fila.js';
import * as ficha from './views/ficha.js';
import * as novoLead from './views/novo-lead.js';
import * as funil from './views/funil.js';
import * as dashboard from './views/dashboard.js';
import * as agenda from './views/agenda.js';
import * as admin from './views/admin.js';

const ROTAS = {
  fila: fila.render,
  lead: ficha.render,
  novo: novoLead.render,
  funil: funil.render,
  dashboard: dashboard.render,
  agenda: agenda.render,
  admin: admin.render
};

function lerRota() {
  const h = location.hash.replace(/^#\/?/, '');
  const [caminho, query] = h.split('?');
  const partes = caminho.split('/').filter(Boolean);
  const params = new URLSearchParams(query || '');
  return { nome: partes[0] || 'fila', id: partes[1] ? decodeURIComponent(partes[1]) : '', params };
}

let renderAtual = 0;

async function navegar() {
  const rota = lerRota();
  const render = ROTAS[rota.nome] || ROTAS.fila;
  document.querySelectorAll('.nav a').forEach((a) => {
    const ativo = a.dataset.rota === rota.nome || (rota.nome === 'lead' && a.dataset.rota === 'fila');
    if (ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const main = document.getElementById('conteudo');
  const meu = ++renderAtual;
  try {
    await render(main, rota, () => meu === renderAtual);
  } catch (e) {
    if (meu !== renderAtual) return;
    main.innerHTML = erroBloco(e.message || 'Erro inesperado.');
    main.querySelector('[data-acao="tentar"]').addEventListener('click', navegar);
  }
  if (meu === renderAtual && rota.nome !== 'lead') main.focus({ preventScroll: true });
}

async function inicio() {
  document.getElementById('sair').addEventListener('click', sair);
  await iniciar();
  let me;
  try {
    me = await api('me');
  } catch (e) {
    if (e.code !== 403) {
      document.getElementById('login').hidden = false;
      document.getElementById('login-msg').textContent = e.message;
    }
    return;
  }
  store.setUsuario(me);
  document.getElementById('usuario-nome').innerHTML =
    esc(me.nome && !/^\[PREENCHER/.test(me.nome) ? me.nome : me.email) +
    (me.perfil === 'Gestor' || me.perfil === 'Acadêmico' ? ' <span class="perfil">' + esc(me.perfil) + '</span>' : '');
  if (me.perfil === 'Gestor') document.querySelectorAll('[data-so-gestor]').forEach((el) => { el.hidden = false; });
  document.getElementById('app').hidden = false;
  window.addEventListener('hashchange', navegar);
  await store.listas().catch(() => null); // aquece o cache; cada tela trata o erro
  navegar();
}

inicio();
