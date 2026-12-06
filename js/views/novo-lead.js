// Novo lead manual (marketplace, balcão, evento, indicação), com checagem de duplicidade antes de salvar.
import { api } from '../api.js';
import * as store from '../store.js';
import { esc, carregando, opcoes, comBotao, toast, $ } from '../ui.js';

// rascunho em memória: sobrevive a erro, sessão expirada e troca de tela
let rascunho = {};

export async function render(main, rota, vivo) {
  main.innerHTML = carregando();
  const l = await store.listas();
  if (!vivo()) return;
  desenhar(main, l);
}

function desenhar(main, l, duplicados) {
  const r = rascunho;
  const cursos = (l.cursosAtivos || []).concat(['Ainda não sei']);
  const ingressos = (l.cursos || []).filter((c) => c.ativo && c.curso === r.curso).map((c) => c.ingresso);
  const usuarios = (l.usuarios || []).filter((u) => u.perfil === 'Atendente' || u.perfil === 'Gestor')
    .map((u) => ({ valor: u.email, rotulo: u.nome && !/^\[PREENCHER/.test(u.nome) ? u.nome : u.email }));
  main.innerHTML = `
    <div class="cabecalho-tela"><h1>Novo lead</h1></div>
    <p class="suave">Para leads de marketplace (Quero Bolsa, Educa Mais Brasil), balcão, evento ou indicação.
      Leads da landing page entram sozinhos.</p>
    <form class="painel form-novo" novalidate>
      <div class="erros" role="alert" ${duplicados ? '' : 'hidden'}>${duplicados ? blocoDuplicados(duplicados) : ''}</div>
      <label class="campo">Nome <span class="obrig">*</span><input name="nome" maxlength="120" value="${esc(r.nome)}" autocomplete="off"></label>
      <div class="grade-2">
        <label class="campo">WhatsApp <span class="obrig">*</span><input name="whatsapp" inputmode="tel" maxlength="30" placeholder="(15) 99999-0000" value="${esc(r.whatsapp)}"></label>
        <label class="campo">E-mail<input name="email" type="email" maxlength="120" value="${esc(r.email)}"></label>
      </div>
      <div class="grade-2">
        <label class="campo">Curso de interesse <span class="obrig">*</span><select name="curso">${opcoes(cursos, r.curso, 'Selecione')}</select></label>
        <label class="campo">Ingresso pretendido<select name="ingresso" ${r.curso && r.curso !== 'Ainda não sei' ? '' : 'disabled'}>${opcoes(ingressos, r.ingresso, ingressos.length ? 'Selecione' : '—')}</select></label>
      </div>
      <div class="grade-2">
        <label class="campo">Canal de origem <span class="obrig">*</span><select name="origem">${opcoes(l.canaisOrigem || [], r.origem, 'Selecione')}</select></label>
        <label class="campo">Forma de ingresso<select name="formaIngresso">${opcoes(l.formasIngresso || [], r.formaIngresso, '—')}</select></label>
      </div>
      <div class="grade-2">
        <label class="campo">Cidade<input name="cidade" maxlength="80" value="${esc(r.cidade)}"></label>
        <label class="campo">Turno<select name="turno">${opcoes(l.turnos || [], r.turno, '—')}</select></label>
      </div>
      ${store.ehGestor() ? `<label class="campo">Responsável<select name="responsavel">${opcoes(usuarios, r.responsavel, 'Deixar sem responsável (fila "Novos sem responsável")')}</select></label>` : ''}
      <label class="campo">Observações<textarea name="observacoes" rows="3" maxlength="2000">${esc(r.observacoes)}</textarea></label>
      <label class="campo campo-check"><input type="checkbox" name="lgpd" ${r.lgpd ? 'checked' : ''}> A pessoa autorizou o contato da faculdade (LGPD)</label>
      <div class="acoes-form">
        <button type="submit" class="btn btn-primario">Salvar lead</button>
        <button type="button" class="btn btn-texto" data-acao="limpar">Limpar</button>
      </div>
    </form>`;
  ligar(main, l, duplicados);
}

function blocoDuplicados(d) {
  return `<p><strong>Já existe lead com estes dados:</strong></p>
    <ul>${d.map((x) => `<li>${x.podeAbrir ? `<a href="#/lead/${encodeURIComponent(x.id)}">${esc(x.nome)}</a>` : esc(x.nome)}
      (${esc(x.id)}) · ${esc(x.curso || 'sem curso')} · ${esc(x.etapa)}${x.responsavelNome ? ' · ' + esc(x.responsavelNome) : ' · sem responsável'} · ${esc(x.motivo)}</li>`).join('')}</ul>
    <p>Se for a mesma pessoa, abra o lead existente. Se for outro interesse (ex.: o outro curso), salve mesmo assim: o novo lead fica marcado como possível duplicado.</p>
    <button type="button" class="btn" data-acao="salvar-duplicado">Salvar mesmo assim</button>`;
}

function ligar(main, l, duplicados) {
  const form = $('.form-novo', main);
  const ler = () => {
    const fd = new FormData(form);
    ['nome', 'whatsapp', 'email', 'curso', 'ingresso', 'origem', 'formaIngresso', 'cidade', 'turno', 'responsavel', 'observacoes']
      .forEach((k) => { if (fd.has(k)) rascunho[k] = fd.get(k); });
    rascunho.lgpd = form.lgpd.checked;
  };
  form.addEventListener('input', ler);
  form.curso.addEventListener('change', () => { ler(); rascunho.ingresso = ''; desenhar(main, l); form.curso && $('[name="curso"]', main).focus(); });
  $('[data-acao="limpar"]', form).addEventListener('click', () => { rascunho = {}; desenhar(main, l); });

  const salvar = async (botao, confirmar) => {
    ler();
    const r = rascunho;
    const caixa = $('.erros', form);
    const erros = [];
    if (!(r.nome || '').trim()) erros.push('Informe o nome.');
    const dig = String(r.whatsapp || '').replace(/\D/g, '');
    if (dig.length < 10) erros.push('WhatsApp inválido: use DDD + número.');
    if (!r.curso) erros.push('Escolha o curso de interesse (ou "Ainda não sei").');
    if (!r.origem) erros.push('Escolha o canal de origem.');
    if (erros.length) {
      caixa.hidden = false;
      caixa.innerHTML = `<ul>${erros.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
      return;
    }
    const dados = Object.assign({}, r, { lgpd: r.lgpd ? 'Sim' : 'Não' });
    try {
      const res = await comBotao(botao, 'Salvando…', () => api('criarLeadManual', { dados, confirmarDuplicado: confirmar }));
      if (res.duplicados) { desenhar(main, l, res.duplicados); $('.erros', main).scrollIntoView({ block: 'center' }); return; }
      rascunho = {};
      store.invalidarLeads();
      toast('Lead cadastrado.');
      location.hash = '#/lead/' + encodeURIComponent(res.lead.id);
    } catch (e) {
      caixa.hidden = false;
      caixa.innerHTML = `<p>${esc(e.message)}</p><p>O que você digitou continua aqui. Clique em “Salvar lead” para tentar de novo.</p>`;
    }
  };
  form.addEventListener('submit', (ev) => { ev.preventDefault(); salvar($('button[type="submit"]', form), false); });
  const bd = $('[data-acao="salvar-duplicado"]', form);
  if (bd) bd.addEventListener('click', () => salvar(bd, true));
}
