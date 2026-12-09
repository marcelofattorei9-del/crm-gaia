# CRM de Captação — Faculdade Gaia

Sistema web para a equipe de atendimento acompanhar os leads de **Direito** e **Naturologia Aplicada**.
Os dados ficam só na planilha Google **"CRM Captação 2027/1 – Faculdade Gaia"**; este repositório tem apenas código.

> **Situação:** Fases 1 (back-end), 2 (atendimento), 3 (dashboard) validadas e publicadas. Fase 4 (Agenda, Administração,
> revisão de acessibilidade) entregue para validação.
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

## Fase 4 — Agenda e Administração

### 1. Atualizar o Apps Script
1. No projeto **CRM Gaia — API**, substitua `Código.gs` e `Testes.gs` pelos arquivos novos (Ctrl+A, Delete, colar)
   e crie um 6º arquivo, **Admin** (**+ > Script**), com [apps-script/Admin.gs](apps-script/Admin.gs).
2. Rode **testesFase4**. Ele usa só os leads de TESTE (cria-os se não houver), mexe nas listas, objeções e parâmetros e
   **devolve tudo ao valor original no fim**; o usuário e o curso de teste que ele cria são apagados ao final. Tudo o que o teste
   fez fica no `Log`. Depois rode **limparTeste**.
3. **Implantar > Gerenciar implantações > lápis > Nova versão > Implantar** (a URL continua a mesma).
4. No GitHub, **Upload files** com `index.html`, `css/styles.css`, `js/app.js` e, na pasta `js/views`,
   `agenda.js`, `admin.js` e `fila.js`.

### 2. Agenda (todos)
No topo, os leads com **SLA vencido** (sem 1º contato dentro do prazo) e as **ações vencidas**, com etiqueta vermelha
"⚠ SLA vencido" / "⚠ Ação vencida"; depois as **próximas ações agendadas**, dia a dia, e no fim os leads em andamento
**sem próxima ação** (para ninguém ficar esquecido). O gestor também vê ali os leads sem responsável com SLA vencido.
As mesmas etiquetas aparecem na Minha fila e em Administração > Redistribuir leads (que tem o filtro "Situação" e mostra os vencidos primeiro).

Etapas do funil (aba `Config`, coluna "Status do funil"): Novo, Em contato, Interessado, Visita agendada, Inscrito no
vestibular, Aprovado, **Pagamento**, **Entrega de documentação**, Matriculado e Perdido (as duas em negrito entraram em 06/12/2026;
a aba `Funil` e o gráfico do `Painel` foram estendidos para elas). Filtros: curso, período (7, 14, 30 dias ou tudo) e, para o gestor, responsável.
O atendente vê só os próprios leads.

### 3. Administração (só o gestor)
O item **Administração** só aparece no menu do gestor, e o servidor recusa essas ações para qualquer outro perfil.
Toda alteração vai para o `Log` (quem, quando, antes → depois).

| Seção | O que dá para fazer |
|---|---|
| Usuários | cadastrar, editar nome/perfil/meta, restringir um atendente a um curso, **desativar** (ninguém é apagado; o gestor não consegue desativar a si mesmo e o CRM nunca fica sem gestor ativo) |
| Redistribuir leads | filtrar por responsável, curso e etapa, marcar um ou vários leads e passá-los a outro atendente (ou devolver à fila, só leads "Novo") |
| Cursos e ingressos | ativar/desativar, vagas, meta, ponto de equilíbrio, data-limite, mensalidade, bolsa, formas de ingresso, edital, turno, **mensagem padrão de WhatsApp**; criar um novo ingresso. O nome do curso e o ingresso de uma linha existente não mudam |
| Comissões / Financeiro | veja a Fase 5 |
| Listas | motivos de perda, motivos de desistência, canais de origem do CRM, canais marketplace. Etapas do funil, turnos, formas de ingresso e "Como conheceu" (usada pela landing page) continuam só na planilha |
| Objeções | incluir, remover e editar objeções e as **respostas sugeridas** (por curso ou "Ambos") |
| Parâmetros | valores da tabela "Parâmetro \| Valor" da `Config` (SLA, limite de tentativas, regra de comissão etc.) |
| Exclusão LGPD | atende ao pedido do titular **anonimizando** o lead (veja abaixo) |

Campos marcados **[PREENCHER]** aguardam a direção: deixe como estão até ter o dado oficial.

### 4. Pedido de exclusão de dados (LGPD)
Em **Administração > Exclusão LGPD**, busque o lead, informe o motivo/protocolo do pedido e digite `ANONIMIZAR`. O CRM:
- troca o nome por "Anonimizado (LGPD)" e apaga e-mail, WhatsApp e cidade; as observações viram uma nota com a data;
- substitui as anotações das interações desse lead e os valores de campos pessoais registrados no `Log`;
- mantém etapa, curso, origem e datas, para os números do dashboard não mudarem;
- registra no `Log` quem anonimizou, quando e o motivo. **Não há como desfazer.**

