# Databricks Text to Dashboard — MVP React

Aplicativo local que transforma um pedido em texto livre em uma experiência de análise com escolha visual:

1. o usuário descreve a pergunta;
2. o aplicativo recomenda três modelos de relatório;
3. o usuário escolhe o formato;
4. o BFF consulta o Genie com a identidade Databricks do usuário, ou gera dados sintéticos no modo demonstração;
5. a interface apresenta KPIs, gráficos, leitura do resultado, tabela, perguntas de continuação e um painel recolhível de fontes/rastreabilidade;
6. o usuário pode baixar um HTML autônomo com gráficos, filtros e pesquisa na tabela;
7. no fluxo Genie, pode baixar uma evidência JSON de eval sem as linhas da tabela.

Para o passo a passo sem jargões, consulte o [playbook do usuário](../docs/PLAYBOOK-USUARIO.md). Para reconstruir ou revisar a implementação, consulte a [especificação técnica completa](../docs/ESPECIFICACAO-RECONSTRUCAO.md). As modalidades de acesso, o fluxo e a configuração do Microsoft Teams estão em [Entrega e Teams](../docs/ENTREGA-E-TEAMS.md).

> **Estado atual — v0.2.0, MVP controlado:** o build foi publicado no Databricks Apps e as quatro perguntas reais foram repetidas com uma identidade, no Genie Space `Bakehouse Sales Starter Space` e nas tabelas `samples.bakehouse`. AF-01 a AF-04 foram confirmados como corrigidos nesses casos: IDs ficam fora das medidas/KPIs, rankings são ordenados, KPIs aditivos mostram a soma do recorte e o resultado trimestral de período único usa barras por produto. O HTML real baixado abriu automaticamente no Chrome e passou em pesquisa, filtro e verificação de ausência de rede. A aprovação continua limitada a um workspace, uma identidade e quatro perguntas; segunda identidade, permissões diferentes, calendário fiscal e erros reais continuam pendentes antes de uso empresarial amplo. Não trate os dados da demonstração como dados empresariais.

## Fontes, rastreabilidade e eval — validação local e conectada

No resultado Genie, **Fontes e rastreabilidade** fica recolhido por padrão. Ao abrir, apresenta o tipo de resposta, contagem de anexos/consultas, IDs de conversa/mensagem, descrição das consultas, referências extraídas de `FROM`/`JOIN` e o SQL completo sob demanda. A extração é uma ajuda de leitura, não um parser SQL completo nem a linhagem oficial do Unity Catalog; confirme sempre o SQL e os objetos no workspace. A descrição original do Genie é preservada como **metadado não validado**, pois pode divergir da pergunta, do SQL e dos dados.

Respostas concluídas são classificadas como `query`, `text-only` ou `empty`. Um pedido de esclarecimento sem anexo de consulta deixa de ser apresentado como resultado tabular e não promete uma tabela inexistente. Consulta concluída com zero linhas tem estado próprio: ausência de linhas não equivale a valor zero e não gera KPI. O painel informa explicitamente quando não há SQL ou fonte a exibir.

**Baixar eval JSON** cria uma evidência local com pergunta, narrativa, nomes de colunas, contagens, SQL, referências e IDs técnicos, além de campos de avaliação pendentes. O JSON não contém as linhas da tabela nem os valores dos KPIs, mas ainda pode conter informações sensíveis e deve ficar em armazenamento aprovado, fora do Git. Esse download não implementa histórico persistente nem telemetria automática. A classificação, a rastreabilidade e o eval foram exercitados no Apps com GA-01 a GA-08 e reconciliação independente. O deployment `deployment-final` confirmou o aviso de descrição não validada em GA-02 e o estado de zero linhas/KPIs com eval coerente em GA-05. Uma formulação intermediária de GA-05 foi rejeitada porque o Genie omitiu o filtro; isso reforça a necessidade de revisar SQL e dados.

## Importar Power BI — laboratório publicado no Databricks Apps

A opção **Importar Power BI** na tela inicial analisa um arquivo ou uma pasta com vários PBIX/PBIT/PBIP e gera uma baseline estrutural para orientar reconstrução e homologação. Ela é independente do fluxo Genie e não herda o aceite real da v0.2.0.

