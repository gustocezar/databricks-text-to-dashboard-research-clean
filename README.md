# Databricks Text-to-Dashboard

Pesquisa, arquitetura e MVP controlado para transformar pedidos em linguagem natural em dashboards React interativos e relatórios HTML autocontidos, usando Databricks Genie, SQL warehouse e Unity Catalog.

**Versão atual:** `0.2.0` · [notas da versão](CHANGELOG.md) · [apresentação em PPTX](apresentacoes/text-to-dashboard-v020/text-to-dashboard-v020.pptx) · [módulos e comandos em PPTX](apresentacoes/modulos-e-comandos/modulos-e-comandos.pptx) · [conceitos para executivos, animada, em HTML](apresentacoes/conceitos-executivo/conceitos-executivo.html) · [tempo e commits em PPTX](apresentacoes/esforco-tempo-e-commits/esforco-tempo-e-commits.pptx) · [fonte editável](apresentacoes/text-to-dashboard-v020/text-to-dashboard-v020.pptd)

## Entregáveis principais

- O [MVP React + BFF](app/README.md) implementa pergunta em texto livre, três recomendações visuais, seis modelos de dashboard, modo demonstração, OAuth/OBO + Genie, Databricks Apps e exportação HTML interativa. A v0.2.0 foi publicada no Apps e revalidada com as mesmas quatro perguntas reais e uma identidade; as correções AF-01 a AF-04 foram confirmadas nesses casos controlados.
- O estúdio de apresentações, **publicado e validado no Databricks Apps**, deriva cinco narrativas do mesmo resultado: Números & indicadores, Storytelling técnico, Mista, Diretoria/executiva e Defesa de indicador, com tons de avanço ou risco. Ele aponta outliers por 1,5 × IQR, não inventa causalidade ou metas e baixa HTML navegável/imprimível em PDF, sem nova consulta. Não é PPTX.
- O [laboratório Power BI → Databricks](docs/POWERBI-PARA-DATABRICKS.md), publicado e verificado no Databricks Apps em 17/12/2026, adiciona upload único ou em lote por pasta de PBIX/PBIT/PBIP, assessment com baseline e impressão digital, observabilidade de tabelas/joins/regras/indicadores/big numbers, matriz de homologação com ciclos de correção e reconciliação de evidências de valores, além da prévia React, blueprint HTML offline e **sete rotas de migração ou coexistência**. O incremento mais recente, publicado e verificado no Apps em 19/12/2026, acrescenta recomendações, linhagem UC candidata, comparativo de tempos, o estúdio **Planejar e simular** e a integridade visual com nomes longos. O app também lê o modelo dentro do PBIX e entrega um [projeto editável](docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md). Dados reais na interface, link online e publicação AI/BI permanecem pendentes.
- O [kit do Power BI ao Databricks](kit-databricks/LEIA-ME.md) roda no Windows do trabalho, sem Node nem administrador: a pessoa responde às telas, sem editar arquivo de configuração, e o kit converte as medidas, recria o relatório para o Power BI Desktop, em HTML e como projeto React, e compara números e tela com o login dela. Também cria um catálogo com oito modelos modernos e animados, do executivo ao operacional, que não substitui a versão fiel. O resultado sai visual por visual em `prova-por-visual.html`. O [guia para a TI](kit-databricks/PARA-A-TI.md) explica como revisar e assinar.
- A [conversão do Power BI para o Databricks](docs/POWERBI-LINHAGEM-SQL-E-GENIE.md) segue cada medida até a coluna de origem, converte DAX em SQL e metric views e compara tudo com o Power BI. O que não converte sai com o motivo. As respostas da Genie recebem um selo que diz se a consulta já foi conferida.
- O [Power BI as Code](docs/POWERBI-AS-CODE-EVIDENCIAS.md) altera uma cópia PBIP sintética: medidas, tabela, coluna calculada, relacionamento e sete tipos de visual, com baseline/fingerprint, diff, hashes, leitura de retorno, idempotência e rollback. Passou em macOS, Docker, runner Windows e, com dados fictícios, no Power BI Desktop. O [handoff](docs/PLANO-POWERBI-AS-CODE-HANDOFF.md) mantém os gates de MCP, demais visuais e relatórios reais; os comandos e o protocolo de usabilidade estão no [roteiro de validação externa](docs/ROTEIRO-VALIDACAO-EXTERNA.md). Filtros, temas e interações novos ainda não são criados por código.
- O [plano de evolução da versão madura](docs/PLANO-EVOLUCAO-VERSAO-MADURA.md) consolida as pendências de produto, governança, Power BI e harness em ondas com gates: integração/CI, aceite real P1, GOV-001, aquisição/reconciliação, PBIP as Code, piloto PBI-A/B/C/D e execução Whyloom G04–C6. A versão termina com um relatório piloto aprovado; os outros relatórios, GOV-001 e Whyloom vêm depois. O documento separa validação local, aceite real, bloqueios e planejamento, sem autorizar deploy, provisionamento, campanha ou uso de dados empresariais.
- A [memória de erros e melhoria contínua](melhoria-continua/README.md) aplica o duplo diamante a problemas reais do projeto, com sintomas, causa raiz, tentativas, solução, prevenção, evidências e linha do tempo. Os agentes consultam essa base antes de investigar; `npm run history:search` localiza aprendizados e a validação do esquema integra testes e build.
- A [especificação de reconstrução](docs/ESPECIFICACAO-RECONSTRUCAO.md) reúne arquitetura, contratos, endpoints, fluxos OAuth/Genie, normalização visual, segurança, configuração, testes, limitações e referências para análise por outra LLM ou reimplementação.
- A [configuração assistida](docs/CONFIGURACAO-ASSISTIDA.md) oferece um assistente guiado (`npm run setup`) que consulta Apps, Genie e warehouses somente para leitura e recomenda um modo sem bloquear a escolha: Apps, React+BFF ou HTML permanecem disponíveis. Comandos diretos: `setup:apps`, `setup:local`, `setup:html`, `setup:no-cli` e `setup:auto`. Sem Databricks CLI, o assistente recomenda a melhor rota conhecida — Apps/BFF publicado, OAuth local pronto ou HTML — e mantém as alternativas. O modo automático verifica saúde, evita servidor duplicado, aplica fallback explícito e abre o navegador sem criar recursos. O [roteiro do Free Edition](docs/SIMULACAO-FREE-EDITION.md) orienta login, Genie, deploy e primeira consulta. As instruções para agentes estão em `AGENTS.md` e `.github/copilot-instructions.md`.
- O [guia de entrega e Teams](docs/ENTREGA-E-TEAMS.md) compara React local/externo, Apps, HTML, Genie oficial, Adaptive Card, Teams Tab e iframe. A fase implementada do Teams customizado recebe texto no bot externo e devolve cartão + link autenticado para revisar/gerar; não executa HTML/React na mensagem nem gera dados reais sem a interface.
- A [apresentação de conceitos](apresentacoes/conceitos-executivo/conceitos-executivo.html) mostra o valor do framework para quem não é técnico: 22 lâminas com fluxos animados, sem código, com objetivo, intenção e ganho de cada módulo e de cada passo. É um arquivo só, que abre no navegador sem internet; as setas avançam, F abre em tela cheia e N mostra as notas de quem apresenta.
- O [playbook do usuário](docs/PLAYBOOK-USUARIO.md) explica, sem jargões, como perguntar, escolher um modelo, interpretar KPIs e gráficos, exportar HTML e compartilhar dados com segurança.
- O [aceite funcional e de governança](docs/ACEITE-FUNCIONAL-GOVERNANCA.md) preserva as evidências das duas rodadas das quatro perguntas reais, os achados AF-01 a AF-06, as validações locais, a validação no Apps da v0.2.0 e a publicação/verificação do laboratório Power BI, além dos testes multiusuário ainda pendentes.
- O [relatório completo](relatorio-dashboards-html-databricks.md) analisa **205 repositórios públicos** das organizações `databrickslabs` e `databricks-solutions`, compara as alternativas e propõe arquiteturas com front-end separado e governança.
- O [catálogo funcional dos 205 repositórios](catalogo-funcional-repositorios-databricks.md) resume, projeto por projeto, situação, última atualização pública, capacidades documentadas, problema resolvido, impacto potencial e aderência ao texto-to-dashboard. Os impactos são hipóteses de valor, não resultados medidos.
- A [galeria interativa de modelos](galeria-modelos/README.md) permite escolher a apresentação antes da geração, comparando seis modelos e 18 gráficos com dados sintéticos.

