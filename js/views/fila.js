// Minha fila: atrasados, para hoje, novos sem contato, novos sem responsável e próximos 7 dias.
import * as store from '../store.js';
import { api } from '../api.js';
import { esc, carregando, cursoTag, etapaBadge, tempTag, dataCurta, haQuanto, diaSP, opcoes, toast, comBotao, etapaFechada, $, $$ } from '../ui.js';

// filtros da sessão (o de curso é lembrado no navegador)
const filtros = { busca: '', ingresso: '', etapa: '', temperatura: '', origem: '', formaIngresso: '', responsavel: '' };
let abertos = false;

export async function render(main, rota, vivo) {
  main.innerHTML = carregando('Carregando sua fila…');
  const [l, todos] = await Promise.all([store.listas(), store.leads(rota.params.get('recarregar') === '1')]);
  if (!vivo()) return;
  desenhar(main, l, todos);
}

function filtrar(todos) {
  const curso = store.filtroCurso();
  const b = filtros.busca.trim().toLowerCase();
  const bDig = b.replace(/\D/g, '');
  return todos.filter((x) => {
    if (curso !== 'Todos' && (x.curso || 'Ainda não sei') !== curso) return false;
    if (filtros.ingresso && x.ingresso !== filtros.ingresso) return false;
    if (filtros.etapa && x.etapa !== filtros.etapa) return false;
    if (filtros.temperatura && x.temperatura !== filtros.temperatura) return false;
    if (filtros.origem && x.origem !== filtros.origem) return false;
    if (filtros.formaIngresso && x.formaIngresso !== filtros.formaIngresso) return false;
    if (filtros.responsavel === '__sem' && x.responsavel) return false;
    if (filtros.responsavel && filtros.responsavel !== '__sem' && String(x.responsavel).toLowerCase() !== filtros.responsavel) return false;
    if (b) {
      const alvo = [x.nome, x.email, x.id].join(' ').toLowerCase();
      const fone = String(x.whatsapp || '').replace(/\D/g, '');
      if (!alvo.includes(b) && !(bDig.length >= 4 && fone.includes(bDig))) return false;
    }
    return true;
  });
}

function blocos(lista) {
  const eu = (store.usuario().email || '').toLowerCase();
  const gestor = store.ehGestor();
  const hoje = diaSP(new Date());
  const em7 = Date.now() + 7 * 86400000;
  const b = { atrasados: [], hoje: [], novos: [], livres: [], semana: [] };
  lista.forEach((x) => {
    if (etapaFechada(x.etapa)) return;
    if (!x.responsavel && x.etapa === 'Novo') { b.livres.push(x); return; }
    const meu = String(x.responsavel).toLowerCase() === eu;
    if (!meu && !gestor) return;
    if (x.flags.atrasado) b.atrasados.push(x);
    else if (x.flags.hoje) b.hoje.push(x);
    else if (x.flags.semContato) b.novos.push(x);
    else if (x.proximaData && diaSP(x.proximaData) > hoje && new Date(x.proximaData).getTime() <= em7) b.semana.push(x);
  });
  const porData = (a, c) => String(a.proximaData).localeCompare(String(c.proximaData));
  b.atrasados.sort(porData); b.hoje.sort(porData); b.semana.sort(porData);
  const porEntrada = (a, c) => String(a.dataHora).localeCompare(String(c.dataHora));
  b.novos.sort(porEntrada); b.livres.sort(porEntrada);
  return b;
}

/** Etiquetas de prazo vencido: SLA do 1º contato e próxima ação atrasada (ícone + texto, não só cor). */
export function tagsVencido(x) {
  const f = x.flags || {};
  return (f.slaEstourado ? '<span class="tag tag-vencido"><span aria-hidden="true">⚠</span> SLA vencido</span> ' : '') +
    (f.atrasado ? '<span class="tag tag-vencido"><span aria-hidden="true">⚠</span> Ação vencida</span> ' : '');
}

