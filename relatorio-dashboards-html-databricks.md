# Dashboards e relatórios HTML e React com dados do Databricks a partir de texto livre

## Resumo executivo

**Sim, é possível criar dashboards e relatórios HTML ricos com dados do Databricks a partir de um pedido em texto livre.** Entretanto, a resposta muda conforme o significado de “HTML”. Se a intenção é **baixar um arquivo `.html` e compartilhá-lo**, a correspondência mais próxima encontrada é o **`databricks-solutions/databricks-agent-foundry`**: o usuário conversa com um agente, o agente consulta dados por Genie ou SQL gerenciado, produz gráficos e monta um relatório em Markdown que pode ser baixado como uma página HTML autônoma. A limitação decisiva é que esse arquivo é **estático**: os gráficos ECharts são incorporados como PNG, os diagramas Mermaid permanecem como SVG e o documento não contém scripts. A interatividade existe no chat, mas não sobrevive integralmente ao download. [Agent Foundry — payload agent](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry%2Fblob%2Fmain%2Fpayloads%2Fagent%2FREADME.md "citation"), [Agent Foundry — exportação HTML](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry%2Fblob%2Fmain%2Fpayloads%2Fagent%2Fui%2Foverrides%2Fclient%2Fsrc%2Fcomponents%2Felements%2Freport-snapshot.ts "citation")

Se “HTML” significar uma **aplicação web viva**, com filtros, gráficos e consultas subsequentes, o **`databrickslabs/kasal`** merece posição de destaque: pedidos com palavras como “dashboard”, “KPI” ou “métricas” acionam um compositor que transforma a resposta do agente em uma superfície A2UI com cartões, gráficos, tabelas, mapas e outros componentes. Respostas Genie passam pelo mesmo compositor. Contudo, o código verificado não mostra exportação dessa superfície analítica como um arquivo HTML autônomo; o menu comum exporta PDF, e os utilitários oferecem CSV para tabelas e PNG para dashboards. Portanto, **não foi encontrado um projeto pronto que entregue genericamente todo o fluxo “texto livre → dados Databricks → arquivo HTML autônomo, rico e interativo”**. A recomendação é usar o Agent Foundry como base quando o entregável for um arquivo, ou Kasal/Genie App Builder quando for uma aplicação viva, acrescentando um exportador controlado no primeiro caso. [Kasal — compositor A2UI](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabrickslabs%2Fkasal%2Fblob%2Fmain%2Fsrc%2Fbackend%2Fsrc%2Fservices%2Fa2ui%2Fcompose.py "citation"), [Kasal — downloads A2UI](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabrickslabs%2Fkasal%2Fblob%2Fmain%2Fsrc%2Ffrontend%2Fsrc%2Fshared%2Fa2ui%2Flib%2Fdownload.ts "citation")

Para o requisito adicional de **front-end React separado do Databricks, com governança contínua**, a recomendação principal é **React → backend-for-frontend (BFF) → Genie/SQL Statement Execution → Unity Catalog**, com ECharts e TanStack Table para uma experiência totalmente personalizada. Se a prioridade for reduzir o desenvolvimento, a alternativa é incorporar um dashboard AI/BI publicado no React por `@databricks/aibi-client`. Nesse desenho, o navegador nunca recebe PAT ou client secret; o BFF autentica o usuário, obtém os tokens adequados, aplica limites e registra auditoria. O HTML autônomo continua útil para snapshots offline, mas não substitui a governança online de uma aplicação React. [Embedding externo AI/BI](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fshare%2Fembedding%2Fexternal-embed "citation"), [SQL Statement Execution API](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdev-tools%2Fsql-execution-tutorial "citation")

| Necessidade dominante | Melhor ponto de partida | O que já existe | Lacuna para o requisito exato |
|---|---|---|---|
| Baixar relatório HTML após uma conversa | **Agent Foundry** | Texto livre, Genie/SQL/MCP, gráficos, relatório e download HTML | HTML baixado é estático; recurso é opt-in e o projeto está em alpha |
| Dashboard interativo dentro de um app personalizado | **Kasal** | Agentes, Genie/MCP e superfícies A2UI com KPIs, gráficos e tabelas | Não foi encontrado download HTML do dashboard A2UI |
| Front React próprio, com texto livre e visual sob medida | **React + BFF + Genie/SQL + ECharts** | Front independente, filtros vivos, gráficos e tabelas customizados, governança no backend e Unity Catalog | Exige desenvolvimento do BFF, contrato de visualização, identidade e testes |
| Dashboard AI/BI incorporado em um front React | **AI/BI external embedding** | Dashboard nativo, token restrito, filtros por usuário e SDK React | Menor liberdade visual; Genie deve ser integrado separadamente |
| Criar rapidamente um app vivo por linguagem natural | **Genie App Builder** | Prompt, preview, refinamento e deploy de app AppKit | Não produz um único arquivo HTML autônomo |
| Dashboard governado, publicado e incorporado | **Genie Code + AI/BI + embedding externo** | Criação conversacional de datasets, páginas, filtros e visualizações | Exportação AI/BI é `.lvdash.json`; embedding exige infraestrutura e autenticação |
| Chat analítico multi-domínio com gráficos avançados | **dbx-unifiedchat** | LangGraph, Genie, Lakebase e pipeline determinístico de gráficos | Não foi encontrada exportação genérica de relatório HTML |
| Referência simples de pergunta → gráfico | **genie-visualization-interface** | Genie API, recomendação de gráfico, Chart.js e Plotly | Não foi encontrada exportação de HTML autônomo |
| Referência de HTML rico para um domínio fechado | **network-doctor** | Texto livre → diagnóstico → HTML e JSON | Exclusivo para diagnóstico de redes Azure, não BI genérico |

## 1. Escopo e método da análise

Foram inventariados **205 repositórios públicos**: 52 da organização `databrickslabs` e 153 da organização `databricks-solutions`. Do total, 194 estavam ativos e 11 arquivados na atualização de 17 de dezembro de 2026. A coleta original de 15 de dezembro obteve e leu por triagem os **204 READMEs** então existentes, com sinais procurados para HTML, dashboards, relatórios, Genie, linguagem natural, visualização, geração de aplicações e JavaScript. A atualização conferiu os metadados dos 205 projetos, leu o README do novo `unity-gateway-budgets` e aprofundou os candidatos de migração Power BI; não representa uma nova leitura linha a linha de todos os READMEs. Essa etapa foi complementada por buscas de código em toda as duas organizações e pela inspeção aprofundada de arquivos dos candidatos mais próximos. O apêndice registra todos os repositórios, inclusive aqueles sem correspondência direta, para que o escopo não se confunda com uma seleção apenas dos projetos mais conhecidos.

A análise foi **documental e de código-fonte**, não uma auditoria linha a linha de cada um dos 205 projetos. Também não foram executados deploys, testes de carga ou validação em um workspace Databricks desses projetos de terceiros. As buscas organizacionais reduzem o risco de perder uma funcionalidade não destacada no README, mas ainda podem não alcançar arquivos não indexados, branches alternativos ou mudanças posteriores. Por isso, a formulação correta é “não foi encontrada evidência”, e não “é impossível” ou “definitivamente não existe”. A classificação final diferencia quatro coisas frequentemente misturadas: renderizar HTML dentro de um app, baixar um arquivo HTML estático, gerar um dashboard AI/BI e construir uma aplicação web completa.

