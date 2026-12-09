// Funil (quadro por etapa). Mover de etapa sempre passa pelo "Registrar contato" da ficha,
// para não existir mudança de etapa sem registro. No computador dá para arrastar o cartão.
import * as store from '../store.js';
import { esc, carregando, cursoTag, tempTag, corEtapa, dataCurta, opcoes, tagDesistente, $, $$ } from '../ui.js';

let filtroResp = '';

export async function render(main, rota, vivo) {
  main.innerHTML = carregando('Montando o funil…');
  const [l, todos] = await Promise.all([store.listas(), store.leads()]);
  if (!vivo()) return;
  desenhar(main, l, todos);
}

function mover(id, etapa) {
  location.hash = `#/lead/${encodeURIComponent(id)}?etapa=${encodeURIComponent(etapa)}`;
}

function desenhar(main, l, todos) {
  const curso = store.filtroCurso();
  const eu = (store.usuario().email || '').toLowerCase();
  const lista = todos.filter((x) => {
    if (curso !== 'Todos' && (x.curso || 'Ainda não sei') !== curso) return false;
    if (filtroResp === '__meus' && String(x.responsavel).toLowerCase() !== eu) return false;
    if (filtroResp === '__sem' && x.responsavel) return false;
    if (filtroResp && !filtroResp.startsWith('__') && String(x.responsavel).toLowerCase() !== filtroResp) return false;
    return true;
  });
  const cursos = ['Todos'].concat(store.cursosDoFiltro(l));
  const usuarios = (l.usuarios || []).map((u) => ({ valor: u.email, rotulo: u.nome && !/^\[PREENCHER/.test(u.nome) ? u.nome : u.email }));
  const respOps = [{ valor: '__meus', rotulo: 'Só os meus' }, { valor: '__sem', rotulo: 'Sem responsável' }].concat(usuarios);

  main.innerHTML = `
    <div class="cabecalho-tela"><h1>Funil</h1>
      <label class="filtro-inline">Responsável <select id="f-resp">${opcoes(respOps, filtroResp, 'Todos que vejo')}</select></label>
    </div>
    <div class="segmentado" role="radiogroup" aria-label="Filtrar por curso">
      ${cursos.map((c) => `<button type="button" role="radio" aria-checked="${c === curso}" data-curso="${esc(c)}">${esc(c)}</button>`).join('')}
    </div>
    <p class="suave">Para mudar a etapa, use “Mover para…” no cartão (ou arraste, no computador): a ficha abre com o registro do contato já preenchido.</p>
    <div class="quadro">
      ${l.etapas.map((et, iEt) => {
        const itens = lista.filter((x) => x.etapa === et);
        return `<section class="coluna" data-etapa="${esc(et)}" aria-labelledby="col-${iEt}" style="--cor:${corEtapa(et, l.etapas)}">
          <h2 id="col-${iEt}" class="coluna-titulo">${esc(et)} <span class="contador">${itens.length}</span></h2>
          <ul class="coluna-cartoes">
            ${itens.map((x) => `<li class="mini" draggable="true" data-id="${esc(x.id)}">
              <a href="#/lead/${encodeURIComponent(x.id)}" class="mini-nome">${esc(x.nome)}</a>
              <span>${x.etapa === 'Desistente' ? tagDesistente() + ' ' : ''}${cursoTag(x.curso, x.ingresso)} ${tempTag(x.temperatura)}</span>
              ${x.proximaData ? `<span class="${x.flags.atrasado ? 'alerta' : 'suave'}">${esc(dataCurta(x.proximaData))}</span>` : ''}
              ${store.ehAcademico() && x.responsavelNome ? `<span class="suave">${esc(x.responsavelNome)}</span>` : ''}
              <label class="sr" for="mv-${esc(x.id)}">Mover ${esc(x.nome)} para</label>
              <select id="mv-${esc(x.id)}" class="mover" data-mover="${esc(x.id)}">
                ${opcoes(l.etapas.filter((e) => e !== et), '', 'Mover para…')}
              </select>
            </li>`).join('') || '<li class="vazio">—</li>'}
          </ul>
        </section>`;
      }).join('')}
    </div>`;

  $$('[data-curso]', main).forEach((b) => b.addEventListener('click', () => { store.setFiltroCurso(b.dataset.curso); desenhar(main, l, todos); }));
  $('#f-resp', main).addEventListener('change', (ev) => { filtroResp = ev.target.value; desenhar(main, l, todos); });
  $$('[data-mover]', main).forEach((s) => s.addEventListener('change', () => { if (s.value) mover(s.dataset.mover, s.value); }));

  // arrastar e soltar (desktop)
  $$('.mini', main).forEach((c) => c.addEventListener('dragstart', (ev) => {
    ev.dataTransfer.setData('text/plain', c.dataset.id);
    ev.dataTransfer.effectAllowed = 'move';
  }));
  $$('.coluna', main).forEach((col) => {
    col.addEventListener('dragover', (ev) => { ev.preventDefault(); col.classList.add('alvo'); });
    col.addEventListener('dragleave', () => col.classList.remove('alvo'));
    col.addEventListener('drop', (ev) => {
      ev.preventDefault();
      col.classList.remove('alvo');
      const id = ev.dataTransfer.getData('text/plain');
      const lead = todos.find((x) => x.id === id);
      if (lead && lead.etapa !== col.dataset.etapa) mover(id, col.dataset.etapa);
    });
  });
}