export function cartao(x, l, opcoesCartao = {}) {
  const f = x.flags;
  let linha2 = '';
  if (f.semContato || (!x.responsavel && x.etapa === 'Novo')) {
    linha2 = `<span class="${f.slaEstourado ? 'alerta' : 'suave'}">${f.slaEstourado ? '⚠ SLA estourado · ' : ''}Entrou ${esc(haQuanto(x.dataHora))}</span>`;
  } else if (x.proximaData) {
    linha2 = `<span class="${f.atrasado ? 'alerta' : 'suave'}">${f.atrasado ? '⚠ ' : ''}${esc(dataCurta(x.proximaData))} · ${esc(x.proximaAcao || 'Próxima ação')}</span>`;
  }
  const resp = store.ehAcademico() && x.responsavelNome ? `<span class="suave">· ${esc(x.responsavelNome)}</span>` : '';
  const assumir = opcoesCartao.assumir
    ? `<button type="button" class="btn btn-primario btn-pequeno" data-assumir="${esc(x.id)}" data-versao="${x.versao}">Assumir lead</button>` : '';
  return `<li class="cartao${f.atrasado || f.slaEstourado ? ' cartao-alerta' : ''}">
    <a class="cartao-link" href="#/lead/${encodeURIComponent(x.id)}">
      <span class="cartao-nome">${esc(x.nome)}${x.teste ? ' <span class="tag tag-teste">TESTE</span>' : ''}</span>
      <span class="cartao-tags">${tagsVencido(x)}${tagPagamento(x)}${cursoTag(x.curso, x.ingresso)} ${etapaBadge(x.etapa, l.etapas)} ${tempTag(x.temperatura)}</span>
      <span class="cartao-linha">${linha2} ${resp}</span>
    </a>${assumir}
  </li>`;
}

/** Etiqueta da situação do pagamento da matrícula (texto + ícone, não só cor). */
export function tagPagamento(x) {
  const p = x.pagamento;
  if (!p) return '';
  if (p.status === 'conciliado') return '<span class="tag tag-pago"><span aria-hidden="true">✓</span> Pago e conciliado</span> ';
  if (p.status === 'marketplace') return `<span class="tag tag-pago"><span aria-hidden="true">✓</span> Via ${esc(p.marketplace)}</span> `;
  return '<span class="tag tag-conciliar"><span aria-hidden="true">⏳</span> Pagamento a conciliar</span> ';
}

/** Blocos da Secretaria (perfil Acadêmico): resultado do vestibular, conciliação e matrícula. */
function blocosSecretaria(lista, l) {
  const sel = l.etapaProcessoSeletivo, aprov = l.etapaAprovado, pag = l.etapaPagamento, docs = l.etapaDocs;
  const b = { resultado: [], conciliar: [], prontos: [] };
  lista.forEach((x) => {
    if (etapaFechada(x.etapa)) return;
    if (x.etapa === sel) { b.resultado.push(x); return; }
    if (![aprov, pag, docs].includes(x.etapa)) return;
    const st = x.pagamento && x.pagamento.status;
    if (st === 'a conciliar') b.conciliar.push(x);
    else if (st === 'conciliado' || st === 'marketplace') b.prontos.push(x);
  });
  return b;
}

function secao(id, titulo, itens, l, classe, vazio, opc) {
  return `<section class="bloco ${classe || ''}" aria-labelledby="t-${id}">
    <h2 id="t-${id}" class="bloco-titulo">${esc(titulo)} <span class="contador">${itens.length}</span></h2>
    ${itens.length ? `<ul class="cartoes">${itens.map((x) => cartao(x, l, opc)).join('')}</ul>` : `<p class="vazio">${esc(vazio)}</p>`}
  </section>`;
}

export function barraCurso(l) {
  const atual = store.filtroCurso();
  const cursos = ['Todos'].concat(store.cursosDoFiltro(l));
  return `<div class="segmentado" role="radiogroup" aria-label="Filtrar por curso">
    ${cursos.map((c) => `<button type="button" role="radio" aria-checked="${c === atual}" data-curso="${esc(c)}">${esc(c)}</button>`).join('')}
  </div>`;
}