## 2. O projeto mais próximo: Agent Foundry

O payload `agent` do Agent Foundry implementa diretamente a maior parte do fluxo solicitado. O usuário faz uma pergunta em linguagem natural; o agente pode usar servidores MCP gerenciados para Genie, SQL warehouse, funções do Unity Catalog e Vector Search; o resultado pode conter gráficos interativos de barra, linha, área, pizza, dispersão, bolha e Sankey. Quando `spec.ui.reports.enabled: true` está configurado, o agente passa a dispor da ferramenta `_report(title, markdown)` e o chat apresenta um cartão de relatório com Markdown, gráficos e diagramas, além de botões para copiar e baixar Markdown ou HTML. O relatório é, portanto, **uma consequência opt-in da conversa**, e não um template fixo que exige que o usuário programe a página. [Agent Foundry — capacidades](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry%2Fblob%2Fmain%2Fpayloads%2Fagent%2FCAPABILITIES.md "citation")

A implementação também contém decisões úteis para um cenário corporativo. Com `managed_sql`, cada gráfico executa SQL somente leitura **como o usuário**, e as linhas do resultado não precisam atravessar o contexto do modelo: ele recebe um resumo, enquanto a ferramenta monta o gráfico. Há propagação de identidade OBO, allowlist de ferramentas MCP com comportamento fail-closed e limites explícitos de até 500 linhas e 12 séries por gráfico. Para relatórios, os limites documentados são 10 gráficos, 100.000 caracteres de conteúdo e 200 caracteres no título. Esses controles não eliminam a necessidade de governança adicional, mas tornam o projeto uma base muito mais adequada do que simplesmente pedir a um modelo que escreva uma página inteira com SQL, dados e JavaScript misturados. [Agent Foundry — capacidades](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry%2Fblob%2Fmain%2Fpayloads%2Fagent%2FCAPABILITIES.md "citation")

O ponto que impede classificá-lo como solução integral para um **dashboard HTML interativo** está no exportador. O arquivo `report-snapshot.ts` descreve uma página independente do App, com stylesheet própria, nenhum script, gráficos ECharts transformados em PNG e Mermaid preservado como SVG inline. Isso é excelente para distribuição, impressão em PDF e arquivamento, pois reduz dependências e superfície de execução. Não é adequado quando o destinatário precisa trocar filtros, usar zoom, alterar o tipo do gráfico ou consultar novos dados. Imagens referenciadas na origem do App também podem deixar de resolver fora dele. A recomendação, portanto, é tratar o recurso atual como **relatório HTML estático**, sem prometer portabilidade de todas as interações do chat. [Agent Foundry — exportação HTML](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry%2Fblob%2Fmain%2Fpayloads%2Fagent%2Fui%2Foverrides%2Fclient%2Fsrc%2Fcomponents%2Felements%2Freport-snapshot.ts "citation")

O starter mais indicado para uma prova de conceito é `examples/portfolio_assistant`, porque reúne Unity Catalog, Genie, SQL warehouse, Vector Search, gráficos, relatórios, Lakebase, permissões, tracing, avaliação, monitoramento e dashboard operacional em uma referência única. O repositório principal se declara em **alpha**, é mantido pelo Databricks Field Engineering e usa a Databricks License. Isso recomenda um fork controlado, pin de versão e revisão antes de uso produtivo, em vez de depender diretamente da branch principal. A adoção proposta pelo próprio projeto — plataforma mantém um fork e equipes geram repositórios de aplicação — combina bem com a necessidade de acrescentar um exportador HTML específico sem espalhar modificações por diversos apps. [Agent Foundry — repositório](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry "citation"), [Agent Foundry — starter](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry%2Ftree%2Fmain%2Fexamples%2Fportfolio_assistant "citation")

## 3. Kasal: excelente superfície viva, mas não arquivo HTML analítico

O Kasal oferece uma arquitetura visual para fluxos de agentes, com ferramentas Genie, MCP, APIs personalizadas e conectores. Seu README descreve pipelines nos quais agentes consultam, analisam e visualizam dados. No código, o compositor A2UI converte a resposta textual do agente em um documento declarativo com `surfaceKind`, componentes e `dataModel`. Pedidos de dashboard são orientados a produzir uma grade coerente com KPIs, gráficos e tabela; há ainda componentes para mapas, previsões, grafos, sequências, álbuns e quizzes. O modelo não precisa entregar HTML arbitrário: ele produz conteúdo estruturado e uma segunda etapa gera uma superfície validada contra um catálogo, com fallback para Markdown. Essa separação é conceitualmente próxima do `ReportSpec` recomendado neste relatório. [Kasal — repositório](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabrickslabs%2Fkasal "citation"), [Kasal — compositor A2UI](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabrickslabs%2Fkasal%2Fblob%2Fmain%2Fsrc%2Fbackend%2Fsrc%2Fservices%2Fa2ui%2Fcompose.py "citation")

A verificação do fluxo Genie é particularmente relevante: `genie_formatting.py` informa que respostas Genie passam pelo mesmo compositor A2UI dos demais entregáveis. Isso significa que o Kasal pode ser uma base forte para **conversar com dados e obter um dashboard interativo no próprio app**, inclusive com personalização de tema por tipo de entregável. Em contraste, o caminho de HTML autocontido no chat pertence a apresentações e diagramas, não a dashboards. Os arquivos de download confirmam PDF como opção comum das superfícies, CSV para tabelas e PNG para dashboards. Logo, escolher Kasal para o requisito de arquivo HTML exigiria desenvolver um exportador da superfície A2UI, preservando o `dataModel` e as configurações de gráfico; apenas copiar o HTML renderizado não produziria uma experiência robusta ou portátil. [Kasal — integração Genie/A2UI](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabrickslabs%2Fkasal%2Fblob%2Fmain%2Fsrc%2Fbackend%2Fsrc%2Fservices%2Fexecution%2Fkernel%2Fgenie_formatting.py "citation"), [Kasal — menu de downloads](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabrickslabs%2Fkasal%2Fblob%2Fmain%2Fsrc%2Ffrontend%2Fsrc%2Fshared%2Fa2ui%2Fcomponents%2FsurfaceDownload.tsx "citation")

## 4. Alternativas nativas e projetos complementares