- **PBIX:** lê páginas, filtros e o modelo comprimido (tabelas, medidas, relacionamentos e RLS), sem manter as linhas de dados, e oferece **Baixar projeto editável** em PBIP. Passo a passo em [Recriar, alterar e homologar](../docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md).
- **PBIT:** lê PBIR e `DataModelSchema` quando presentes.
- **PBIP:** aceita ZIP ou seleção da pasta; somente definições `.Report`/`.SemanticModel` compatíveis entram no pacote em memória.
- **Lote:** até 12 relatórios/projetos, 6.000 arquivos e 300 MB por seleção. Versões são agrupadas por nome sem apagar diferenças de baseline; falhas são isoladas por item.
- **Assessment:** cada relatório recebe `PowerBIMigrationAssessment` v2, ID de baseline e fingerprint SHA-256 de relatório+modelo. Métricas incluem páginas, visuais, tabelas, colunas, joins, indicadores, big numbers, filtros, regras, RLS, partições, fontes e objetos Databricks com nome triplo.
- **Linhagem Databricks:** a aba **Modelo e linhagem** mostra tabela Power BI → `catalogo.schema.tabela`, caminho completo/incompleto e `UC não verificado`. O mapa vem das definições M/SQL; não consulta nem comprova objetos, owners ou permissões no Unity Catalog.
- **Recomendações:** regras determinísticas priorizam ações de performance, governança, ontologia e segurança com justificativa, evidências e referências oficiais. São propostas, não mudanças executadas.
- **Performance:** o assessment mede a própria análise estrutural no BFF e gera modelo/comparativo JSON para abertura do relatório e visuais. Tempos de origem/destino e DAX são opcionais, vinculados à baseline; o export bruto do Performance Analyzer ainda precisa ser transcrito para o modelo canônico.
- **Homologação:** a matriz compara estrutura, descrições, modelo, governança e evidências de valores com estados `passed`, `divergent`, `pending` e `not-applicable`.
- **Ciclos de correção:** divergências estruturais disparam até três tentativas de reconstrução a partir da baseline. Divergências numéricas recebem diagnóstico de provável filtro/join/escala/agregação e exigem reexecução do destino mais nova evidência; números nunca são sobrescritos para simular acerto.
- **Evidências:** o usuário baixa um JSON com os indicadores, preenche valores Power BI/destino no mesmo contexto e importa o arquivo. A cobertura e as tolerâncias absoluta/relativa são validadas automaticamente.
- **Planejar e simular:** a aba permite migrar sem acessar as fontes usando quatro modos declarados (`metadata_only`, `embedded_data`, `live_readonly`, `live_full`), quatro estratégias (as-is, seletiva, aprimoramento, redesenho) e cinco destinos (React Apps, React+BFF, HTML, AI/BI e cópia PBIP/TMDL).
- **Fluxo guiado e rascunho:** acesso, estratégia, escopo, aprimoramentos quando aplicável, layout, simulação e revisão aparecem em sequência, com navegação somente por etapas visitadas e confirmação obrigatória antes de gerar. **Baixar rascunho** exporta escolhas, seleção e DAX em JSON; **Retomar rascunho** valida tipo, versão, baseline, fingerprint, referências e aprimoramentos antes de restaurar. O arquivo não contém relatório ou dados de origem, não é enviado automaticamente e deve ser guardado em local autorizado. Não há persistência de relatório nem histórico multiusuário.
- **Seleção e aprimoramento:** páginas, visuais e medidas recebem fechamento de DAX, colunas, tabelas, filtros, joins e RLS. Novas medidas/colunas são planejadas sem alterar a baseline; colisões e referências não resolvidas são informadas.
- **Gêmeo sintético:** seed, casos-limite, integridade referencial e amostra local de até 200 linhas/tabela. O subconjunto DAX `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `DISTINCTCOUNT` e `COUNTROWS` sem filtros é avaliado somente sobre essa massa; demais expressões ficam sem valor inventado.
- **Modelos e downloads:** os seis layouts existentes produzem prévia React e HTML interativo com `DashboardSpec` `source: 'synthetic'`. Também são baixados plano JSON, amostra JSON e script Python `dbldatagen`, com volume de carga separado e `WRITE_TO_UC = False`.
- **Destinos:** sete rotas comparadas — manter Power BI sobre Databricks SQL, AI/BI, AI/BI publicado/incorporado, React, HTML, Genie/ontologia e transição híbrida. A prévia estrutural, a simulação React/HTML e os JSONs estão implementados; dados reais e publicação AI/BI exigem adaptadores e aceites separados. A interface continua gerando somente plano PBIP; a escrita P0 está em uma biblioteca local separada, sem endpoint público.
- **Link Power BI:** a rota valida o endereço, mas retorna `501 POWERBI_ONLINE_NOT_CONFIGURED` até OAuth Microsoft e consentimento serem implementados. Não há simulação de acesso.

O arquivo é processado em memória, sem persistência, com sessão e mesma origem. Limites individuais: 100 MB, 6.000 entradas, 12 MB por definição e 48 MB no total selecionado; rate limit de 24 importações por IP a cada 5 minutos. Do `DataModel` sai só o catálogo com a definição do modelo; os dados das tabelas não são mantidos. O parser TMDL é usado somente para leitura; serializers não fazem parte do projeto.

**Validação do fluxo guiado, em 23/12/2026:** 212 testes, lint, build e `npm audit` aprovados, sem vulnerabilidades conhecidas. O harness `test:powerbi:guided:chrome` percorreu a fixture PBIT sintética em sete etapas, com avanço/retorno, bloqueio de etapas não visitadas, indicador adicional, revisão obrigatória, download/retomada de rascunho, rejeição de baseline incompatível e geração de plano + prévia. Desktop e 375 px ficaram sem overflow, com alvos de pelo menos 44 px e zero erros de console/HTTP; as duas capturas foram revisadas. O P0 Power BI as Code também passou em macOS sem MCP/Desktop. Esses resultados não incluem teste de usabilidade com pessoas, Power BI Desktop, execução DAX, números reais ou RLS. Detalhes anteriores estão em `docs/POWERBI-AS-CODE-EVIDENCIAS.md` e nas seções 14 a 18 de `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`.

**Verificação no Databricks Apps em 17/12/2026:** o incremento foi publicado no app existente, com configuração e recursos preservados. O PBIT público gerou baseline `5b1633268bcb97b8`, o inventário estrutural esperado e estado inicial **Aguardando evidências**. Uma evidência sintética produziu **Escopo homologado**, validando o motor publicado, não números reais. O lote PBIT + PBIP gerou duas baselines e zero falhas. Detalhes e limites na seção 13 do aceite.

**Esta aba não é um conversor completo:** a baseline tem `containsData=false` e não conecta datasets ou migra RLS/OLS. O estúdio pode gerar separadamente uma prévia sintética e avaliar apenas DAX simples nessa massa, sem homologar números reais. A reconciliação numérica de produção usa evidências fornecidas; a leitura do Power BI online pela aba ainda não existe. Do PBIX sai a definição do modelo, e o projeto editável pode ser baixado. A conversão de DAX para SQL e metric views, a comparação dos números e a versão em HTML ficam no [kit-databricks](../kit-databricks/LEIA-ME.md) e nos comandos de terminal; foram provadas só com dados fictícios. Publicação AI/BI e criação de filtros, temas e interações novos são etapas futuras. Consulte [Power BI → Databricks](../docs/POWERBI-PARA-DATABRICKS.md) e as [evidências Power BI as Code](../docs/POWERBI-AS-CODE-EVIDENCIAS.md).

### Executar a regressão Power BI as Code

```bash
cd app
npm run test:powerbi:as-code
```

O harness usa somente a fixture sintética, cria cópias em `artifacts/powerbi-as-code/` e comprova preflight dos ponteiros PBIP/PBIR/PBISM, adição/atualização de medida, novo cartão com referência semântica, diff, origem preservada, idempotência e rollback. Não abre o Power BI Desktop nem executa DAX, números ou RLS. O caminho principal não depende de MCP.

Os exemplos de uso dos comandos `powerbi:*` estão em [Recriar, alterar e homologar](../docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md) e em [Do Power BI ao Databricks](../docs/POWERBI-LINHAGEM-SQL-E-GENIE.md).

## Selo das respostas da Genie

Com `GENIE_CERTIFICATION_FILE` apontando para o `genie-selo.json` da comparação com o Power BI, cada consulta da Genie recebe um selo: **Homologado com o Power BI**, **Medidas homologadas, recorte novo** ou **Fora do que foi homologado**. O selo vem do SQL, não do texto da resposta. Sem a variável, nenhum selo aparece; com arquivo inválido, o servidor não inicia. Regras em [Do Power BI ao Databricks](../docs/POWERBI-LINHAGEM-SQL-E-GENIE.md).

## Perguntas iniciais configuráveis

A tela inicial apresenta atalhos para quem ainda não sabe o que perguntar. O clique somente preenche o campo; nenhuma consulta é executada antes de o usuário revisar o texto e escolher o modelo. Sem configuração específica, são usadas quatro sugestões genéricas.

Para adaptar as sugestões ao Genie Space, defina `DATABRICKS_STARTER_QUESTIONS` com um JSON contendo de três a cinco perguntas. No bundle do Apps, use a variável `starter_questions`; o padrão `[]` mantém as sugestões genéricas. Valores inválidos, duplicados ou fora dos limites são descartados pelo BFF, e a sessão recebe somente a lista pública de perguntas.

## Personalização da marca

Selecione **Personalizar marca** no cabeçalho para enviar um logo PNG, JPEG ou WebP de até 2 MB, informar o nome da empresa, definir quatro cores da interface, escolher seis cores dos gráficos e registrar diretrizes da marca. O logo é validado e incorporado como data URL; SVG e URLs externas não são aceitos.

A personalização manual fica em `localStorage` e vale somente para o navegador utilizado. O botão **Restaurar padrão** recupera a marca configurada no deploy. As regras são exibidas como texto junto ao resultado; não alteram dados, SQL ou permissões.

O React e o HTML interativo usam a mesma marca. O download incorpora logo, cores e diretrizes, mantém a CSP com `img-src data:` e não busca recursos externos. Revise o contraste das cores escolhidas antes de compartilhar.

Para definir uma marca padrão para todos os usuários de um deploy, configure `BRAND_CONFIG` com JSON público contendo `organization`, `colors` e `guidelines`, além de `logoDataUrl` opcional. No bundle, use a variável `brand_config`. Não inclua segredos ou informações confidenciais nessa configuração. Uma personalização manual salva no navegador tem precedência sobre o padrão.

## Modelos visuais

- **Visão executiva:** linha, barras e rosca.
- **Performance comercial:** funil, barras horizontais e dispersão.
- **Operação em tempo real:** área, gauge e heatmap.
- **Explorador analítico:** heatmap de coortes, boxplot e treemap.
- **Relatório financeiro:** waterfall, linha comparativa e rosca.
- **Qualidade & governança:** radar, barras e combinação barras + linha.

A recomendação inicial normaliza acentos e caixa, combina palavras-chave com intenções explícitas e retorna três opções sem alterar os seis IDs. A primeira opção é identificada na interface como sugestão por **regras locais**, não como interpretação dos dados. O usuário pode escolher qualquer outra opção; testes de API e Chrome confirmam que uma pergunta financeira pode ser gerada deliberadamente no modelo Comercial. O fallback permanece Executivo quando não há intenção reconhecida.

## Versões do mesmo relatório

Depois da geração, a seção **Versões do relatório** permite alternar entre os seis modelos sem repetir a recomendação nem `POST /api/dashboards/generate`. `shared/dashboard-variants.ts` deriva uma apresentação nova do `DashboardSpec` canônico no navegador, sem chamadas de dados e sem mutar o resultado original.

Tabela, KPIs, narrativa, SQL, `generatedAt`, `conversationId`, origem, contagem e perguntas permanecem inalterados. Somente gráficos compatíveis com os campos mudam:

- dispersão exige duas medidas numéricas e pelo menos seis linhas;
- gauge exige uma linha, significado percentual e valores de 0 a 100;
- radar exige significado percentual e escala compatível;
- heatmap exige duas colunas categóricas seguidas de uma medida;
- boxplot e waterfall conservam sua estrutura especializada;
- demais casos usam linha, área, barras, rosca ou treemap conforme categoria, tempo e composição.

Essas regras são determinísticas e não inferem métricas novas. Uma receita com valor entre 0 e 100, por exemplo, não vira gauge ou radar sem significado percentual. O HTML baixado corresponde à versão exibida e inclui o ID do modelo no nome, como `resultado-e-variacao-orcamentaria-financeiro.html`.

Além do aceite sintético, `test:variants:real:chrome` pode aplicar a interface local a um snapshot real exportado do Genie. O harness intercepta somente a geração inicial e deixa explícito que não criou OAuth local nem executou outra consulta. Em 20/12/2026, após uma indisponibilidade inicial 503, o app existente foi iniciado com autorização, o login gerenciado foi concluído e uma nova pergunta Bakehouse respondeu HTTP 200. O roteiro foi repetido com o HTML real das 15:05: preservou os cinco produtos e o KPI 55.713 nas seis versões e aprovou o treemap analítico offline sem rede.

O incremento foi então publicado no deployment `01f1fca3fd961d048448c173fab4636f`. Na consulta real das 15:38, as seis versões preservaram cinco produtos, KPI 55.713, data e conversa, com somente uma chamada de geração. A exportação analítica publicada passou offline, sem rede e com narrativa em negrito. Detalhes na seção 24 de `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`.

## Apresentações dos números e indicadores

Depois de gerar um dashboard por pergunta em texto, a seção **Criar apresentação com estes números** transforma o resultado já retornado em uma narrativa navegável. Os seis modelos visuais continuam disponíveis; esta camada altera a organização da explicação, não os dados nem o gráfico canônico.

- **Números & indicadores:** fatos, valores e evidências em sequência direta.
- **Storytelling técnico:** pergunta, método, evidências, SQL e limites.
- **Mista:** leitura de negócio com rastreabilidade técnica.
- **Diretoria/executiva:** resultado, desvios e decisões para liderança.
- **Defesa de indicador:** seleção de um indicador e tom **Exaltar avanço** ou **Sinalizar risco**.

`shared/dashboard-presentation.ts` deriva até sete lâminas do mesmo `DashboardSpec`, sem mutá-lo, sem repetir Genie/`POST /api/dashboards/generate` e sem LLM adicional. O selo da Genie, o aviso de resultado cortado e o de dados sintéticos aparecem em cada lâmina, na tela e no PDF. Outliers usam **1,5 × IQR**, exigem quatro valores numéricos e ignoram boxplot, waterfall e gauge. Eles são pontos para investigação, não prova de erro, causa ou impacto. Realizado × meta só é comparado quando campos explícitos sustentam a operação; a diferença aritmética não presume favorabilidade.

O painel de outliers oferece um exemplo e permite abrir a defesa do indicador correspondente. A prévia tem navegação paginada e o download gera HTML autocontido com teclado, impressão e CSP sem rede. Use **Imprimir / salvar PDF** no arquivo baixado para produzir o PDF pelo navegador. **Não há geração de PPTX neste incremento.**

O aceite local percorreu os cinco modos, os dois tons de defesa, outlier, download e navegação offline. O deployment `01f1fcd050ae1e6ebf4df5a6866fbb33` publicou a capacidade no Databricks Apps; a consulta real das 20:55 respondeu HTTP 200 com cinco produtos e KPI 55.713, e todas as narrativas usaram somente essa geração. O estúdio identificou um outlier IQR em Golden Gate Ginger e manteve a defesa de risco condicional. O HTML executivo real teve cinco lâminas, zero requisições externas e nenhuma chamada ao runtime de dashboard, sem overflow em 1440/375 px. Detalhes nas seções 25 e 26 do aceite.

## Normalização de KPIs e gráficos na v0.2.0

A apresentação de resultados Genie segue regras determinísticas e testadas:

- colunas de ID e de ranking são preservadas na tabela, mas não entram em `yFields` ou KPIs;
- pedidos com “maior”, “maiores”, “top” ou “ranking” são ordenados pela primeira medida válida;
- medidas aditivas recebem KPI de **soma das linhas retornadas**, com a quantidade de linhas; margens, taxas, médias e outras medidas não aditivas mostram **primeira linha** e um aviso de valor não agregado;
- múltiplas dimensões textuais formam um rótulo composto, como `first_name · last_name`;
- ano e trimestre formam um período como `Q2/2024`; com vários períodos, `seriesField` separa produtos/regiões; com um único período, o gráfico usa barras por categoria;
- `chart.note` explica decisões como o fallback para período único no React e no HTML;
- campos temporais com `fiscal` no nome preservam os rótulos recebidos e acrescentam uma nota de que calendário e limites de ano exigem validação do responsável pelos dados; nenhum ano ou trimestre fiscal é inferido.

Essas regras melhoram legibilidade, não substituem revisão do SQL, do calendário fiscal nem da semântica das medidas. As correções foram validadas localmente com mocks e dados sintéticos e confirmadas novamente no Apps com as quatro perguntas Bakehouse e uma identidade. AF-06 continua aberto: a nota local não homologa calendário fiscal nem time intelligence.

## Exportar HTML interativo

Depois de gerar qualquer dashboard, selecione **Baixar HTML interativo**. O download produz um arquivo `.html` autocontido com:

- os dados agregados disponíveis no `DashboardSpec`;
- o runtime ECharts controlado e sua licença Apache 2.0;
- KPIs, gráficos, narrativa, tabela, SQL e perguntas sugeridas;
- um filtro de categoria por gráfico e pesquisa em todas as colunas da tabela;
- layout responsivo para desktop e celular.

O arquivo abre diretamente no navegador e não depende do aplicativo, de CDN ou de chamadas ao Databricks. Uma CSP incorporada bloqueia rede, objetos, formulários e recursos externos. Os dados são serializados com escape contra fechamento de tags e o conteúdo textual é inserido no DOM com `textContent`.

**O HTML é um snapshot copiável:** filtros não executam novas consultas, números não são atualizados e permissões não podem ser revogadas depois do download. Compartilhe o arquivo somente com destinatários autorizados. Para dados vivos e governança contínua, use a experiência React autenticada.

O runtime offline é gerado automaticamente antes de `npm run dev` e `npm run build`. O endpoint que o fornece exige uma sessão autenticada; tokens Databricks não fazem parte do HTML.

## Arquitetura

```text
Navegador — React + ECharts
    |
    | cookie de sessão HttpOnly; sem tokens Databricks
    v
