// Agenda: SLA vencido e ações vencidas primeiro, depois as próximas ações por dia + leads em aberto sem próxima ação.
import * as store from '../store.js';
import { esc, carregando, opcoes, toast, comBotao, diaSP, etapaFechada, $, $$ } from '../ui.js';
import { cartao, barraCurso } from './fila.js';

const filtros = { periodo: '14', responsavel: '' };
const fmtDia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: '2-digit', month: 'long' });

export async function render(main, rota, vivo) {
  main.innerHTML = carregando('Carregando a agenda…');
  const [l, todos] = await Promise.all([store.listas(), store.leads()]);
  if (!vivo()) return;
  desenhar(main, l, todos);
}

function aberto(x) { return !etapaFechada(x.etapa); }

function filtrar(todos) {
  const eu = (store.usuario().email || '').toLowerCase();
  const gestor = store.ehAcademico(); // Acadêmico também vê a agenda da equipe
  const curso = store.filtroCurso();
  return todos.filter((x) => {
    if (!aberto(x)) return false;
    // sem responsável: só o gestor vê, e só se o SLA do 1º contato já venceu (para redistribuir)
    if (!x.responsavel && !(gestor && x.flags.slaEstourado)) return false;
    const resp = String(x.responsavel || '').toLowerCase();
    if (!gestor && resp !== eu) return false;
    if (gestor && filtros.responsavel && resp !== filtros.responsavel) return false;
    if (curso !== 'Todos' && (x.curso || 'Ainda não sei') !== curso) return false;
    return true;
  });
}

function agrupar(lista) {
  const hoje = diaSP(new Date());
  const limite = filtros.periodo ? diaSP(new Date(Date.now() + Number(filtros.periodo) * 86400000)) : '9999';
  const sla = [], atrasadas = [], semAcao = [], porDia = new Map();
  lista.forEach((x) => {
    if (x.flags.slaEstourado) { sla.push(x); return; }
    if (!x.proximaData) { semAcao.push(x); return; }
    if (x.flags.atrasado) { atrasadas.push(x); return; }
    const d = diaSP(x.proximaData);
    if (d < hoje || d > limite) return;
    if (!porDia.has(d)) porDia.set(d, []);
    porDia.get(d).push(x);
  });
  const porData = (a, c) => String(a.proximaData).localeCompare(String(c.proximaData));
  atrasadas.sort(porData);
  sla.sort((a, c) => String(a.dataHora).localeCompare(String(c.dataHora))); // o que espera há mais tempo primeiro
  porDia.forEach((v) => v.sort(porData));
  semAcao.sort((a, c) => String(a.dataHora).localeCompare(String(c.dataHora)));
  return { sla, atrasadas, semAcao, dias: [...porDia.entries()].sort((a, b) => a[0].localeCompare(b[0])), hoje };
}

function tituloDia(d, hoje) {
  const amanha = diaSP(new Date(Date.now() + 86400000));
  const nome = fmtDia.format(new Date(d + 'T12:00:00-03:00'));
  if (d === hoje) return 'Hoje · ' + nome;
  if (d === amanha) return 'Amanhã · ' + nome;
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

function bloco(id, titulo, itens, l, classe, vazio) {
  return `<section class="bloco ${classe || ''}" aria-labelledby="ag-${id}">
    <h2 id="ag-${id}" class="bloco-titulo">${esc(titulo)} <span class="contador">${itens.length}</span></h2>
    ${itens.length ? `<ul class="cartoes">${itens.map((x) => cartao(x, l)).join('')}</ul>` : `<p class="vazio">${esc(vazio)}</p>`}
  </section>`;
}

function desenhar(main, l, todos) {
  const g = agrupar(filtrar(todos));
  const usuarios = (l.usuarios || []).map((u) => ({ valor: u.email, rotulo: u.nome && !/^\[PREENCHER/.test(u.nome) ? u.nome : u.email }));
  const periodos = [{ valor: '7', rotulo: 'Próximos 7 dias' }, { valor: '14', rotulo: 'Próximos 14 dias' },
    { valor: '30', rotulo: 'Próximos 30 dias' }, { valor: '', rotulo: 'Tudo o que está agendado' }];
  const totalDias = g.dias.reduce((s, d) => s + d[1].length, 0);
  main.innerHTML = `
    <div class="cabecalho-tela">
      <h1>Agenda</h1>
      <button type="button" class="btn btn-texto" data-acao="recarregar" title="Buscar dados novos na planilha">↻ Atualizar</button>
    </div>
    ${barraCurso(l)}
    <div class="filtros filtros-linha">
      <label>Período<select data-f="periodo">${opcoes(periodos, filtros.periodo)}</select></label>
      ${store.ehAcademico() ? `<label>Responsável<select data-f="responsavel">${opcoes(usuarios, filtros.responsavel, 'Todos')}</select></label>` : ''}
    </div>
    <p class="suave agenda-resumo" role="status">${g.sla.length} com SLA vencido · ${g.atrasadas.length} ação(ões) vencida(s) · ${totalDias} agendada(s) no período · ${g.semAcao.length} sem próxima ação</p>
    ${bloco('sla', 'SLA vencido — sem 1º contato', g.sla, l, 'bloco-atrasados', 'Nenhum lead com SLA do 1º contato vencido.')}
    ${bloco('atrasadas', 'Ações vencidas', g.atrasadas, l, 'bloco-atrasados', 'Nenhuma ação vencida.')}
    ${g.dias.length ? g.dias.map(([d, itens]) => bloco('d' + d, tituloDia(d, g.hoje), itens, l, d === g.hoje ? 'bloco-hoje' : '', '')).join('')
      : '<section class="bloco"><p class="vazio">Nenhuma ação agendada no período.</p></section>'}
    ${bloco('semacao', 'Em andamento sem próxima ação', g.semAcao, l, '', 'Todos os leads em andamento têm uma próxima ação agendada.')}`;
  ligar(main, l, todos);
}

function ligar(main, l, todos) {
  $$('[data-curso]', main).forEach((b) => b.addEventListener('click', () => {
    store.setFiltroCurso(b.dataset.curso); desenhar(main, l, todos);
  }));
  $$('[data-f]', main).forEach((s) => s.addEventListener('change', () => { filtros[s.dataset.f] = s.value; desenhar(main, l, todos); }));
  $('[data-acao="recarregar"]', main).addEventListener('click', async (ev) => {
    await comBotao(ev.currentTarget, 'Atualizando…', async () => {
      const [l2, t2] = await Promise.all([store.listas(true), store.leads(true)]);
      l = l2; todos = t2;
    }).catch((e) => toast(e.message, 'erro'));
    desenhar(main, l, todos);
  });
}
