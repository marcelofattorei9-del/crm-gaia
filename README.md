# CRM de Captação — Faculdade Gaia

Sistema web para a equipe de atendimento acompanhar os leads de **Direito** e **Naturologia Aplicada**.
Os dados ficam só na planilha Google **"CRM Captação 2027/1 – Faculdade Gaia"**; este repositório tem apenas código.

> **Situação:** Fase 1 (back-end) validada. Fase 2 (telas de atendimento: login, Minha fila, Ficha do lead,
> Novo lead e Funil) entregue; falta publicar e testar com login real. Dashboard (Fase 3), Agenda e
> Administração (Fase 4) ainda não existem.
> O roteiro completo está em [docs/PROMPT-CRM.md](docs/PROMPT-CRM.md).

## Como as peças se ligam

```
Landing page ──(formulário)──> Apps Script da LANDING (Codigo.gs, sem alteração) ──┐
                                                                                  ├──> Planilha
CRM no GitHub Pages ──(JSON + token Google)──> Apps Script do CRM (este repositório) ──┘
```

São **dois projetos Apps Script separados**, cada um com a sua URL `/exec`:
- **Landing page:** o `Codigo.gs` que já está funcionando. **Não mexa nele.** Ele continua gravando os leads na aba `Leads`
  (colunas A a T), do mesmo jeito de sempre.
- **CRM:** um projeto novo, com os arquivos da pasta `apps-script/`. Ele só lê e atualiza a planilha e não recebe envios da landing page.

> Decisão de 06/12/2026: o roteiro original ([docs/PROMPT-CRM.md](docs/PROMPT-CRM.md), seção 2.1) previa um único script;
> optou-se por projetos separados para não correr nenhum risco com a captação. Por isso, a regra "lead sem curso entra como
> Direito" não se aplica: o formulário atual já envia o curso.

As colunas do CRM (Versão, Etapa máxima, Nº de tentativas etc.) chegam **em branco** nos leads novos da landing page.
O CRM entende isso: o lead aparece como "Novo sem contato" e as colunas são preenchidas no 1º contato registrado.

## Fase 1 — instalar o back-end do CRM (≈ 15 min)

1. Com a conta dona da planilha, acesse https://script.google.com e clique em **Novo projeto**. Dê o nome "CRM Gaia — API".
   (Não use o menu Extensões > Apps Script da planilha: ele abre o projeto da landing page.)
2. Substitua o conteúdo do arquivo `Código.gs` pelo de [apps-script/Code.gs](apps-script/Code.gs). Crie mais dois arquivos
   (botão **+ > Script**) chamados `Setup` e `Testes` e cole [Setup.gs](apps-script/Setup.gs) e [Testes.gs](apps-script/Testes.gs).
3. Em **Configurações do projeto** (engrenagem):
   - marque "Mostrar o arquivo de manifesto appsscript.json" e cole o conteúdo de [apps-script/appsscript.json](apps-script/appsscript.json);
   - em **Propriedades do script**, crie:
     - `SPREADSHEET_ID` = o ID da planilha (o trecho da URL entre `/d/` e `/edit`);
     - `GOOGLE_CLIENT_ID` = o ID do cliente OAuth (veja "Login com Google" abaixo). Pode ficar para depois: sem ele,
       os testes do editor funcionam e a API só recusa o login.
4. No editor, escolha a função **setup** e clique em **Executar**. Autorize. Ela cria as abas `Interacoes`, `Usuarios`,
   `Listas`, `Cursos` e `Log`, acrescenta colunas no **final** da aba `Leads` (depois de "Alerta") e parâmetros na aba
   `Config`. **Não apaga nada** e não mexe nas colunas A a V. O relatório aparece em "Registro de execução".
5. Rode **seedTeste** (cria 60 leads e 180 interações fictícias, todos com `Teste = Sim`), depois **testesFase1**
   (mostra `OK` / `FALHOU` para cada regra) e, ao final, **limparTeste** (apaga os dados de teste; o `Log` é mantido).
6. **Implantar > Nova implantação** > engrenagem > **App da Web** — Executar como: **Eu**; Quem pode acessar: **Qualquer pessoa**.
   Copie a URL `/exec` (é diferente da URL da landing page) e cole em `ENDPOINT` no `js/config.js`.
   Ao abrir essa URL no navegador deve aparecer `{"ok":true,"status":"online"}`.
7. Confira que a landing page continua funcionando: faça um cadastro de teste e veja a nova linha na aba `Leads`.