BFF local — Node.js + Express
    |- OAuth 2.0 + PKCE, state, nonce e refresh token no servidor
    |- sessão, proteção de origem, rate limit e validação de entradas
    |- allowlist de modelos e de componentes visuais
    |- normalização e limite de linhas do resultado
    |
    v
Databricks Genie API — access token do usuário (OAuth/OBO)
    |
    v
Genie Space + SQL warehouse + permissões Unity Catalog
```

O navegador nunca recebe access token, refresh token ou client secret. Links externos assinados retornados pela API não são repassados ao front-end. O front-end não executa JavaScript nem opções arbitrárias de gráfico vindas do Genie: o BFF produz um `DashboardSpec` validado e o React escolhe somente componentes permitidos.

No **Databricks Apps**, a plataforma substitui o fluxo OAuth local: autentica o usuário e envia `x-forwarded-access-token` ao BFF em cada requisição. `server/apps-auth.ts` usa esse token somente em memória e somente quando o modo Apps está ativo. A sessão guarda no máximo o contexto das conversas, nunca o token encaminhado. O manifesto solicita apenas o escopo de usuário `genie`.

## Executar a demonstração

Requisito: Node.js 22.12 ou superior.

```bash
cd app
npm install
cp .env.example .env
npm run dev
```

Abra `http://localhost:7100` e selecione **Explorar demonstração**. Nenhuma consulta externa é feita nesse modo. Em desenvolvimento, a demonstração fica disponível por padrão; defina `DEMO_MODE=false` para desativá-la.