## Fluxograma do projeto

![Fluxo animado com as jornadas de texto e Power BI, da entrada à prova por visual, atravessadas por identidade, reversibilidade e aceite humano](docs/assets/fluxo-projeto-animado.svg)

A visão animada separa as jornadas **texto → dashboard** e **Power BI → migração governada**, destacando os gates humanos e os limites das evidências. Ela respeita a preferência de movimento reduzido do sistema; sem animação, todo o conteúdo continua legível.

<details>
<summary><strong>Ver fluxograma técnico detalhado em Mermaid</strong></summary>

```mermaid
flowchart LR
  U[Usuário escreve uma pergunta] --> S[Sugestão de três modelos]
  T[Teams: cartão + link] --> S
  S --> C{Escolha humana do layout}
  C -->|dados reais| A[React + BFF local/externo ou Databricks Apps]
  C -->|demonstração| D[Dados sintéticos]
  A --> I[OAuth/OBO: identidade do usuário]
  I --> G[Databricks Genie Space/Agent]
  G --> W[SQL warehouse]
  W --> UC[Tabelas, views e permissões no Unity Catalog]
  UC --> G
  G --> N[Normalização e DashboardSpec validado]
  D --> N
  N --> R[Dashboard React interativo]
  R --> H[HTML autocontido e interativo]
  H --> O[Snapshot offline: filtros e pesquisa]
  R --> AP[Cinco narrativas locais + outliers + defesa de indicador]
  AP --> AH[HTML de lâminas: navegação e impressão em PDF]
  R --> F[Revisão de KPIs, gráficos, tabela, narrativa e SQL]
  P[PBIX, PBIT, ZIP ou pasta PBIP] --> PA[Assessment e baseline Power BI]
  PA --> PN[Mapa Power BI ↔ Databricks · UC não verificado]
  PA --> PM[Recomendações: performance, governança, ontologia e segurança]
  PA --> PS[PowerBIReportSpec + cobertura + fingerprint]
  PS --> PV[Matriz de homologação e ciclos de correção]
  PV --> PE[Evidências Power BI x destino]
  PS --> PF[Comparativo de abertura e visuais por evidências]
  PS --> PR[Prévia React sem dados]
  PS --> PH[Blueprint HTML offline]
  PS --> PB[Sete planos: Power BI, AI/BI, embedding, React, HTML, Genie e híbrido]
  PS --> MS[Planejar e simular: acesso, estratégia e seleção]
  MS --> SY[Gêmeo sintético + dependências + seis layouts]
  SY --> SR[Prévia React e HTML sintético]
  SY --> SD[Plano JSON + amostra + script dbldatagen sem escrita]
  MS --> MA[Plano UI para AI/BI e PBIP; escritor PBIP local separado]
  PL[Link Power BI] --> PO[OAuth Microsoft: pendente]
  P --> PP[Projeto PBIP editável]
  K[Kit no Windows do trabalho: PBIX + login da pessoa] --> KC[DAX para SQL e metric views]
  K --> KR[Réplica Power BI, HTML e projeto React]
  K --> KM[Catálogo: oito modelos modernos, com totais conferidos]
  KC --> K1[Parte 1: Databricks igual ao Power BI]
  KR --> K2[Parte 2: HTML igual ao original]
  K1 --> KV[prova-por-visual.html]
  K2 --> KV
  K1 --> KS[Espaço e selo da Genie, só com consultas aprovadas]
  KS --> G
```