Para publicar uma alteração do CRM **sem mudar a URL**: **Implantar > Gerenciar implantações > lápis (editar) > Versão: Nova versão > Implantar**.

## Fase 2 — atualizar o back-end e publicar as telas

### 1. Atualizar o projeto do CRM no Apps Script
1. No projeto **CRM Gaia — API**, substitua o conteúdo de `Código.gs`, `Setup.gs` e `Testes.gs` pelos arquivos novos
   (Ctrl+A, Delete, colar) e crie um 4º arquivo, **Atendimento** (botão **+ > Script**), com [apps-script/Atendimento.gs](apps-script/Atendimento.gs).
2. Em **Propriedades do script**, confira que existe `GOOGLE_CLIENT_ID` com o ID do cliente OAuth.
3. Rode **setup** (acrescenta a lista "Canais de origem do CRM", as colunas "Turno" e "Mensagem WhatsApp (modelo)" na aba
   `Cursos` e não apaga nada). Depois **testesFase2** e, no fim, **limparTeste**.
4. **Implantar > Gerenciar implantações > lápis > Versão: Nova versão > Implantar** (a URL continua a mesma).

### 2. Autorizar os endereços no login do Google
No Google Cloud, em **Credenciais > (o ID do cliente OAuth) > Origens JavaScript autorizadas**, deixe:
- `https://marcelofattorei9-del.github.io` (o site publicado)
- `http://localhost:8000` (opcional, só para testar no computador)

### 3. Publicar no GitHub Pages (sem instalar nada)
1. Em https://github.com/new crie o repositório **crm-gaia** (pode ser público: não há dados de leads nele).
2. Na página do repositório: **Add file > Upload files** e arraste o **conteúdo** da pasta `crm-gaia`
   (as pastas `apps-script`, `css`, `docs`, `img`, `js` e os arquivos `index.html`, `README.md`, `.gitignore`). **Commit changes.**
3. **Settings > Pages > Branch: main / (root) > Save.** Em 1 a 2 minutos o CRM abre em
   `https://marcelofattorei9-del.github.io/crm-gaia/`.
4. Para publicar uma alteração, repita o **Upload files** com os arquivos alterados (o GitHub substitui os antigos).

### Mensagens de WhatsApp
O botão WhatsApp da ficha abre uma mensagem editável. O modelo de cada curso fica na coluna
**"Mensagem WhatsApp (modelo)"** da aba `Cursos` e aceita `{nome}`, `{curso}` e `{atendente}`. Enquanto a coluna estiver vazia,
o CRM usa: "Olá, {nome}! Aqui é {atendente}, da Faculdade Gaia. Estou entrando em contato sobre o seu interesse no curso de {curso}."

