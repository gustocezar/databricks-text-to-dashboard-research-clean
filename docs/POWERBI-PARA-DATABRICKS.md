# Power BI → Databricks: análise e reconstrução agêntica

**Data de referência:** 18 de dezembro de 2026, com o estado atual revisto em 28 de dezembro
**Estado:** laboratório estrutural publicado em 17 de dezembro de 2026; recomendações, linhagem, performance e o estúdio **Planejar e simular** publicados em 19 de dezembro

> Este documento descreve a aba **Importar Power BI** e a pesquisa que a orientou. A conversão de DAX para SQL e metric views, com comparação de números, está em [Do Power BI ao Databricks](POWERBI-LINHAGEM-SQL-E-GENIE.md). Para um relatório de trabalho, use o [kit](../kit-databricks/LEIA-ME.md).

**Escopo:** arquivo único ou lote por pasta com PBIX, PBIT e PBIP; análise por link depende de OAuth Microsoft e consentimento no tenant

## 1. Resposta direta

Sim, existem projetos e recursos na base Databricks que resolvem partes importantes da migração de Power BI. Não foi encontrado um único projeto pronto que entregue, genericamente e com governança por usuário, todo este fluxo:

> PBIX/PBIT/PBIP ou link → análise de relatório, modelo e linhagem → especificação canônica → escolha entre sete rotas de coexistência/migração → reconstrução reconciliada com o original.

A opção adicionada à fábrica combina os caminhos existentes sem copiar indiscriminadamente código de terceiros. Ela produz um **inventário, uma prévia estrutural e, separadamente, um plano com gêmeo sintético**. Nenhuma dessas saídas é apresentada como relatório de produção convertido.

### O que já funciona neste laboratório

- Upload autenticado de `.pbix`, `.pbit` ou `.zip` de PBIP, até 100 MB.
- Seleção de vários arquivos ou pasta com versões PBIX/PBIT/PBIP; lote de até 12 relatórios/projetos, 6.000 arquivos e 300 MB, com falha isolada por item.
- `PowerBIMigrationAssessment` com ID e fingerprint SHA-256 da baseline, big numbers e observabilidade de páginas, visuais, tabelas, colunas, joins, indicadores, filtros, regras, RLS, partições e fontes.
- Matriz de homologação de estrutura, descrições, modelo, governança e valores, histórico de até 20 tentativas e até três ciclos automáticos de correção estrutural.
- Diagnóstico de divergências numéricas por provável filtro, join, duplicidade, escala, sinal ou perda de registros; reconciliação exige evidências Power BI/destino e não copia o valor original para fingir acerto.
- Leitura seletiva em memória, sem salvar o arquivo. Do `DataModel` do PBIX só o catálogo de metadados é aproveitado; as linhas de dados são descartadas.
- Projeto PBIP editável a partir de um PBIX ou PBIT, com o relatório copiado como está. Veja [Recriar, alterar e homologar](POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md).
- PBIR: páginas, ordem, dimensões, visuais, tipos, posições, projeções, filtros e tema quando legíveis.
- Layout legado de PBIX: seções e `visualContainers`.
- `DataModelSchema` e `model.bim`: tabelas, colunas, medidas, partições, relacionamentos e papéis.
- TMDL: tabelas, colunas, medidas, partições, relacionamentos e papéis por parser de leitura.
- Linhagem de conectores e caminhos catalog/schema/table recuperáveis de M ou SQL nativo, apresentada como mapa Power BI ↔ Databricks com estado de caminho e aviso `UC não verificado`.
- Recomendações determinísticas e priorizadas de performance, governança, ontologia e segurança, com evidências, ação sugerida e referências oficiais; nenhuma alteração é aplicada automaticamente.
- Tempo da análise estrutural no BFF e contrato `PowerBIPerformanceEvidence` para comparar abertura do relatório e visuais entre original e destino, com ganho, regressão, equivalência e pendências.
- Contrato `PowerBIReportSpec`, cobertura por componente e avisos explícitos.
- Prévia React por páginas e posições, sem dados na baseline estrutural.
- Aba **Planejar e simular** com quatro modos de acesso, quatro estratégias, cinco destinos, seleção de artefatos com fechamento de dependências, seis layouts e aprimoramentos planejados.
- Gêmeo sintético reproduzível no navegador, amostra JSON, script Python para `dbldatagen`, prévia React e HTML interativo com a mesma `DashboardSpec` sintética; nenhuma escrita automática no Unity Catalog.
- Download do contrato JSON e de blueprint HTML offline, com navegação por páginas.
- Matriz com **sete rotas de migração ou coexistência**, prós, contras, requisitos e próximos passos.
- Rota de link que valida o endereço, mas responde `501 POWERBI_ONLINE_NOT_CONFIGURED` até existir OAuth Microsoft real.