O **Genie App Builder** é a alternativa nativa mais direta quando o resultado esperado é um app, não um arquivo. A documentação descreve o fluxo de linguagem natural para criar um app AppKit, visualizar, refinar e publicar dentro de App Spaces governados; o exemplo oficial inclui dashboard de vendas com gráfico, tabela e filtro. Já o **Genie Code para authoring de dashboards** cria datasets, visualizações, filtros e páginas AI/BI por conversa. Para distribuir um dashboard publicado em um portal, o projeto `aibi-dashboards-external-embedding` mostra Flask, React e `@databricks/aibi-client`. No embedding externo, o backend usa um **service principal** para gerar tokens OAuth restritos com o contexto do usuário autenticado pela aplicação; a regra de linha usa `external_value` e `__aibi_external_value`. Isso não deve ser confundido com OAuth OBO de um usuário que possui conta Databricks. Essa abordagem preserva o ciclo de vida de um produto BI governado, mas exige app e autenticação; não gera um HTML independente. [Genie App Builder](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdev-tools%2Fdatabricks-apps%2Fgenie-app-builder "citation"), [Genie Code para dashboards](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fmanage%2Fdashboard-agent "citation"), [Embedding externo AI/BI](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fshare%2Fembedding%2Fexternal-embed "citation"), [Template React/Flask](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Faibi-dashboards-external-embedding "citation")

Também é importante não confundir os formatos de exportação. A exportação de dashboards AI/BI para automação produz **`.lvdash.json`**, não HTML. Em embedding externo, a documentação registra que “Ask Genie” não é suportado dentro do iframe; a Conversation API deve ser usada separadamente. Os downloads documentados incluem CSV, TSV, Excel e PNG. Assim, Genie Code + AI/BI é uma rota forte para dashboard vivo e governado, porém não uma substituta imediata para um exportador de arquivo HTML. Essa diferença evita escolher uma arquitetura aparentemente mais simples que, no final, não atende ao compartilhamento offline ou por anexo. [Importação e exportação AI/BI](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fautomate%2Fimport-export "citation"), [Embedding externo](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fshare%2Fembedding%2Fexternal-embed "citation")

Entre os projetos complementares, o **`dbx-unifiedchat`** se destaca pela análise multi-domínio com LangGraph, Genie, Lakebase e Claude. Seu gerador de gráficos usa três etapas: o modelo declara intenção a partir de uma amostra, Python valida deterministicamente a especificação e o payload é limitado. Os tipos incluem barras, linhas, dispersão, pizza, área, heatmap, boxplot, eixo duplo e comparações; os limites encontrados são 500 pontos no gráfico, 1.000 linhas para download e 200 KB de JSON. O **`genie-visualization-interface`** oferece uma referência mais simples: pergunta → Genie API com SQL e dados → recomendação de gráfico → Chart.js/Plotly, incluindo mapas. Nenhum dos dois apresentou evidência de exportação genérica de relatório HTML autônomo. [dbx-unifiedchat](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdbx-unifiedchat "citation"), [genie-visualization-interface](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fgenie-visualization-interface "citation")

Outros projetos geram HTML rico em domínios delimitados e servem como referência de apresentação, não como solução BI genérica. O **`network-doctor`** transforma pedidos em diagnóstico de redes Azure e salva HTML e JSON, com KPIs, evidências, tabelas e seções expansíveis. O **`alteryx-to-databricks-converter`** gera um dashboard executivo autocontido da migração, com SVG inline. O módulo `aibi-migration-map` de **`technical-services-solutions`** transforma inventários Tableau/Power BI em um mapa HTML de migração. Já o skill de load testing de **`lakebase-for-ai-developers`** gera dashboard Chart.js de desempenho. São provas adicionais de que HTML rico é viável, mas seus dados e contratos são específicos de cada domínio. [network-doctor](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fnetwork-doctor "citation"), [alteryx-to-databricks-converter](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Falteryx-to-databricks-converter "citation"), [technical-services-solutions](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Ftechnical-services-solutions "citation")

## 5. Arquitetura recomendada para o requisito exato

A implementação recomendada é um **fork do Agent Foundry baseado no `portfolio_assistant`**, mantendo seu runtime de agente, OBO, MCP, SQL read-only, gráficos e observabilidade. Acima desse runtime, o relatório deve ser representado por um contrato intermediário, aqui chamado `ReportSpec`, em vez de HTML livre produzido pelo modelo. Esse contrato contém título, resumo, seções, tabelas, gráficos, fontes, SQL associado, data de execução e dados agregados necessários para renderização. Um validador rejeita tipos desconhecidos, campos excessivos, URLs externas e payloads acima dos limites. O mesmo `ReportSpec` alimenta o preview React/ECharts e dois exportadores: o estático já existente e um novo modo interativo. Dessa forma, preview e download deixam de divergir por transformações improvisadas.

![Arquitetura recomendada para gerar relatórios HTML a partir de texto livre](arquitetura-relatorio-html-databricks.png)

No modo interativo, o arquivo deve conter somente **dados agregados, configurações declarativas e um bundle previamente aprovado de ECharts**. Filtros e mudanças de gráfico operam localmente sobre esses dados; nenhuma consulta é refeita ao abrir o arquivo. Se for necessário atualizar dados, o destinatário abre o app autenticado e gera uma nova versão. O modelo pode sugerir um `ReportSpec`, mas não deve escrever JavaScript executável arbitrário. Templates controlados reduzem risco de exfiltração, quebra de layout e variação imprevisível entre relatórios. Também é recomendável registrar no rodapé o workspace lógico, tabelas ou Genie Spaces utilizados, momento da extração, recortes aplicados e uma nota clara de que os valores são um snapshot.

| Camada | Responsabilidade | Decisão recomendada |
|---|---|---|
| Entrada | Interpretar intenção, período, métricas e formato | Agente conversacional; pedir esclarecimento apenas quando a ambiguidade mudar o resultado |
| Consulta | Obter dados com as permissões do usuário | Genie ou `managed_sql` read-only com OBO e allowlist |
| Normalização | Agregar, limitar e validar resultados | Ferramentas determinísticas; não enviar datasets inteiros ao modelo |
| Contrato | Separar narrativa, dados e apresentação | `ReportSpec` JSON com schema versionado |
| Preview | Permitir revisão antes do download | React/ECharts, tabelas e indicadores de qualidade |
| Exportação estática | Compartilhar e imprimir | HTML sem scripts, PNG/SVG e stylesheet inline |
| Exportação interativa | Filtrar e explorar offline | HTML com dados agregados e bundle ECharts controlado, sem rede |
| Governança | Impedir vazamento e garantir rastreabilidade | CSP, sanitização, limites, PII, logs, SQL e fontes |

## 6. Plano de MVP e critérios de aceite

O MVP deve começar pelo fluxo estático, que já tem base no Foundry, e provar a qualidade analítica antes de acrescentar interatividade offline. Um recorte adequado contém um Genie Space ou um conjunto pequeno de views autorizadas, três tipos de gráfico, KPIs, tabela, título, resumo executivo e download HTML. O segundo incremento adiciona `ReportSpec` e exportação interativa com filtros locais. O terceiro endurece governança, testes e acessibilidade. Essa ordem evita começar por um gerador visual sofisticado antes de resolver permissões, correção dos números e reprodutibilidade. O Kasal pode entrar como alternativa se a organização já o utilizar; nesse caso, o trabalho principal é exportar sua superfície A2UI para o mesmo contrato, em vez de reconstruir todo o runtime de agentes.