A linha da landing page na aba `Leads` é a mesma linha, então os dados somem da planilha toda. Se houver cópias fora
dela (e-mails, exportações, planilhas pessoais), apague-as também.

### 5. Acessibilidade (revisão da Fase 4)
- Todas as telas funcionam em 360 px de largura, sem rolagem lateral (tabelas largas rolam dentro do próprio quadro).
- Navegação por teclado: link "Pular para o conteúdo", foco sempre visível, abas da Administração com setas ←/→, Home e End.
- Contraste AA conferido por varredura automática em todas as telas; status e alertas usam ícone + texto, não só cor.
- Campos com rótulo; mensagens de erro e confirmação em `toast` anunciado por leitor de tela.

## Fase 5 — Desistentes, comissões e financeiro

### 1. Atualizar o Apps Script
1. Substitua `Code.gs`, `Dashboard.gs`, `Admin.gs`, `Setup.gs` e `Testes.gs` e crie o arquivo **`Financeiro.gs`**.
2. Rode `setup()`: acrescenta "Desistente" às etapas (logo depois de Matriculado), a lista "Motivo da desistência",
   três colunas no fim de `Leads` (valor recebido na matrícula, data e motivo da desistência) e as abas
   **`Financeiro`** e **`Regras de devolução`** (esta começa com [PREENCHER]).
3. Rode `testesFase5()` (e, se quiser, `testesFase3()`), confira "N de N testes OK" e rode `limparTeste()`.
4. Implantar > Gerenciar implantações > Editar > **Nova versão**.

### 2. Etapa "Desistente"
- É para o aluno que **já pagou** ("Pagamento", "Documentação entregue" ou "Matriculado") e desistiu. Quem desiste antes de pagar vai para "Perdido".
- Exige **motivo** (lista editável em Administração > Listas), **data da desistência**, anotação e o valor recebido na matrícula.
- Aparece com a etiqueta **↩ DESISTENTE** em todas as telas. Não conta como avanço no funil nem como matrícula.
- "Matriculado" passou a exigir o **valor recebido na matrícula (R$)**. Matrículas antigas sem valor aparecem como aviso no dashboard.

### 3. Administração > Comissões e Financeiro
- **Comissões**: por atendente, mostra matrículas, valor a receber, valor pago e saldo a pagar.
- **Financeiro**: um lançamento por comissão (gerado a cada matrícula) e por devolução (gerado a cada desistência). Para cada um:
  valor, data prevista, data do pagamento e situação **Pendente / Efetivado / Cancelado**. Cancelar exige o motivo; tudo vai para o `Log`.
- Valores: a comissão segue a "Regra de comissão" da Config; enquanto ela estiver [PREENCHER], fica sem valor. A devolução segue as
  **Regras de devolução (edital)**: a 1ª regra com data-limite igual ou posterior à data da desistência define o % sobre o valor recebido.
  Datas e percentuais vêm do edital. **Exceção fixa (no código, `Financeiro.gs`):** matrícula feita online (canal de origem
  diferente de "Balcão") com desistência em até 7 dias úteis (segunda a sexta, sem descontar feriados) após o pagamento da
  matrícula ("Data da matrícula") devolve 100% — essa regra é verificada antes das do edital. Se a matrícula online não tiver
  data, a devolução fica [PREENCHER] até o gestor informar o valor. Um valor digitado pelo gestor fica marcado como manual e não é recalculado.
- Se o aluno sair de "Desistente", a devolução pendente é cancelada sozinha.

### 3b. Financeiro: matrículas recebidas (conciliação) e fluxo de caixa
A aba **Financeiro** tem três visões:
- **Matrículas recebidas**: um lançamento do tipo **Matrícula recebida** (entrada) para cada lead com "Valor recebido na matrícula"
  preenchido, com a data da matrícula. Esse lançamento é gerado sozinho, inclusive para as matrículas que já existiam antes desta versão.
  O financeiro marca a **caixa de seleção** quando o crédito aparece no extrato do banco, informa a **data do crédito** e clica em
  **Salvar conciliação**. Ao salvar, o lançamento fica com a situação Efetivado e a data do pagamento preenchida. Desmarcar a caixa
  volta o lançamento para Pendente. Cada mudança vai para o `Log`.
  - Enquanto o recebimento está a confirmar, o valor e a data acompanham a ficha do lead.
  - Se o valor for apagado da ficha, um recebimento ainda a confirmar é cancelado sozinho.
  - Um recebimento já confirmado não muda mais sozinho.
