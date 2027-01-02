# Configuração assistida com VS Code, Copilot ou agente de CLI

Este guia reduz a configuração a algumas informações e autorizações no navegador. O agente cuida dos comandos e da validação.

## Escolha o caminho

- **Assistente guiado:** use `npm run setup`. Após o login, consulta Apps, Genie Spaces/Agents e SQL warehouses somente para leitura e marca uma recomendação. Todas as opções continuam disponíveis: você pode escolher outra modalidade mesmo quando Apps estiver disponível.
- **Free Edition ou Databricks Apps:** use `npm run setup:apps` para ir direto a esse modo. Não exige account console, account ID, OAuth App personalizado nem client secret próprio. O login e o token por requisição são gerenciados pela plataforma. Siga também [Simulação no Free Edition](SIMULACAO-FREE-EDITION.md).
- **React + BFF local/externo com OAuth personalizado:** use `npm run setup:local`. Exige account console e administrador da conta quando for necessário criar o OAuth App. O segredo fica somente em `app/.env`.
- **HTML interativo/demonstração:** use `npm run setup:html`. Não chama CLI, não faz login nem deploy e não cria recursos. Para HTML com dados reais, primeiro consulte por Apps ou React+BFF; o HTML continua sendo um snapshot offline.
- **Sem CLI:** use `npm run setup:no-cli`. Reutiliza um aplicativo publicado ou OAuth pronto e, se nenhum estiver configurado, prepara a demonstração HTML. Não chama Azure CLI, Databricks CLI ou Teams CLI.

Os caminhos conectados permitem escolher ou criar um Genie Agent e exigem a confirmação `CRIAR` antes da criação ou atualização de recursos. A detecção do modo guiado usa `databricks apps list`, `/api/2.0/genie/spaces?page_size=100` e `/api/2.0/sql/warehouses`, sem criar recursos. Apps confirmado leva à recomendação Apps; sem Apps, mas com Genie/warehouse, a recomendação é React+BFF; sem esses recursos, HTML/demonstração. Falha de detecção significa “não confirmado”, não que o recurso seja impossível. Listar também não comprova permissão de criação. Se o executável `databricks` não existir, o assistente entra automaticamente no caminho Sem CLI em vez de exigir instalação.

## Caminho Sem CLI: padrão recomendado e rotas alternativas

Execute:

```bash
cd app
npm run setup:no-cli
```

Esse assistente examina somente a versão do Node.js e a presença de configurações locais. Ele não consulta o workspace e não mostra valores secretos. A melhor rota conhecida aparece como **RECOMENDADO**, mas todas continuam disponíveis:

1. **Apps ou React+BFF já publicado — padrão preferencial.** Informe ou reutilize uma URL HTTPS de `PUBLISHED_APP_URL`, `DATABRICKS_APP_URL`, `TEAMS_DASHBOARD_URL` ou `APP_BASE_URL`. A URL escolhida é salva como `PUBLISHED_APP_URL` em `app/.env`; nenhum token é gravado. Abra o endereço e faça login no navegador. O deploy precisa ter sido feito previamente por outra máquina autorizada ou CI/CD.
2. **React+BFF com OAuth já configurado.** Reutiliza `DATABRICKS_HOST`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET` e `DATABRICKS_GENIE_SPACE_ID` de `app/.env`. Se faltar algo, o assistente lista somente os nomes das variáveis pendentes. Peça ao administrador para provisionar OAuth/Genie e configurar o arquivo por um canal seguro; o assistente não solicita client secret nem tokens.
3. **HTML/demonstração.** Prepara a experiência local com dados sintéticos, sem login ou deploy. Não vira uma conexão real nem consulta tabelas da empresa.

“Configurado” não significa “conectado” ou “autorizado”. O aceite com login, pergunta simples, números e permissões continua obrigatório. Nenhuma dessas opções cria OAuth App, Genie, Databricks App ou registro Teams.

### Execução agêntica e automática

```bash
cd app
npm run setup:auto
```

O modo automático não faz perguntas. Ele executa:

1. **Detecção:** monta os candidatos publicado → OAuth pronto → HTML.
2. **Verificação publicada:** faz `GET` na URL com timeout de 8 segundos e sem seguir redirect. HTTP 200–399 abre o navegador. HTTP 401/403 abre para login/revisão de acesso, sem tentar outra identidade ou contornar a permissão. Falha de rede/timeout ou outro status passa explicitamente à rota seguinte.
3. **Reutilização local:** consulta `/api/health` na porta configurada antes de iniciar o estúdio. Uma instância saudável é reutilizada, evitando processos duplicados.
4. **Inicialização:** se necessário, executa `npm ci` somente quando o `tsx` local está ausente, inicia `server/index.ts` com Node, acompanha a porta escolhida e espera o health check enquanto o servidor estiver vivo, por até 3 minutos. Se demorar, avisa; se não abrir, diz em que etapa parou.
5. **Abertura e fallback:** abre o navegador no macOS, Windows ou Linux. Se o React+BFF falhar tecnicamente, informa e tenta a demonstração; se a demonstração também falhar, apresenta o erro. Dados reais nunca são convertidos silenciosamente em fictícios.

O servidor iniciado fica vinculado ao processo do assistente e recebe `SIGTERM` quando você usa `Ctrl+C`. Para forçar uma demonstração sem avaliar URL publicada/OAuth, execute `npm run setup:auto -- --demo`. Para testes automatizados sem abrir o navegador, existe `DTD_SETUP_NO_BROWSER=1`; não é necessário no uso normal.

A automação não cria recursos, não valida números e não confirma permissões. O usuário ainda conclui login/consentimento e a primeira pergunta de aceite.

## O que você precisa fornecer

1. **URL do workspace Databricks**, por exemplo `https://dbc-xxxx.cloud.databricks.com`.
2. **Account ID e account console**, somente no modo local se for necessário criar um novo OAuth App. Não são usados no modo Apps/Free Edition.
3. **Genie Agent existente** ou autorização para criar um novo.
4. Para criar um Genie Agent: **SQL warehouse** e tabelas no formato `catalogo.esquema.tabela`.
5. **Login e consentimento no navegador**, quando solicitados.
6. Digite **CRIAR** quando o assistente mostrar exatamente qual recurso será criado.

Você não precisa copiar access token, refresh token ou client secret para o chat.

## Permissões necessárias

A automação não contorna permissões do Databricks:

- Criar um OAuth App personalizado para o modo local exige uma identidade com permissão de **administrador da conta**. O modo Apps não usa essa etapa.
- Criar um Genie Agent exige Databricks SQL access, `CAN USE` em warehouse pro/serverless e `SELECT` nas tabelas usadas.
- Para reutilizar um Genie Agent, você precisa de acesso a ele.
- A habilitação de um OAuth App recém-criado pode levar até 30 minutos.

Se você não tiver essas permissões, o agente deve parar e indicar qual administrador precisa agir. Não use credenciais de outra pessoa.

## Caminho mais simples no VS Code — modo local

Abra a pasta do repositório no VS Code e envie este pedido ao Copilot Chat, em um modo que permita executar comandos. Para receber o menu com todas as modalidades, use `npm run setup`; para Free Edition, use `npm run setup:apps` e consulte o roteiro específico acima.

```text
Leia AGENTS.md e docs/CONFIGURACAO-ASSISTIDA.md.

Configure este projeto no meu Databricks usando o assistente existente.
Verifique Node.js e Databricks CLI e instale apenas o que estiver faltando,
usando as fontes oficiais e pedindo minha confirmação antes da instalação.

Depois execute `cd app && npm run setup:local` e acompanhe o assistente.
Quando o navegador abrir, deixe que eu faça o login e o consentimento.
Não mostre tokens, client secret nem o conteúdo do .env no chat.
Não crie recursos na nuvem sem me mostrar o resumo e obter minha confirmação.
Ao final, execute os testes e me diga somente o resultado e o que ainda falta.
```

Durante o assistente:

1. O navegador abrirá para o login no workspace.
2. Você escolherá ou criará o Genie Agent.
3. Se necessário, o navegador abrirá novamente para o login de administrador da conta.
4. O OAuth App será criado depois da confirmação `CRIAR`.
5. O assistente gravará `app/.env` localmente, com permissão `0600`, e executará `npm ci` se você aceitar.

## Execução direta pelo terminal — modo local

Se preferir executar sem o Copilot:

```bash
cd app
npm run setup:local
```

Para ver apenas a ajuda:

```bash
npm run setup:local -- --help
```

O script não é silencioso nem invisível: ele apresenta escolhas e pede confirmação antes de criar recursos. Isso evita duplicações e alterações acidentais na conta.

## O que o assistente local automatiza

- Verifica a presença do Databricks CLI.
- Cria os perfis locais `dtd-workspace` e `dtd-account`.
- Usa `databricks auth login`, que abre o navegador para OAuth do usuário.
- Obtém o token do CLI em memória, sem imprimi-lo.
- Lista Genie Agents e warehouses disponíveis à sua identidade.
- Reutiliza um Genie Agent ou cria um novo pela API oficial.
- Confirma que o Agent criado responde pela API usada no aplicativo.
- Cria um OAuth App confidencial com redirect e escopos mínimos do projeto.
- Gera um `SESSION_SECRET` aleatório, caso ainda não exista.
- Preserva outras configurações do `.env` e impede que o arquivo seja versionado.
- Instala dependências com `npm ci`, mediante confirmação.

## O que o assistente do Databricks Apps automatiza

- Usa somente o perfil `dtd-workspace`; não cria perfil de conta.
- Faz login no workspace pelo navegador e mantém o token do CLI em memória.
- Seleciona ou cria o Genie Agent, com as mesmas confirmações do modo local.
- Valida o nome do app e mostra workspace, Genie Space e escopo `genie`.
- Usa `databricks.yml` (`resources.apps.config`) para implantar com `databricks apps deploy` após `CRIAR`.
- Consulta o recurso e apresenta a URL final, sem gravar token ou `DATABRICKS_APPS_MODE` no `.env`.

No app publicado, `DATABRICKS_HOST`, porta, URL e credenciais do runtime são fornecidos pela plataforma. O BFF lê `x-forwarded-access-token` em cada requisição; sem esse header, o usuário permanece anônimo mesmo se houver cookie de sessão.

### Perguntas e marca padrão do deploy

O bundle aceita duas configurações públicas opcionais:

- `starter_questions`/`DATABRICKS_STARTER_QUESTIONS`: JSON com três a cinco perguntas adequadas ao Genie Space.
- `brand_config`/`BRAND_CONFIG`: JSON com `organization`, `colors` e `guidelines`, além de `logoDataUrl` opcional. As cores usam `#RRGGBB`; o logo deve ser data URL PNG, JPEG ou WebP de até 2 MB.

Esses valores definem o padrão de todos os usuários daquele deploy. No aplicativo publicado, cada pessoa também pode selecionar **Personalizar marca** e salvar uma adaptação somente no próprio navegador. Não coloque segredos, tokens nem diretrizes confidenciais nesses parâmetros.

## Depois da configuração

Peça ao agente:

```text
Inicie o aplicativo em http://localhost:7100, sem deixar processos duplicados.
Eu farei o login no navegador. Depois execute os testes e valide uma pergunta simples.
Não exponha segredos nem altere permissões sem me consultar.
```

Ou execute:

```bash
cd app
npm run dev -- --host 127.0.0.1 --port 7100
```

Abra o endereço exibido no terminal e selecione **Entrar com Databricks**. Se `7100` estiver ocupada, o app procura até 20 portas e evita também o conflito HMR. Uma `APP_BASE_URL` loopback correspondente à porta original é ajustada para manter a proteção de origem; no Apps, a porta da plataforma é preservada.

Se a porta mudar e você usar OAuth real, cadastre `http://localhost:<nova-porta>/api/auth/callback` no OAuth App ou libere a porta original. A seleção automática não altera o registro no Databricks.

## Microsoft Teams

Para solicitar por texto no Teams e receber um Adaptive Card com link para revisar/gerar no React+BFF ou Apps, use `npm run teams:setup`. Essa configuração exige BFF externo com HTTPS, CLI oficial `teams` instalado separadamente e confirmação `CRIAR`. O bot não deve ser hospedado atrás do proxy autenticado do Apps.

O pacote é gerado por `npm run teams:package`, sem segredos. Consulte [Entrega e Teams](ENTREGA-E-TEAMS.md) antes do registro real. Geração direta pelo bot, Teams Tab e anexo HTML não fazem parte desta fase.

## Validação mínima com dados reais