function painelFiltros(l, todos) {
  const ingressos = [...new Set((l.cursos || []).map((c) => c.ingresso).filter(Boolean))];
  const usuarios = (l.usuarios || []).map((u) => ({ valor: u.email, rotulo: u.nome && !/^\[PREENCHER/.test(u.nome) ? u.nome : u.email }));
  return `<div class="filtros" ${abertos ? '' : 'hidden'} id="painel-filtros">
    <label>Ingresso<select data-f="ingresso">${opcoes(ingressos, filtros.ingresso, 'Todos')}</select></label>
    <label>Etapa<select data-f="etapa">${opcoes(l.etapas, filtros.etapa, 'Todas')}</select></label>
    <label>Temperatura<select data-f="temperatura">${opcoes(l.temperaturas, filtros.temperatura, 'Todas')}</select></label>
    <label>Canal de origem<select data-f="origem">${opcoes(l.canaisOrigem, filtros.origem, 'Todos')}</select></label>
    <label>Forma de ingresso<select data-f="formaIngresso">${opcoes(l.formasIngresso, filtros.formaIngresso, 'Todas')}</select></label>
    ${store.ehAcademico() ? `<label>Responsável<select data-f="responsavel">${opcoes([{ valor: '__sem', rotulo: 'Sem responsável' }].concat(usuarios), filtros.responsavel, 'Todos')}</select></label>` : ''}
    <button type="button" class="btn btn-texto" data-acao="limpar">Limpar filtros</button>
  </div>`;
}

function desenhar(main, l, todos) {
  const lista = filtrar(todos);
  const ativos = ['ingresso', 'etapa', 'temperatura', 'origem', 'formaIngresso', 'responsavel'].filter((k) => filtros[k]).length;
  let corpo;
  if (filtros.busca.trim()) {
    corpo = secao('busca', 'Resultado da busca', lista, l, '', 'Nenhum lead encontrado.');
  } else {
    const b = blocos(lista);
    let sec = '';
    if (store.ehAcademico() && l.etapaProcessoSeletivo) {
      const s = blocosSecretaria(lista, l);
      sec = '<h2 class="grupo-titulo">Secretaria</h2>' + [
        secao('resultado', 'Aguardando resultado do vestibular', s.resultado, l, '', 'Ninguém aguardando resultado.'),
        secao('conciliar', 'Pagamento informado, aguardando conciliação', s.conciliar, l, '', 'Nenhum pagamento aguardando o financeiro.'),
        secao('prontos', 'Pagos: conferir documentos e matricular', s.prontos, l, '', 'Nenhum aluno pronto para matricular.')
      ].join('') + '<h2 class="grupo-titulo">Minha fila</h2>';
    }
    corpo = sec + [
      secao('atrasados', 'Atrasados', b.atrasados, l, 'bloco-atrasados', 'Nenhuma ação vencida.'),
      secao('hoje', 'Para hoje', b.hoje, l, '', 'Nada agendado para hoje.'),
      secao('novos', 'Novos sem contato', b.novos, l, '', 'Nenhum lead novo esperando o 1º contato.'),
      secao('livres', 'Novos sem responsável', b.livres, l, '', 'Nenhum lead livre para assumir.', { assumir: true }),
      secao('semana', 'Próximos 7 dias', b.semana, l, '', 'Nada agendado para os próximos dias.')
    ].join('');
  }
  main.innerHTML = `
    <div class="cabecalho-tela">
      <h1>Minha fila</h1>
      <button type="button" class="btn btn-texto" data-acao="recarregar" title="Buscar dados novos na planilha">↻ Atualizar</button>
    </div>
    ${barraCurso(l)}
    <div class="busca-linha">
      <label class="busca"><span class="sr">Buscar por nome, WhatsApp, e-mail ou ID</span>
        <input type="search" id="busca" placeholder="Buscar nome, WhatsApp, e-mail ou ID" value="${esc(filtros.busca)}" autocomplete="off"></label>
      <button type="button" class="btn" data-acao="filtros" aria-expanded="${abertos}" aria-controls="painel-filtros">Filtros${ativos ? ` (${ativos})` : ''}</button>
    </div>
    ${painelFiltros(l, todos)}
    ${corpo}`;
  ligar(main, l, todos);
}

function ligar(main, l, todos) {
  $$('[data-curso]', main).forEach((b) => b.addEventListener('click', () => {
    store.setFiltroCurso(b.dataset.curso); desenhar(main, l, todos);
  }));
  const busca = $('#busca', main);
  busca.addEventListener('input', () => {
    filtros.busca = busca.value;
    const pos = busca.selectionStart;
    desenhar(main, l, todos);
    const nova = $('#busca', main); nova.focus(); nova.setSelectionRange(pos, pos);
  });
  $('[data-acao="filtros"]', main).addEventListener('click', () => { abertos = !abertos; desenhar(main, l, todos); });
  $$('[data-f]', main).forEach((s) => s.addEventListener('change', () => { filtros[s.dataset.f] = s.value; desenhar(main, l, todos); }));
  const limpar = $('[data-acao="limpar"]', main);
  if (limpar) limpar.addEventListener('click', () => {
    Object.keys(filtros).forEach((k) => { if (k !== 'busca') filtros[k] = ''; });
    desenhar(main, l, todos);
  });
  $('[data-acao="recarregar"]', main).addEventListener('click', async (ev) => {
    await comBotao(ev.currentTarget, 'Atualizando…', async () => {
      const [l2, t2] = await Promise.all([store.listas(true), store.leads(true)]);
      l = l2; todos = t2;
    }).catch((e) => toast(e.message, 'erro'));
    desenhar(main, l, todos);
  });
  $$('[data-assumir]', main).forEach((b) => b.addEventListener('click', async () => {
    try {
      await comBotao(b, 'Assumindo…', () => api('assumirLead', { id: b.dataset.assumir }));
      store.invalidarLeads();
      toast('Lead assumido. Ele agora está na sua fila.');
      location.hash = '#/lead/' + encodeURIComponent(b.dataset.assumir);
    } catch (e) {
      toast(e.message, 'erro');
      store.invalidarLeads();
      todos = await store.leads(true).catch(() => todos);
      desenhar(main, l, todos);
    }
  }));
}