| Etapa | Entrega | Critério de aceite |
|---|---|---|
| 1. Base | Fork do `portfolio_assistant`, relatórios habilitados e fonte autorizada | Pergunta livre gera números corretos e HTML estático abre fora do App |
| 2. Contrato | `ReportSpec`, validação e preview unificado | Mesma especificação produz preview e download sem divergência |
| 3. Interatividade | Bundle ECharts, filtros locais e dados agregados embutidos | Arquivo funciona offline, sem chamadas de rede e sem JavaScript do modelo |
| 4. Segurança | CSP, sanitização, testes de payload e PII | Casos maliciosos não executam código nem carregam recursos externos |
| 5. Qualidade | Testes de reconciliação, regressão visual e impressão | Totais conferem com SQL; gráficos e tabelas não são cortados |
| 6. Operação | Versionamento, tracing, avaliação e limites de custo | Cada relatório identifica fonte, execução, versão e responsável |

O aceite funcional deve incluir perguntas ambíguas, ausência de dados, permissões insuficientes, mais de 500 linhas, séries excessivas, títulos longos, caracteres Unicode e tentativa de injeção em nomes de colunas. Para o HTML interativo, deve-se testar explicitamente o modo offline e inspecionar as requisições do navegador: o esperado é **zero dependência de APIs Databricks ou CDNs**. Para o estático, deve-se conferir a impressão em PDF e a resolução das imagens. Nenhum desses testes foi executado nesta pesquisa; eles são propostos como parte do desenvolvimento. A recomendação de arquitetura deriva do código e da documentação analisados, não de uma validação operacional já realizada.

## 7. Segurança, privacidade e limites de compartilhamento

Um HTML autônomo muda o modelo de segurança: dados que antes estavam protegidos por autenticação passam a existir em um arquivo copiável. Por isso, OBO protege a consulta, mas **não protege o snapshot depois do download**. O produto precisa avisar quando um relatório contém dados sensíveis, aplicar regras de PII antes da incorporação, limitar o detalhamento das linhas e, quando necessário, bloquear a exportação. Para dados altamente sensíveis, a alternativa correta pode ser publicar AI/BI com autenticação ou usar embedding externo, não distribuir um arquivo. Também é prudente separar permissão de visualização no app da permissão de exportação e registrar quem gerou cada artefato.

No plano técnico, a página interativa deve usar CSP restritiva, sanitização de Markdown/HTML, allowlist de protocolos e bloqueio de recursos remotos. Dados incorporados precisam ser serializados como JSON seguro, evitando encerramento acidental de tags e execução de conteúdo proveniente de colunas. Bibliotecas devem ser fixadas por versão e integridade, sem CDN em runtime. O arquivo deve declarar que é um snapshot, quando foi gerado e qual recorte representa. Por fim, o sistema deve impor limites de tamanho e linhas, pois um bundle com dados excessivos deixa de ser um relatório executivo e se torna simultaneamente um problema de usabilidade, custo e vazamento.

## 8. Relatórios interativos em React com front-end separado

**Sim: um front-end React separado é a opção mais aderente quando o usuário precisa consultar dados vivos do Databricks, aplicar filtros, fazer novas perguntas e manter governança a cada interação.** O React assume a experiência e a identidade visual; o Databricks continua responsável por consulta, políticas e linhagem. Entre os dois deve existir um **backend-for-frontend (BFF)**, que funciona como fronteira de segurança. A separação do front não significa expor credenciais nem permitir que o navegador execute SQL arbitrário diretamente no workspace.

![Arquitetura React com front-end separado e governança Databricks](arquitetura-react-databricks-governanca.png)

### 8.1 Rotas de implementação

| Rota | Como funciona | Governança e interatividade | Principal trade-off | Indicação |
|---|---|---|---|---|
| **React + AI/BI embedding** | O React incorpora um dashboard publicado por `@databricks/aibi-client`; o BFF emite e renova tokens | Mantém o ciclo de vida AI/BI, filtros e downloads nativos; no embedding externo, o token carrega contexto para auditoria e filtro | Menor liberdade para alterar cada componente; “Ask Genie” não está disponível no embedding externo | **Menor esforço governado** |
| **React + BFF + SQL Statement Execution** | O BFF executa SQL autorizado e devolve resultados limitados; React renderiza ECharts/Plotly e tabelas | Permissões do chamador, warehouse e Unity Catalog são verificados na consulta; filtros podem gerar novas consultas | Mais engenharia de consulta, cache, paginação, custo e visualização | **Máxima personalização visual** |
| **React + BFF + Genie + `ChartSpec`** | Texto livre vai ao Genie/agente; o backend normaliza resposta, SQL e dados em uma especificação de gráfico; React renderiza | Cada pergunta e drill-down volta ao backend autenticado; as políticas são reaplicadas | `ChartSpec`, orquestração e reconciliação precisam ser construídos e testados | **Melhor aderência a texto livre + front próprio** |
| **Agent Foundry + UI React/ECharts** | Reutiliza agente, MCP/Genie/SQL, OBO, gráficos, tabelas e relatórios do Foundry | Já contém controles relevantes e preview interativo no app | O download HTML continua estático; separar o front exige preservar os fluxos de identidade | **Melhor base de agente já existente** |
| **Kasal + A2UI/React** | Agentes e Genie produzem superfícies declarativas renderizadas no frontend React | Catálogo validado, dashboards vivos e fallback para Markdown | Não foi encontrada exportação HTML analítica; A2UI é outro contrato de UI | **Workflows e superfícies declarativas** |

No AI/BI embedding, a interatividade não se limita a um iframe isolado: o cliente permite ler e definir filtros, reagir a mudanças e, nas versões documentadas atuais, receber seleções de gráficos e drill-throughs. Isso possibilita controles próprios em React sincronizados com o dashboard. “Ask Genie”, porém, deve ser integrado separadamente pela API quando o embedding for para usuários externos. [Embedding externo AI/BI](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fshare%2Fembedding%2Fexternal-embed "citation")

Na rota personalizada, `ChartSpec` ou `DashboardSpec` é um **contrato proposto neste relatório**, não um formato pronto do Genie. Ele deve declarar tipos de gráfico permitidos, métricas, dimensões, filtros, referências aos dados, formatação e limites. O modelo pode sugerir essa especificação, mas não deve produzir JavaScript arbitrário. O BFF valida o schema, reconcilia os números e só então envia dados agregados e paginados ao React. Um filtro pode operar localmente quando todo o recorte autorizado já estiver no cliente; se precisar buscar mais dados, deve fazer uma nova chamada ao BFF, e não reutilizar um token amplo no navegador.

A SQL Statement Execution API é adequada para essa camada porque executa statements no warehouse e retorna resultados por REST, com suporte a parâmetros, limites de linhas e bytes, paginação e cancelamento. O chamador precisa de acesso ao warehouse e a todos os objetos usados; o Unity Catalog aplica as políticas, e somente a identidade que executou o statement pode recuperar seus resultados. SQL gerado dinamicamente deve usar parâmetros e validação de objetos permitidos para reduzir risco de injeção. [SQL Statement Execution API](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdev-tools%2Fsql-execution-tutorial "citation")

