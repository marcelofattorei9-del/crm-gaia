// Dashboard (geral e por atendente). Os números chegam agregados do servidor (ação "dashboard",
// cache de 60 s); nenhum dado pessoal de lead passa por esta tela.
// Regras visuais: cores categóricas em ordem fixa por curso (a cor segue o curso, nunca a posição),
// um eixo por gráfico, legenda + rótulos diretos, dica ao passar o mouse e opção de ver em tabela.
import { api } from '../api.js';
import * as store from '../store.js';
import { esc, carregando, erroBloco, opcoes, moeda, data, $, $$ } from '../ui.js';

const CHART_JS = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';

// Paleta categórica (tema escuro), ordem validada para daltonismo. Status são reservados.
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const NEUTRO = '#9c9c9c';
const TINTA = { primaria: '#efefef', secundaria: '#9c9c9c', grade: '#303030', eixo: '#474747' };

let filtros = null;        // filtros da sessão (em memória)
let graficos = [];         // instâncias do Chart.js para destruir ao redesenhar
let ultimo = null;         // último dashboard recebido
let modoEvol = 'dia';      // evolução: 'dia' ou 'acumulado'

export async function render(main, rota, vivo) {
  if (!filtros) filtros = { curso: store.filtroCurso(), ingresso: '', de: '', ate: '', atendente: '', canal: '', tipoCanal: '', formaIngresso: '' };
  else filtros.curso = store.filtroCurso();
  await carregar(main, vivo, false);
}