</details>

**Fronteira de governança:** o navegador não recebe tokens Databricks nem client secret. No caminho real, o BFF consulta o Genie com a identidade do usuário. O HTML é uma cópia offline dos dados exibidos; não reautentica, não atualiza e não pode ser revogado depois do download.

## MVP React + Databricks

O diretório `app/` contém o MVP com React, ECharts e BFF Express. O usuário escreve uma pergunta, escolhe entre três modelos recomendados e recebe KPIs, gráficos, narrativa, tabela, SQL e perguntas de continuação. Cada dashboard pode ser baixado como **HTML autônomo e interativo**, com filtros locais e funcionamento offline. O modo demonstração usa dados sintéticos e não consulta o Databricks.

```bash
cd app
npm ci
cp .env.example .env
npm run dev
```

Abra `http://localhost:7100` e selecione **Explorar demonstração**. Se a porta estiver ocupada, o servidor escolhe outra em uma faixa limitada e mostra a URL real; no modo Apps, a porta da plataforma é preservada. Para habilitar a conexão real, use a configuração assistida ou preencha o `.env` com um OAuth App e um Genie Space. Tokens e client secret permanecem no BFF.

### Estado das evidências

- **Real, 16/12/2026 — histórico:** deploy no Databricks Apps e quatro perguntas Bakehouse concluídas com uma identidade. SQL, tabelas e narrativas foram coerentes, mas IDs, KPIs, ordenação e séries temporais geraram restrições AF-01 a AF-04.
- **Local, v0.2.0:** as quatro restrições foram corrigidas no normalizador e cobertas por regressões. A suíte tem **56 testes aprovados**; lint, build e abertura automática do HTML no Chrome offline também foram verificados.
- **Real, 17/12/2026 — v0.2.0:** o novo build foi publicado e as quatro perguntas foram repetidas com HTTP 200 e sem truncamento. IDs ficaram fora das medidas/KPIs, rankings foram ordenados e os KPIs agregaram 55.713, 18.960, 2.634 e 66.471 conforme o recorte. O trimestre de período único usou barras por produto; o HTML real abriu automaticamente e passou em pesquisa, filtro e ausência de rede.
- **Local, laboratório Power BI:** os exemplos públicos Bakehouse em PBIT e PBIP foram analisados com 1 página, 11 visuais, 6 tabelas, 51 colunas, 1 medida e 5 relacionamentos cada, sem dados. A regressão final aprovou **74 testes**, lint, build, `npm audit` e Chrome offline. Além das sete rotas e dos downloads JSON/HTML, o aceite cobriu baseline/fingerprint, divergência numérica sintética e reconciliação em três tentativas, lote com versões, pasta PBIP sem falhas e viewport de 375 px sem overflow; detalhes nas seções 11 e 12 do aceite.
- **Local, laboratório Power BI — incremento de recomendações e performance:** a regressão aprovou **81 testes**, lint, build e `npm audit`. PBIT e PBIP exibiram seis recomendações, seis linhagens Databricks e 12 observações de performance; a evidência sintética e a navegação entre abas foram verificadas em 1440/375 px, com importação HTTP 200 e console sem erros. Este incremento é local e ainda não substitui a versão verificada no Apps; o aceite com relatório empresarial real permanece em espera. Detalhes na seção 14 do aceite.
- **Databricks Apps, 17/12/2026 — laboratório Power BI:** o incremento foi publicado no mesmo app, sem alterar recursos, Genie, escopo, marca ou perguntas iniciais. O PBIT gerou a baseline `5b1633268bcb97b8` e o inventário estrutural esperado; uma evidência sintética resultou em **Escopo homologado**. O lote PBIT + PBIP produziu duas baselines e zero falhas. Essa verificação não usou dados conectados nem homologou números de um relatório real; detalhes na seção 13 do aceite.
- **Local, laboratório Power BI — planejamento e gêmeo sintético:** o estúdio percorreu migração completa, seletiva, aprimoramento e redesenho, além do perfil de carga. A regressão aprovou **93 testes**, lint, build e `npm audit`; o Chrome validou downloads, HTML sintético offline, viewports 1440/375 px e console/rede sem erros. O script `dbldatagen` passou na verificação de sintaxe, sem execução Spark ou escrita no UC. Este incremento permanece local e não homologa números, RLS ou desempenho reais. Detalhes na seção 15 do aceite.
- **Local, configuração Sem CLI e automática:** `setup:no-cli`, `setup:html` e o fallback do setup geral foram executados com `PATH` sem o Databricks CLI. O `setup:auto` detecta e testa as rotas na ordem Apps/BFF publicado → OAuth pronto → HTML, reutiliza servidor saudável e aplica fallback técnico explícito. O aceite real de `setup:auto --demo` respondeu HTTP 200 no health check e encerrou sem servidor remanescente. Não houve provisionamento, teste de URL publicada ou OAuth real. Detalhes nas seções 16 e 17 do aceite.
- **Local, integridade visual da migração Power BI:** nomes longos de páginas, visuais, KPIs e categorias deixaram de ser cortados por reticências; um inventário externo ao canvas preserva os nomes completos e o blueprint síncrono foi corrigido. React, blueprint e HTML offline foram verificados em 1440/375 px com 11 visuais, sem overflow horizontal nem erros de console. A regressão final aprovou **106 testes**, lint, build, `npm audit` e Chrome offline. Detalhes na seção 18 do aceite.
- **Local, narrativa HTML UX-001 — histórico:** o runtime passou a renderizar um subconjunto restrito de Markdown sem `innerHTML`; HTML bruto e links inseguros ficam como texto. A regressão daquela etapa aprovou **111 testes**, lint, build, `npm audit` e os aceites Chrome sintético e real em 1440/375 px, sem rede. O HTML real anterior foi preservado. Detalhes na seção 19 do aceite.
- **Databricks Apps, 20/12/2026 — variantes, narrativa e empacotamento:** após uma falha inicial de build diagnosticada como DEPLOY-005, o deployment `01f1fca3fd961d048448c173fab4636f` foi concluído sem alterar recursos ou permissões. A regressão aprovou **120 testes**. A consulta das 15:38 retornou cinco linhas e KPI 55.713; as seis versões mantiveram o snapshot e somente uma geração. O HTML analítico publicado passou sem rede e com narrativa em negrito, e o smoke de importação do Power BI passou sem regressão estrutural. UX-001, UX-002 e DEPLOY-005 estão `published`. Detalhes na seção 24 do aceite.
- **Databricks Apps, 20/12/2026 — apresentações e defesa de indicador:** cinco narrativas foram derivadas sem nova consulta, com outliers por 1,5 × IQR, dois tons de defesa e HTML navegável/imprimível em PDF. A regressão aprovou **131 testes**, lint, build e auditoria. O deployment `01f1fcd050ae1e6ebf4df5a6866fbb33` foi aceito com uma pergunta real, KPI 55.713, uma única geração e download sem runtime; o HTML real abriu offline em 1440/375 px sem overflow. A entrega não é PPTX e o aceite usa uma identidade. Detalhes nas seções 25 e 26 do aceite.
- **Local, 23/12/2026 — Power BI as Code P0 (histórico):** o cenário ENV-03 em macOS, sem MCP/Desktop, adicionou medida e cartão, atualizou uma expressão de indicador, preservou a origem e passou em preflight dos ponteiros PBIP/PBIR/PBISM, diff, leitura de retorno, idempotência e rollback. A regressão final aprovou **206 testes**, lint, build e `npm audit` sem vulnerabilidades conhecidas. Windows/Desktop, execução DAX, números, RLS e demais visuais continuam pendentes; consulte as [evidências P0](docs/POWERBI-AS-CODE-EVIDENCIAS.md).
- **Local, 23/12/2026 — portabilidade Power BI as Code:** a regressão com os novos testes de cenário aprovou **215 testes**, lint, build e `npm audit` no macOS e em ENV-09/Docker Linux/arm64. O P0 estrutural, a idempotência e o rollback passaram nos dois ambientes. Docker não substitui Windows/Desktop; DAX, números, RLS e relatórios reais continuam `not-run`. Detalhes nas [evidências Power BI as Code](docs/POWERBI-AS-CODE-EVIDENCIAS.md).
- **GitHub Actions, 23/12/2026 — Power BI as Code no Windows:** ENV-01 passou em runner Windows sem MCP/Desktop, com **216 testes**, lint, build, `npm audit` e o mesmo P0 estrutural. Desktop, DAX, números, RLS e relatórios reais continuam `not-run`. Detalhes nas [evidências Power BI as Code](docs/POWERBI-AS-CODE-EVIDENCIAS.md).
- **Local, 23/12/2026 — fluxo guiado Power BI:** o estúdio agora conduz acesso, estratégia, escopo, aprimoramentos quando aplicável, layout, simulação e revisão com confirmação obrigatória. O rascunho JSON pode ser baixado e retomado por escolha do usuário, com baseline/fingerprint e conteúdo validados; ele contém escolhas e DAX, mas não o relatório nem os dados. A regressão aprovou **212 testes**, lint, build e `npm audit`; o Chrome validou navegação, gates, retomada, geração sintética e 1440/375 px sem overflow ou erros. Não houve teste de usabilidade com pessoas, escrita no Desktop ou homologação real.
- **Power BI Desktop, 24/12/2026 — dados fictícios:** ENV-06 passou no Desktop 2.161.851.0, com atualização, DAX, números e visuais. A réplica criada só a partir do PBIX ficou igual ao original, com os 11 visuais iguais.
- **Databricks real de teste (Free Edition), 26/12/2026 — dados fictícios:** 68 de 68 consultas SQL e 22 de 22 da metric view iguais ao Power BI, regra de acesso por região conferida e Genie com 24 de 24 respostas certas depois do ajuste da instrução. Detalhes no [guia da conversão](docs/POWERBI-LINHAGEM-SQL-E-GENIE.md).
- **Kit do trabalho, 28/12/2026 — serviços simulados:** as 38 situações de teste passaram no Linux, e a regressão do app tem **314 testes, 313 aprovados e 1 pulado fora do Windows**. O Total das tabelas passou a ser desenhado e conferido. Falta rodar com o Power BI, o Fabric e o Databricks da empresa.
- **Conversão ampliada, 31/12/2026 — dados fictícios:** 40 de 40 situações do kit no Linux e **326 testes, 325 aprovados e 1 pulado fora do Windows**. As traduções novas deram 50 consultas iguais aos valores calculados à parte em Spark local; elas ainda não foram comparadas com um Power BI de verdade.
- **N maiores, filtro sobre medida, `ALLSELECTED`, `SELECTEDVALUE` e `HASONEVALUE`, 31/12/2026 — dados fictícios:** 40 de 40 situações do kit no Linux e **331 testes, 330 aprovados e 1 pulado fora do Windows**. De 1.385 consultas em Spark local, 1.165 deram igual aos valores calculados à parte, nenhuma deu diferente, 84 pararam por empate em número aproximado e 136 foram recusadas com motivo.
- **Conversão comparada com o Power BI Desktop, 31/12/2026 — dados fictícios:** de 4.057 consultas feitas no Desktop, 4.053 deram igual ao SQL convertido, nenhuma deu diferente e 4 foram recusadas com motivo. 42 de 42 situações do kit no Linux e **348 testes, 347 aprovados e 1 pulado fora do Windows**. Falta rodar com um relatório real.
- **Kit com catálogo de relatórios, 01/01/2027 — dados fictícios:** 44 de 44 situações do kit no Linux e, na verificação automática do PR #41, no Windows. A suíte do app continua com **348 testes, 347 aprovados e 1 pulado fora do Windows**. Os totais do catálogo batem com os do Power BI simulado, e o projeto React mostra o mesmo texto do HTML. Falta rodar com um relatório real.
- **Pendente para piloto ampliado:** relatório real no kit, segunda identidade, acesso negado controlado, erros reais, auditoria persistente e store externo de sessões. AF-05, AF-06 e os aceites de Teams oficial/customizado também permanecem separados.