### Login com Google (ID do cliente OAuth)
1. Acesse https://console.cloud.google.com com a conta dona da planilha e crie um projeto (ex.: "CRM Gaia").
2. **APIs e serviços > Tela de consentimento OAuth**: tipo "Externo" (ou "Interno", se a faculdade usar Google Workspace), nome "CRM Faculdade Gaia".
3. **Credenciais > Criar credenciais > ID do cliente OAuth > Aplicativo da Web**. Em "Origens JavaScript autorizadas" coloque
   `https://<usuario>.github.io` (o endereço do GitHub Pages). Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`).
4. Cole esse ID na propriedade `GOOGLE_CLIENT_ID` do Apps Script e em `js/config.js`.

### Quem pode entrar
Aba `Usuarios`: uma linha por pessoa — E-mail Google · Nome · Perfil (`Atendente` ou `Gestor`) · Ativo (`Sim`/`Não`) ·
Meta individual (opcional) · Curso restrito (opcional). O `setup()` já cadastra a conta dona do script como Gestor.
Na aba `Leads`, a coluna **Responsável** passa a guardar o **e-mail** do atendente (o CRM mostra o nome).

## Fase 3 — Dashboard

### 1. Atualizar o Apps Script
1. No projeto **CRM Gaia — API**, substitua `Código.gs`, `Setup.gs` e `Testes.gs` pelos arquivos novos (Ctrl+A, Delete, colar)
   e crie um 5º arquivo, **Dashboard** (**+ > Script**), com [apps-script/Dashboard.gs](apps-script/Dashboard.gs).
2. Rode **limparTeste** e depois **testesFase3** (ele roda o `setup`, recria os dados de TESTE — agora com leads de
   marketplace — e confere o dashboard contra contagens feitas direto na planilha). No fim, **limparTeste** de novo.
3. **Implantar > Gerenciar implantações > lápis > Nova versão > Implantar** (a URL continua a mesma).
4. No GitHub, **Upload files** com `index.html`, `css/styles.css`, `js/app.js` e `js/views/dashboard.js`.

O `setup()` acrescenta, sem apagar nada:
- na aba `Listas`, a lista **"Canais marketplace"** (Quero Bolsa, Educa Mais Brasil). Todo canal de origem que **não** estiver
  nela conta como **Próprio** no dashboard. Para mudar, edite a lista na planilha.
- na aba `Config`, os parâmetros **"Etapa de início do processo seletivo"** (Inscrito no vestibular), **"Premissa marketplace (%)"** (50)
  e os valores das duas regras de comissão em discussão: **(a)** R$ 300 por matrícula de canal próprio, se a turma formar, e
  **(b)** R$ 100 na matrícula.

### 2. Como ler o dashboard
- **Matrículas × meta:** um cartão por curso e ingresso ativo (aba `Cursos`), com a barra até a meta e um traço branco no
  ponto de equilíbrio. Conta todas as matrículas daquele curso e ingresso — não depende do período, canal ou atendente.
  O total da faculdade é a soma dos cartões.
- **Funil:** calculado pela **etapa máxima atingida**; um lead perdido conta em todas as etapas por onde passou.
  Com "Todos", aparece um funil por curso e o geral; escolhendo um atendente, o funil dele ao lado da média da equipe.
- **Comissão:** só "comissão potencial". Enquanto o parâmetro **"Regra de comissão"** da `Config` estiver com `[PREENCHER]`,
  o dashboard mostra as duas simulações. Depois de aprovada, escreva **a** ou **b** nesse parâmetro.
- O atendente vê o dashboard travado nele mesmo, com os totais gerais, mas sem a tabela dos colegas (regra aplicada no servidor).
- Os números são calculados no servidor e guardados por 60 s; o botão **Atualizar** força um novo cálculo.

## Landing page: enviar o curso
O formulário atual já envia o campo `curso` (select "Curso de interesse"). Se um dia houver uma página por curso,
ela precisa enviar o curso num campo oculto (senão o lead chega sem curso e o atendente define na ficha):

```html
<input type="hidden" name="curso" value="Naturologia Aplicada">
```

## API (para as próximas fases)
`POST` na URL `/exec`, `Content-Type: text/plain`, corpo `{"action": "...", "token": "<ID token Google>", "payload": {...}}`.
Resposta: `{"ok": true, "data": ...}` ou `{"ok": false, "error": "mensagem", "code": 4xx/5xx}`.

| Ação | payload | O que faz |
|---|---|---|
| `me` | — | dados do usuário logado |
| `listas` | — | etapas, canais, resultados, objeções (com resposta sugerida), cursos/ingressos, parâmetros |
| `listarLeads` | `{curso?}` | leads visíveis (atendente: os seus + "Novo" sem responsável; gestor: todos) com alertas (SLA, atrasado, hoje) |
| `obterLead` | `{id}` | ficha completa + linha do tempo |
| `assumirLead` | `{id}` | atribui um lead "Novo" sem responsável ao usuário; se outro assumiu antes, avisa quem |
| `atualizarLead` | `{id, versao, campos}` | correções de cadastro (nome, contato, cidade, turno, forma de ingresso, origem, outro curso, observações), com Log |
| `criarLeadManual` | `{dados, confirmarDuplicado}` | lead de marketplace/balcão/evento; com mesmo WhatsApp ou e-mail devolve `{duplicados}` até ser confirmado |
| `dashboard` | `{curso?, ingresso?, de?, ate? (aaaa-mm-dd), atendente?, canal?, tipoCanal?, formaIngresso?, semCache?}` | indicadores agregados (sem dados pessoais); cache de 60 s; atendente sempre travado em si mesmo |
| `registrarInteracao` | `{id, versao, canal, resultado, objecoes[], anotacao, novaEtapa, temperatura, proximaAcao, proximaData, motivoPerda, dataMatricula, mensalidadePaga, curso, ingresso}` | grava `Interacoes`, atualiza `Leads` e o `Log` numa só chamada |

## Segurança e LGPD
- Nenhum dado de lead, planilha exportada ou segredo entra neste repositório (`.gitignore` bloqueia `*.csv`, `*.xlsx`, `dados/`).
- A planilha nunca é compartilhada por link público. O Apps Script roda com a conta dona e só responde ao CRM
  com um token Google válido de um e-mail ativo na aba `Usuarios`. A regra de quem vê qual lead é aplicada no servidor.