async function carregar(main, vivo, forcar) {
  limparGraficos();
  const area = $('#dash-corpo', main);
  if (area) area.innerHTML = carregando('Calculando os indicadores…');
  else main.innerHTML = carregando('Calculando os indicadores…');
  let d;
  try {
    d = await api('dashboard', Object.assign({}, filtros, forcar ? { semCache: true } : {}));
  } catch (e) {
    if (!vivo()) return;
    main.innerHTML = erroBloco(e.message || 'Não foi possível carregar o dashboard.');
    $('[data-acao="tentar"]', main).addEventListener('click', () => carregar(main, vivo, true));
    return;
  }
  if (!vivo()) return;
  ultimo = d;
  desenhar(main, d, vivo);
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------
const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const num = (n) => (n === null || n === undefined ? '—' : nf.format(n));
const pct = (x) => (x === null || x === undefined ? '—' : Math.round(x * 100) + '%');
const horas = (h) => (h === null || h === undefined ? '—' : (h < 48 ? nf.format(h) + ' h' : nf.format(h / 24) + ' d'));
const preencher = (txt) => /PREENCHER/i.test(String(txt || ''));
const nomeUsuario = (n, e) => (n && !preencher(n) ? n : e);

/** Cor fixa por curso: a posição do curso na lista do servidor (ordem da aba Cursos). */
function corCurso(d, curso) {
  const i = d.opcoes.cursos.indexOf(curso);
  return i >= 0 && i < SERIES.length ? SERIES[i] : NEUTRO;
}

// ---------------------------------------------------------------------------
// Tela
// ---------------------------------------------------------------------------
function desenhar(main, d, vivo) {
  limparGraficos();
  const gestor = d.perfil === 'Gestor' || d.perfil === 'Acadêmico'; // vê a equipe (o financeiro só vem para o Gestor)
  const f = filtros;
  const cursos = ['Todos'].concat(d.opcoes.cursos);
  const atendOps = d.opcoes.atendentes.map((a) => ({ valor: a.email, rotulo: nomeUsuario(a.nome, a.email) }));

  main.innerHTML = `
    <div class="cabecalho-tela"><h1>Dashboard</h1>
      <button type="button" class="btn btn-pequeno" id="dash-atualizar">Atualizar</button>
    </div>
    <div class="segmentado" role="radiogroup" aria-label="Filtrar por curso">
      ${cursos.map((c) => `<button type="button" role="radio" aria-checked="${c === (f.curso || 'Todos')}" data-curso="${esc(c)}">${esc(c)}</button>`).join('')}
    </div>
    <form class="dash-filtros" id="dash-filtros" aria-label="Filtros do dashboard">
      <label>Ingresso <select name="ingresso">${opcoes(d.opcoes.ingressos, f.ingresso, 'Todos')}</select></label>
      <label>De <input type="date" name="de" value="${esc(f.de)}"></label>
      <label>Até <input type="date" name="ate" value="${esc(f.ate)}"></label>
      ${gestor
        ? `<label>Atendente <select name="atendente">${opcoes(atendOps, f.atendente, 'Todos')}</select></label>`
        : `<p class="dash-travado">Atendente: <strong>${esc(nomeUsuario(d.atendenteNome, ''))}</strong> <span class="suave">(você)</span></p>`}
      <label>Canal de origem <select name="canal">${opcoes(d.opcoes.canais, f.canal, 'Todos')}</select></label>
      <label>Tipo de canal <select name="tipoCanal">${opcoes(['Próprio', 'Marketplace'], f.tipoCanal, 'Todos')}</select></label>
      <label>Forma de ingresso <select name="formaIngresso">${opcoes(d.opcoes.formas, f.formaIngresso, 'Todas')}</select></label>
      <button type="button" class="btn btn-texto btn-pequeno" id="dash-limpar">Limpar filtros</button>
    </form>
    <div id="dash-corpo">${corpo(d, gestor)}</div>`;

  // filtros
  $$('[data-curso]', main).forEach((b) => b.addEventListener('click', () => {
    store.setFiltroCurso(b.dataset.curso);
    f.curso = b.dataset.curso;
    carregar(main, vivo, false);
  }));
  $('#dash-filtros', main).addEventListener('change', (ev) => {
    const el = ev.target;
    if (!el.name) return;
    f[el.name] = el.value;
    if (f.de && f.ate && f.de > f.ate) { el.setCustomValidity('A data inicial deve ser antes da final.'); el.reportValidity(); return; }
    el.setCustomValidity('');
    carregar(main, vivo, false);
  });
  $('#dash-limpar', main).addEventListener('click', () => {
    Object.assign(f, { ingresso: '', de: '', ate: '', atendente: '', canal: '', tipoCanal: '', formaIngresso: '' });
    carregar(main, vivo, false);
  });
  $('#dash-atualizar', main).addEventListener('click', () => carregar(main, vivo, true));

  ligarCorpo(main, d);
}

function corpo(d, gestor) {
  const k = d.kpis;
  const avisoTeste = d.leadsTeste
    ? `<p class="aviso" role="note">⚠ Os números incluem <strong>${d.leadsTeste}</strong> leads fictícios de TESTE. Rode <code>limparTeste()</code> no Apps Script antes de usar o dashboard para valer.</p>` : '';
  return `
    ${avisoTeste}
    <p class="suave">Atualizado em ${esc(new Date(d.geradoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }).slice(0, 17))}${d.doCache ? ' (cache de 60 s)' : ''}.
      ${d.filtros.atendente ? `Recorte: <strong>${esc(nomeUsuario(d.atendenteNome, d.filtros.atendente))}</strong>.` : ''}</p>

    <section class="dash-secao" aria-labelledby="h-metas">
      <h2 id="h-metas">Matrículas × meta, por curso e ingresso</h2>
      <p class="suave">Contam todas as matrículas do curso e ingresso (não dependem do período, do canal nem do atendente).</p>
      <div class="dash-cartoes">${d.cartoes.map((c) => cartaoCurso(d, c)).join('') || '<p class="suave">Nenhum curso ativo neste filtro.</p>'}</div>
      ${d.cartoes.length > 1 ? totalFaculdade(d) : ''}
    </section>

    ${gestor && d.financeiro ? `<section class="dash-secao" aria-labelledby="h-fin">
      <h2 id="h-fin">Valores de matrícula e devoluções</h2>
      ${financeiro(d.financeiro)}
    </section>` : ''}

    <section class="dash-secao" aria-labelledby="h-kpis">
      <h2 id="h-kpis">Totais ${d.filtros.atendente ? 'da equipe e do atendente' : 'da faculdade'} no período</h2>
      ${tabelaKpis(d)}
    </section>

    <section class="dash-secao" aria-labelledby="h-funil">
      <h2 id="h-funil">Funil de vendas</h2>
      <p class="suave">Pela <strong>etapa máxima atingida</strong>: um lead perdido conta em todas as etapas por onde passou.
        “da anterior” = conversão etapa a etapa; “do total” = conversão acumulada desde Novo.</p>
      <div class="dash-funis">${d.funis.map((fu) => funil(d, fu)).join('')}</div>
    </section>

    ${gestor && d.tabela ? `<section class="dash-secao" aria-labelledby="h-atend">
      <h2 id="h-atend">Por atendente</h2>
      <p class="suave">Clique no nome para abrir a quebra por curso. Qualificado = chegou a “${esc(d.etapaQualificado)}”; processo seletivo = chegou a “${esc(d.etapaProcessoSeletivo)}”.</p>
      ${tabelaAtendentes(d)}
    </section>` : ''}

    <div class="dash-grade">
      <section class="dash-secao" aria-labelledby="h-obj">
        <h2 id="h-obj">Objeções</h2>
        <p class="suave">Leads que levantaram cada objeção (e % dos leads do recorte).</p>
        <label class="filtro-inline">Ver <select id="obj-recorte">${opcoesObjecoes(d)}</select></label>
        <div id="obj-lista">${listaBarras(d.objecoes.atendente || d.objecoes.geral, { cor: SERIES[0], pct: true })}</div>
      </section>

      <section class="dash-secao" aria-labelledby="h-perda">
        <h2 id="h-perda">Motivos de perda</h2>
        <p class="suave">${k.atendente ? 'Leads do atendente' : 'Leads do recorte'} hoje em “Perdido”.</p>
        ${listaBarras(d.motivosPerda, { cor: SERIES[0], pct: true })}
      </section>
    </div>

    <section class="dash-secao" aria-labelledby="h-origem">
      <h2 id="h-origem">Origem dos leads</h2>
      ${tipoCanal(d)}
      <div class="dash-grade">
        <div><h3>Por canal</h3>${listaLeadsMatriculas(d.origem.porCanal, (c) => c.tipo)}</div>
        <div><h3>Por campanha (utm_campaign)</h3>${listaLeadsMatriculas(d.origem.porCampanha)}</div>
      </div>
    </section>

    <div class="dash-grade">
      <section class="dash-secao" aria-labelledby="h-forma">
        <h2 id="h-forma">Forma de ingresso</h2>
        ${listaLeadsMatriculas(d.formasIngresso)}
      </section>
      <section class="dash-secao" aria-labelledby="h-cruzado">
        <h2 id="h-cruzado">Interesse cruzado</h2>
        <h3>Perguntaram pelos dois cursos</h3>
        ${listaBarras(d.interesseCruzado.ambos, { cor: SERIES[2] }) }
        <h3>Trocas de curso (de → para)</h3>
        ${listaBarras(d.interesseCruzado.trocas, { cor: SERIES[2] })}
      </section>
    </div>

    <section class="dash-secao" aria-labelledby="h-evol">
      <h2 id="h-evol">Evolução diária</h2>
      ${evolucao(d)}
    </section>

    <section class="dash-secao" aria-labelledby="h-comissao">
      <h2 id="h-comissao">Comissão potencial</h2>
      ${comissao(d)}
    </section>`;
}

// ---- 1. cartões por curso e ingresso ----------------------------------------
function cartaoCurso(d, c) {
  const cor = corCurso(d, c.curso);
  const meta = c.meta;
  const escala = Math.max(meta || 0, c.equilibrio || 0, c.matriculados, 1);
  const largura = Math.min(100, (c.matriculados / escala) * 100);
  const marca = (v) => (v === null ? '' : Math.min(100, (v / escala) * 100));
  const status = c.equilibrio === null
    ? `<span class="status status-neutro"><span aria-hidden="true">?</span> Ponto de equilíbrio: <span class="preencher">[PREENCHER]</span></span>`
    : c.matriculados >= c.equilibrio
      ? `<span class="status status-bom"><span aria-hidden="true">✓</span> Equilíbrio atingido — turma viável</span>`
      : `<span class="status status-aviso"><span aria-hidden="true">▲</span> Faltam ${c.equilibrio - c.matriculados} para o equilíbrio (${c.equilibrio})</span>`;
  let prazo;
  if (c.diasAteLimite === null) prazo = `Data-limite: ${preencher(c.dataLimiteTxt) || !c.dataLimiteTxt ? '<span class="preencher">[PREENCHER]</span>' : esc(c.dataLimiteTxt)}`;
  else if (c.diasAteLimite < 0) prazo = `<span class="status status-critico"><span aria-hidden="true">✕</span> Captação encerrada em ${esc(data(c.dataLimite))}</span>`;
  else prazo = `<strong>${c.diasAteLimite}</strong> dia${c.diasAteLimite === 1 ? '' : 's'} até a data-limite (${esc(data(c.dataLimite))})`;
  const rotuloMeter = `${c.matriculados} matriculados de meta ${meta === null ? 'não definida' : meta}` +
    (c.equilibrio !== null ? `, ponto de equilíbrio ${c.equilibrio}` : '');
  return `<article class="dash-cartao" style="--cor:${cor}">
    <h3><span class="ponto" aria-hidden="true"></span>${esc(c.curso)} · ${esc(c.ingresso)}${c.turno ? ` <span class="suave">(${esc(c.turno)})</span>` : ''}${c.ativo === false ? ' <span class="tag">inativo</span>' : ''}</h3>
    <p class="dash-numero">${c.matriculados}<span class="suave"> / ${meta === null ? '<span class="preencher">[PREENCHER]</span>' : meta} matrículas</span></p>
    <div class="meter" role="img" aria-label="${esc(rotuloMeter)}">
      <div class="meter-fill" style="width:${largura}%"></div>
      ${c.equilibrio !== null ? `<div class="meter-marca" style="left:${marca(c.equilibrio)}%" title="Ponto de equilíbrio: ${c.equilibrio}"></div>` : ''}
    </div>
    <p class="meter-legenda suave">${meta !== null ? `${pct(c.matriculados / meta)} da meta` : 'Meta [PREENCHER]'}${c.equilibrio !== null ? ` · <span class="marca-legenda" aria-hidden="true"></span> equilíbrio ${c.equilibrio}` : ''}</p>
    <p>${status}</p>
    <ul class="dash-mini">
      <li>Vagas restantes: <strong>${c.vagasRestantes === null ? '<span class="preencher">[PREENCHER]</span>' : c.vagasRestantes}</strong>${c.vagas !== null ? ` de ${c.vagas}` : ''}</li>
      <li>${prazo}</li>
      <li>Leads do curso: <strong>${c.leads}</strong></li>
    </ul>
  </article>`;
}

function totalFaculdade(d) {
  const t = d.totalFaculdade;
  const v = (o) => (o.valor === null ? '<span class="preencher">[PREENCHER]</span>' : num(o.valor) + (o.completo ? '' : ' <span class="suave">(parcial)</span>'));
  return `<div class="dash-total">
    <strong>Total da faculdade (soma dos cursos acima):</strong>
    <span>${t.matriculados} matriculados</span>
    <span>meta ${v(t.meta)}</span>
    <span>equilíbrio ${v(t.equilibrio)}</span>
    <span>vagas ${v(t.vagas)}</span>
  </div>`;
}

// ---- totais (KPIs) ------------------------------------------------------------
function tabelaKpis(d) {
  const g = d.kpis.geral, a = d.kpis.atendente;
  const linhas = [
    ['Leads no período', 'leads', num],
    ['Matriculados', 'matriculados', num],
    ['Conversão lead → matrícula', 'conversao', pct],
    [`SLA do 1º contato estourado (${d.slaHoras} h)`, 'slaEstourado', num, true],
    ['Ações vencidas', 'acoesVencidas', num, true],
    ['“Ainda não sei” / sem curso definido', 'semCurso', num],
    ['Perdidos', 'perdidos', num],
    ['Desistentes (já tinham pago)', 'desistentes', num, true]
  ];
  const tile = (rotulo, chave, fmt, ruim) => `<div class="kpi${ruim && (a ? a[chave] : g[chave]) > 0 ? ' kpi-alerta' : ''}">
      <span class="kpi-rotulo">${esc(rotulo)}</span>
      ${a ? `<span class="kpi-valor">${fmt(a[chave])}</span><span class="kpi-sub">equipe: ${fmt(g[chave])}</span>`
        : `<span class="kpi-valor">${fmt(g[chave])}</span>`}
      ${ruim && (a ? a[chave] : g[chave]) > 0 ? '<span class="kpi-sub"><span aria-hidden="true">▲</span> requer atenção</span>' : ''}
    </div>`;
  return `<div class="kpis">${linhas.map((l) => tile(...l)).join('')}</div>`;
}

// ---- 2. funil ----------------------------------------------------------------
function funil(d, fu) {
  // cor do curso quando o funil é de um curso; "Geral" e a média da equipe ficam em cinza neutro;
  // o funil de um atendente usa o azul da série 1.
  const cor = d.opcoes.cursos.includes(fu.rotulo) ? corCurso(d, fu.rotulo)
    : (fu.media || fu.rotulo === 'Geral' ? NEUTRO : SERIES[0]);
  const max = Math.max(1, fu.etapas[0].n);
  return `<figure class="funil-bloco" style="--cor:${cor}">
    <figcaption><span class="ponto" aria-hidden="true"></span>${esc(fu.rotulo)}</figcaption>
    <ol class="funil-barras">
      ${fu.etapas.map((e) => `<li title="${esc(e.etapa)}: ${num(e.n)} leads${e.conversaoEtapa !== null ? ` · ${pct(e.conversaoEtapa)} da etapa anterior · ${pct(e.conversaoAcumulada)} do total` : ''}">
        <span class="fb-topo"><span class="fb-etapa">${esc(e.etapa)}</span>
          <span class="fb-valor"><strong>${num(e.n)}</strong>${e.conversaoEtapa !== null ? ` <span class="fb-conv">${pct(e.conversaoEtapa)} da anterior · ${pct(e.conversaoAcumulada)} do total</span>` : ''}</span></span>
        <span class="fb-trilho"><span class="fb-barra${e.n ? '' : ' fb-zero'}" style="width:${(e.n / max) * 100}%"></span></span>
      </li>`).join('')}
    </ol>
    <p class="suave">Perdidos: ${num(fu.perdidos)} · Desistentes: ${num(fu.desistentes || 0)}</p>
  </figure>`;
}

// ---- 3. tabela por atendente --------------------------------------------------
const COLS_AT = [
  ['Atribuídos', 'atribuidos', num], ['Contatados', 'contatados', num],
  ['% contatados em até 24 h', 'pctContatados24h', pct], ['Tempo médio até o 1º contato', 'horasAte1oContato', horas],
  ['Interações', 'interacoes', num], ['Qualificados', 'qualificados', num], ['Processo seletivo', 'processoSeletivo', num],
  ['Matriculados', 'matriculados', num], ['Conversão', 'conversao', pct], ['Ações vencidas', 'acoesVencidas', num],
  ['Perdidos', 'perdidos', num]
];

function tabelaAtendentes(d) {
  const celulas = (r) => COLS_AT.map(([, k, fmt]) => `<td>${fmt(r[k])}</td>`).join('');
  return `<div class="tabela-rolagem"><table class="dash-tabela">
    <thead><tr><th scope="col">Atendente</th>${COLS_AT.map(([r]) => `<th scope="col">${esc(r)}</th>`).join('')}</tr></thead>
    <tbody>
      ${d.tabela.map((r, i) => `<tr class="at-linha">
          <th scope="row">${r.porCurso.length
            ? `<button type="button" class="btn-expandir" aria-expanded="false" aria-controls="${r.porCurso.map((_, j) => `at-${i}-${j}`).join(' ')}" data-expandir="${i}"><span aria-hidden="true">▸</span> ${esc(nomeUsuario(r.nome, r.email))}</button>`
            : esc(nomeUsuario(r.nome, r.email))}</th>
          ${celulas(r)}
        </tr>
        ${r.porCurso.map((c, j) => `<tr class="at-sub" id="at-${i}-${j}" data-de="${i}" hidden>
          <th scope="row"><span class="ponto" style="--cor:${corCurso(d, c.curso)}" aria-hidden="true"></span>${esc(c.curso)}</th>${celulas(c)}
        </tr>`).join('')}`).join('')}
    </tbody>
  </table></div>`;
}

// ---- 4/5/9. listas de barras ---------------------------------------------------
function opcoesObjecoes(d) {
  const ops = [];
  if (d.objecoes.atendente) ops.push({ valor: 'atendente', rotulo: 'Do atendente selecionado' });
  ops.push({ valor: 'geral', rotulo: 'Geral' });
  d.objecoes.porCurso.forEach((c, i) => ops.push({ valor: 'curso-' + i, rotulo: c.curso }));
  return opcoes(ops, d.objecoes.atendente ? 'atendente' : 'geral');
}

function listaBarras(itens, { cor, pct: comPct } = {}) {
  if (!itens || !itens.length) return '<p class="suave">Nada registrado neste recorte.</p>';
  const max = Math.max(...itens.map((i) => i.n), 1);
  return `<ol class="barras" style="--cor:${cor || SERIES[0]}">
    ${itens.map((i) => `<li title="${esc(i.nome)}: ${i.n}${comPct && i.pct !== null ? ` (${pct(i.pct)})` : ''}">
      <span class="barras-nome">${esc(i.nome)}</span>
      <span class="fb-trilho"><span class="fb-barra" style="width:${(i.n / max) * 100}%"></span></span>
      <span class="barras-valor"><strong>${i.n}</strong>${comPct && i.pct !== null ? ` <span class="suave">${pct(i.pct)}</span>` : ''}</span>
    </li>`).join('')}
  </ol>`;
}

/** Leads (barra) e matrículas (número + taxa) por grupo. */
function listaLeadsMatriculas(itens, extra) {
  if (!itens || !itens.length) return '<p class="suave">Nada registrado neste recorte.</p>';
  const max = Math.max(...itens.map((i) => i.leads), 1);
  return `<ol class="barras" style="--cor:${SERIES[0]}">
    ${itens.map((i) => `<li title="${esc(i.nome)}: ${i.leads} leads, ${i.matriculados} matrículas (${pct(i.leads ? i.matriculados / i.leads : null)})">
      <span class="barras-nome">${esc(i.nome)}${extra ? ` <span class="suave">· ${esc(extra(i))}</span>` : ''}</span>
      <span class="fb-trilho"><span class="fb-barra" style="width:${(i.leads / max) * 100}%"></span></span>
      <span class="barras-valor"><strong>${i.leads}</strong> leads · <strong>${i.matriculados}</strong> mat. <span class="suave">${pct(i.leads ? i.matriculados / i.leads : null)}</span></span>
    </li>`).join('')}
  </ol>`;
}

// ---- 6. tipo de canal × premissa -----------------------------------------------
function tipoCanal(d) {
  const [prop, mkt] = d.origem.porTipo;
  const premissa = d.origem.premissaMarketplace;
  const barra = (rotulo, a, b) => {
    const tot = a + b;
    const pa = tot ? (a / tot) * 100 : 0;
    return `<div class="tipo-linha">
      <span class="tipo-rotulo">${rotulo}</span>
      <div class="tipo-barra" role="img" aria-label="${rotulo}: Próprio ${a} (${Math.round(pa)}%), Marketplace ${b} (${tot ? Math.round(100 - pa) : 0}%); premissa ${100 - premissa}/${premissa}">
        ${tot ? `<span class="seg" style="width:${pa}%;--cor:${SERIES[0]}"></span><span class="seg" style="width:${100 - pa}%;--cor:${SERIES[1]}"></span>` : '<span class="suave">sem dados</span>'}
        <span class="premissa" style="left:${100 - premissa}%" title="Premissa: ${100 - premissa}% próprio / ${premissa}% marketplace"></span>
      </div>
      <span class="tipo-valores">Próprio <strong>${a}</strong> (${tot ? Math.round(pa) : 0}%) · Marketplace <strong>${b}</strong> (${tot ? Math.round(100 - pa) : 0}%)</span>
    </div>`;
  };
  return `<div class="tipo-canal">
    <p class="legenda">
      <span><span class="ponto" style="--cor:${SERIES[0]}" aria-hidden="true"></span>Próprio</span>
      <span><span class="ponto" style="--cor:${SERIES[1]}" aria-hidden="true"></span>Marketplace (${esc(d.opcoes.marketplace.join(', ') || 'nenhum canal marcado')})</span>
      <span><span class="premissa-legenda" aria-hidden="true"></span>Premissa ${100 - premissa}% / ${premissa}%</span>
    </p>
    ${barra('Leads', prop.leads, mkt.leads)}
    ${barra('Matrículas', prop.matriculados, mkt.matriculados)}
  </div>`;
}

// ---- 8. evolução diária (Chart.js) -------------------------------------------
function evolucao(d) {
  const ev = d.evolucao;
  if (!ev.dias.length) return '<p class="suave">Sem dias no período.</p>';
  const legenda = ev.leads.map((s) => `<span><span class="linha-legenda" style="--cor:${corCurso(d, s.curso)}" aria-hidden="true"></span>${esc(s.curso)}</span>`).join('');
  return `<div class="segmentado" role="radiogroup" aria-label="Modo do gráfico">
      <button type="button" role="radio" data-modo="dia" aria-checked="${modoEvol === 'dia'}">Por dia</button>
      <button type="button" role="radio" data-modo="acumulado" aria-checked="${modoEvol === 'acumulado'}">Acumulado</button>
    </div>
    <p class="legenda">${legenda}</p>
    <div class="dash-grade">
      <figure class="grafico"><figcaption>Leads novos por dia</figcaption><div class="grafico-area"><canvas id="g-leads" role="img" aria-label="Linha: leads novos por dia, uma série por curso. Veja a tabela para os valores."></canvas></div></figure>
      <figure class="grafico"><figcaption>Matrículas por dia</figcaption><div class="grafico-area"><canvas id="g-mats" role="img" aria-label="Linha: matrículas por dia, uma série por curso. Veja a tabela para os valores."></canvas></div></figure>
    </div>
    <details class="ver-tabela"><summary>Ver em tabela</summary>${tabelaEvolucao(d)}</details>`;
}

function tabelaEvolucao(d) {
  const ev = d.evolucao;
  const linhas = ev.dias.map((dia, i) => ({ dia, l: ev.leads.map((s) => s.valores[i]), m: ev.matriculas.map((s) => s.valores[i]) }))
    .filter((r) => r.l.some(Boolean) || r.m.some(Boolean));
  if (!linhas.length) return '<p class="suave">Nenhum lead ou matrícula no período.</p>';
  return `<div class="tabela-rolagem"><table class="dash-tabela">
    <thead><tr><th scope="col">Dia</th>${ev.leads.map((s) => `<th scope="col">Leads · ${esc(s.curso)}</th>`).join('')}${ev.matriculas.map((s) => `<th scope="col">Matrículas · ${esc(s.curso)}</th>`).join('')}</tr></thead>
    <tbody>${linhas.map((r) => `<tr><th scope="row">${diaBR(r.dia)}</th>${r.l.map((v) => `<td>${v}</td>`).join('')}${r.m.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

const diaBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

let carregandoChart = null;
function chartJs() {
  if (window.Chart) return Promise.resolve(window.Chart);
  if (!carregandoChart) {
    carregandoChart = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = CHART_JS;
      s.async = true;
      s.onload = () => ok(window.Chart);
      s.onerror = () => { carregandoChart = null; falha(new Error('Não foi possível carregar os gráficos.')); };
      document.head.appendChild(s);
    });
  }
  return carregandoChart;
}

async function desenharLinhas(main, d) {
  const ev = d.evolucao;
  if (!ev.dias.length || !$('#g-leads', main)) return;
  let Chart;
  try { Chart = await chartJs(); } catch (e) {
    $$('.grafico-area', main).forEach((a) => { a.innerHTML = `<p class="suave">${esc(e.message)} Use “Ver em tabela”.</p>`; });
    return;
  }
  if (ultimo !== d || !$('#g-leads', main)) return; // a tela mudou enquanto carregava
  const rotulos = ev.dias.map((x) => `${x.slice(8, 10)}/${x.slice(5, 7)}`);
  const fonte = getComputedStyle(document.body).fontFamily;
  const acumular = (v) => { let t = 0; return v.map((x) => (t += x)); };
  const cfg = (series) => ({
    type: 'line',
    data: {
      labels: rotulos,
      datasets: series.map((s) => ({
        label: s.curso, data: modoEvol === 'acumulado' ? acumular(s.valores) : s.valores, borderColor: corCurso(d, s.curso), backgroundColor: corCurso(d, s.curso),
        borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: '#272a2d',
        tension: 0, fill: false
      }))
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false }, // legenda em HTML acima (comum aos dois gráficos)
        tooltip: {
          backgroundColor: '#1d1f21', borderColor: '#383f43', borderWidth: 1, titleColor: TINTA.primaria, bodyColor: TINTA.primaria,
          titleFont: { family: fonte, weight: '600' }, bodyFont: { family: fonte }, padding: 10, boxPadding: 4, usePointStyle: true,
          callbacks: { title: (it) => diaBR(ev.dias[it[0].dataIndex]) }
        }
      },
      scales: {
        x: { grid: { display: false }, border: { color: TINTA.eixo },
          ticks: { color: TINTA.secundaria, font: { family: fonte, size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
        y: { beginAtZero: true, grid: { color: TINTA.grade }, border: { display: false },
          ticks: { color: TINTA.secundaria, font: { family: fonte, size: 11 }, precision: 0, maxTicksLimit: 5 } }
      }
    }
  });
  const sufixo = modoEvol === 'acumulado' ? ' (acumulado no período)' : ' por dia';
  $('#g-leads', main).closest('figure').querySelector('figcaption').textContent = 'Leads novos' + sufixo;
  $('#g-mats', main).closest('figure').querySelector('figcaption').textContent = 'Matrículas' + sufixo;
  graficos.push(new Chart($('#g-leads', main), cfg(ev.leads)));
  graficos.push(new Chart($('#g-mats', main), cfg(ev.matriculas)));
}

function limparGraficos() {
  graficos.forEach((g) => g.destroy());
  graficos = [];
}

// ---- valores recebidos e devoluções (só gestor) ------------------------------------
function financeiro(f) {
  const t = f.total;
  const linha = (c, th) => `<tr><${th} scope="row">${esc(c.curso)}</${th}><td>${c.pagantes}</td><td>${moeda(c.recebido)}</td>
    <td>${c.desistentes}</td><td>${moeda(c.aDevolver)}${c.semRegra ? ` <span class="preencher">+${c.semRegra} sem regra</span>` : ''}</td>
    <td>${moeda(c.devolvido)}</td><td><strong>${moeda(c.liquido)}</strong></td></tr>`;
  return `<p class="suave">Valores recebidos na matrícula (campo preenchido no registro do contato) e devoluções a alunos desistentes, pelas regras do edital.
      Não dependem do período. Líquido = recebido − devolvido − a devolver.</p>
    ${!f.regrasDefinidas ? '<p class="aviso" role="note">Regras de devolução do edital ainda não cadastradas <span class="preencher">[PREENCHER]</span> (Administração › Financeiro).</p>' : ''}
    ${t.matriculadosSemValor ? `<p class="aviso" role="note">${t.matriculadosSemValor} matrícula(s) sem valor recebido informado.</p>` : ''}
    <div class="kpis">
      <div class="kpi"><span class="kpi-rotulo">Total recebido</span><span class="kpi-valor">${moeda(t.recebido)}</span></div>
      <div class="kpi${t.aDevolver > 0 ? ' kpi-alerta' : ''}"><span class="kpi-rotulo">A devolver</span><span class="kpi-valor">${moeda(t.aDevolver)}</span></div>
      <div class="kpi"><span class="kpi-rotulo">Já devolvido</span><span class="kpi-valor">${moeda(t.devolvido)}</span></div>
      <div class="kpi"><span class="kpi-rotulo">Líquido</span><span class="kpi-valor">${moeda(t.liquido)}</span></div>
    </div>
    <div class="tabela-rolagem"><table class="dash-tabela">
      <caption class="sr">Valores de matrícula e devoluções por curso</caption>
      <thead><tr><th scope="col">Curso</th><th scope="col">Alunos que pagaram</th><th scope="col">Recebido</th><th scope="col">Desistentes</th>
        <th scope="col">A devolver</th><th scope="col">Devolvido</th><th scope="col">Líquido</th></tr></thead>
      <tbody>${f.itens.map((c) => linha(c, 'th')).join('') || '<tr><td colspan="7" class="suave">Nenhum valor recebido ainda.</td></tr>'}</tbody>
      ${f.itens.length ? `<tfoot>${linha(t, 'th')}</tfoot>` : ''}
    </table></div>`;
}

// ---- comissão --------------------------------------------------------------------
function comissao(d) {
  const c = d.comissao;
  const val = (v) => (v === null ? '<span class="preencher">[PREENCHER]</span>' : moeda(v));
  const mostrarA = !c.aprovada || c.regra === 'a';
  const mostrarB = !c.aprovada || c.regra === 'b';
  const turma = (i) => (i.formou === null ? '<span class="preencher">equilíbrio [PREENCHER]</span>'
    : i.formou ? '<span class="status status-bom"><span aria-hidden="true">✓</span> formou</span>'
      : '<span class="status status-aviso"><span aria-hidden="true">▲</span> ainda não</span>');
  return `<p class="aviso" role="note">Valores <strong>potenciais</strong>, calculados com as matrículas atuais — não são valores devidos.
      ${c.aprovada ? `Regra aprovada na Config: <strong>(${esc(c.regra)})</strong>.`
        : `Regra ainda não aprovada: <span class="preencher">${esc(c.regraTxt || '[PREENCHER: regra aprovada]')}</span>. Abaixo, as duas simulações.`}
      ${preencher(c.igualNosCursos) || !c.igualNosCursos ? ' Comissão igual nos dois cursos? <span class="preencher">[PREENCHER]</span>' : ''}</p>
    <ul class="suave dash-regras">
      ${mostrarA ? `<li><strong>(a)</strong> ${val(c.valorA)} por matrícula de canal próprio, pagos em fevereiro se a turma (curso + ingresso) formar.</li>` : ''}
      ${mostrarB ? `<li><strong>(b)</strong> ${val(c.valorB)} na matrícula (todas as matrículas); parcelas seguintes dependem da permanência por 3 meses e não entram aqui.</li>` : ''}
    </ul>
    <div class="tabela-rolagem"><table class="dash-tabela">
      <thead><tr><th scope="col">Curso · ingresso</th><th scope="col">Matrículas</th><th scope="col">Canal próprio</th><th scope="col">Turma formou?</th>
        ${mostrarA ? '<th scope="col">Regra (a)</th>' : ''}${mostrarB ? '<th scope="col">Regra (b)</th>' : ''}</tr></thead>
      <tbody>${c.itens.map((i) => `<tr><th scope="row">${esc(i.curso)} · ${esc(i.ingresso)}</th><td>${i.matriculados}</td><td>${i.matriculadosProprio}</td><td>${turma(i)}</td>
        ${mostrarA ? `<td>${val(i.regraA)}${i.formou === false && i.regraA === 0 ? ' <span class="suave">(turma não formou)</span>' : ''}</td>` : ''}${mostrarB ? `<td>${val(i.regraB)}</td>` : ''}</tr>`).join('')
        || '<tr><td colspan="6" class="suave">Nenhum curso ativo neste filtro.</td></tr>'}</tbody>
    </table></div>`;
}

// ---------------------------------------------------------------------------
// Eventos do corpo
// ---------------------------------------------------------------------------
function ligarCorpo(main, d) {
  $$('[data-expandir]', main).forEach((b) => b.addEventListener('click', () => {
    const aberto = b.getAttribute('aria-expanded') === 'true';
    b.setAttribute('aria-expanded', String(!aberto));
    b.firstElementChild.textContent = aberto ? '▸' : '▾';
    $$(`.at-sub[data-de="${b.dataset.expandir}"]`, main).forEach((tr) => { tr.hidden = aberto; });
  }));
  const sel = $('#obj-recorte', main);
  if (sel) sel.addEventListener('change', () => {
    const v = sel.value;
    const itens = v === 'atendente' ? d.objecoes.atendente
      : v === 'geral' ? d.objecoes.geral
        : d.objecoes.porCurso[Number(v.slice(6))].itens;
    $('#obj-lista', main).innerHTML = listaBarras(itens, { cor: SERIES[0], pct: true });
  });
  $$('[data-modo]', main).forEach((b) => b.addEventListener('click', () => {
    modoEvol = b.dataset.modo;
    $$('[data-modo]', main).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    limparGraficos();
    desenharLinhas(main, d);
  }));
  desenharLinhas(main, d);
}