## Regras visuais da v0.2.0

- IDs e colunas de ranking não viram medidas nem KPIs.
- Rankings são ordenados pela primeira medida válida quando o pedido indica “maior”, “maiores”, “top” ou “ranking”.
- Medidas aditivas mostram soma e quantidade de linhas; medidas não aditivas identificam “primeira linha”, sem fingir um total.
- Dimensões múltiplas formam rótulos compostos; ano + trimestre formam períodos como `Q2/2024`.
- Múltiplos períodos usam `seriesField` para separar categorias; período único usa barras por categoria.
- React e HTML compartilham o mesmo `DashboardSpec` e as mesmas opções visuais.

## Laboratório Power BI: sete rotas

A fábrica aceita PBIX, PBIT e PBIP compactado para recuperar a estrutura disponível e comparar estes caminhos:

| Rota | Estado atual | Melhor uso |
|---|---|---|
| Manter Power BI + Databricks SQL | Plano de otimização da fonte | Conservar DAX, visuais e interações no produto original. |
| Databricks AI/BI + metric views | Plano do caminho nativo | Migrar para BI governado; PBIT com modelo legível é a entrada recomendada. |
| AI/BI publicado ou incorporado | Plano de integração | Entregar o dashboard nativo por link ou em um portal. |
| React + BFF | **Prévia estrutural + simulação sintética local** | Personalizar marca, navegação e componentes antes de conectar dados validados. |
| HTML autocontido | **Blueprint estrutural + snapshot sintético** | Revisar páginas ou testar layout/carga fictícia offline, sem dados reais. |
| Genie + ontologia Power BI | Plano semântico | Conversar com a terminologia do modelo sem recriar páginas. |
| Transição híbrida | Plano por etapas | Coexistir e migrar por página/medida com aceite antes da desativação. |

