# Prompt para o Claude Code — CRM de Captação da Faculdade Gaia (web, publicado no GitHub)

> Cole este arquivo inteiro no Claude Code (ou salve como `docs/PROMPT-CRM.md` no repositório e peça: "Leia docs/PROMPT-CRM.md e execute a Fase 1").
> Junto com ele, coloque no repositório o arquivo `docs/CONTEXTO-landing-page-e-CRM-Faculdade-Gaia.md` (contexto da landing page e da planilha) e `docs/identidade-visual-faculdade-gaia.md`.
> Tudo o que estiver como `[PREENCHER]` é dado que a direção ainda vai confirmar: **não invente**, deixe o marcador visível e liste os pendentes ao final de cada fase.

---

## 1. O que você vai construir

Um **sistema web de CRM** para a equipe de atendimento da Faculdade Gaia (Sorocaba/SP), que capta alunos para **os dois cursos de graduação**:

| | Direito | Naturologia Aplicada |
|---|---|---|
| Turno / vagas | Noturno, 25 vagas | Noturno, 25 vagas |
| Duração / carga | 10 semestres, 3.700 h | `[PREENCHER: nº de semestres]`, 3.200 h (estágio nos últimos semestres) |
| Formato | Presencial, até 30% EAD | Modular |
| Mensalidade | "a partir de R$ 899,00" (bolsa de 60% sobre R$ 2.247,50) | Mesmo preço do Direito |
| Ingressos | Fevereiro (meta: 31/01) | Fevereiro, junto com o Direito, e **abril** (curso modular) |
| Meta / equilíbrio | 25 / 21 | 25 / `[PREENCHER]` |
| Formas de ingresso | Vestibular agendado, ENEM, transferência, 2ª graduação | `[PREENCHER: confirmar se são as mesmas 4]` |

A Naturologia ainda está em **avaliação de viabilidade**: o CRM deve permitir ativar ou desativar um curso sem mexer no código (aba `Cursos`, seção 3.6). Todos os números da tabela ficam na planilha, nunca no código.

O CRM trabalha sobre a planilha Google **"CRM Captação — Faculdade Gaia"**, que já recebe os leads da landing page (aba `Leads`, via Google Apps Script). **Curso é uma dimensão de todo o sistema**: cada lead tem um curso de interesse, e fila, funil, metas e dashboard funcionam por curso e no total. O sistema deve permitir que:

1. o **atendente** veja sua fila de trabalho, escolha um lead e registre **tudo** o que aconteceu no contato: canal, resultado, objeções, anotações, mudança de etapa e o **agendamento do próximo contato**;
2. o **gestor** acompanhe um **dashboard** com o funil de vendas **geral e por atendente**, redistribua leads e mantenha as listas;
3. tudo funcione **online**, com o front-end publicado no **GitHub Pages** e os dados guardados apenas na planilha (nunca no repositório).

---

## 2. Arquitetura (decidida — não troque sem perguntar)

| Camada | Escolha | Observações |
|---|---|---|
| Front-end | HTML + CSS + JavaScript puro (ES modules), **sem framework e sem build** | Publicado no GitHub Pages a partir da branch `main`, pasta raiz. |
| Gráficos | Chart.js via CDN (`cdn.jsdelivr.net`) | Única dependência externa, além da fonte Montserrat (Google Fonts). |
| Back-end / API | **Google Apps Script** vinculado à planilha, publicado como **App da Web** ("Executar como: eu"; "Acesso: qualquer pessoa") | Expõe uma API JSON. A planilha é o banco de dados. |
| Autenticação | **Login com Google** (Google Identity Services, botão "Entrar com Google") | O front envia o ID token em toda chamada; o Apps Script valida o token e confere se o e-mail está ativo na aba `Usuarios`. |
| Comunicação | `fetch` com `POST` e `Content-Type: text/plain` (evita o preflight de CORS do Apps Script) | Corpo: `{"action": "...", "token": "...", "payload": {...}}`. Resposta: `{"ok": true, "data": ...}` ou `{"ok": false, "error": "mensagem amigável"}`. |