## 2. Projetos e recursos aproveitáveis

| Projeto/recurso | O que faz | Problema que resolve | Como esta fábrica usa | Limite principal |
|---|---|---|---|---|
| [Importação Power BI do Genie Code](https://docs.databricks.com/aws/en/dashboards/manage/import-bi) | Importa PBIT/TMDL para AI/BI e metric views, individualmente ou em lote; permite revisão conversacional e screenshots | Cria o destino nativo sem reconstruir manualmente toda a semântica | Rota recomendada para AI/BI quando houver PBIT e modelo legível | Não aceita PBIX diretamente; exige recursos de IA parceira; conversão e números precisam de revisão |
| [pbi-aibi-converter](https://github.com/databricks-solutions/technical-services-solutions/tree/main/data-warehousing/pbi-aibi-converter) | Converte PBIP zipado em `.lvdash.json`, com parsing, LLM, validação e Lakeview API | Acelera a transformação de visuais PBIP em dashboards AI/BI | Referência de mapeamentos e arquitetura para uma etapa futura de geração AI/BI | Visuais customizados, mapas, cross-filtering e DAX exigem adaptação; o exemplo publica com service principal e não deve ser transplantado para nosso fluxo OAuth/OBO sem revisão |
| [aibi-migration-map](https://github.com/databricks-solutions/technical-services-solutions/tree/main/aibi-migration/aibi-migration-map) | Aceita PBIT/PBIX e produz `mapping.yaml` e HTML de desenho-alto; roteia para Lakeview, Genie, App ou SQL Alert | Ajuda a planejar o destino antes da conversão | Referência para nossa matriz de destino e blueprint | Em PBIX com `DataModel` binário, não recupera todo o modelo/DAX; não mede fidelidade ou esforço completo |
| [powerbi-analyzer](https://github.com/databricks-solutions/powerbi-analyzer) | Executa 42 regras sobre PBIX, PBIP, workspace e Databricks; gera Markdown/HTML | Auditoria de prontidão e riscos de migração | Fonte para futuras regras de avaliação | É auditoria, não reconstrução |
| [powerbi-on-databricks-migration-accelerator](https://github.com/databricks-solutions/powerbi-on-databricks-migration-accelerator) | Repoint de fontes Power BI para Databricks SQL | Mantém relatórios no Power BI usando Databricks como origem | Alternativa quando o objetivo é trocar a fonte, não sair do Power BI | Declara explicitamente que não converte para metric views ou AI/BI |
| [databrickslabs/dbldatagen](https://github.com/databrickslabs/dbldatagen) | Geração Spark determinística de dados sintéticos, distribuições, relacionamentos e grandes volumes | Testar modelo, joins e carga sem dados sensíveis | Adaptador gerado a partir da seleção Power BI, com volume separado da amostra local e `WRITE_TO_UC=False` | Script gerado e sintaxe validada; execução no Databricks, custos e desempenho não foram medidos; Databricks Labs não oferece SLA |
| [pbixray](https://github.com/Hugoberry/pbixray) | Biblioteca MIT multiplataforma para modelo, DAX, M, relacionamentos, RLS/OLS e dados VertiPaq | Extrai modelo de PBIX sem Power BI Desktop | Candidato a adaptador opcional para ampliar PBIX legado | Não lê a camada de relatório/visuais, não avalia DAX e não suporta PBIT/PBIP; dados exigem tratamento de sensibilidade |
| [pbi-tools](https://github.com/MAQSoftware/pbi-tools) | Extrai e trabalha com artefatos Power BI e projetos | Engenharia e automação de arquivos Power BI | Alternativa de extração em ambientes compatíveis | Modelo PBIX depende de Windows/Desktop e APIs não documentadas; não é a base multiplataforma deste MVP |
| [Power BI Desktop Projects](https://learn.microsoft.com/en-us/power-bi/developer/projects/projects-overview) | Formato PBIP com PBIR e TMDL legíveis | Preserva relatório e modelo em formato aberto de projeto | Entrada preferida para análise determinística | Exige exportação/salvamento pelo Power BI Desktop ou API |
| [Fabric Report getDefinition](https://learn.microsoft.com/en-us/rest/api/fabric/report/items/get-report-definition) e [Semantic Model getDefinition](https://learn.microsoft.com/en-us/rest/api/fabric/semanticmodel/items/get-semantic-model-definition) | Retornam partes PBIR/TMDL em Base64 | Leitura online autorizada de relatório e modelo | Base para o futuro conector de link | Exige identidade, consentimento e permissões Microsoft; link sozinho não autoriza |
| [Power BI Export Report](https://learn.microsoft.com/en-us/rest/api/power-bi/reports/export-report) | Exporta PBIX pelo serviço | Obtém arquivo quando o download é permitido | Fallback do conector online | Há restrições para Direct Lake, atualização incremental, modelos grandes, deployment Git e outras configurações |
| [Power BI como fonte externa de ontologia Genie](https://docs.databricks.com/aws/en/genie/genie-ontology/external-knowledge-sources/power-bi) | Lê definições de modelo/relatório como conhecimento externo | Reutiliza semântica e linhagem no Genie | Opção complementar para governança e ontologia | Não equivale a portar papéis/membros RLS nem a reconstruir todos os visuais |
| [power-bi-on-databricks-quickstarts](https://github.com/databricks-solutions/power-bi-on-databricks-quickstarts) | Reúne 18 frentes para manter Power BI sobre Databricks SQL: DirectQuery/Dual/Import, partições, paralelismo, agregações, parâmetros M, PK/integridade referencial, conexões privadas, pushdown, collations, OAuth M2M, conexões, time intelligence e Top N | Otimiza desempenho e conectividade sem reescrever a apresentação | Base da rota **Manter Power BI + Databricks SQL** | Não converte o relatório; cada mudança exige reconciliação de números, RLS, atualização e desempenho |
| [databrickslabs/kasal — migração semântica Power BI](https://github.com/databrickslabs/kasal) | Extrai TMDL/Admin Scanner/DAX, considera referências visuais, gera YAML/SQL de UC Metric Views e oferece dry-run/validação | Acelera a transferência da camada semântica para o Unity Catalog | Referência para a etapa futura DAX → metric views e validação | A própria documentação mantém a camada visual no Power BI, diferencia RLS e prevê trabalho humano; percentuais divulgados são alegações de cenários específicos, não resultado deste projeto |
| [databricks-forge](https://github.com/databricks-solutions/databricks-forge) | Enriquece casos de uso com sobreposição de tabelas, medidas e relatórios Fabric e gera ativos Databricks | Ajuda a planejar modernização e reutilização de ativos | Inspira avaliação de cobertura e priorização | Não é um conversor de relatórios Power BI nem garante paridade visual |
| [gustocezar/fabrica-agentica-databricks](https://github.com/gustocezar/fabrica-agentica-databricks) | Referência com revisão de fontes/métricas/períodos, autorização humana antes da consulta, galeria React+HTML, persistência e evidências/smoke tests; revisão observada `d0ae6fef9b55164ecff0e123d3811327c3b9d1b8` | Organiza decisão humana, apresentação e rastreabilidade da fábrica | Ideias para fases futuras de revisão, evidências e smoke tests | Lakebase/Volume e novos fluxos de autorização não foram incorporados a este incremento; não é prova de compatibilidade ou produção |

**Licenças:** o conversor `technical-services-solutions` usa Databricks License, não MIT. Esta implementação usa-o como referência, não como código copiado. `pbixray` e `@pbip-tools/tmdl-parser` são MIT. O pacote TMDL é usado somente com `parseTmdl` e `detectFileType`; seus serializers não são usados porque a versão instalada emite aviso de possível perda de conteúdo ao serializar arquivos PBIP.

## 3. Arquitetura implementada

```mermaid
flowchart LR
  U[Usuário autenticado] --> M{Origem}
  M -->|PBIX / PBIT / ZIP / pasta PBIP| F[Upload único ou lote]
  M -->|Link Power BI| L[Validação da URL]
  L --> O[OAuth Microsoft: pendente]
  F --> B[BFF: leitura seletiva em memória]
  B --> R[PBIR ou Layout legado]
  B --> S[DataModelSchema / model.bim / TMDL]
  R --> C[PowerBIReportSpec + Assessment]
  S --> C
  C --> I[Baseline + fingerprint + big numbers]
  I --> X[Matriz de homologação]
  X -->|Divergência estrutural| Q[Correção e nova tentativa]
  Q --> X
  X -->|Valores| E[Evidências Power BI x destino]
  C --> V[Cobertura por componente]
  C --> P[Prévia React estrutural]
  C --> H[Blueprint HTML offline]
  C --> A[Sete planos de destino e coexistência]
  C --> J[Download JSON para outra LLM/agente]
  A --> N[Rotas Power BI, AI/BI, embedding, Genie e híbrida]
  P --> D[Adaptadores de dados governados: fase futura]
```

### Separação entre estrutura e dados

`PowerBIReportSpec` possui `analysisMode: 'structural'` e `containsData: false`. O contrato inclui definições e expressões, mas não linhas do relatório. Opcionalmente, **Planejar e simular** cria uma `PowerBIMigrationPlan` e uma `DashboardSpec` distinta, marcada `source: 'synthetic'`, somente com massa fictícia. A produção governada nunca reutiliza esses números como evidência real; a separação evita confundir uma prévia convincente com uma migração homologada.

### Assessment, baseline e homologação

Cada importação acrescenta `assessment` ao `PowerBIReportSpec`. A baseline possui `baselineId` e `sourceFingerprint` SHA-256 calculados sobre relatório e modelo, sem nome do arquivo ou timestamp. Assim, duas versões com a mesma estrutura compartilham fingerprint; qualquer mudança estrutural exige uma nova comparação.

Os indicadores reúnem medidas DAX e cartões/big numbers visuais não associados a uma medida legível. As contagens de regras separam filtros, colunas calculadas e permissões RLS; joins correspondem aos relacionamentos recuperados. DataModel binário presente é apenas um sinal de pacote incorporado, não prova de que existam dados utilizáveis nem permissão para lê-los.

A homologação compara páginas, visuais, descrições, big numbers, tabelas, joins, indicadores, regras, papéis e linhagem. O resultado de cada verificação é `passed`, `divergent`, `pending` ou `not-applicable`. O estado geral é:

- `approved-scope`: todas as verificações aplicáveis passaram, inclusive os valores para os quais a cobertura era obrigatória; a aprovação continua limitada às evidências fornecidas.
- `awaiting-evidence`: não há divergência, mas faltam pares de valores ou outra evidência.
- `divergent`: existe ao menos uma diferença ou um identificador desconhecido.

Para valores, a interface gera `PowerBIValueEvidence` com uma observação por indicador. `sourceValue` e `targetValue` começam como `null`, que significa **não informado**, nunca zero. O usuário preenche os valores observados no original e no destino no mesmo contexto de filtro, período, moeda e identidade, além das tolerâncias absoluta e relativa. Ao importar o JSON, o motor compara cobertura e diferenças automaticamente.

Divergências estruturais disparam reconstrução do candidato a partir da baseline e nova matriz, limitada a três tentativas por execução. Para divergência numérica, o sistema classifica hipóteses — filtro, join, duplicidade, escala, sinal, agregação ou perda de registros — e aguarda nova execução do destino e nova evidência. Não é permitido copiar `sourceValue` para `targetValue` como correção.

O histórico conserva até 20 tentativas na tela e no JSON de homologação baixado. Não há persistência em banco nesta etapa; recarregar a página encerra essa memória. A aquisição autônoma dos valores via Power BI online, DAX ou VertiPaq continua pendente.

### Linhagem Power BI ↔ Databricks e recomendações

`PowerBIMigrationAssessment` v2 transforma as fontes Databricks já extraídas de M/SQL em `databricksLineage`. Cada item relaciona a tabela do Power BI a `catalog`, `schema`, `table` e, quando os três existem, `fullyQualifiedName`. `mappingStatus=complete` significa somente que o nome triplo foi recuperado do arquivo. Todo item começa com `unityCatalogStatus=not-verified`: o laboratório não consulta o Unity Catalog e não declara existência, owner, certificação ou privilégio.

A recomendação de governança orienta validar esses objetos com identidade autorizada e, se couber, configurar a integração oficial de metadados Power BI para representar relatórios downstream. Essa integração usa seu próprio modelo de autenticação para metadados e não substitui OAuth/OBO por usuário nas consultas deste app.

`buildPowerBIRecommendations()` gera propostas determinísticas, sem chamada a LLM e sem executar mudanças. Performance considera DirectQuery, fontes Databricks e densidade de visuais; governança cobre lacunas, UC e aceite; ontologia trata medidas, relacionamentos, metric views e conceitos; segurança trata RLS/OLS, grupos, menor privilégio e acesso negado. Cada recomendação contém prioridade, justificativa, ação, evidências e referência oficial.

### Comparativo de desempenho por evidências

O BFF registra `analysisDurationMs`, que mede somente a análise estrutural do arquivo. Esse valor não é apresentado como ganho nem como abertura do Power BI/destino.

`shared/powerbi-performance.ts` gera `PowerBIPerformanceEvidence` com `baselineId`, rótulos das versões e observações para `report:open` e cada visual. Cada observação aceita duração total de origem/destino, DAX opcional, contexto e tolerâncias. O parser limita a entrada a 1.000 observações, exige IDs conhecidos e únicos, durações finitas entre 0 e 86.400.000 ms e a baseline correta. Ausência é `null`, nunca zero.

A tolerância padrão é `max(20 ms, 2% da maior duração)`. O comparativo classifica `improved`, `regressed`, `unchanged` e `pending`; `(origem - destino) / origem` produz percentual positivo quando o destino é mais rápido. Origem zero não gera percentual. A soma inclui somente pares preenchidos e não deve ser interpretada como tempo total de abertura quando há paralelismo.

Nesta etapa, o JSON exportado diretamente pelo Performance Analyzer não é interpretado. Os tempos devem ser transcritos para o modelo canônico e medidos no destino em contexto equivalente. O comparativo de performance não altera nem substitui a homologação de valores, estrutura ou segurança.

### Cobertura por componente

Cada componente recebe um estado:

- `extracted`: a definição foi recuperada; não implica equivalência funcional.
- `partial`: há informação útil, mas cobertura ou interpretação incompleta.
- `unavailable`: não ficou legível no pacote analisado.
- `requires-api`: depende de conexão, identidade ou API autorizada.

Relatório, visuais, formatação, filtros, modelo, DAX, relacionamentos, RLS, linhagem e dados são avaliados separadamente. A porcentagem dos destinos mede somente **tipos visuais com mapeamento inicial**, não fidelidade numérica ou de interações.

## 4. Formatos e limites

| Entrada | Relatório | Modelo semântico | Observação |
|---|---|---|---|
| PBIX | PBIR ou `Report/Layout` legado | Metadados do `DataModel`: tabelas, medidas, M, relacionamentos e RLS | Sem linhas de dados; arquivo criptografado ou ligado a modelo publicado não é lido |
| PBIT | PBIR ou legado | `DataModelSchema` quando presente | Melhor entrada para o caminho nativo AI/BI |
| ZIP ou pasta de PBIP | PBIR: `definition/pages`, `visuals`, `report.json` | TMDL e `model.bim` | Selecionar projetos `.Report` e `.SemanticModel`; somente definições entram no pacote, sem credenciais/caches |
| Link Power BI/Fabric | Não lido nesta versão | Não lido nesta versão | A rota informa a dependência de OAuth; não simula sucesso |

### Limites de segurança do upload

- Extensões permitidas: `.pbix`, `.pbit`, `.zip`.
- Arquivo: 100 MB.
- Até 6.000 entradas ZIP.
- Até 12 MB por parte selecionada e 48 MB no total de definições.
- Apenas partes de relatório, modelo, TMDL e temas são extraídas.
- O `DataModel` é descomprimido em blocos; só o catálogo de metadados fica em memória, com limite de tamanho. Dados das tabelas são descartados.
- Sessão obrigatória, mesma origem e rate limit específico de 24 importações por IP a cada 5 minutos.
- Lote no navegador: até 12 relatórios/projetos, 6.000 arquivos e 300 MB por seleção; cada item usa o mesmo endpoint autenticado.
- O arquivo não é persistido nem registrado em logs.

## 5. Matriz de reconstrução

| Critério | Manter Power BI + Databricks SQL | AI/BI + metric views | AI/BI publicado/incorporado | React + BFF | HTML offline | Genie + ontologia | Transição híbrida |
|---|---|---|---|---|---|---|---|
| Melhor uso | Conservar o relatório e modernizar fonte/desempenho | Destino nativo e semântica reutilizável | BI nativo dentro de portal ou por link | Experiência, marca e interações próprias | Revisão estrutural e distribuição offline | Perguntas com terminologia do modelo | Migração incremental com continuidade |
| Caminho atual | Plano de repoint/otimização | Plano e link para importação nativa | Plano de publicação/embedding | **Prévia estrutural navegável** | **Blueprint estrutural para download** | Plano de conhecimento externo | Plano de etapas e aceites |
| Dados conectados | Não alterados por esta UI | Não criados por esta UI | Não criados por esta UI | Não conectados nesta etapa | Ausentes intencionalmente | Não configurados | Depende das rotas escolhidas |
| DAX e interações | Permanecem no Power BI; validar após mudanças | Conversão agêntica exige revisão | Herda o AI/BI previamente aceito | Expressões preservadas; tradução/reconciliação futuras | Não avaliado | Semântica reutilizada; páginas não recriadas | Congelar baseline e reconciliar por etapa |
| Governança | Identidade/licenciamento Microsoft + Databricks | Unity Catalog após configuração/testes | Tokens, domínio, identidade e RLS externa | OAuth/OBO futuro; RLS/OLS reprojetados | Sem autenticação/revogação; blueprint sem dados | Permissões Genie/UC; não migra membros RLS | Dois ambientes temporários e critérios de saída |
| Principal vantagem | Menor reescrita e preservação visual | Menor caminho para produto nativo Databricks | Reutilização sem duplicar consultas no front-end | Maior personalização | Arquivo único, offline e sem dependências | Camada conversacional complementar | Reduz risco da migração única |
| Principal limite | Mantém custos/operação do Power BI | PBIX precisa virar PBIT/PBIP; sem paridade garantida | Depende de um AI/BI válido e integração segura | Maior esforço de engenharia e operação | Não é o relatório convertido nem atualiza dados | Não reconstrói visuais/interações | Duplicidade temporária de custos e divergências |

### Recomendação automática inicial

- Linhagem Databricks identificada: **manter Power BI + Databricks SQL** é recomendado para continuidade; ainda é possível escolher qualquer outra rota.
- PBIT com modelo legível: **AI/BI recomendado**, React condicional.
- PBIP ou PBIX com modelo legível, sem PBIT pronto: **React recomendado para engenharia customizada**, AI/BI condicional.
- PBIX sem modelo legível: caminhos limitados até exportar PBIT/PBIP ou ampliar a extração.
- AI/BI incorporado, Genie/ontologia e transição híbrida: planos condicionais aos requisitos de integração, semântica e operação.
- HTML: sempre apresentado como blueprint nesta etapa, nunca como conversão governada.

A porcentagem exibida em todas as rotas mede somente tipos visuais com mapeamento inicial. Ela não mede dados, DAX, fidelidade visual, RLS ou esforço total.

## 6. API adicionada

| Método e rota | Autenticação | Resultado |
|---|---|---|
| `POST /api/powerbi/import?filename=relatorio.pbit` | Sessão + mesma origem + rate limit | Recebe `application/octet-stream`; retorna `PowerBIReportSpec` |
| `POST /api/powerbi/online` | Sessão + mesma origem | Valida URL HTTPS de `app.powerbi.com` ou Fabric; retorna 501 até OAuth Microsoft ser configurado |

Erros específicos incluem arquivo vazio, extensão inválida, ZIP inválido, excesso de tamanho/complexidade e definição não encontrada. O middleware não devolve stack nem conteúdo interno ao cliente.

## 7. O que ainda não está implementado

1. OAuth Microsoft, consentimento e chamadas `getDefinition`/Export para links privados.
2. Leitura das linhas de dados guardadas no PBIX. Só a definição do modelo é lida.
3. Conversão de DAX e busca de resultados **dentro desta aba**; a matriz compara evidências fornecidas. As duas coisas existem nos comandos `powerbi:*` e no kit, com a lista do que não converte.
4. Execução de Power Query e resolução de credenciais/fontes.
5. Geração/publicação AI/BI a partir desta interface.
6. Consultas React governadas ligando campos e medidas a datasets reais; a prévia sintética já funciona localmente e não é um adaptador de produção.
7. Leitura dos membros dos papéis. A regra de acesso por linha é convertida quando pode ser lida por inteiro; quem entra em cada grupo é informado pela pessoa.
8. Bookmarks, drill-through, tooltip pages, cross-filtering, visuais customizados e formatação avançada.
9. Aceite com um PBIX real fornecido pelo usuário e com um tenant Microsoft real.

Essas lacunas impedem chamar o laboratório de “conversor completo” ou prometer paridade visual/numérica.

## 8. Validação desta etapa

### Fixtures públicos Databricks

Os arquivos `BakehouseReport.pbit` e `Simple_BakehouseReport.zip`, obtidos do `technical-services-solutions`, foram analisados localmente. Ambos produziram:

- 1 página e 11 visuais;
- 6 tabelas e 51 colunas;
- 1 medida e 5 relacionamentos;
- nenhum papel RLS explícito;
- nenhum dado incorporado ao contrato.

Os arquivos ficam em `artifacts/powerbi/`, ignorados pelo Git, e não são apresentados como relatório do usuário.

### Testes automatizados e aceite visual

A regressão daquele incremento executou **93 testes aprovados**, lint, build e `npm audit` com 0 vulnerabilidades conhecidas. O Chrome offline manteve três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e nenhuma requisição HTTP/HTTPS. O build conserva o aviso conhecido de chunk ECharts acima de 500 kB.

Os testes cobrem PBIT/PBIR, PBIX legado UTF-16LE, PBIP/TMDL, DAX, RLS, relacionamentos, linhagem sem endpoint, ZIP inválido, extensão incorreta, autenticação da API, link não configurado, escape e CSP do blueprint. Os novos casos verificam baseline determinística, big numbers, cobertura pendente, valores aprovados/divergentes, diagnóstico de escala e perda de registros, correção estrutural em dois ciclos, evidência inválida/desconhecida, agrupamento de pasta PBIP e limites/falhas do lote.

No app local, os uploads PBIT e PBIP foram navegados em páginas/visuais, cobertura, sete destinos e modelo/linhagem. Os downloads JSON e HTML foram realizados pelo navegador e inspecionados: `kind=PowerBIReportSpec`, `containsData=false`, sete targets e CSP `connect-src 'none'`. O link fictício com formato válido exibiu a pendência de OAuth Microsoft esperada.

O aceite ampliado do assessment gerou oito cartões e três indicadores, baixou o modelo de valores, detectou uma divergência sintética 100 × 50 e apresentou diagnóstico de perda de registros/filtro/relacionamento. Uma nova evidência produziu `approved-scope` e três tentativas no download da matriz. Um lote PBIT + cópia + PBIP apresentou três entradas, duas fingerprints e um grupo de duas possíveis versões. Uma pasta PBIP com 25 definições e um `localSettings.json` gerou uma baseline, zero falhas e um auxiliar ignorado. Os valores usados na homologação são sintéticos e não foram adquiridos do Power BI.

Viewports de 1440, 1024, 768 e 375 px não apresentaram overflow horizontal. O novo fluxo não gerou erros JavaScript nem respostas HTTP ≥400. Capturas e downloads estão em `artifacts/acceptance/`, fora do Git, e o aceite completo está nas seções 11 e 12 de `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`.

O incremento local de assessment v2 foi verificado separadamente em 18 de dezembro de 2026. PBIT e PBIP exibiram seis recomendações, seis linhagens Databricks com **UC não verificado** e 12 observações de performance. Uma evidência sintética classificou 2 ganhos, 1 regressão, 1 equivalência e 8 pendências (3.500 ms → 2.740 ms; +21,7% somente na massa fictícia), sem preencher ausências com zero. O aceite detectou e corrigiu a perda de estado ao trocar de abas; na repetição, tempos e resumo permaneceram. Em 1440/375 px não houve overflow da página, a importação monitorada respondeu HTTP 200 e o console ficou sem erros. Detalhes na seção 14 do aceite. Este incremento não foi publicado no Apps e não mediu desempenho real.

### Publicação e verificação no Databricks Apps

Em 17 de dezembro de 2026, o bundle foi validado e o incremento foi publicado no app `text-to-dashboard` existente. Foram enviados 26 arquivos, sem remoções e sem criar, alterar ou remover recursos de nuvem. O app iniciou, o tráfego foi comutado e workspace, Genie Space, escopo `genie`, marca padrão e quatro perguntas Bakehouse foram preservados.

Pela interface publicada, o PBIT gerou baseline `5b1633268bcb97b8`, o inventário estrutural esperado e estado **Aguardando evidências**. A importação de uma evidência sintética resultou em **Escopo homologado**, validando a matriz publicada somente para essa massa de teste. O lote PBIT + PBIP gerou duas baselines, zero grupos de versões e zero falhas; ambos permaneceram sem dados. Os detalhes e os limites estão na seção 13 do aceite. Não houve aquisição autônoma de números, conexão de dados ou homologação de um relatório empresarial real.

## 9. Próximos incrementos recomendados

1. **Fidelidade de extração:** feito sem `pbixray`; o app lê o modelo do PBIX (PBI-013).
2. **Conector online:** OAuth Microsoft por usuário, `getDefinition` e Export; consentimento e logs sem tokens.
3. **Semântica:** feito com dados fictícios; falta um relatório real.
4. **AI/BI:** gerar artefato nativo ou acionar o conversor em ambiente controlado, mantendo confirmação antes de publicar.
5. **Dados React:** datasets governados, métricas revisadas, RLS/OLS e testes com duas identidades.
6. **Aceite visual:** screenshots do original e do destino, matriz de diferenças por página/visual e aprovação do usuário.

## 10. Referências técnicas complementares

- [PBIR — formato de relatório em projetos Power BI](https://learn.microsoft.com/en-us/power-bi/developer/projects/projects-report)
- [TMDL — modelo semântico em projetos Power BI](https://learn.microsoft.com/en-us/power-bi/developer/projects/projects-dataset)
- [RLS no serviço Power BI/Fabric](https://learn.microsoft.com/en-us/fabric/security/service-admin-row-level-security)
- [Lakeview API — `serialized_dashboard`](https://docs.databricks.com/api/lakeview/v1/dashboard)
- [Repositório `@pbip-tools/tmdl-parser`](https://github.com/iamahlramz/pbip-tools)

As capacidades de produtos e APIs mudam. Antes de uma implantação futura, revisar as páginas oficiais e as versões efetivamente disponíveis no workspace/tenant.


## 11. Migração sem fontes, aprimoramento e gêmeo sintético

A aba **Planejar e simular** amplia o laboratório sem alterar o `PowerBIReportSpec` original. O usuário pode trabalhar somente com PBIX/PBIT/PBIP e metadados; não é necessário possuir acesso às tabelas de origem para planejar, selecionar artefatos e testar a apresentação.

### 11.1 Acesso declarado, sem conexão silenciosa

| Modo | Capacidade atual |
|---|---|
| `metadata_only` | Engenharia reversa das definições legíveis; nenhuma origem consultada. |
| `embedded_data` | `DataModel` é tratado apenas como candidato a dados Import; a definição do modelo é lida, as linhas de dados não. |
| `live_readonly` | Registra necessidade de OAuth e conector online; nenhuma conexão foi configurada ou aberta. |
| `live_full` | Registra plano de leitura/escrita controlada; exige autorização separada e não executa publicação. |

Escolher um modo não concede acesso nem muda permissões. A evidência do plano permanece `syntheticOnly: true` enquanto não houver um adaptador real validado.

### 11.2 Estratégias e destinos

| Estratégia | Comportamento |
|---|---|
| **Migrar como está** | Conserva todo o escopo legível e a baseline; o layout da simulação não altera o original. |
| **Migração seletiva** | Permite escolher páginas, visuais e medidas. O fechamento inclui DAX referenciado, colunas, tabelas, filtros, joins e RLS aplicável. |
| **Migrar e aprimorar** | Mantém o original e declara novas medidas/colunas para uma cópia PBIP/TMDL ou para o destino. |
| **Redesenhar com modelos** | Aplica um dos seis layouts existentes a uma seleção de artefatos. |

Destinos selecionáveis: React no Databricks Apps, React+BFF local/externo, HTML interativo offline, Databricks AI/BI e cópia Power BI em PBIP/TMDL. **A prévia React e o download HTML sintético estão implementados; AI/BI e alterações PBIP/TMDL continuam somente planejados.** Não existe regravação genérica de PBIX/PBIT binário.

### 11.3 Seleção e observabilidade

`shared/powerbi-migration.ts` gera `PowerBIMigrationPlan`, vinculado à `baselineId` e ao `sourceFingerprint`. A seleção registra itens automáticos, referências não resolvidas e avisos. Filtros do relatório acompanham qualquer seleção com páginas; dependências de novas colunas calculadas são analisadas antes dos joins. Aprimoramentos validam tabela, nome, expressão e colisões, sem mutar a baseline.

A amostra informa tabelas materializadas, linhas locais, medidas calculadas/não avaliadas e joins íntegros. Ausência de campo ou DAX não suportado permanece explícita; não se inventa um número para preencher o indicador.

### 11.4 Motor sintético e adaptador `dbldatagen`

`shared/powerbi-synthetic.ts` oferece dois níveis independentes:

1. **Amostra TypeScript local:** seed reproduzível dentro desse motor, no máximo 200 linhas por tabela, valores numéricos/categóricos/booleanos/datas, nulos e casos-limite. Relacionamentos selecionados recebem chaves compatíveis e verificação de órfãos.
2. **Plano Spark com `dbldatagen`:** script Python separado, volume configurável de 1 a 1 bilhão de linhas por tabela, quatro partições no artefato atual, catálogo/schema isolados e `WRITE_TO_UC = False`. A escrita exige mudança manual consciente pelo operador; o app não cria recursos.

A seed é repetível **dentro de cada motor**. A amostra TypeScript e o Spark não prometem gerar valores idênticos entre si. O volume de performance no plano não é materializado integralmente no navegador. O script teve somente a sintaxe validada localmente com `python -m py_compile`; PySpark/`dbldatagen` não foram instalados e nenhuma carga foi executada no Databricks.

O avaliador local reconhece apenas `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `DISTINCTCOUNT` e `COUNTROWS` sem filtros. `CALCULATE`, contexto de filtro, time intelligence e DAX complexo ficam preservados e marcados para revisão. Novas colunas calculadas recebem valores fictícios para visualização, sem executar sua expressão. Esses resultados não constituem tradução DAX→SQL, que é feita em outro caminho.

### 11.5 Evidência e limites de homologação

- Estrutura, layout, seleção, integridade referencial sintética e testes funcionais podem ser exercitados sem as fontes.
- Valores reais, RLS/OLS de produção e desempenho real **não podem ser homologados** sem dados/serviço original e identidades autorizadas.
- O perfil de carga permite benchmark sintético controlado, não comprova ganho sobre produção.
- O HTML sintético é offline, copiável e sem revogação; sua etiqueta de dados fictícios não o torna apropriado para decisão empresarial.
- Para homologar depois, usar a matriz existente com origem/destino no mesmo filtro, período, moeda e identidade. Nunca copiar números sintéticos para `sourceValue` ou `targetValue` como se fossem evidências reais.

### 11.6 Verificação local deste incremento

A regressão executou **93 testes aprovados**, lint, build, `npm audit` com 0 vulnerabilidades conhecidas e Chrome offline. Os novos testes cobrem estratégias, seleção recursiva, filtros, joins/RLS, colisões de campos, modos de acesso, reprodutibilidade, DAX suportado/não suportado, volume, script e entradas inválidas.

No Chrome, o fixture PBIT percorreu migração completa, seletiva, aprimoramento, redesenho e performance. Foram baixados plano JSON, amostra JSON, script Python e HTML interativo; o HTML abriu offline com gráfico e etiqueta sintética. Desktop 1440 px e mobile 375 px não apresentaram overflow da página, console ou respostas HTTP com erro. A captura do HTML revelou e corrigiu a mensagem genérica de truncamento para distinguir amostra local de limite do BFF. Evidências estão em `artifacts/acceptance/powerbi-migration/`, fora do Git. Não houve deploy, execução Spark, publicação AI/BI ou alteração de PBIP.