O comando de desenvolvimento aceita os argumentos do Vite:

```bash
npm run dev -- --host 127.0.0.1 --port 7101
```

Se a porta solicitada estiver ocupada, o servidor procura até 20 portas e também evita conflito com a porta HMR (`porta + 10000`). A URL real aparece no terminal. Para uma `APP_BASE_URL` loopback correspondente à porta original, a origem é ajustada automaticamente para preservar o `sameOriginGuard`. No Databricks Apps, a porta da plataforma nunca é trocada.

**Login OAuth:** uma porta nova exige também o redirect `http://localhost:<nova-porta>/api/auth/callback` no OAuth App; a seleção automática não altera o cadastro no Databricks.

## Escolha assistida da modalidade

Use o assistente guiado quando quiser comparar as possibilidades:

```bash
cd app
npm run setup
```

Depois do login no workspace, ele faz consultas somente de leitura a `databricks apps list`, Genie Spaces/Agents e SQL warehouses. Se o Apps responder, recomenda **Databricks Apps + React**. Sem Apps confirmado, mas com recursos de dados encontrados, recomenda **React + BFF local/externo**; sem esses recursos, recomenda **HTML/demonstração**. A detecção não bloqueia a escolha: o menu sempre apresenta as três modalidades. Se o Databricks CLI não existir, o assistente oferece automaticamente o caminho **Sem CLI**, sem instalar nada.

