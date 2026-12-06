// Login com Google (Google Identity Services). Só o ID token fica no sessionStorage.
import { CONFIG } from './config.js';

const CHAVE = 'gaia.token';
let esperando = [];       // chamadas aguardando um novo login
let aoEntrar = null;      // callback do app depois do 1º login
let gisPronto = null;

function payload(token) {
  try {
    const b = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(atob(b).split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')));
  } catch (e) { return null; }
}

function valido(token, folgaSeg = 60) {
  const p = token && payload(token);
  return !!p && p.exp * 1000 > Date.now() + folgaSeg * 1000;
}

function carregarGis() {
  if (gisPronto) return gisPronto;
  gisPronto = new Promise((resolve, reject) => {
    const t0 = Date.now();
    (function esperar() {
      if (window.google && google.accounts && google.accounts.id) {
        google.accounts.id.initialize({
          client_id: CONFIG.GOOGLE_CLIENT_ID,
          callback: (r) => receberCredencial(r.credential),
          auto_select: true,
          cancel_on_tap_outside: false,
          ux_mode: 'popup'
        });
        resolve();
      } else if (Date.now() - t0 > 15000) {
        reject(new Error('Não foi possível carregar o login do Google. Verifique a conexão e recarregue a página.'));
      } else setTimeout(esperar, 100);
    })();
  });
  return gisPronto;
}

function receberCredencial(token) {
  sessionStorage.setItem(CHAVE, token);
  esconderTela();
  const fila = esperando; esperando = [];
  fila.forEach((r) => r(token));
  if (aoEntrar) { const f = aoEntrar; aoEntrar = null; f(token); }
}

function mostrarTela(msg) {
  const tela = document.getElementById('login');
  tela.hidden = false;
  document.getElementById('login-msg').textContent = msg || '';
  carregarGis().then(() => {
    const alvo = document.getElementById('login-botao');
    alvo.innerHTML = '';
    google.accounts.id.renderButton(alvo, { theme: 'filled_black', size: 'large', text: 'signin_with', shape: 'pill', locale: 'pt-BR' });
    google.accounts.id.prompt();
  }).catch((e) => { document.getElementById('login-msg').textContent = e.message; });
}

function esconderTela() { document.getElementById('login').hidden = true; }

/** Primeiro acesso: resolve com o token (da sessão ou de um novo login). */
export function iniciar() {
  const t = sessionStorage.getItem(CHAVE);
  if (valido(t)) return Promise.resolve(t);
  return new Promise((resolve) => { aoEntrar = resolve; mostrarTela(); });
}

/** Token válido para uma chamada; se expirou, mostra o login por cima da tela atual (sem perder o que foi digitado). */
export function obterToken() {
  const t = sessionStorage.getItem(CHAVE);
  if (valido(t, 30)) return Promise.resolve(t);
  return novoLogin('Sua sessão expirou. Entre de novo para continuar — o que você digitou foi mantido.');
}

export function novoLogin(msg) {
  sessionStorage.removeItem(CHAVE);
  return new Promise((resolve) => { esperando.push(resolve); mostrarTela(msg); });
}

/** Acesso negado: mostra a mensagem na tela de login. */
export function negar(msg) {
  sessionStorage.removeItem(CHAVE);
  aoEntrar = () => location.reload();
  mostrarTela(msg);
}

export function sair() {
  sessionStorage.removeItem(CHAVE);
  if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
  location.hash = '';
  location.reload();
}

export function emailDoToken() {
  const p = payload(sessionStorage.getItem(CHAVE) || '');
  return p ? p.email : '';
}
