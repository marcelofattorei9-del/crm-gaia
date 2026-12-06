// Chamadas à API do CRM (Apps Script). POST com text/plain evita o preflight de CORS.
import { CONFIG } from './config.js';
import { obterToken, novoLogin, negar } from './auth.js';

export class ApiError extends Error {
  constructor(msg, code) { super(msg); this.code = code || 0; }
}

// Ações só de leitura podem ser repetidas automaticamente; gravações nunca (evita gravar duas vezes).
const LEITURA = ['me', 'listas', 'listarLeads', 'obterLead'];

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function enviar(action, token, payload) {
  const res = await fetch(CONFIG.ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, token, payload: payload || {} }),
    redirect: 'follow'
  });
  if (!res.ok) throw new ApiError('O servidor respondeu com erro (' + res.status + '). Tente de novo.', res.status);
  return res.json();
}

export async function api(action, payload, _tentativaLogin = false) {
  if (!CONFIG.ENDPOINT) throw new ApiError('CRM não configurado: falta a URL da API em js/config.js.');
  const token = await obterToken();
  const tentativas = LEITURA.includes(action) ? 2 : 1;
  let json;
  for (let i = 0; i < tentativas; i++) {
    try {
      json = await enviar(action, token, payload);
      break;
    } catch (e) {
      if (i === tentativas - 1) {
        throw e instanceof ApiError ? e : new ApiError('Sem conexão com o servidor. Verifique a internet e tente de novo.');
      }
      await esperar(800);
    }
  }
  if (json.ok) return json.data;
  if (json.code === 401 && !_tentativaLogin) {
    await novoLogin('Sua sessão expirou. Entre de novo para continuar — o que você digitou foi mantido.');
    return api(action, payload, true);
  }
  if (json.code === 403 && action === 'me') negar(json.error);
  throw new ApiError(json.error || 'Erro inesperado.', json.code);
}