### 2.1 Compatibilidade com a landing page (obrigatório)
O `doPost` atual já recebe os leads do formulário da landing page. **Não quebre esse fluxo.** Roteie assim:
- requisição **sem** o campo `action` → é um lead da landing page → mantém o comportamento atual (honeypot, validação, ID `GAIA-0001`, Etapa "Novo", Canal "Site", e-mail de aviso, `Log`). Se o envio trouxer o campo `curso`, gravar o valor; se não trouxer (a landing page atual é só de Direito), gravar **"Direito"** e registrar no `Log` que o curso foi presumido. Deixe pronto e documentado no README como a landing page passa a enviar `curso` (campo oculto por página ou select "Curso de interesse": Direito / Naturologia Aplicada / Ainda não sei);
- requisição **com** `action` → é uma chamada do CRM → exige token válido.

Se o script da landing page ainda não existir no repositório, crie as duas partes no mesmo projeto Apps Script (`apps-script/Code.gs`), seguindo a seção 4 do arquivo de contexto.

### 2.2 Segurança e LGPD
- Validar o ID token no servidor: `UrlFetchApp` em `https://oauth2.googleapis.com/tokeninfo?id_token=...`, conferir `aud == CLIENT_ID`, `email_verified == true` e o e-mail na aba `Usuarios` com `Ativo = Sim`. Guardar a validação no `CacheService` por até 5 minutos.
- O repositório pode ser público: **nenhum dado de lead, planilha exportada, CSV de teste ou segredo** entra no Git. O `CLIENT_ID` do OAuth e a URL do App da Web podem ficar em `js/config.js` (não são segredos). Adicione `.gitignore` para `*.csv`, `*.xlsx` e `dados/`.
- A planilha **nunca** é compartilhada como "qualquer pessoa com o link".
- No navegador, guardar só o token da sessão (em `sessionStorage`) e preferências de tela. Dados de leads ficam apenas em memória.
- Toda alteração feita pelo CRM é registrada no `Log` (quem, quando, lead, ação, antes → depois).
- Atendente vê apenas os **próprios leads** e os leads **"Novo" sem responsável** (para assumir). Gestor vê tudo. Essa regra é aplicada **no servidor**, não só escondida na tela.

---

## 3. Modelo de dados na planilha

**Regra de ouro:** o código localiza as colunas **pelo nome do cabeçalho**, nunca pela letra. O arquivo de contexto tem colunas como "G2", "Z2" e "Z3"; normalize os cabeçalhos para nomes únicos e crie uma função `getColumnMap(sheet)`.

### 3.1 `Leads` (existente — acrescentar colunas no final)
Manter todas as colunas do arquivo de contexto e acrescentar:

| Campo | Preenchimento |
|---|---|
| Curso de interesse | lista lida da aba `Cursos` (Direito / Naturologia Aplicada) + "Ainda não sei". Vem do formulário ou é escolhido pelo atendente |
| Ingresso pretendido | lista lida da aba `Cursos` (ex.: Fev/2027; Abr/2027 só para Naturologia) |
| Também se interessa por | outro curso, opcional (lead que pergunta pelos dois) |
| Temperatura | lista: Quente / Morno / Frio (definida pelo atendente) |
| Etapa máxima atingida | automático: maior etapa do funil que o lead já alcançou (alimenta o funil do dashboard; um lead "Perdido" continua contando nas etapas que já passou) |
| Data de entrada na etapa atual | automático |
| Data do 1º contato | automático, a partir da 1ª interação registrada |
| Nº de tentativas de contato | automático: total de interações do lead |
| Atualizado em / Atualizado por | automático |
| Versão | número inteiro, incrementado a cada gravação (controle de edição simultânea) |

### 3.2 `Interacoes` (nova — o histórico de atendimento)
Uma linha por contato registrado. É daqui que saem a linha do tempo da ficha e a maior parte das métricas por atendente.

| Campo | Preenchimento |
|---|---|
| ID da interação | automático (`INT-00001`) |
| ID do lead | automático |
| Data/hora | automático (fuso `America/Sao_Paulo`) |
| Atendente | automático (usuário logado) |
| Canal do contato | lista: WhatsApp / Ligação / E-mail / Presencial / Outro |
| Resultado | lista: Sem resposta / Conversou / Deixou recado / Número errado / Pediu retorno / Agendou visita ou entrevista / Inscreveu-se no processo seletivo / Matriculou / Desistiu |
| Etapa antes / Etapa depois | automático / escolhida |
| Objeções | múltipla escolha, gravadas separadas por `;` |
| Anotação | texto livre (obrigatório quando Resultado = "Conversou") |
| Próxima ação | texto curto (ex.: "Enviar edital da bolsa e ligar") |
| Data/hora da próxima ação | data e hora |