O assistente configura, mas não comprova sozinho que tudo está correto. Faça esta sequência:

1. Entre com Databricks pela interface.
2. Faça uma pergunta simples sobre uma tabela conhecida.
3. Confira título, SQL, números e tabela.
4. Faça uma pergunta de continuação.
5. Baixe o HTML e confirme que ele contém somente os dados esperados.
6. Teste uma segunda identidade com permissões diferentes, com apoio do administrador.
7. Teste comportamento para acesso negado, resultado vazio e timeout.

Não marque a integração como validada antes dessas evidências.

## Se algo falhar

### Databricks CLI não encontrado ou proibido no computador

Use `npm run setup:no-cli` e escolha um Apps/BFF já publicado, um OAuth local previamente configurado ou a demonstração HTML. O setup geral também oferece esse fallback automaticamente. Nenhuma instalação é obrigatória para essas alternativas.

Se você precisar especificamente criar recursos ou implantar pelo assistente conectado, peça ao agente para instalar a versão oficial atual mediante confirmação, execute o deploy em outra máquina autorizada ou use CI/CD. Depois confirme a instalação somente quando ela for realmente necessária:

```bash
databricks --version
```

### Falha de permissão ao criar OAuth App

Use uma identidade de administrador da conta ou peça que o administrador execute somente essa etapa. O client secret aparece apenas uma vez; o assistente existente foi desenhado para gravá-lo diretamente no `.env`.

### Nenhum Genie Agent ou warehouse aparece

A identidade usada pode não ter acesso. Entre com a conta correta ou solicite as permissões. Para criar um Agent, informe um warehouse pro/serverless e ao menos uma tabela UC acessível.

### Agent criado, mas a verificação falha

O assistente verifica se o ID responde em `/api/2.0/genie/spaces/{id}`, rota usada pelo MVP. Não contorne essa verificação. Entregue o erro ao agente para revisar compatibilidade e propagação antes de usar o aplicativo.

### OAuth falha logo após a criação

Aguarde a propagação de até 30 minutos. Verifique também se o redirect é exatamente:

```text
http://localhost:7100/api/auth/callback
```

Se `APP_BASE_URL` tiver sido alterado, o redirect cadastrado precisa corresponder a ele.

### Precisa refazer a configuração

Execute `npm run setup:local` novamente. O assistente mostra os valores não sensíveis existentes e pergunta se deve reutilizá-los. Ele não exibe o segredo atual.

## Segurança

- `app/.env` e `app/.env.teams` são ignorados pelo Git e recebem permissão local `0600` pelos assistentes.
- Não envie o `.env` para Copilot Chat, issues, commits ou capturas de tela.
- Não execute `databricks auth token` manualmente no chat; o assistente usa a saída somente em memória.
- No Apps, o token encaminhado pela plataforma também é somente em memória e nunca deve ser persistido ou registrado em logs.
- Não troque OAuth/OBO por service principal compartilhado apenas para simplificar o setup.
- Não apague OAuth Apps, Genie Agents ou outros recursos por meio do agente sem uma solicitação separada e explícita.
- O HTML exportado continua sendo uma cópia dos dados; compartilhe somente com pessoas autorizadas.

## Referências oficiais

- Login do Databricks CLI: https://docs.databricks.com/aws/en/dev-tools/cli/tutorial
- Referência de autenticação: https://docs.databricks.com/aws/en/dev-tools/cli/reference/auth-commands
- OAuth personalizado pelo CLI: https://docs.databricks.com/aws/en/integrations/enable-disable-oauth
- Comandos de Custom App Integration: https://docs.databricks.com/aws/en/dev-tools/cli/reference/account-custom-app-integration-commands
- Genie Agents API: https://docs.databricks.com/aws/en/genie-agents/manage-using-api
- Genie Conversation API: https://docs.databricks.com/api/genie/v1/conversation
- Requisitos do Genie Agent: https://docs.databricks.com/aws/en/genie-agents/set-up
- Free Edition e limitações: https://docs.databricks.com/aws/en/getting-started/free-edition-limitations
- Autorização de usuários em Databricks Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/auth
- Headers encaminhados pelo Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/http-headers
- Variáveis automáticas do runtime: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/system-env
- Recursos de Apps em bundles: https://docs.databricks.com/aws/en/dev-tools/bundles/resources