“Recurso listado” não significa “permissão de criação”. Falha de leitura aparece como **não confirmado**, não como prova de indisponibilidade. OAuth/account admin só é verificado no modo local quando necessário.

Comandos diretos, sem o menu:

- `npm run setup:apps`: Databricks Apps/Free Edition.
- `npm run setup:local`: React+BFF com OAuth personalizado.
- `npm run setup:html`: somente demonstração/exportação HTML, sem CLI, login ou deploy.
- `npm run setup:no-cli`: reutiliza uma URL HTTPS de Apps/BFF publicado ou um OAuth local já configurado; sem essas opções, prepara HTML.

### Sem CLI: melhor rota como padrão e alternativas

O caminho Sem CLI não chama Azure CLI, Databricks CLI ou Teams CLI e não cria recursos. Ele recomenda, nesta ordem:

1. **Apps ou React+BFF já publicado:** usa `PUBLISHED_APP_URL`, `DATABRICKS_APP_URL`, `TEAMS_DASHBOARD_URL` ou uma `APP_BASE_URL` HTTPS; também permite informar a URL. O usuário só abre o endereço e faz login no navegador.
2. **React+BFF com OAuth pronto:** reutiliza `DATABRICKS_HOST`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET` e `DATABRICKS_GENIE_SPACE_ID` já presentes em `app/.env`. Se faltar algum item, o assistente informa o que o administrador deve provisionar, sem pedir segredo no terminal.
3. **HTML/demonstração:** rota local com dados sintéticos, sem login ou deploy.

A recomendação detecta somente configuração local; não comprova conexão, permissão ou saúde da URL publicada. Todas as alternativas continuam selecionáveis. A URL escolhida é preservada como `PUBLISHED_APP_URL` em `app/.env`, sem tokens.

### Execução automática, com fallback e abertura do navegador

```bash
npm run setup:auto
```

Esse comando executa o fluxo **detectar → escolher → verificar → abrir**, sem perguntas e sem chamar CLIs:

1. Monta os candidatos na ordem publicado → OAuth local pronto → HTML.
2. Se houver URL publicada, faz uma leitura HTTP com timeout de 8 segundos. Respostas 200–399 abrem o navegador; 401/403 também abrem para login/revisão de acesso, sem fallback para contornar permissão. Falha de rede ou outro status leva à próxima rota, com aviso explícito.
3. Para React+BFF ou demonstração, verifica `GET /api/health` na porta configurada antes de iniciar outro processo. Se já houver instância saudável, reutiliza essa URL e evita duplicação.
4. Se precisar iniciar, instala as dependências fixadas somente quando `tsx` estiver ausente, aguarda o health check por até 30 segundos e abre o navegador. O servidor fica vinculado ao assistente e é encerrado com `Ctrl+C`.
5. Se o React+BFF falhar tecnicamente, informa a mudança e tenta a demonstração. Números reais nunca são substituídos silenciosamente por fictícios.

Para forçar a demonstração automática sem consultar uma URL publicada, use `npm run setup:auto -- --demo`. A automação não cria recursos, não coleta segredos e não comprova que OAuth, Genie ou permissões estejam corretos; o aceite com uma pergunta simples continua obrigatório.

O HTML com dados reais é gerado depois de uma consulta por Apps ou React+BFF. Sozinho, o modo HTML usa dados sintéticos e produz snapshots offline, sem autenticação ou atualização.

## Microsoft Teams — Genie oficial ou bot customizado

Para perguntas e respostas governadas sem escolha de layout, avalie primeiro o **Databricks Genie app oficial no Microsoft Teams**, instalado pelo marketplace Microsoft. Ele usa OBO, aplica permissões do usuário, responde com fontes/follow-ups e apresenta visualizações como imagem. Não entrega nossa biblioteca de modelos, React customizado ou HTML interativo. A instalação e o aceite no tenant ainda não foram executados por este projeto.

Quando o requisito incluir nossos layouts e formatos, a primeira fase do bot customizado permite escrever a pergunta no Teams e receber um Adaptive Card com o botão **Revisar e gerar dashboard**. O link abre o React+BFF externo ou o Databricks Apps configurado, conserva a pergunta durante o login e retoma o fluxo normal de escolha visual. Depois da geração, o usuário pode baixar o HTML interativo.

O bot não gera dados reais silenciosamente, não recebe o token encaminhado pelo Apps e não executa HTML/React dentro da mensagem. O endpoint `/api/messages` fica no BFF externo e usa o Teams SDK oficial para autenticar as atividades. Teams Tab, geração direta pelo bot, anexo HTML e iframe validado no Teams ficam para fases posteriores.

```bash
npm run teams:setup    # requer CLI teams separado, HTTPS público e confirmação CRIAR
npm run teams:package  # gera teams/dist/text-to-dashboard.zip sem segredos
```

O CLI da Microsoft não é instalado como dependência deste projeto: as versões avaliadas introduziram alertas no `npm audit`. O agente deve verificar a versão oficial vigente antes de instalá-lo separadamente. O registro real no tenant e a mensagem real ainda não foram validados.

Consulte [Entrega e Teams](../docs/ENTREGA-E-TEAMS.md) para arquitetura, permissões, limites e aceite.

## Databricks Apps e Free Edition

Este é o caminho recomendado para simular no Free Edition sem account console:

```bash
cd app
npm run setup:apps
```

O assistente abre o navegador para login no workspace, permite escolher ou criar o Genie Agent e apresenta o resumo do app. O deploy só começa depois da confirmação `CRIAR`. O arquivo `databricks.yml`, em `resources.apps.config`, configura o comando de inicialização, as variáveis, o Genie Space e a autorização de usuário com escopo `genie`.

Esse caminho não pede account ID, não chama APIs de conta e não cria OAuth App ou client secret próprio. Ao final, o assistente mostra a URL do Databricks App; o usuário abre a URL e autoriza `genie`. A v0.2.0 foi implantada e as quatro perguntas reais foram repetidas com uma identidade; AF-01 a AF-04 foram aprovados nesses casos e o HTML real passou no Chrome offline. As dependências exigidas no build e no start estão em `dependencies`, conforme a documentação do Apps, para também funcionar quando o ambiente omitir `devDependencies`.

Siga o [roteiro de simulação no Free Edition](../docs/SIMULACAO-FREE-EDITION.md).

## Configuração local assistida com agente

Para que VS Code, Copilot ou um agente de CLI preparem o modo local com OAuth personalizado, utilize:

```bash
npm run setup:local
```

O assistente abre o navegador para os logins OAuth, lista Genie Agents e warehouses, permite criar os recursos após confirmação `CRIAR` e grava o client secret diretamente em `.env`, sem exibi-lo no terminal. O arquivo recebe permissão local `0600` e continua fora do Git.

Siga a [configuração assistida](../docs/CONFIGURACAO-ASSISTIDA.md). As instruções para agentes estão em `../AGENTS.md` e `../.github/copilot-instructions.md`. Criar OAuth App exige administrador da conta; criar Genie Agent exige acesso ao warehouse e às tabelas. O assistente foi testado localmente, mas a criação e a conexão reais ainda precisam ser validadas no workspace.

## Conectar manualmente um workspace Databricks

### 1. Preparar o Genie

Crie ou escolha um Genie Space com as tabelas e instruções adequadas às perguntas esperadas. O administrador deve configurar o SQL warehouse pro/serverless do Space/Agent. O usuário que fará login precisa ter:

- acesso ao workspace e permissão para consultar o Genie Space/Agent;
- acesso ao warehouse configurado pelo administrador, conforme exigido pelo workspace;
- permissões de leitura necessárias nos objetos do Unity Catalog, como `USE CATALOG`, `USE SCHEMA` e `SELECT`, conforme o caso.

O BFF usa o token do usuário autenticado nas chamadas ao Genie. Assim, a arquitetura foi desenhada para preservar as permissões da identidade, em vez de centralizar os dados em um service principal. Isso ainda precisa ser verificado no workspace real, inclusive com duas identidades e permissões diferentes.

### 2. Cadastrar o OAuth App

Cadastre um aplicativo OAuth confidencial para o workspace, com client ID e client secret, seguindo a documentação Databricks vigente. Pela interface, utilize **Account console → Settings → App connections**. O client secret é exibido apenas uma vez, e a habilitação de um aplicativo personalizado pode levar até 30 minutos. Configure exatamente este redirect URI para execução local:

```text
http://localhost:7100/api/auth/callback
```

Se `APP_BASE_URL` mudar, atualize também o redirect URI no cadastro do aplicativo. O fluxo implementado usa Authorization Code + PKCE, `state`, `nonce` e os escopos padrão `genie offline_access openid email profile`.

### 3. Configurar o ambiente

Edite o arquivo `.env`, que é ignorado pelo Git:

```dotenv
APP_BASE_URL=http://localhost:7100
PORT=7100
SESSION_SECRET=gere-um-segredo-aleatorio-longo
DEMO_MODE=true