O download JSON preserva a especificação para outra LLM ou desenvolvedor. As opções de plano não criam recursos nem alteram workspaces. A tabela descreve a aba do app; a conversão com comparação de números fica no [kit](kit-databricks/LEIA-ME.md) e nos comandos `powerbi:*`. Detalhes, projetos reutilizáveis e limites estão em [Power BI → Databricks](docs/POWERBI-PARA-DATABRICKS.md).

**Escopo obrigatório do piloto:** analisar o original, recriar/atualizar outro Power BI em cópia PBIP com dados, indicadores e gráficos adicionais aprovados, e reconstruir os mesmos escopos suportados em React/HTML com dados governados da origem. O HTML e o projeto React são obrigatórios. A origem dos números é provada em duas partes, visual por visual: Databricks igual ao Power BI, e HTML igual ao original. O aceite exige reconciliação independente **original × novo Power BI × React/HTML**, no mesmo contexto, além de visuais, interações, refresh, RLS/OLS, desempenho, rastreabilidade e rollback. As provas com dados fictícios não fecham esse piloto.

### Power BI as Code — biblioteca local

A biblioteca local `PowerBIChangeSet` manipula uma **cópia PBIP**, sem endpoint público e sem alterar PBIX/PBIT ou relatórios reais. A fixture sintética comprova preflight dos ponteiros PBIP/PBIR/PBISM, adição de medida, tabela, coluna calculada e relacionamento, atualização de expressão DAX em linha única e criação de cartão, barras, colunas, linhas, tabela, matriz e segmentação, com diff restrito, leitura de retorno, idempotência e rollback. Isso é edição estrutural controlada, não recriação completa de dashboard.

