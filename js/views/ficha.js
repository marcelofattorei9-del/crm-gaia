// Ficha do lead: cabeçalho, ações rápidas, registrar contato, linha do tempo e dados do cadastro.
import { api } from '../api.js';
import * as store from '../store.js';
import * as registrar from './registrar.js';
import { esc, carregando, cursoTag, etapaBadge, tempTag, dataHora, data, diasDesde, opcoes, toast, comBotao,
  foneWhats, foneTel, moeda, $, $$ } from '../ui.js';

let editando = false;

export async function render(main, rota, vivo) {
  main.innerHTML = carregando('Abrindo a ficha…');
  const [l, f] = await Promise.all([store.listas(), api('obterLead', { id: rota.id })]);
  if (!vivo()) return;
  editando = false;
  const preset = {};
  if (rota.params.get('etapa')) preset.etapa = rota.params.get('etapa');
  desenhar(main, l, f, preset);
  if (preset.etapa) {
    const form = $('.form-registrar', main);
    if (form) form.scrollIntoView({ block: 'start' });
    toast(`Registre o contato para mover para "${preset.etapa}".`);
  }
}

function nomeAtendente() {
  const u = store.usuario();
  return u.nome && !/^\[PREENCHER/.test(u.nome) ? u.nome.split(' ')[0] : 'a equipe de atendimento';
}

function modeloWhats(lead, l) {
  const c = (l.cursos || []).find((x) => x.curso === lead.curso && x.ingresso === lead.ingresso && x.mensagemWhats) ||
            (l.cursos || []).find((x) => x.curso === lead.curso && x.mensagemWhats);
  const modelo = (c && c.mensagemWhats) ||
    'Olá, {nome}! Aqui é {atendente}, da Faculdade Gaia. Estou entrando em contato sobre o seu interesse no curso de {curso}.';
  const curso = lead.curso && lead.curso !== 'Ainda não sei' ? lead.curso : 'graduação';
  return modelo.replace(/\{nome\}/g, String(lead.nome || '').split(' ')[0])
    .replace(/\{curso\}/g, curso).replace(/\{atendente\}/g, nomeAtendente());
}

function cabecalho(lead, l, extra) {
  const resp = lead.responsavelNome || '';
  return `<div class="ficha-topo">
    <a href="#/fila" class="voltar">← Voltar</a>
    <h1>${esc(lead.nome)}${lead.teste === 'Sim' ? ' <span class="tag tag-teste">TESTE</span>' : ''}</h1>
    <p class="ficha-tags">${cursoTag(lead.curso, lead.ingresso)} ${etapaBadge(lead.etapa, l.etapas)} ${tempTag(lead.temperatura)}</p>
    <dl class="resumo">
      <div><dt>Responsável</dt><dd>${resp ? esc(resp) : '<span class="alerta">Sem responsável</span>'}</dd></div>
      <div><dt>No funil há</dt><dd>${diasDesde(lead.dataHora)} dia(s)</dd></div>
      <div><dt>Tentativas</dt><dd>${Number(lead.tentativas || 0)}</dd></div>
      <div><dt>Próxima ação</dt><dd>${lead.proximaData ? `<span class="${lead.flags && lead.flags.atrasado ? 'alerta' : ''}">${esc(dataHora(lead.proximaData))}</span> · ${esc(lead.proximaAcao)}` : '—'}</dd></div>
    </dl>
    ${!lead.responsavel ? `<button type="button" class="btn btn-primario" data-acao="assumir">Assumir lead</button>` : ''}
    ${extra || ''}
  </div>`;
}

function acoesRapidas(lead) {
  const w = foneWhats(lead.whatsapp);
  const t = foneTel(lead.whatsapp);
  return `<div class="acoes-rapidas" role="group" aria-label="Ações rápidas">
    ${w ? `<button type="button" class="btn btn-whats" data-acao="whats">WhatsApp</button>` : ''}
    ${t ? `<a class="btn" href="tel:${esc(t)}">Ligar</a>` : ''}
    ${lead.email ? `<a class="btn" href="mailto:${esc(lead.email)}">E-mail</a>` : ''}
    ${lead.whatsapp ? `<button type="button" class="btn" data-acao="copiar">Copiar telefone</button>` : ''}
  </div>
  <dialog id="dlg-whats" class="dialogo" aria-labelledby="dlg-whats-t">
    <form method="dialog">
      <h2 id="dlg-whats-t">Mensagem de WhatsApp</h2>
      <label class="campo">Mensagem (pode editar antes de enviar)
        <textarea id="whats-texto" rows="5"></textarea></label>
      <div class="acoes-form">
        <a class="btn btn-whats" id="whats-abrir" target="_blank" rel="noopener">Abrir no WhatsApp</a>
        <button class="btn btn-texto" value="fechar">Fechar</button>
      </div>
    </form>
  </dialog>`;
}

function linhaDoTempo(f, l) {
  if (!f.interacoes.length) return '<p class="vazio">Nenhum contato registrado ainda.</p>';
  return `<ol class="timeline">${f.interacoes.map((i) => `<li>
    <p class="tl-topo"><strong>${esc(dataHora(i.dataHora))}</strong> · ${esc(i.atendenteNome || i.atendente)} · ${esc(i.canal)}</p>
    <p><span class="tl-resultado">${esc(i.resultado)}</span>
      ${i.etapaAntes !== i.etapaDepois ? ` · ${etapaBadge(i.etapaAntes, l.etapas)} → ${etapaBadge(i.etapaDepois, l.etapas)}` : ''}</p>
    ${i.objecoes.length ? `<p class="chips-leitura">${i.objecoes.map((o) => `<span class="tag">${esc(o)}</span>`).join(' ')}</p>` : ''}
    ${i.anotacao ? `<p class="tl-anotacao">${esc(i.anotacao)}</p>` : ''}
    ${i.proximaAcao ? `<p class="suave">Próxima ação: ${esc(i.proximaAcao)}${i.proximaData ? ' · ' + esc(dataHora(i.proximaData)) : ''}</p>` : ''}
  </li>`).join('')}</ol>`;
}

const ROTULOS = {
  nome: 'Nome', email: 'E-mail', whatsapp: 'WhatsApp', cidade: 'Cidade', turno: 'Turno',
  formaIngresso: 'Forma de ingresso', origem: 'Canal de origem', tambem: 'Também se interessa por', observacoes: 'Observações'
};

function dadosLeitura(lead) {
  const linhas = [
    ['ID', lead.id], ['Entrada', dataHora(lead.dataHora)],
    ...Object.keys(ROTULOS).map((k) => [ROTULOS[k], lead[k]]),
    ['Página de origem', lead.pagina], ['Campanha (utm_campaign)', lead.utmCampaign], ['Aceite LGPD', lead.lgpd],
    ['Etapa máxima atingida', lead.etapaMax], ['1º contato', dataHora(lead.primeiroContato)],
    ['Data da matrícula', data(lead.dataMatricula)],
    ['Valor recebido na matrícula', lead.valorMatricula === '' || lead.valorMatricula == null || isNaN(Number(lead.valorMatricula)) ? '' : moeda(lead.valorMatricula)],
    ['Data da desistência', data(lead.dataDesistencia)], ['Motivo da desistência', lead.motivoDesistencia],
    ['Motivo da perda', lead.motivoPerda],
    ['Atualizado em', dataHora(lead.atualizadoEm) + (lead.atualizadoPorNome ? ' por ' + lead.atualizadoPorNome : '')]
  ];
  return `<dl class="dados">${linhas.filter((x) => x[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <button type="button" class="btn" data-acao="editar">Corrigir cadastro</button>`;
}

function dadosEdicao(lead, l) {
  const outros = (l.cursosAtivos || []).filter((c) => c !== lead.curso);
  return `<form class="form-dados" novalidate>
    <div class="erros" role="alert" hidden></div>
    <label class="campo">Nome <span class="obrig">*</span><input name="nome" maxlength="120" value="${esc(lead.nome)}" autocomplete="off"></label>
    <div class="grade-2">
      <label class="campo">WhatsApp <span class="obrig">*</span><input name="whatsapp" inputmode="tel" maxlength="30" value="${esc(lead.whatsapp)}"></label>
      <label class="campo">E-mail<input name="email" type="email" maxlength="120" value="${esc(lead.email)}"></label>
    </div>
    <div class="grade-2">
      <label class="campo">Cidade<input name="cidade" maxlength="80" value="${esc(lead.cidade)}"></label>
      <label class="campo">Turno<select name="turno">${opcoes(l.turnos || [], lead.turno, '—')}</select></label>
    </div>
    <div class="grade-2">
      <label class="campo">Forma de ingresso<select name="formaIngresso">${opcoes(l.formasIngresso || [], lead.formaIngresso, '—')}</select></label>
      <label class="campo">Canal de origem<select name="origem">${opcoes(l.canaisOrigem || [], lead.origem, '—')}</select></label>
    </div>
    <label class="campo">Também se interessa por<select name="tambem">${opcoes(outros, lead.tambem, 'Nenhum outro curso')}</select></label>
    <label class="campo">Observações<textarea name="observacoes" rows="3" maxlength="2000">${esc(lead.observacoes)}</textarea></label>
    <p class="suave">O curso de interesse muda pelo “Registrar contato” (exige anotação).</p>
    <div class="acoes-form">
      <button type="submit" class="btn btn-primario">Salvar correções</button>
      <button type="button" class="btn btn-texto" data-acao="cancelar">Cancelar</button>
    </div>
  </form>`;
}

function desenhar(main, l, f, preset = {}, aviso = '') {
  const lead = f.lead;
  main.innerHTML = `<article class="ficha">
    ${cabecalho(lead, l, aviso)}
    ${acoesRapidas(lead)}
    <div class="ficha-colunas">
      <section class="painel" aria-labelledby="t-registrar">
        <h2 id="t-registrar">Registrar contato</h2>
        <div id="area-registrar">${registrar.html(lead, l, preset)}</div>
      </section>
      <div class="ficha-lateral">
        <section class="painel" aria-labelledby="t-tl">
          <h2 id="t-tl">Linha do tempo <span class="contador">${f.interacoes.length}</span></h2>
          ${linhaDoTempo(f, l)}
        </section>
        <section class="painel" aria-labelledby="t-dados">
          <h2 id="t-dados">Dados do lead</h2>
          <div id="area-dados">${editando ? dadosEdicao(lead, l) : dadosLeitura(lead)}</div>
        </section>
      </div>
    </div>
  </article>`;
  ligar(main, l, f);
}

function ligar(main, l, f) {
  const lead = f.lead;
  const recarregar = async () => {
    const nova = await api('obterLead', { id: lead.id });
    desenhar(main, l, nova);
  };

  // registrar contato
  const ligarForm = () => {
    const form = $('.form-registrar', main);
    registrar.ligar(form, lead, l, {
      redesenhar: (nome) => {
        $('#area-registrar', main).innerHTML = registrar.html(lead, l);
        ligarForm();
        if (nome) { const el = $(`[name="${nome}"]`, main); if (el) el.focus(); }
      },
      aoSalvar: (nova) => {
        toast('Contato registrado.');
        let aviso = '';
        if (nova.sugerirPerdido) {
          aviso = `<div class="aviso" role="status">Este lead já chegou ao limite de ${esc(l.params.limiteTentativas)} tentativas sem resposta.
            Considere marcar como <strong>Perdido</strong>.
            <button type="button" class="btn btn-pequeno" data-acao="sugerir-perdido">Preencher como Perdido</button></div>`;
        }
        desenhar(main, l, nova, {}, aviso);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      aoConflito: () => recarregar().catch((e) => toast(e.message, 'erro'))
    });
  };
  ligarForm();

  const sug = $('[data-acao="sugerir-perdido"]', main);
  if (sug) sug.addEventListener('click', () => {
    const motivo = (l.motivosPerda || []).find((m) => /retorno|respond/i.test(m)) || '';
    $('#area-registrar', main).innerHTML = registrar.html(lead, l, { etapa: 'Perdido', motivoPerda: motivo });
    ligarForm();
    $('#area-registrar', main).scrollIntoView({ behavior: 'smooth' });
  });

  // assumir
  const assumir = $('[data-acao="assumir"]', main);
  if (assumir) assumir.addEventListener('click', async () => {
    try {
      const nova = await comBotao(assumir, 'Assumindo…', () => api('assumirLead', { id: lead.id }));
      store.invalidarLeads();
      toast('Lead assumido.');
      desenhar(main, l, nova);
    } catch (e) { toast(e.message, 'erro'); }
  });

  // ações rápidas
  const dlg = $('#dlg-whats', main);
  const bw = $('[data-acao="whats"]', main);
  if (bw) bw.addEventListener('click', () => {
    const txt = $('#whats-texto', main);
    const link = $('#whats-abrir', main);
    const atualizar = () => { link.href = `https://wa.me/${foneWhats(lead.whatsapp)}?text=${encodeURIComponent(txt.value)}`; };
    txt.value = modeloWhats(lead, l);
    atualizar();
    txt.oninput = atualizar;
    dlg.showModal();
  });
  const bc = $('[data-acao="copiar"]', main);
  if (bc) bc.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(lead.whatsapp); toast('Telefone copiado.'); } catch (e) { toast('Não foi possível copiar.', 'erro'); }
  });

  // dados do lead
  const be = $('[data-acao="editar"]', main);
  if (be) be.addEventListener('click', () => { editando = true; desenhar(main, l, f); $('.form-dados input', main).focus(); });
  const fd = $('.form-dados', main);
  if (fd) {
    $('[data-acao="cancelar"]', fd).addEventListener('click', () => { editando = false; desenhar(main, l, f); });
    fd.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const campos = {};
      Object.keys(ROTULOS).forEach((k) => {
        const el = fd.elements[k];
        if (el && String(el.value) !== String(lead[k] || '')) campos[k] = el.value.trim();
      });
      const caixa = $('.erros', fd);
      if (!Object.keys(campos).length) { editando = false; desenhar(main, l, f); return; }
      const nome = campos.nome !== undefined ? campos.nome : lead.nome;
      const fone = (campos.whatsapp !== undefined ? campos.whatsapp : lead.whatsapp).replace(/\D/g, '');
      if (!nome || fone.length < 10) {
        caixa.hidden = false;
        caixa.textContent = !nome ? 'Informe o nome.' : 'WhatsApp inválido: use DDD + número.';
        return;
      }
      try {
        const nova = await comBotao($('button[type="submit"]', fd), 'Salvando…',
          () => api('atualizarLead', { id: lead.id, versao: lead.versao, campos }));
        store.invalidarLeads();
        editando = false;
        toast('Cadastro corrigido.');
        desenhar(main, l, nova);
      } catch (e) {
        caixa.hidden = false;
        caixa.textContent = e.message + (e.code === 409 ? '' : ' O que você digitou continua aqui.');
      }
    });
  }
}