DATABRICKS_HOST=https://seu-workspace.cloud.databricks.com
DATABRICKS_CLIENT_ID=seu-client-id
DATABRICKS_CLIENT_SECRET=seu-client-secret
DATABRICKS_GENIE_SPACE_ID=seu-genie-space-id
DATABRICKS_OAUTH_SCOPES="genie offline_access openid email profile"
```

`DATABRICKS_HOST` deve usar HTTPS e não incluir caminho adicional. O botão **Entrar com Databricks** só é habilitado quando host, client ID, client secret e Genie Space ID estão presentes. Não envie o arquivo `.env` nem credenciais para o GitHub.

Reinicie o servidor depois de alterar o ambiente e teste primeiro uma pergunta simples, com um usuário de acesso controlado.

## Build e execução em produção

```bash
npm run build
APP_BASE_URL=https://seu-dominio \
SESSION_SECRET='um-segredo-forte' \
DEMO_MODE=false \
npm start
```

Em produção:

- a demonstração é desativada automaticamente;
- `SESSION_SECRET` fixo é obrigatório fora do Databricks Apps e também no Apps com Redis; somente o piloto Apps de memória e instância única pode usar o segredo efêmero;
- memória em produção exige `ALLOW_SINGLE_INSTANCE_MEMORY_SESSION=true` e `BFF_REPLICAS=1`, com aceite explícito da perda ao reiniciar; `REQUIRE_SHARED_SESSION_STORE=true` ou mais réplicas bloqueiam a inicialização sem store compartilhado;
- o candidato Redis é ativado por `SESSION_STORE_PROVIDER=redis` e `SESSION_STORE_URL`, ou pela presença da URL. Fora de loopback, somente `rediss://` com TLS é aceito. `SESSION_STORE_PREFIX` tem padrão `dtd:sess:` e o TTL acompanha o cookie de oito horas;
- o BFF conecta ao Redis antes de escutar, recusa indisponibilidade sem fallback para memória e responde health 503 `SESSION_STORE_UNAVAILABLE` se o store deixar de estar pronto. A URL e suas credenciais não entram em logs;
- o cookie de sessão usa `Secure`, portanto a aplicação deve ser servida por HTTPS;
- configure `TRUST_PROXY=true` somente atrás de um proxy confiável;
- o Express serve o conteúdo de `dist/` e as rotas da API no mesmo processo.

Este build contém um servidor de aplicação; não é um site estático e não deve ser publicado como apenas `dist/`.

## Executar em contêiner Docker

O `Dockerfile` tem dois destinos. Execute os comandos dentro de `app/`.

**Demonstração ou OAuth local**, sem HTTPS:

```bash
docker build --target local -t text-to-dashboard:local .
docker run --rm -p 127.0.0.1:7100:7100 text-to-dashboard:local
```

Abra `http://localhost:7100` e selecione **Explorar demonstração**. Para usar o seu OAuth local, acrescente `-v "$PWD/.env:/app/.env:ro"` antes do nome da imagem. Prefira esse volume a `--env-file`, que mantém as aspas dos valores e quebra `DATABRICKS_OAUTH_SCOPES`. O console do navegador mostra um aviso de WebSocket porque a recarga automática do Vite não é publicada; o app não depende dela.

**Produção**, destino padrão:

```bash
docker build -t text-to-dashboard .
docker run -d -p 127.0.0.1:7100:7100 \
  -e APP_BASE_URL=https://seu-dominio \
  -e SESSION_SECRET \
  -e ALLOW_SINGLE_INSTANCE_MEMORY_SESSION=true \
  -e TRUST_PROXY=true \
  text-to-dashboard
```