```bash
cd app
npm run test:powerbi:as-code
```

O comando grava cópias e evidências somente em `artifacts/powerbi-as-code/`. O comando não abre o Desktop; a conferência manual nele passou só com dados fictícios (ENV-06). RLS e relatórios reais permanecem `not-run`. Os próximos gates e as evidências estão em [Power BI as Code — evidências](docs/POWERBI-AS-CODE-EVIDENCIAS.md).

## Galeria de modelos

A galeria demonstra:

- **Visão executiva:** linha comparativa, barras e rosca.
- **Performance comercial:** funil, barras horizontais e dispersão.
- **Operação em tempo real:** área, gauge e heatmap.
- **Explorador analítico:** coorte, boxplot e treemap.
- **Relatório financeiro:** waterfall, linha comparativa e rosca.
- **Qualidade & governança:** radar, barras e combinação barras + linha.

Também é possível alterar o período, comparar finalidades e limitações, copiar um prompt e baixar um `DashboardSpec` em JSON. Não há conexão com Databricks nem dados reais.

```bash
cd galeria-modelos
npm install
npm run dev
```

## Verificações do MVP

```bash
cd app
npm test
npm run lint
npm run build
npm run test:offline:chrome
npm run test:presentations:chrome # requer servidor local já ativo
npm run test:powerbi:as-code
node ../kit-databricks/fonte/teste/testar.mjs # telas do kit, com serviços simulados
npm audit
```