### 3.3 `Usuarios` (nova)
E-mail Google · Nome · Perfil (Atendente / Gestor) · Ativo (Sim/Não) · Meta individual de matrículas (opcional). Nomes: `[PREENCHER: atendentes e gestores]`.

### 3.4 `Listas` (existente — acrescentar)
- **Objeções**, com as colunas **"Curso"** (Ambos / Direito / Naturologia Aplicada) e **"Resposta sugerida"**, que o gestor preenche. Na ficha, o atendente vê só as objeções do curso do lead e as de "Ambos", com a sugestão de resposta ao marcar. Lista inicial:
  - *Ambos:* Preço da mensalidade · Dúvida sobre a bolsa/edital · Horário das aulas · Distância/transporte · Dúvida sobre autorização do MEC · Ainda não concluiu o ensino médio · Precisa consultar a família · Prefere EAD · Comparando com outra faculdade · Receio de a turma não fechar · Dúvida sobre transferência/aproveitamento de disciplinas · Outro.
  - *Naturologia Aplicada:* Não conhece a profissão de naturólogo · Dúvida sobre mercado de trabalho · Dúvida sobre regulamentação da profissão · Formato modular não ficou claro.
  - *Direito:* Dúvida sobre exame da OAB (sem prometer aprovação).
- **Resultados do contato** e **Canais do contato** (seção 3.2).
- Manter etapas, canais de origem, motivos de perda e cidades do arquivo de contexto.

### 3.5 `Config` e `Log` (existentes)
Usar `Config` só para o que vale para a faculdade toda: SLA (24 h), limite de tentativas sem resposta (5), regras de comissão e e-mail de notificação. **Nenhum número fica fixo no código.**

### 3.6 `Cursos` (nova — uma linha por curso e ingresso)
Curso · Ingresso (ex.: Fev/2027, Abr/2027) · Ativo (Sim/Não) · Vagas · Meta de matrículas · Ponto de equilíbrio · Data-limite de captação · Mensalidade cheia · Bolsa padrão (%) · Mensalidade com bolsa (fórmula) · Formas de ingresso aceitas · Link do edital.

Linhas iniciais: Direito / Fev/2027 (25, 25, 21, 31/01, R$ 2.247,50, 60%); Naturologia Aplicada / Fev/2027 (25, 25, `[PREENCHER]`, 31/01, R$ 2.247,50, 60%); Naturologia Aplicada / Abr/2027 (`[PREENCHER]`). As colunas "Bolsa (%)" e "Mensalidade líquida" da aba `Leads` passam a ler o padrão daqui, pelo curso e ingresso do lead.

Um curso com `Ativo = Não` some dos formulários e da fila de novos leads, mas os leads já existentes continuam visíveis e entram no dashboard histórico.

---

## 4. Telas do sistema

Mobile-first (o atendente usa muito o celular), funcionando bem também no computador. Navegação: barra inferior no celular e lateral no desktop.

### 4.1 Login
Botão "Entrar com Google". Se o e-mail não estiver em `Usuarios`, mostrar: "Seu acesso ainda não foi liberado. Fale com a coordenação."

### 4.2 Minha fila (tela inicial do atendente)
Blocos, nesta ordem, com contador em cada um:
1. **Atrasados** — próxima ação vencida (vermelho);
2. **Para hoje** — próxima ação hoje;
3. **Novos sem contato** — com o tempo desde a entrada e alerta de SLA estourado (> 24 h);
4. **Novos sem responsável** — botão **"Assumir lead"** (gravação com `LockService` para dois atendentes não assumirem o mesmo lead);
5. **Próximos 7 dias**.

Cada cartão mostra uma etiqueta com o curso (cor diferente para Direito e Naturologia) e o ingresso pretendido.

Busca por nome, WhatsApp, e-mail ou ID. Filtros por **curso**, ingresso, etapa, temperatura, canal de origem e forma de ingresso. O filtro de curso fica no topo e é lembrado entre as telas.