Acrescente as variáveis `DATABRICKS_*` do ambiente. Este exemplo usa sessões em memória e uma única instância; valem as regras da seção anterior. O login exige um proxy HTTPS na frente, porque o cookie de sessão usa `Secure`; por isso, em `http://localhost`, use o destino `local`.

- As duas imagens rodam sem root e têm verificação de saúde em `/api/health`.
- `.dockerignore` impede que `.env`, credenciais e relatórios Power BI entrem na imagem. Informe segredos somente ao executar.
- Se mudar a porta do computador, por exemplo `-p 127.0.0.1:7200:7100`, informe também `-e APP_BASE_URL=http://localhost:7200`.

Validado em 23/12/2026 em Linux x86_64. A execução no Docker Desktop do macOS e um deploy da imagem continuam `not-run`.

## Scripts e verificações

```bash
npm test                         # 314 testes (1 só roda no Windows) + validação da memória de erros
npm run lint                     # análise estática
npm run build                    # TypeScript + bundle de produção + memória de erros
npm run test:offline:chrome      # HTML sintético: narrativa, gráficos, filtro, pesquisa, mobile e rede
npm run test:offline:real:chrome # cópia do HTML real v0.2.0: mesmo aceite e origem preservada
npm run test:variants:chrome     # seis versões, rede, download, offline e 1440/375 px
npm run test:variants:real:chrome # mesmo aceite com snapshot real e servidor local ativo
npm run test:presentations:chrome # cinco narrativas, outliers, defesa, download e offline
npm run test:genie-trace:chrome # esclarecimento, fontes, SQL, eval, offline e mobile com Genie mockado
npm run test:powerbi:guided:chrome # fluxo Power BI guiado, rascunho, gates e 1440/375 px
npm run test:powerbi:as-code   # P0 e P2 PBIP sintéticos; ENV-03 por padrão, ENV-01/ENV-09 por variável explícita
npm run powerbi:extrair          # PBIX → projeto PBIP editável
npm run powerbi:alterar          # aplica um changeset em outra cópia
npm run powerbi:modelos          # Windows: modelos abertos no Desktop
npm run powerbi:homologar        # compara original e réplica
npm run powerbi:mapa             # tabelas, relacionamentos e o que vem do Unity Catalog
npm run powerbi:databricks       # gera SQL, metric views, verificações e plano
npm run powerbi:consultar        # Windows: lê no Desktop os números de referência
npm run powerbi:comparar         # compara SQL, metric view e Genie com o Power BI
npm run powerbi:exemplo          # recria o projeto fictício Loja Fictícia
npm run reconcile:table -- --evidence <entrada.json> --output <resultado.json> # reconcilia exports independentes
npm run history:search -- "sintoma ou erro" # consulta aprendizados anteriores
npm run history:validate    # IDs, estados, duplo diamante e linha do tempo
npm audit                   # vulnerabilidades conhecidas das dependências
```

A reconciliação tabular recebe um envelope `IndependentTableEvidence` com exports de origem e destino obtidos separadamente. Ela exige adaptadores e execuções diferentes, mesmo hash de contexto, schema compatível e opcionalmente chaves únicas, ordem e tolerâncias numéricas. O relatório contém posições e diferenças, sem copiar valores das linhas. Use `scripts/fixtures/independent-table.example.json` como modelo sintético. O comando não executa SQL, não adquire dados e não transforma P1-GEN-15/17 ou P1-PBI-05/06 em aprovados sem as execuções reais autorizadas.

Os hooks `prebuild` e `pretest` usam `scripts/validate-history-if-present.mjs`: no repositório completo, a validação do histórico continua obrigatória; no pacote autônomo do Databricks Apps, que contém somente `app/`, a ausência do diretório externo é informada sem interromper o build. O comando `npm run history:validate` continua estrito. Duas regressões cobrem os dois layouts, conforme DEPLOY-005.

O harness Power BI as Code usa somente a fixture sintética e grava o cenário em `evidence.json`. O padrão é ENV-03/macOS; em Windows, siga `../docs/ROTEIRO-VALIDACAO-EXTERNA.md` e defina `POWERBI_AS_CODE_SCENARIO=ENV-01`. Para a validação complementar em container Linux, use `ENV-09`. O rótulo identifica a execução, mas não comprova sozinho o sistema operacional nem Desktop, DAX, números ou RLS.

Os testes de Chrome requerem o navegador em `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` ou `CHROME_BIN` com outro executável. O teste padrão usa dados sintéticos e gera `artifacts/dashboard-offline-v020.html` e capturas PNG. O teste real exige o artefato local preexistente `artifacts/real-v020/dashboard-real-v020.html`, preserva essa origem e gera uma cópia `dashboard-real-ux001.html`; não baixa dados nem substitui o aceite conectado. Os testes de variantes, apresentações e rastreabilidade exigem o servidor de desenvolvimento já ativo em `APP_TEST_URL` ou `http://localhost:7100/`. O sintético de variantes usa somente a demonstração e salva `artifacts/variant-validation-*`; o de snapshot real lê `REAL_SNAPSHOT_HTML` ou o artefato Bakehouse documentado, intercepta somente a geração inicial e salva `artifacts/real-variant-validation-*`, sem estabelecer conexão real. O de apresentações usa a demonstração e salva `artifacts/presentation-validation-*`, incluindo `evidence.json`, HTML baixado e quatro capturas. O de rastreabilidade intercepta somente três gerações com fixtures Genie locais — texto, consulta vazia e consulta com dados —, valida estados vazios, descrição original não validada, fontes/SQL, downloads de eval sem linhas, HTML offline e mobile, e salva `artifacts/genie-trace-validation-*`. O teste do fluxo guiado Power BI cria um PBIT sintético, exige o mesmo servidor ativo e salva `artifacts/guided-powerbi-validation-*`, com evidência JSON e capturas de revisão; não lê relatórios reais nem executa escrita PBIP/Desktop. Os navegadores são encerrados ao terminar e a pasta `artifacts/` fica fora do Git.

## Limitações conhecidas