O teste de Chrome gera artefatos locais ignorados pelo Git em `artifacts/`, abre o HTML automaticamente, verifica três gráficos, pesquisa, filtro e ausência de requisições HTTP/HTTPS. Requer Google Chrome ou `CHROME_BIN` apontando para o executável.

## Conclusões principais da pesquisa

- **Menor esforço com governança:** React + AI/BI embedding + backend-for-frontend (BFF).
- **Maior personalização e aderência ao texto livre:** React + ECharts/TanStack Table + BFF + Genie/SQL.
- **Relatório HTML para download:** Agent Foundry é a base mais próxima, mas o HTML analisado era estático.
- **HTML autônomo interativo:** adequado para snapshots offline; não substitui autenticação e governança online.
- Não foi encontrado um repositório pronto que entregue genericamente todo o fluxo texto livre → Databricks → biblioteca de layouts e gráficos → React interativo + HTML interativo para download.

## Diagramas e dados da pesquisa

- `arquitetura-react-databricks-governanca.svg`: arquitetura React com BFF, identidade e Unity Catalog.
- `arquitetura-relatorio-html-databricks.svg`: fluxo de texto livre para relatório HTML.
- `catalogo-repositorios-por-capacidade.png`: distribuição dos **204 projetos da coleta original de 15/12** por capacidade principal; o inventário atualizado em 17/12 tem 205 projetos, e o novo item foi classificado em governança/segurança no catálogo textual.
- `databrickslabs-repos.json`, `databricks-solutions-repos.json`, `readme-inventory.json` e `screening.json`: metadados e triagem.
- `fetch_readmes.py` e `screen_repos.py`: coleta e classificação por sinais de HTML, dashboards, Genie, linguagem natural e visualização.