### 4.3 Ficha do lead
- **Cabeçalho:** nome, **curso e ingresso**, etapa (com cor), temperatura, responsável, dias no funil, nº de tentativas.
- **Troca de curso:** o atendente pode mudar o curso de interesse (ex.: lead que chegou por Direito e decidiu por Naturologia). A troca exige anotação, fica na linha do tempo e no `Log`, e o lead passa a contar no funil do novo curso (a etapa é mantida).
- **Ações rápidas:** WhatsApp (`https://wa.me/55<numero>?text=...` com mensagem-modelo editável, **própria de cada curso**, que cita o nome do lead e o curso), ligar (`tel:`), e-mail (`mailto:`), copiar telefone.
- **Dados do lead:** os campos do formulário (somente leitura para os automáticos; editáveis para correções de cadastro, com registro no `Log`).
- **Linha do tempo:** todas as interações, da mais recente para a mais antiga, com objeções em etiquetas.
- **Registrar contato** (formulário principal do sistema):
  - canal do contato, resultado, objeções (chips de múltipla escolha, mostrando a "Resposta sugerida" de cada uma), anotação, nova etapa, temperatura;
  - **próxima ação + data/hora: obrigatórias**, exceto quando a nova etapa for "Matriculado" ou "Perdido";
  - atalhos de agendamento: "Amanhã 9h", "Amanhã 19h", "Em 3 dias", "Próxima semana", além de data/hora livre;
  - ao salvar: grava em `Interacoes`, atualiza `Leads` (etapa, etapa máxima, próxima ação, tentativas, atualizado em/por, versão) e o `Log` — tudo numa única chamada `registrarInteracao`.

### 4.4 Funil (quadro por etapa)
Colunas com as 8 etapas do arquivo de contexto e cartões dos leads. Mudança de etapa pelo cartão abre o formulário "Registrar contato" já preenchido (para não haver mudança de etapa sem registro). Arrastar e soltar é desejável no desktop, mas não obrigatório na Fase 2.

### 4.5 Agenda
Lista por dia (hoje, amanhã, semana) dos próximos contatos do atendente. O gestor filtra por atendente.

### 4.6 Novo lead manual
Para leads de marketplace (Quero Bolsa, Educa Mais Brasil), balcão, evento ou indicação. Curso de interesse obrigatório (ou "Ainda não sei"). Antes de salvar, verificar duplicidade por WhatsApp e e-mail e mostrar o lead existente, se houver.

### 4.7 Dashboard (geral e por atendente)
Filtros: **curso (Todos / Direito / Naturologia Aplicada)**, ingresso, período (padrão: desde o início da captação), atendente (Todos / cada um), canal de origem, tipo de canal (Próprio × Marketplace), forma de ingresso.

1. **Indicadores no topo — um bloco por curso e ingresso ativo**, lado a lado: matriculados × meta e × ponto de equilíbrio daquele curso (barra de progresso), vagas restantes, dias até a data-limite daquele ingresso. Abaixo, o total da faculdade: leads no período, conversão lead → matrícula, leads com SLA estourado, ações vencidas e leads "Ainda não sei" sem curso definido.
2. **Funil de vendas:** barras horizontais por etapa com quantidade e **conversão etapa a etapa** e acumulada. Calcular pela **etapa máxima atingida** (não pela etapa atual), para que perdidos contem nas etapas por onde passaram. Com "Todos" no filtro de curso, mostrar o funil de cada curso lado a lado e o geral; ao escolher um atendente, o funil dele lado a lado com a média da equipe.
3. **Tabela por atendente** (com quebra por curso, expansível): leads atribuídos · contatados · % contatados em até 24 h · tempo médio até o 1º contato · interações registradas · qualificados · em processo seletivo · matriculados · conversão · ações vencidas · perdidos.
4. **Objeções:** ranking por curso, geral e por atendente (quantidade e % dos leads que levantaram cada uma).
5. **Motivos de perda:** ranking.
6. **Origem:** leads e matrículas por canal e por tipo de canal, comparados com a premissa de 50% marketplace / 50% próprio; leads por campanha (`utm_campaign`).
7. **Forma de ingresso:** leads e matrículas por vestibular agendado, ENEM, transferência e 2ª graduação.
8. **Evolução diária:** leads novos e matrículas por dia (linha), uma série por curso.
9. **Interesse cruzado:** leads que perguntaram pelos dois cursos e trocas de curso (de → para), para a direção ver se um curso está alimentando o outro.

O atendente vê o dashboard com o filtro travado nele mesmo + os totais gerais (sem a tabela dos colegas). O gestor vê tudo.

### 4.8 Administração (só gestor)
Cadastrar/desativar usuários (com a opção de restringir um atendente a um curso), redistribuir leads (individual e em lote), editar listas (objeções e respostas sugeridas, motivos de perda), **ativar/desativar cursos e ingressos e editar suas metas** (aba `Cursos`) e os valores de `Config`.