- O laboratório Power BI foi publicado e verificado no Apps com uma identidade e fixtures públicos, mas continua sem dados reais conectados: não há OAuth Microsoft, busca de valores nem publicação AI/BI pela interface. O estúdio gera simulações sintéticas explícitas, não homologação de produção. A conversão de DAX cobre uma lista de funções; o que fica fora sai como não convertido, com o motivo. Tudo foi provado só com dados fictícios.
- A integração OAuth/Genie e a autorização por usuário no Databricks Apps foram exercitadas em um deploy com quatro perguntas reais e uma identidade, mas a cobertura não inclui segunda identidade, permissões negadas ou todos os formatos/erros do workspace.
- A v0.2.0 foi publicada no Databricks Apps e revalidada com as quatro perguntas reais e uma identidade; outras identidades, permissões e formatos/erros permanecem fora dessa cobertura.
- O `MemoryStore` continua restrito a desenvolvimento/teste e ao piloto explícito de instância única. Há um candidato Redis com TTL, TLS fora de loopback, inicialização fail closed e testes locais de duas instâncias/revogação; nenhum Redis foi provisionado e nenhuma réplica real ou aceite com três identidades foi executado. GOV-001 permanece aberto.
- Resultados inline são limitados a 200 linhas por padrão, com teto de 1.000. O frontend mostra no máximo 12 linhas na tabela, embora os gráficos usem o conjunto normalizado recebido. Testes com 201/1.001 linhas e truncamento informado pela origem confirmam o recorte; quando há truncamento, React e HTML avisam que KPIs e gráficos não representam o total da fonte.
- Resultados disponibilizados pelo Databricks apenas por links externos assinados não são incorporados ao dashboard nesta versão.
- O tempo máximo de espera do Genie é 90 segundos por padrão, configurável até 180 segundos. Cada chamada HTTP tem timeout próprio de 20 segundos por padrão, configurável até 60 segundos por `GENIE_REQUEST_TIMEOUT_MS`; o fixture local comprova o 504, mas o atraso real controlado continua pendente.
- Não há exportação direta de PDF ou PPTX, compartilhamento persistente ou histórico em banco. As apresentações são HTML e podem ser impressas/salvas em PDF pelo navegador; foram publicadas e aceitas no Databricks Apps com uma identidade e o recorte Bakehouse. Outros workspaces, identidades e permissões exigem novo aceite controlado.
- Resultado da Genie que chega em várias partes é incorporado só até a primeira, e a tela avisa que está cortado. Nesse caso o selo não passa de “Medidas homologadas, resultado cortado”.
- O eval JSON é um download manual e não reabre conversas nem registra telemetria automaticamente. Ele exclui linhas e KPIs, mas preserva texto, schema, SQL e IDs. A matriz real aprovou sete dos oito casos e reconciliou GA-02 independentemente; GA-08 permanece bloqueado por falta de segunda identidade. Descrições originais do Genie são metadados não validados e podem divergir. As correções específicas de descrição e zero linhas foram confirmadas no deployment `deployment-final`; a tentativa GA-05 sem filtro foi rejeitada e preservada.
- O HTML exportado é um snapshot offline: não atualiza dados, não reautentica o destinatário e não permite revogação após o download. Desde a correção UX-001, a narrativa aceita somente negrito, itálico, código inline, quebras e links HTTPS sem credenciais; HTML bruto e esquemas inseguros permanecem como texto. A correção foi publicada e o HTML analítico real passou em 1440/375 px, sem rede, com cinco negritos e sem marcadores `**` visíveis.
- O bundle dos gráficos é carregado sob demanda e permanece relativamente grande devido ao ECharts; o build informa um aviso de chunk acima de 500 kB.
- Recomendações de modelos usam regras locais por intenções e palavras-chave, sempre com escolha humana. A interpretação dos dados e o SQL vêm do Genie somente na conexão real.
- As versões do relatório alteram somente a representação de campos já retornados; não acrescentam filtros, camadas semânticas ou dados novos. Formatos incompatíveis recebem fallback determinístico. O incremento está publicado e foi aceito no Databricks Apps com uma identidade e o recorte Bakehouse; outras identidades e permissões continuam fora dessa cobertura.
- A troca automática de porta ajusta a origem local, mas não atualiza o redirect cadastrado no OAuth App.
- O Teams está na fase de cartão + link autenticado. Registro no tenant, mensagem real, geração direta pelo bot, anexo HTML, Teams Tab e incorporação de Apps não foram validados/implementados conforme o guia específico.

## Estrutura principal

```text
src/                 Interface React, gráficos e runtime offline
server/              BFF, OAuth local, autorização Apps, Genie, sessões e testes
scripts/             Build do runtime HTML e assistentes de configuração/deploy/Teams
teams/               Manifesto, ícones e pacote gerado do bot (fase cartão + link)
databricks.yml       Bundle, comando, variáveis, escopo genie e Genie Space
shared/dashboard.ts  Contratos, modelos e recomendações
shared/dashboard-variants.ts Modelos visuais derivados sem nova consulta
shared/dashboard-presentation.ts Narrativas, outliers, metas e defesa de indicador
src/components/PresentationStudio.tsx Seletor, exemplos, prévia e download das lâminas
src/lib/presentation-html.ts HTML autocontido, navegação, impressão e CSP sem rede
shared/powerbi.ts    Contrato PowerBIReportSpec, assessment v2 e cobertura
shared/powerbi-validation.ts Evidências manuais V1, matriz e ciclos de homologação
shared/powerbi-evidence-v2.ts Contrato V2, escopo, contexto e independência de aquisição
server/session-policy.ts Política local fail closed para memória e store compartilhado
shared/powerbi-performance.ts Modelo e comparativo de tempos por baseline
shared/powerbi-migration.ts Acesso, estratégias, seleção e evidências do plano
shared/powerbi-synthetic.ts Gêmeo sintético, DAX simples e adaptador dbldatagen
shared/powerbi-batch.ts Planejamento e limites da importação em lote
server/powerbi*.ts   Leitura PBIX/PBIT/PBIP, projeto editável, consultas dos visuais e testes
server/dax-expression.ts Leitor das fórmulas DAX
server/databricks-*.ts Linhagem, SQL e metric views, comparação, prova por visual e espaço da Genie
server/genie-certification.ts Selo das respostas da Genie
server/sql-additive.ts Decide pela conta do SQL se um KPI pode ser somado
scripts/powerbi-pbix.mjs Comandos powerbi:*
src/components/PowerBI*.tsx Upload/pasta, inventário, assessment, homologação e prévia
src/lib/powerbi-batch.ts Execução do lote e empacotamento PBIP em memória
src/lib/powerbi-blueprint.ts Blueprint HTML offline, sem dados
public/              Recursos estáticos
.env.example         Modelo de configuração sem credenciais
```