A coleta original foi realizada em 15 de dezembro de 2026 e os metadados foram atualizados em 17 de dezembro, quando o inventário passou a 205 projetos. Dos 204 projetos anteriores, preserva-se a triagem documental original; o README do novo projeto foi lido e os candidatos de migração Power BI foram aprofundados. Não houve releitura integral de todos os READMEs nem auditoria linha a linha dos 205 repositórios. Mudanças posteriores não estão incorporadas.

## Escopo da v0.2.0

Este repositório contém **pesquisa, catálogo funcional, arquitetura, galeria visual, especificação, playbook, apresentação e um MVP React + BFF**. A versão é um **MVP controlado**, não uma declaração de prontidão para produção ou governança multiusuário. Consulte o [changelog](CHANGELOG.md) e o [aceite](docs/ACEITE-FUNCIONAL-GOVERNANCA.md) antes de reutilizar ou publicar em outro workspace.

## Licença

O código e os documentos deste repositório estão sob a [licença MIT](LICENSE). Componentes de terceiros mantêm as próprias licenças:

- ECharts: Apache 2.0 ([texto](galeria-modelos/public/vendor/echarts.LICENSE));
- cliente do Power BI, da Microsoft: MIT ([texto](kit-databricks/painel/powerbi-client-LICENSE.txt));
- Xpress9, da Microsoft: MIT ([texto](app/server/vendor/xpress9/LICENSE)).