- **Comissões e devoluções**: os pagamentos (saídas), como antes.
- **Fluxo de caixa**: entradas (matrículas) e saídas (comissões e devoluções) por mês, com o saldo do mês e o saldo acumulado.
  - Para o que já foi realizado, o mês é o da data do crédito ou do pagamento.
  - Para o que está pendente, o mês é o da data da matrícula (entradas) ou o da data prevista (saídas). Saídas pendentes sem data
    prevista ficam na linha "Sem data prevista".
  - Há duas opções: "Só realizado" e "Realizado + a realizar". Dá para filtrar por curso. Lançamentos cancelados não entram.

### 4. Dashboard (só gestor)
Seção **Valores de matrícula e devoluções**: total recebido, a devolver, já devolvido e líquido, por curso e no total. Não depende do período.

## Fase 6 — Perfil Acadêmico (Secretaria)

### 1. Atualizar o Apps Script
1. Substitua `Code.gs`, `Atendimento.gs`, `Dashboard.gs`, `Admin.gs`, `Financeiro.gs`, `Setup.gs` e `Testes.gs`.
2. Rode `setup()`. Ele faz o seguinte:
   - renomeia a etapa "Entrega de documentação" para **"Documentação entregue"** na lista, em `Leads` e no histórico;
   - inclui o motivo de perda **"Reprovado no vestibular"**;
   - acrescenta no fim de `Leads` as colunas **Data do pagamento da matrícula** e **Marketplace da matrícula**;
   - preenche a data do pagamento dos leads antigos com a data da matrícula;
   - passa a aceitar o perfil "Acadêmico" na aba `Usuarios`.
3. Rode `seedTeste()` (se não houver dados de teste) e depois `testesFase6()` e `testesFase5()`. Confira "N de N testes OK" em cada um e rode `limparTeste()`.
4. Implantar > Gerenciar implantações > Editar > **Nova versão**. Publique as telas no GitHub Pages.
5. Cadastre a Secretaria em Administração > Usuários com o perfil **Acadêmico**.

### 2. Hierarquia dos perfis
**Gestor > Acadêmico > Atendente.** Cada perfil faz tudo o que os perfis abaixo dele fazem.

| | Atendente | Acadêmico (Secretaria) | Gestor |
|---|---|---|---|
| Seus leads, fila, agenda, registrar contato | ✓ | ✓ | ✓ |
| Ver leads de todos | — | a partir de "Inscrito no vestibular" (parâmetro "Etapa de início do processo seletivo") | todos |
| Marcar **Aprovado**, **Documentação entregue**, **Matriculado** | — | ✓ | ✓ |
| Perdido com o motivo **"Reprovado no vestibular"** | — | ✓ | ✓ |
| Marcar a matrícula **via marketplace** | — | ✓ | ✓ |
| Dashboard da equipe | só o seu | equipe toda, sem o bloco financeiro | tudo |
| Administração e conciliação bancária | — | — | ✓ |

### 3. Regras do fluxo
- **"Pagamento"** só pode ser marcado depois que a Secretaria marcar "Aprovado". Ele exige o **valor pago** e a **data do pagamento**.
  A exceção é o lead que veio de um canal marketplace. Ao salvar, o recebimento é criado na hora em Financeiro › Matrículas
  recebidas, a conciliar.
- Para marcar **"Matriculado"**:
  - o pagamento precisa estar **preenchido e conciliado** pelo financeiro;
  - continuam valendo a data da matrícula, a 1ª mensalidade paga e o ingresso.
- **Pagamento conciliado:** depois que o financeiro confirma o crédito, só o gestor altera o valor ou a data.
- **Etapas da Secretaria:** o atendente não volta um lead que já passou por uma etapa da Secretaria. Um aluno matriculado o
  atendente só pode passar para "Desistente".
- **Matrícula via marketplace** (taxa de matrícula paga à plataforma):
  - a Secretaria escolhe o marketplace no registro do contato;
  - o recebimento a conciliar e uma devolução pendente são cancelados sozinhos e a desistência não gera devolução;
  - a matrícula dispensa a conciliação, mas ainda exige a 1ª mensalidade paga;
  - a comissão segue a "Regra de comissão" da Config, que já trata os canais marketplace.
- **Fila da Secretaria:** a Minha fila do Acadêmico começa com três blocos:
  - "Aguardando resultado do vestibular";
  - "Pagamento informado, aguardando conciliação";
  - "Pagos: conferir documentos e matricular".
- Os cartões e a ficha mostram a situação do pagamento: **⏳ a conciliar**, **✓ conciliado** ou **✓ via marketplace**.

## Landing page: enviar o curso
O formulário atual já envia o campo `curso` (select "Curso de interesse"). Se um dia houver uma página por curso,
ela precisa enviar o curso num campo oculto (senão o lead chega sem curso e o atendente define na ficha):