---

## 5. Regras de negócio

- **Curso:** um lead "Ainda não sei" pode ficar nas etapas Novo e Em contato; para passar a **Qualificado**, o curso de interesse é obrigatório. Matrícula sempre num curso e ingresso específicos. A mesma pessoa matriculada nos dois cursos gera dois registros (duplicado marcado, não bloqueado).
- **Transições:** "Perdido" exige motivo de perda. "Matriculado" exige data da matrícula e 1ª mensalidade paga = Sim. Voltar de "Perdido" para outra etapa é permitido, com anotação obrigatória.
- **Tentativas sem resposta:** ao chegar no limite de `Config` (5) com resultado "Sem resposta", sugerir (não forçar) "Perdido — Não respondeu".
- **SLA:** lead "Novo" há mais de 24 h sem interação fica em vermelho na fila e no dashboard.
- **Duplicados:** marcar, nunca bloquear nem apagar.
- **Edição simultânea:** toda gravação envia a `Versão` que a tela leu; se a planilha já estiver em versão maior, recusar com "Este lead foi atualizado por {nome} às {hora}. Recarregue para ver a versão atual." Usar `LockService.getScriptLock()` em toda escrita.
- **Exclusão:** o CRM não apaga leads. Pedido de exclusão LGPD: só o gestor, com anonimização dos dados pessoais e registro no `Log`.
- **Comissão:** há duas regras em discussão — (a) R$ 300 pagos em fevereiro se a turma formar, para matrícula de canal próprio com código de captador; (b) R$ 100 na matrícula e parcelas seguintes condicionadas à permanência do aluno por 3 meses. `[PREENCHER: regra aprovada]`. Implemente a regra lida de `Config` e mostre no dashboard apenas "comissão potencial", por curso, com essa observação. Se a regra (a) for a aprovada, "turma formar" é avaliado por curso e ingresso. `[PREENCHER: a comissão é a mesma nos dois cursos?]`
- **Formatos:** datas `dd/mm/aaaa hh:mm`, moeda `R$ 1.234,56`, fuso `America/Sao_Paulo` no servidor e no navegador.

---

## 6. Identidade visual
Seguir `docs/identidade-visual-faculdade-gaia.md`: tema escuro (fundo `#141414`, superfícies `#272a2d`, bordas `#383f43`), ciano primário `#00EEEE`, títulos `#FFFFFF`, texto `#91A3AD`, destaque `#61CE70`, WhatsApp `#25D366`, texto sobre ciano sempre `#141414`. Fonte Montserrat. Cores das etapas do funil: escala consistente e legível no tema escuro, com contraste AA. Logo: usar o nome "Faculdade Gaia" em texto até chegar o arquivo vetorial `[PREENCHER]`.

---

## 7. Estrutura do repositório

```
/index.html
/css/styles.css
/js/config.js            # ENDPOINT do App da Web e GOOGLE_CLIENT_ID  [PREENCHER]
/js/api.js               # chamadas fetch, tratamento de erro, retry de 1 vez
/js/auth.js              # Google Identity Services
/js/store.js             # estado em memória + cache de 60 s
/js/views/               # fila.js, ficha.js, funil.js, agenda.js, novo-lead.js, dashboard.js, admin.js
/apps-script/Code.gs     # roteador doPost/doGet, auth, ações do CRM, lead da landing page
/apps-script/appsscript.json
/docs/                   # este prompt, contexto e identidade visual
/README.md
/.gitignore
```

Ações da API (mínimo): `me`, `listarLeads`, `obterLead`, `assumirLead`, `registrarInteracao`, `atualizarLead`, `criarLeadManual`, `dashboard`, `listas`, `admin.*`. O `dashboard` é calculado no servidor (agregações), com `CacheService` de 60 s.

O Apps Script leva de 1 a 3 s por chamada: mostrar carregamento, desabilitar botões durante o envio e nunca perder o que o atendente digitou se der erro (manter o formulário preenchido e oferecer "Tentar de novo").

---