Há código React útil nos repositórios analisados, mas com escopos diferentes. O template **AI/BI external embedding** contém `DashboardEmbed.jsx`, renovação por `getNewToken` e RLS por `__aibi_external_value`; é um excelente exemplo do fluxo, embora use `DUMMY_USERS` e dependências fixadas que precisam ser revistas antes de produção. O **Agent Foundry** usa React, ECharts, `echarts-for-react` e TanStack Table. O **dbx-unifiedchat** também tem cliente React com ECharts e AG Grid, enquanto o **Kasal** usa React e Recharts. Já o `genie-visualization-interface` é Angular com backend Express: sua sequência Genie → recomendação → gráfico é reutilizável como referência, mas seu frontend não é um componente React pronto. [Template AI/BI React](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Faibi-dashboards-external-embedding "citation"), [Agent Foundry — dependências React](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdatabricks-agent-foundry%2Fblob%2Fmain%2Fpayloads%2Fagent%2Fui%2Foverrides%2Fclient%2Fpackage.json "citation"), [dbx-unifiedchat — dependências React](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fdbx-unifiedchat%2Fblob%2Fmain%2Fagent_app%2Fe2e-chatbot-app-next%2Fclient%2Fpackage.json "citation"), [Kasal — dependências React](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabrickslabs%2Fkasal%2Fblob%2Fmain%2Fsrc%2Ffrontend%2Fpackage.json "citation"), [Genie Visualization — Angular/Express](kimi-cite://web?url=https%3A%2F%2Fgithub.com%2Fdatabricks-solutions%2Fgenie-visualization-interface%2Fblob%2Fmain%2Fpackage.json "citation")

### 8.2 Dois modelos de identidade, sem misturar seus fluxos

**1. Usuários que possuem identidade no Databricks.** A rota preferencial é OAuth user-to-machine (U2M), com o backend agindo on-behalf-of-user (OBO). As consultas passam a usar a identidade e as permissões do usuário. No modelo de autorização de usuário do Databricks Apps, row filters e column masks do Unity Catalog são aplicados automaticamente, sem duplicar regras no React. Os escopos devem ser mínimos — por exemplo, `sql` e `genie` somente quando necessários — e tokens nunca devem aparecer em logs. [Autorização de usuários no Databricks Apps](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdev-tools%2Fdatabricks-apps%2Fauth "citation")

**2. Usuários externos sem conta Databricks.** Para SQL ou Genie Agents, o BFF pode usar um service principal e solicitar um token com `custom_claim` derivada da sessão já autenticada. A claim é assinada no token e lida no SQL por `current_oauth_custom_identity_claim()`; uma dynamic view ou política ABAC compara esse valor aos dados autorizados. O navegador não pode escolher a claim. O filtro deve retornar zero linhas quando ela estiver ausente ou nula, e o service principal deve ter somente os grants necessários — sem acesso que permita contornar a view ou a política. A documentação confirma esse mecanismo para JDBC, SQL Statement Execution API e Genie Agents API. [OAuth custom identity claims](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdev-tools%2Fauth%2Foauth-custom-identity-claims "citation")

Com Genie Agents e service principal, as conversas pertencem ao service principal, não ao usuário externo. Por isso, o BFF precisa persistir o vínculo `usuário ↔ conversation_id` e verificar a propriedade antes de ler histórico ou aceitar follow-ups. A claim também não é criptografada: não deve conter segredo ou dado sensível desnecessário. Esses controles impedem que um usuário consulte ou continue a conversa de outro. [OAuth custom identity claims](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdev-tools%2Fauth%2Foauth-custom-identity-claims "citation")

O **Genie One API** é uma interface separada, atualmente em Beta, que transmite respostas por SSE em `POST /api/2.0/genie/one/responses` e documenta OAuth U2M para usuários e M2M para service principals. Não se deve presumir que as custom claims da Genie Agents API se apliquem ao Genie One sem confirmação específica; para usuários externos com isolamento por claim, a rota documentada encontrada é **Genie Agents API**. [Genie One API](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fgenie-one%2Fapi "citation"), [OAuth custom identity claims](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdev-tools%2Fauth%2Foauth-custom-identity-claims "citation")

No **AI/BI external embedding**, o mecanismo é diferente das custom claims SQL: o BFF usa service principal e gera um token restrito com `external_viewer_id` e `external_value`. O primeiro identifica o visualizador na auditoria e não deve conter PII; o segundo alimenta `__aibi_external_value` para filtrar o dataset. Juntos, os dois valores devem ter no máximo 1 KB. O domínio do front precisa ser aprovado, e o limite documentado é de 20 inícios de carregamento de dashboards por segundo. [Embedding externo AI/BI](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fshare%2Fembedding%2Fexternal-embed "citation")

Para o service principal do embedding, deve-se preferir publicação com **individual data permissions** e concessões mínimas ao principal. Com **shared data permissions**, as credenciais do publicador acessam os dados, o que muda o modelo de autorização e precisa ser uma decisão explícita de segurança. O filtro por `external_value` continua necessário para diferenciar os visualizadores externos. [Embedding externo AI/BI](kimi-cite://web?url=https%3A%2F%2Fdocs.databricks.com%2Faws%2Fen%2Fdashboards%2Fshare%2Fembedding%2Fexternal-embed "citation")

### 8.3 Regras do BFF e critérios de aceite de governança

A regra central é: **PAT, client secret e claims definidas pelo usuário nunca pertencem ao React.** O React recebe somente os dados autorizados e, quando o embedding exigir, o token restrito de curta duração produzido pelo backend. O BFF deve autenticar a sessão, mapear o usuário aos atributos autorizados, emitir/renovar tokens, chamar SQL ou Genie, aplicar rate limiting e registrar auditoria sem gravar segredos ou payloads sensíveis desnecessários.

| Camada | Controles mínimos |
|---|---|
| Sessão e navegador | Cookie `HttpOnly`, `Secure` e `SameSite`; proteção CSRF; nenhum PAT/client secret; CSP e sanitização |
| BFF | Autorização em toda rota; claims derivadas da sessão; timeout, rate limit e limites de payload; logs estruturados sem tokens |
| Consulta | SQL read-only, parametrizado e com objetos permitidos; agregação/paginação; cancelamento; limites de linhas, bytes e custo |
| Databricks | Menor privilégio no warehouse e Unity Catalog; RLS/masks/ABAC; nenhuma concessão ampla que contorne views ou políticas |
| React e contrato | Schema versionado; componentes allowlisted; nenhum JavaScript do modelo; indicadores de atualização, truncamento e fonte |
| Conversas | Vínculo de conversa ao usuário; autorização no histórico e follow-up; expiração e retenção definidas |

Os testes devem provar, com pelo menos dois usuários de recortes diferentes, que um não consegue obter dados nem conversas do outro. Também devem cobrir claim ausente/nula, token expirado, permissão revogada, tentativa de escolher outra claim, SQL malicioso, ID de conversa de terceiro, download desautorizado e payload excessivo. No frontend, deve-se inspecionar o bundle e o armazenamento do navegador para confirmar a ausência de segredos. A governança precisa ser demonstrada por testes automatizados e logs, não apenas pela presença de Unity Catalog no diagrama.

### 8.4 Escolha prática e MVP

Para **entregar rápido com governança**, começar com **React + AI/BI embedding** e integrar Genie separadamente se a conversa for indispensável. Para **atingir integralmente o requisito de texto livre, layout próprio e relatórios altamente customizados**, escolher **React + ECharts/TanStack Table + BFF + Genie/SQL**, reutilizando o runtime e os componentes do Agent Foundry quando fizer sentido. Uma arquitetura híbrida também é válida: dashboards operacionais padronizados ficam em AI/BI, enquanto a análise conversacional gera páginas React personalizadas pelo BFF.

O MVP customizado deve começar com um domínio pequeno, views ou métricas autorizadas, dois perfis de acesso, três tipos de gráfico, KPIs e tabela. O primeiro marco é provar identidade e isolamento; o segundo é o fluxo texto livre → Genie/SQL → `DashboardSpec` → React; o terceiro adiciona drill-down, atualização, observabilidade e exportação. O download HTML entra como **snapshot opcional**, não como mecanismo principal de acesso aos dados.

### 8.5 Escolha visual antes da geração

O usuário não precisa imaginar o relatório apenas pela descrição textual. Antes de consultar dados reais, o agente deve interpretar a decisão a ser apoiada e **recomendar um modelo inicial**, apresentando outras duas alternativas somente quando ajudarem a resolver uma dúvida de formato. Isso evita despejar todas as possibilidades sem critério e reduz retrabalho depois da geração.

A [galeria interativa de modelos](galeria-modelos/README.md) incluída neste projeto permite comparar seis narrativas e 18 visualizações com dados sintéticos, sem qualquer conexão com Databricks:

| Modelo | Decisão ou uso principal | Gráficos demonstrados | Quando evitar |
|---|---|---|---|
| **Visão executiva** | Diretoria, fechamento e revisão de resultado | Linha com duas séries, barras e rosca | Operação que exige muitos filtros ou drill-down detalhado |
| **Performance comercial** | Conversão, carteira, pipeline e produtividade da equipe | Funil, barras horizontais e dispersão | Fechamento financeiro formal ou visão executiva muito sintética |
| **Operação em tempo real** | Demanda, SLA, plataforma digital e incidentes | Área com duas séries, gauge e heatmap | Relatório contábil formal ou exploração estatística longa |
| **Explorador analítico** | Coorte, retenção, segmentação e investigação ad hoc | Heatmap de coorte, boxplot e treemap | Monitoramento de incidentes ou narrativa executiva com pouca interação |
| **Relatório financeiro** | Orçamento, realizado, despesas, caixa e prestação de contas | Waterfall, linha comparativa e rosca | Dados não reconciliados ou métricas ainda sujeitas a ajustes contábeis |
| **Qualidade & governança** | Confiabilidade do produto de dados, cobertura, testes e acesso | Radar, barras e combinação barras + linha | Exploração comercial sem necessidade de evidências de qualidade ou linhagem |

O fluxo recomendado é:

**pedido em texto livre → agente sugere 2–3 modelos com uma recomendação → usuário compara e escolhe → `DashboardSpec` validado → BFF/Genie/SQL com governança → preview React.**

A escolha define inicialmente layout, gráficos permitidos, KPIs, densidade e necessidades de dados; não define permissões nem libera SQL arbitrário. O `DashboardSpec` deve manter separados o modelo visual, as métricas, as dimensões, os filtros e as referências autorizadas. A galeria também permite alterar o período dos dados sintéticos, comparar os modelos, copiar um prompt orientado e baixar a especificação em JSON. Na implementação real, o agente pode adaptar o tema e os componentes escolhidos, mas o BFF continua validando o contrato e aplicando autenticação, autorização, limites e auditoria.

## 9. Decisão final

Para o pedido formulado, a resposta mais precisa é: **use o Agent Foundry como base para gerar e baixar o relatório HTML; use Kasal ou Genie App Builder quando o objetivo for um dashboard web vivo; use Genie Code + AI/BI quando governança BI e incorporação forem mais importantes que portabilidade offline.** O Foundry já cobre a sequência texto livre → consulta → gráficos → relatório → download HTML, mas seu download é estático. O Kasal cobre texto livre → Genie/ferramentas → dashboard A2UI interativo, mas não apresentou download HTML analítico. As demais opções complementam recomendação de gráficos, embedding, workflows ou apresentação de relatórios específicos.

Para o **front-end React separado com dados vivos e governança**, há duas recomendações objetivas. **Menor esforço:** React + AI/BI external embedding + BFF para tokens e contexto do usuário. **Melhor aderência ao texto livre e à personalização:** React + ECharts/TanStack Table + BFF + Genie/SQL, com `DashboardSpec` validado e OBO ou custom claims conforme o tipo de usuário. O Agent Foundry é a base mais forte para reutilizar a parte agente/React; o template AI/BI é a referência mais direta para embedding externo.

Para obter **riqueza de detalhes e interatividade em um único arquivo HTML**, o caminho continua sendo estender o Foundry com `ReportSpec`, templates e bundle ECharts controlado. Esse arquivo funciona como snapshot offline e precisa ser tratado como uma cópia dos dados, fora do controle de acesso online. Se governança contínua, filtros com novas consultas e revogação de acesso forem obrigatórios, **React com BFF é a arquitetura principal; o HTML autônomo é apenas uma exportação complementar**.

## Apêndice A — cobertura dos 205 repositórios

A tabela seguinte cobre todos os repositórios públicos inventariados. **A** indica candidato principal com inspeção aprofundada; **B**, componente ou referência parcial inspecionada; **C**, gerador de HTML/dashboard específico de domínio; **D**, sinais adjacentes no README sem evidência do fluxo completo; **E**, nenhuma correspondência direta demonstrada pelo README e pelos metadados na triagem. As letras D e E não significam ausência absoluta de código relevante: indicam que o projeto não foi promovido a candidato após a leitura do README e as buscas organizacionais.

Os “sinais” resumem termos encontrados no README: **H** para HTML, **D** para dashboard, **R** para relatório, **G** para Genie, **N** para linguagem natural e **V** para visualização. Eles servem apenas para auditoria da triagem e não medem qualidade, maturidade ou aderência. Repositórios arquivados estão marcados separadamente. Projetos agrupados em D ou E não receberam revisão linha a linha; candidatos A, B e C tiveram documentação ou arquivos relevantes inspecionados com maior profundidade.

### databrickslabs — 52 repositórios

| Repositório | Situação | Classe | Sinais no README |
|---|---|---:|---|
| `access-insights` | Ativo | E | D (5) |
| `arcuate` | Arquivado | E | — |
| `automated-uc-metric-views` | Ativo | E | D (1), R (1) |
| `automl-toolkit` | Arquivado | E | H (4) |
| `blueprint` | Ativo | E | H (3) |
| `brickster` | Ativo | E | H (5) |
| `chatx` | Ativo | E | G (16), N (2) |
| `cicd-templates` | Arquivado | E | H (11) |
| `coding-agents-databricks-apps` | Ativo | B | H (1), D (4), R (2), G (6) |
| `databricks-network-policy-helper` | Ativo | D | H (1), R (4), N (1), V (2) |
| `databricks-sdk-r` | Ativo | E | H (2) |
| `databricks-sync` | Ativo | E | H (3) |
| `dataframe-rules-engine` | Ativo | E | H (2), R (6) |
| `dbldatagen` | Ativo | E | H (7) |
| `dbx` | Ativo | E | H (4) |
| `delta-oms` | Ativo | E | H (1) |
| `delta-sharing-java-connector` | Ativo | E | — |
| `discoverx` | Ativo | E | — |
| `doc-qa` | Ativo | E | — |
| `dolly` | Ativo | D | N (1) |
| `dqx` | Ativo | E | D (2), G (1) |
| `feature-factory` | Ativo | E | — |
| `firefly` | Ativo | E | D (2) |
| `geobrix` | Ativo | D | D (1), G (7), N (1), V (1) |
| `geoscan` | Arquivado | E | H (2) |
| `impulse` | Ativo | D | D (1), R (14), G (5), V (1) |
| `jupyterlab-integration` | Arquivado | E | H (4) |
| `kasal` | Ativo | A | G (1), V (1) |
| `lakebridge` | Ativo | E | — |
| `lakeflow-community-connectors` | Ativo | E | H (2) |
| `lakemeter-oss` | Ativo | D | H (1), R (1), N (1) |
| `lsql` | Ativo | E | — |
| `mcp` | Ativo | E | G (8) |
| `meta-conversions-api-app` | Ativo | E | R (3) |
| `migrate` | Ativo | E | H (15), R (1) |
| `migrate-ip-acls` | Ativo | E | R (2), V (2) |
| `mosaic` | Arquivado | D | H (17), V (1) |
| `ontobricks` | Ativo | E | R (2), N (1) |
| `ontos` | Ativo | E | D (1), N (1) |
| `overwatch` | Arquivado | E | — |
| `partner-connect-api` | Ativo | E | H (3), R (11) |
| `pylint-plugin` | Ativo | E | H (9), V (1) |
| `pytester` | Ativo | E | H (24), D (12) |
| `sandbox` | Ativo | E | H (1) |
| `sdp-meta` | Ativo | E | — |
| `splunk-integration` | Ativo | E | R (2) |
| `tempo` | Ativo | E | H (1) |
| `tika-ocr` | Ativo | D | H (1), R (1), N (1) |
| `transpiler` | Arquivado | E | — |
| `ucx` | Ativo | E | D (1), V (1) |
| `vibescaler` | Ativo | E | H (1), R (2) |
| `waterbear` | Arquivado | E | R (3) |

### databricks-solutions — 153 repositórios

| Repositório | Situação | Classe | Sinais no README |
|---|---|---:|---|
| `.github` | Ativo | E | — |
| `adtech-solutions` | Ativo | D | D (1), G (3) |
| `advance-document-processing` | Ativo | D | H (9), R (1), G (5), V (12) |
| `agent-control-plane` | Ativo | D | D (3), R (1), G (3), V (1) |
| `agent-monitoring-demo-app` | Ativo | E | R (1), N (3) |
| `agentbricks-utilities` | Ativo | E | — |
| `agentic-bdd-uc-functions` | Ativo | E | H (1) |
| `agentic-customer-support` | Ativo | E | — |
| `agentic-starter-journey` | Ativo | D | H (1), D (1), G (2) |
| `agentops-stacks` | Ativo | D | H (1), G (7), N (1) |
| `agents-with-mcp-on-databricks-apps` | Ativo | E | H (3), V (2) |
| `ai-dev-kit` | Ativo | B | H (3), D (3), G (21), N (1), V (2) |
| `ai-governance` | Ativo | D | H (2), R (2), G (1) |
| `ai-platform-kit` | Ativo | D | N (1) |
| `ai-runtime-cookbook` | Ativo | E | — |
| `ai-runtime-rft-cookbook` | Ativo | E | R (1) |
| `aibi-dashboard-wanderbricks` | Ativo | B | D (19), G (4) |
| `aibi-dashboards-external-embedding` | Ativo | B | H (2), D (65), G (20) |
| `aibi-genie-enablement-lab` | Ativo | D | D (5), G (12) |
| `aim-divergence-fix` | Ativo | E | D (1), R (23), V (1) |
| `alert-test-repo-02-pleasedelete` | Ativo | E | — |
| `alteryx-to-databricks-converter` | Ativo | C | H (6), D (5), R (18), G (2) |
| `apx` | Ativo | E | — |
| `automated-uc-metric-views` | Ativo | E | D (1), R (1) |
| `azgov-migration` | Ativo | E | — |
| `brickhouse-brands-demo` | Ativo | D | D (6), R (1), V (5) |
| `caspers` | Ativo | E | G (3) |
| `claude-databricks-app-template` | Ativo | D | H (1), D (3), R (1), N (3), V (1) |
| `cloud-infra-costs` | Ativo | E | D (2), R (3) |
| `consort` | Ativo | D | D (1), R (4), G (4) |
| `cspray` | Ativo | E | R (1) |
| `custom-mcp-databricks-app` | Ativo | E | — |
| `custom-mlflow-review-app` | Ativo | E | R (1), V (2) |
| `cybersec-workspace-detection-app` | Ativo | D | R (2), G (9), N (1) |
| `dais-2024-dab-mod-orch-template` | Ativo | E | — |
| `dais-2024-dw-workshop` | Ativo | E | H (1), V (1) |
| `dais-2024-faster-library-loads` | Ativo | E | H (2) |
| `dais-2024-llm4good` | Ativo | E | — |
| `dais-2025-genai-hackathon` | Ativo | E | R (1), G (4) |
| `data-classification-review-app` | Ativo | E | H (2), D (1) |
| `data-intelligence-for-smarter-community` | Ativo | D | D (2), R (1), G (12), N (2), V (2) |
| `databricks-ab-testing` | Ativo | E | D (5), R (1) |
| `databricks-agent-foundry` | Ativo | A | H (1), R (1), G (4), V (4) |
| `databricks-aibi-design-first-accelerator` | Ativo | B | H (2), D (16), G (43), V (2) |
| `databricks-api-explorer` | Ativo | E | H (4), D (14) |
| `databricks-apps-cookbook` | Ativo | B | H (1), D (57), G (7), V (9) |
| `databricks-apps-examples` | Ativo | E | D (11) |
| `databricks-blogposts` | Ativo | E | — |
| `databricks-bot-service` | Ativo | E | — |
| `databricks-dab-examples` | Ativo | D | H (7), D (2), G (1) |
| `databricks-dbt-training-labs` | Ativo | E | H (3), R (1) |
| `databricks-exec-code-mcp` | Ativo | E | H (1), N (2) |
| `databricks-forge` | Ativo | B | H (1), D (2), R (1), G (5), N (1) |
| `databricks-genai-app-template` | Ativo | D | H (1), D (1), R (2), V (4) |
| `databricks-genie-workbench` | Ativo | B | H (1), G (9), V (4) |
| `databricks-japan-bootcamp` | Ativo | E | — |
| `databricks-migrator-with-llm` | Ativo | E | D (4) |
| `databricks-quest` | Ativo | E | D (13), G (14), V (1) |
| `databricks-replicator` | Ativo | E | H (2) |
| `databricks-vision` | Ativo | E | — |
| `databricks-waf` | Ativo | D | D (5), R (5), G (6) |
| `databricks-workshops` | Ativo | E | D (1), R (1), G (4) |
| `databricks_demos_br` | Ativo | E | — |
| `dbt-query-tags` | Ativo | E | H (9), D (5) |
| `dbx-adoption-monitor` | Ativo | E | D (7), G (4) |
| `dbx-proxy` | Ativo | E | — |
| `dbx-unifiedchat` | Ativo | B | H (1), G (16), N (5) |
| `devrel-examples` | Ativo | E | H (1), G (1) |
| `fastpgcache` | Ativo | E | H (6) |
| `firefly-mini-auth` | Ativo | E | — |
| `flowx` | Ativo | E | R (5), G (9) |
| `genie-a2a-agent` | Ativo | D | H (1), G (41), N (2) |
| `genie-api-cache-queue` | Ativo | D | H (1), G (34), N (4), V (1) |
| `genie-best-practices-agent` | Ativo | D | R (11), G (23) |
| `genie-code-skills-demo` | Ativo | D | H (2), D (2), G (39), V (1) |
| `genie-geo-chat` | Ativo | D | H (3), D (9), G (12), V (2) |
| `genie-ontology-readiness` | Ativo | D | H (2), R (1), G (71) |
| `genie-visualization-interface` | Ativo | B | H (1), D (3), G (16), N (2), V (23) |
| `genierails` | Ativo | D | G (7) |
| `geogenie-esri` | Ativo | D | H (3), G (36), V (9) |
| `grafana-lakehouse-rt-quickstart` | Ativo | D | D (34), V (3) |
| `hospital-control-tower-agentic-nba` | Ativo | B | H (1), D (3), R (3), N (1), V (1) |
| `ingestion-workbench` | Ativo | E | H (1), R (2) |
| `judge-builder` | Ativo | E | — |
| `lakebase-cicd-blueprint` | Ativo | E | R (1), V (1) |
| `lakebase-cookbook` | Ativo | E | — |
| `lakebase-express` | Ativo | E | H (1), R (3) |
| `lakebase-fastapi-app` | Ativo | E | — |
| `lakebase-for-ai-developers` | Ativo | C | H (5), G (11) |
| `lakebase-online-ml` | Ativo | E | — |
| `lakebase-poc-accelerator` | Ativo | E | H (1), R (2) |
| `lakebase-scm-extension` | Ativo | E | D (3) |
| `lakebase-scm-utils` | Ativo | E | — |
| `lakebase-solutions` | Ativo | D | H (2), D (2), G (7), V (1) |
| `lakebase-workshop` | Ativo | E | — |
| `lakebridge-migration-self-service-demo` | Ativo | E | — |
| `lakebridge-workshop` | Ativo | E | — |
| `lakeflow-connect-terraform` | Ativo | E | — |
| `lakeflow-deliveries` | Ativo | D | H (4), D (2), V (1) |
| `lakeflow-tapworks` | Ativo | E | — |
| `lakeflow_framework` | Ativo | E | H (5) |
| `lakets` | Ativo | E | — |
| `latency-benchmarks` | Ativo | E | H (1) |
| `livevalidator` | Ativo | E | D (1), R (3) |
| `managed-table-migration-accelerator` | Ativo | D | D (7), R (3), G (29), V (3) |
| `mason` | Ativo | E | D (1) |
| `maxgenie` | Arquivado | B | R (15), G (27), V (1) |
| `mcp-workshop` | Ativo | D | D (1), G (4), N (1) |
| `microbricks` | Ativo | E | H (2) |
| `mlflow-demo` | Ativo | E | — |
| `mlops-quickstart` | Ativo | E | H (1), G (12) |
| `model-landscape` | Ativo | D | H (6), D (2), R (1) |
| `monitoring-declarative-pipeline-refresh-behavior` | Ativo | E | D (8) |
| `multi-region-model-serving` | Ativo | E | — |
| `multimodal_blog` | Ativo | E | — |
| `network-doctor` | Ativo | C | H (5), D (9), R (12), G (25), N (1), V (1) |
| `network-intelligence-accelerator` | Ativo | E | H (3) |
| `otel-on-databricks` | Ativo | E | — |
| `partner-ai-dev-kit` | Ativo | E | R (3) |
| `platform-deployment-kit` | Ativo | E | R (1) |
| `power-bi-on-databricks-quickstarts` | Ativo | E | — |
| `powerbi-analyzer` | Ativo | E | H (10), R (20) |
| `powerbi-on-databricks-migration-accelerator` | Ativo | E | D (1), R (4), G (1) |
| `prompt-playground` | Ativo | E | H (2) |
| `proteinsearch` | Ativo | E | — |
| `realtime-apps-feature-demo` | Ativo | E | H (3), V (1) |
| `realtime-rag-agents-databricks-youcom` | Ativo | E | — |
| `regulatory_data_governance` | Ativo | D | H (1), D (8), G (27) |
| `salesforce-zerobus` | Ativo | E | — |
| `sdp-explorer` | Ativo | E | H (6) |
| `sdp-rewind-replay` | Ativo | E | D (10), R (2) |
| `solution-builder` | Ativo | B | H (6), D (3), G (6), V (2) |
| `spark-jdbc-ingestor` | Ativo | E | — |
| `specialist-offerings` | Ativo | E | — |
| `starter-journey` | Ativo | E | — |
| `streaming-binary-ingest-patterns` | Ativo | E | — |
| `streaming-real-time-mode-examples` | Ativo | E | — |
| `supply-chain-control-tower-bricks` | Ativo | E | — |
| `sync-glue-uc` | Ativo | E | — |
| `technical-services-solutions` | Ativo | C | G (4) |
| `uc-declarative-abac` | Ativo | E | H (14), R (1) |
| `uc-semantics-patterns` | Ativo | E | D (1), R (1), G (2) |
| `unstructured-cookbook` | Ativo | E | — |
| `unity-gateway-budgets` | Ativo | E | — |
| `vibe-coding-workshop-app` | Ativo | E | G (7) |
| `vibe-coding-workshop-template` | Ativo | D | H (4), D (3), G (12) |
| `vibescaler` | Ativo | E | H (1), R (2) |
| `waf-assessment-tool` | Ativo | D | H (8), D (1), R (3), V (4) |
| `workspace-migration` | Ativo | E | H (6), D (8) |
| `youtube-video-intelligence` | Ativo | E | H (2) |
| `zerobus-ingest-examples` | Ativo | E | D (4), G (1) |
| `zerobus-otel-collector-demo` | Ativo | E | D (1), G (9), V (10) |
| `zerobus_station` | Arquivado | E | — |

**Total conferido na atualização de 17/12/2026: 205 repositórios.**