```html
<input type="hidden" name="curso" value="Naturologia Aplicada">
```

## API
`POST` na URL `/exec`, `Content-Type: text/plain`, corpo `{"action": "...", "token": "<ID token Google>", "payload": {...}}`.
Resposta: `{"ok": true, "data": ...}` ou `{"ok": false, "error": "mensagem", "code": 4xx/5xx}`.

| Ação | payload | O que faz |
|---|---|---|
| `me` | — | dados do usuário logado |
| `listas` | — | etapas, canais, resultados, objeções (com resposta sugerida), cursos/ingressos, parâmetros |
| `listarLeads` | `{curso?}` | leads visíveis (atendente: os seus + "Novo" sem responsável; acadêmico: também os de todos a partir do processo seletivo; gestor: todos) com alertas (SLA, atrasado, hoje) e a situação do pagamento |
| `obterLead` | `{id}` | ficha completa + linha do tempo |
| `assumirLead` | `{id}` | atribui um lead "Novo" sem responsável ao usuário; se outro assumiu antes, avisa quem |
| `atualizarLead` | `{id, versao, campos}` | correções de cadastro (nome, contato, cidade, turno, forma de ingresso, origem, outro curso, observações), com Log |
| `criarLeadManual` | `{dados, confirmarDuplicado}` | lead de marketplace/balcão/evento; com mesmo WhatsApp ou e-mail devolve `{duplicados}` até ser confirmado |
| `dashboard` | `{curso?, ingresso?, de?, ate? (aaaa-mm-dd), atendente?, canal?, tipoCanal?, formaIngresso?, semCache?}` | indicadores agregados (sem dados pessoais); cache de 60 s; atendente sempre travado em si mesmo |
| `admin.dados` | — | **(gestor)** usuários, cursos (aba Cursos), listas editáveis, objeções e parâmetros |
| `admin.salvarUsuario` | `{novo?, email, nome, perfil, ativo, meta, cursoRestrito}` | **(gestor)** cadastra/edita/desativa usuário |
| `admin.redistribuir` | `{ids[], para}` | **(gestor)** troca o responsável (até 300 por vez; `para: ''` devolve "Novo" à fila); devolve `{movidos, ignorados}` |
| `admin.salvarLista` | `{nome, valores[]}` | **(gestor)** Motivo da perda, Canais de origem do CRM, Canais marketplace |
| `admin.salvarObjecoes` | `{itens: [{objecao, curso, resposta}]}` | **(gestor)** regrava a lista de objeções |
| `admin.salvarCurso` | `{novo?, curso, ingresso, dados}` | **(gestor)** cria ou edita uma linha da aba Cursos |
| `admin.salvarParametro` | `{nome, valor}` | **(gestor)** altera um parâmetro da Config |
| `admin.anonimizar` | `{id, motivo, confirmacao: "ANONIMIZAR"}` | **(gestor)** pedido LGPD: anonimiza o lead, as anotações e o Log |
| `admin.financeiro` | — | **(gestor)** gera os lançamentos que faltam e devolve lançamentos, resumo de comissões por atendente e regras de devolução |
| `admin.salvarLancamento` | `{id, valor, previsto, dataPagamento, situacao, obs}` | **(gestor)** atualiza um lançamento (Efetivado exige valor e data; Cancelado exige observação) |
| `admin.conciliarRecebimentos` | `{itens: [{id, confirmado, data (aaaa-mm-dd)}]}` | **(gestor)** confirmação bancária das matrículas recebidas (até 500 por vez); confirmado exige a data do crédito |
| `admin.salvarRegrasDevolucao` | `{regras: [{curso, ingresso, ate, pct, obs}]}` | **(gestor)** regrava as regras do edital e recalcula as devoluções pendentes |
| `registrarInteracao` | `{id, versao, canal, resultado, objecoes[], anotacao, novaEtapa, temperatura, proximaAcao, proximaData, motivoPerda, dataMatricula, mensalidadePaga, valorMatricula, dataPagamento, marketplace, motivoDesistencia, dataDesistencia, curso, ingresso}` | grava `Interacoes`, atualiza `Leads` e o `Log` numa só chamada; aplica as travas por perfil (Fase 6) e sincroniza o financeiro quando o pagamento muda |

## Segurança e LGPD
- Nenhum dado de lead, planilha exportada ou segredo entra neste repositório (`.gitignore` bloqueia `*.csv`, `*.xlsx`, `dados/`).
- A planilha nunca é compartilhada por link público. O Apps Script roda com a conta dona e só responde ao CRM
  com um token Google válido de um e-mail ativo na aba `Usuarios`. A regra de quem vê qual lead é aplicada no servidor.