## 8. README.md (para quem não é técnico)
Passo a passo com prints descritos em texto:
1. Criar o projeto no Google Cloud e o **ID do cliente OAuth** (tipo "Aplicativo da Web"), com a origem autorizada `https://<usuario>.github.io`.
2. Colar o `Code.gs` no Apps Script da planilha, rodar a função `setup()` (cria as abas e cabeçalhos que faltarem, sem apagar nada), publicar como App da Web e copiar a URL.
3. Preencher `js/config.js`.
4. Ativar o GitHub Pages (Settings → Pages → branch `main`, pasta `/root`).
5. Cadastrar os usuários na aba `Usuarios`.
6. Como publicar uma nova versão do Apps Script **sem mudar a URL** (Gerenciar implantações → editar → nova versão).

---

## 9. Fases de entrega
Ao fim de cada fase: rode os testes, faça commit com mensagem clara, resuma o que foi feito e liste os `[PREENCHER]` pendentes. **Pare e espere minha aprovação antes da fase seguinte.**

1. **Fase 1 — Base:** `setup()` da planilha, roteador do Apps Script sem quebrar a landing page, autenticação, ações `me`, `listarLeads`, `obterLead`, `registrarInteracao`; função `seedTeste()` que cria 60 leads (Direito, Naturologia nos dois ingressos e alguns "Ainda não sei") e 180 interações fictícias marcados como TESTE, e `limparTeste()` que os remove.
2. **Fase 2 — Atendimento:** login, Minha fila, Ficha do lead com registro de contato, Novo lead manual, Funil.
3. **Fase 3 — Dashboard:** geral e por atendente (seção 4.7).
4. **Fase 4 — Gestão e acabamento:** Agenda, Administração, revisão de acessibilidade, README final.

---

## 10. Critérios de aceite
- [ ] Um lead enviado pela landing page continua chegando em `Leads` exatamente como antes.
- [ ] Um e-mail fora da aba `Usuarios` não consegue ler nenhum dado, nem chamando a API diretamente.
- [ ] Um atendente não consegue ler nem alterar lead de outro atendente pela API.
- [ ] Registrar um contato grava `Interacoes`, atualiza `Leads` e o `Log` numa só ação, em menos de 4 s.
- [ ] Não é possível salvar um contato sem próxima ação agendada (exceto Matriculado/Perdido), nem "Perdido" sem motivo.
- [ ] Dois atendentes clicando em "Assumir" no mesmo lead: só um consegue; o outro recebe aviso.
- [ ] Edição simultânea do mesmo lead gera aviso de versão, sem sobrescrever.
- [ ] Com os dados de teste, o funil do dashboard bate com uma contagem manual na planilha (geral e de um atendente).
- [ ] Matriculados × meta e × equilíbrio corretos **para cada curso e ingresso**, e o total da faculdade igual à soma dos cursos.
- [ ] O filtro de curso altera fila, funil e dashboard de forma consistente; "Todos" mostra os cursos lado a lado.
- [ ] Desativar a Naturologia na aba `Cursos` a remove dos formulários sem esconder os leads já existentes.
- [ ] Um lead "Ainda não sei" não avança para Qualificado sem curso definido; a troca de curso fica na linha do tempo.
- [ ] Um lead enviado pela landing page sem o campo `curso` entra como Direito, com o registro no `Log`.
- [ ] Tela funcional em 360 px de largura; navegação por teclado; contraste AA.
- [ ] Nenhum dado pessoal ou segredo no repositório (conferir com `git grep` por "@", números de telefone e `.csv`).
- [ ] Nenhum `[PREENCHER]` substituído por dado inventado.

## 11. O que NÃO fazer
- Não usar React, Vue, bundler, banco de dados externo (Firebase, Supabase) nem serviços pagos.
- Não mudar a estrutura existente da aba `Leads` além de acrescentar colunas no final.
- Não deixar a planilha pública nem contornar a autenticação "para testar".
- Não inventar números de meta, preço, comissão, nomes de atendentes ou dados do MEC.

---

## Pendências para a direção
1. ID do cliente OAuth do Google (criar no Google Cloud) e conta Google que vai ser dona do Apps Script.
2. Nomes e e-mails Google dos atendentes e do gestor.
3. Regra de comissão aprovada (seção 5).
4. Respostas sugeridas para cada objeção (roteiro de atendimento).
5. Mensagens-modelo de WhatsApp (1º contato, retorno, envio do edital, confirmação de visita).
6. Logo em SVG.
7. Naturologia Aplicada: decisão de viabilidade, nº de semestres, ponto de equilíbrio, formas de ingresso, vagas e data-limite do ingresso de abril, link do edital.
8. Landing page: uma página por curso ou uma página com seleção de curso (o CRM aceita as duas formas).
