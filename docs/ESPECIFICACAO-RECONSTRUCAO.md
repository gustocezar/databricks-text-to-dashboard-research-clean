# Especificação de reconstrução — Databricks Text-to-Dashboard

**Versão do documento:** 2.1

**Data de referência:** 28 de dezembro de 2026. As seções 2 a 27 nasceram entre 17 e 23 de dezembro e guardam as evidências daquelas datas; a seção 28 descreve o que veio depois.

**Aplicativo:** `app/`, versão `0.2.0`, com laboratório Power BI, conversão para o Databricks e `kit-databricks` — MVP controlado

**Público:** outra LLM, desenvolvedores, arquitetos, segurança e revisores técnicos

> **Continuação atual:** comece por `TODO.md` e `docs/PLANO-EVOLUCAO-VERSAO-MADURA.md`. Para Power BI as Code, use `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`. Os incrementos posteriores incluem o candidato Redis local e o comparador `IndependentTableEvidence`; ambos têm validação local, mas não comprovam store real, aquisição online ou aceite multiusuário. Consulte os ADRs GOV-001/PBI-005 e o changelog. Datas, contagens e deployments deste documento são históricos quando divergirem do plano atual.

## 1. Como usar este documento

Esta especificação permite analisar ou reconstruir o projeto sem depender da conversa que o originou. Ela descreve o estado observável do código, os contratos, as decisões de arquitetura, os testes e as lacunas.

O código é a fonte definitiva quando houver divergência. Esta especificação não declara prontidão para produção. A conexão real foi exercitada em um workspace com uma identidade e quatro perguntas; as evidências e restrições estão em `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`.

### Resultado esperado

Um usuário escreve uma pergunta em linguagem natural, recebe três sugestões de apresentação, escolhe um modelo e obtém um dashboard em React com KPIs, gráficos, narrativa, tabela, SQL e perguntas de continuação. O resultado pode ser baixado como um arquivo HTML autônomo e interativo.

Na conexão real, o backend consulta um Genie Space/Agent usando OAuth/OBO e a identidade do usuário. Na demonstração, o mesmo fluxo usa dados sintéticos e não faz chamadas externas.

### Decisão arquitetural obrigatória

Preservar este desenho em uma reconstrução equivalente:

```text
Texto livre
    ↓
Recomendação local de três layouts
    ↓
Escolha humana do modelo
    ↓
React ↔ BFF ↔ Databricks Genie
              ↓
       SQL warehouse + Unity Catalog
    ↓
DashboardSpec validado e normalizado
    ↓
React interativo + HTML interativo offline
```

Não substituir OAuth/OBO por um service principal compartilhado nem expor SQL direto, tokens ou client secret ao navegador sem uma nova análise de segurança e governança.

### Fontes de dados suportadas nesta versão

A única fonte analítica conectada no fluxo texto → dashboard é um **Genie Space/Agent**. Tabelas gerenciadas, externas ou estrangeiras, views, materialized views e metric views são utilizadas indiretamente quando pertencem ao Space e estão acessíveis à identidade. Databricks Apps é a camada de hospedagem/entrega, não uma fonte de dados. Não existe nesta versão um adaptador para o usuário digitar uma tabela/view e consultá-la por SQL direto sem Genie.

O fluxo separado **Importar Power BI** aceita arquivos PBIX/PBIT/PBIP como fonte de definições, não como fonte analítica conectada. Ele produz `PowerBIReportSpec` estrutural, sem dados; consulte a seção 24. A conversão de DAX para SQL e metric views, a comparação dos números e a recriação do relatório ficam nos comandos `powerbi:*` e no kit, na seção 28. Link online e publicação AI/BI não existem.

## 2. Escopo e estado real

### Implementado

- Pergunta livre em português, de 3 a 4.000 caracteres.
- Recomendação determinística de três entre seis modelos.
- Escolha visual antes da geração.
- Seis modelos de dashboard e 14 tipos de gráfico no contrato/renderizador.
- Experiência React responsiva com ECharts.
- KPIs, narrativa, tabela, SQL e perguntas sugeridas.
- Continuação de conversa Genie vinculada à sessão.
- Demonstração local com dados sintéticos para todos os modelos.
- OAuth Authorization Code + PKCE, `state`, `nonce` e refresh token no BFF para o modo local.
- Autorização de usuário no Databricks Apps com `x-forwarded-access-token` por requisição e escopo `genie`.
- Bundle `databricks.yml` com `resources.apps.config`, além de assistente `npm run setup:apps` com confirmação antes do deploy.
- Integração com Genie Conversation API e normalização dos resultados.
- Exportação de HTML autônomo com ECharts incorporado, filtro por gráfico e pesquisa na tabela.
- Estúdio de apresentações com cinco narrativas, dois tons de defesa de indicador, outliers por 1,5 × IQR e download HTML navegável/imprimível em PDF, derivado do mesmo `DashboardSpec` sem nova consulta; não gera PPTX e foi publicado/validado no Databricks Apps com uma identidade.
- Sessão HttpOnly, proteção de origem, Helmet, rate limit, validação Zod e allowlists.
- Testes de unidade/integração, lint, build e scripts de validação visual.
- Seleção automática de porta local em faixa limitada, incluindo prevenção de conflito HMR e ajuste da origem loopback; a porta do Apps é preservada.
- Teams fase 1 com Teams SDK oficial no BFF externo, `POST /api/messages`, Adaptive Card e deep link com pergunta preservada no login.
- Manifesto e ícones do Teams, assistente `teams:setup` e empacotamento local `teams:package` sem segredos.
- Perguntas iniciais configuráveis, com quatro sugestões genéricas ou JSON de três a cinco perguntas por Genie Space.
- Personalização de marca no React e no HTML: nome, logo rasterizado incorporado, quatro cores de interface, seis cores de gráficos e diretrizes em texto.
- Marca padrão pública por `BRAND_CONFIG`/`brand_config` e personalização manual por navegador em `localStorage`, com validação e restauração do padrão.
- Normalização visual AF-01 a AF-04: IDs/rankings fora das medidas, ordenação de rankings, KPIs aditivos com soma do recorte, medidas não aditivas rotuladas como primeira linha, dimensões compostas, período ano + trimestre, `seriesField` e fallback de período único para barras.
- Regressões específicas de apresentação Genie e teste automatizado de abertura do HTML no Chrome via DevTools, sem dependência adicional de automação.
- Selo das respostas da Genie, aviso de resultado em partes e avisos em cada lâmina da apresentação (seção 28.5).
- Leitura do modelo dentro do PBIX, projeto PBIP editável, conversão de DAX para SQL e metric views e kit para o computador do trabalho (seção 28).

### Validado em workspace real — rodada histórica anterior à v0.2.0

- Deploy do `text-to-dashboard` no Databricks Apps, com app `RUNNING` e compute `ACTIVE`.
- Autorização real do usuário 1 com escopo `genie`.
- Quatro perguntas reais no `Bakehouse Sales Starter Space`: cinco produtos, cinco franquias e cinco clientes por receita, além de receita trimestral por produto.
- HTTP 200 nas quatro gerações, totalizando 5, 5, 5 e 6 linhas, todas com `truncated=false`.
- SQL, tabelas e narrativas coerentes entre si nos quatro resultados; consultas observadas em `sales_transactions`, `sales_franchises` e `sales_customers` do catálogo `samples.bakehouse`.
- Aceite funcional classificado como **apto com restrições**: IDs entraram como medidas/KPIs, o KPI de receita representa a primeira linha e o gráfico trimestral não separa produtos nem compõe ano e trimestre no eixo. Detalhes e hashes das respostas em `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`.
- Genie One web com Agent Bakehouse explícito respondeu à pergunta dos cinco produtos com os mesmos valores do Apps, fonte, SQL e visualização. O modo Auto escolheu outro domínio e foi cancelado; ele não foi aprovado.

### Validado localmente na v0.2.0

- AF-01 a AF-04 possuem cinco regressões dedicadas com Genie mockado, cobrindo IDs, rankings, KPIs, dimensões compostas, período e séries.
- **56 testes executados e 56 aprovados** na regressão final; lint e build aprovados, com aviso conhecido do chunk `DashboardChart` de 708,05 kB; `npm audit` com **0 vulnerabilidades conhecidas**.
- `scripts/validate-offline-chrome.mjs` abriu automaticamente um HTML sintético no Google Chrome headless, renderizou três canvas, pesquisou `1 de 5 linha(s) incorporadas`, aplicou/restaurou filtro e não observou requisições HTTP/HTTPS.
- O cenário trimestral sintético com seis produtos em Q2/2024 soma **66.471** e usa `bar-horizontal`.

Esses resultados locais e sintéticos foram complementados pela nova rodada real abaixo, sem apagar a classificação histórica da rodada anterior.

### Validação local do laboratório Power BI posterior à v0.2.0

- **93 testes aprovados** na suíte ampliada, lint e build aprovados, `npm audit` com 0 vulnerabilidades conhecidas e Chrome offline aprovado.
- PBIT e PBIP públicos analisados no app local, com o mesmo inventário estrutural e `containsData=false`; páginas, visuais, modelo, linhagem e sete destinos foram navegados.
- Downloads JSON e HTML foram executados e inspecionados. O blueprint confirmou CSP `connect-src 'none'` e ausência de dados/DAX avaliado.
- Aceite visual em 1440, 1024, 768 e 375 px sem overflow horizontal. Link online retornou a pendência explícita de OAuth Microsoft, sem simular acesso.
- O aceite ampliado cobriu assessment com oito cartões, evidências numéricas sintéticas, divergência 100 × 50 diagnosticada, reconciliação em três tentativas e download da matriz homologada. Um lote com três arquivos preservou duas fingerprints e um grupo de versões; uma pasta PBIP válida gerou zero falhas e ignorou somente um auxiliar local.
- Nesta etapa local, ainda não havia deploy do laboratório, PBIX do usuário, conexão Microsoft, aquisição autônoma de valores, dados conectados, conversão DAX ou publicação AI/BI. O deploy e a verificação posterior no Apps estão registrados abaixo e na seção 13 do aceite.

### Nova validação real da v0.2.0 no Databricks Apps

- Bundle validado e build publicado no mesmo app, Genie Space e escopo `genie`; as quatro sugestões Bakehouse foram preservadas no estado final.
- As quatro perguntas foram repetidas com a mesma identidade e retornaram HTTP 200, sem truncamento e com as mesmas linhas e valores da rodada anterior.
- IDs ficaram fora das medidas/KPIs, rankings foram ordenados no BFF e clientes receberam rótulos compostos.
- KPIs aditivos apresentaram as somas dos recortes: **55.713** para produtos, **18.960** para franquias, **2.634** para clientes e **66.471** para seis produtos no trimestre.
- O trimestre de período único usou `bar-horizontal` por produto e exibiu nota explicando que Q2 não representa evolução temporal. A consulta nova não retornou ano, portanto não foi inventado um rótulo `Q2/2024`.
- O HTML real desse resultado foi baixado e abriu automaticamente no Chrome headless: um canvas, seis linhas, pesquisa `1 de 6 linha(s) incorporadas`, filtro `Tokyo Tidbits` aplicado/restaurado e nenhuma requisição HTTP/HTTPS.
- AF-01 a AF-04 estão aprovados somente nesses quatro casos controlados. A narrativa do HTML apresentou marcadores Markdown `**` como texto, limitação cosmética registrada no aceite.

### Publicação e verificação do laboratório Power BI no Databricks Apps

- Bundle validado e incremento publicado no mesmo app em 17 de dezembro de 2026; 26 arquivos enviados, nenhum removido e recursos de nuvem preservados. O app iniciou e o tráfego foi comutado com sucesso.
- Workspace, Genie Space, escopo `genie`, marca padrão e quatro sugestões Bakehouse permaneceram preservados.
- O PBIT público importado pela interface publicada gerou baseline `5b1633268bcb97b8`, 1 página, 11 visuais, 6 tabelas, 51 colunas, 1 medida, 5 relacionamentos e 0 papéis RLS; o assessment exibiu oito cartões, 3 indicadores, 2 big numbers, 6 partições e 6 fontes Databricks.
- A matriz começou em **Aguardando evidências** e passou a **Escopo homologado** após a importação de evidência sintética. Isso valida o comportamento publicado da comparação, não valores reais adquiridos do Power BI ou de um destino.
- O lote PBIT + PBIP produziu duas baselines (`5b1633268bcb97b8` e `11a3d43a1cfbcad5`), zero grupos de versões e zero falhas, sem dados carregados.
- Evidências e limites completos estão na seção 13 do aceite. A cobertura não inclui segunda identidade, dados conectados, aquisição autônoma de valores, DAX/Power Query, publicação AI/BI, RLS/OLS ou histórico persistente.

### Implementado ou documentado, mas não validado em workspace/tenant real

- Login OAuth em um workspace Databricks no modo local.
- Renovação real de token.
- Aplicação efetiva das permissões de duas identidades diferentes.
- Tratamento de todos os formatos e erros que um workspace possa devolver.
- Registro do agente customizado no tenant Microsoft, instalação no Teams e envio de mensagem real.
- Instalação/consentimento do Databricks Genie app oficial no Teams e aceite de suas respostas neste workspace.
- Genie One oficial em desktop e mobile; no web, demais perguntas, usuário 2 e roteamento Auto continuam pendentes.
- Compatibilidade de Databricks Apps/AI/BI incorporados em Teams ou iframes de terceiros.

A cobertura real continua limitada a um workspace e uma identidade: quatro perguntas controladas no fluxo Genie e fixtures públicos no laboratório Power BI. Ela não substitui testes com outras identidades, permissões, resultados vazios, acesso negado e timeouts. A coerência foi verificada entre pedido, SQL, dados, narrativa e especificação visual; não houve reconciliação independente por SQL fora do Genie.

### Fora do escopo atual

- Editor visual livre de gráficos após a geração.
- Escolha dinâmica de qualquer Genie Space pela interface.
- Execução de SQL arbitrário digitado pelo usuário.
- Geração de PDF no servidor (o PDF sai pela impressão do navegador), histórico persistente, compartilhamento com permissões e agendamento.
- Operação distribuída em múltiplas réplicas do Databricks Apps com sessão compartilhada.
- Provisionamento e aceite real de armazenamento distribuído de sessões; um candidato Redis local existe, sem provedor ou réplicas reais validados.
- Atualização de dados dentro do HTML exportado.
- Geração direta de dados reais pelo bot do Teams, vínculo Teams↔Databricks e anexo HTML pelo bot.
- Teams Tab/dialog React e distribuição com políticas reais de privacidade/termos.
- Instalação automática do CLI Teams; ele é externo ao projeto e requer revisão de segurança da versão vigente.

## 3. Inventário dos artefatos gerados

| Artefato | Local | Função |
|---|---|---|
| Relatório de pesquisa | `relatorio-dashboards-html-databricks.md` | Analisa 205 repositórios públicos de `databrickslabs` e `databricks-solutions`, alternativas, arquitetura e conclusão texto-to-dashboard. |
| Catálogo funcional | `catalogo-funcional-repositorios-databricks.md` | Resume cada projeto, situação, atualização pública, capacidades, problema, impacto potencial e aderência. Impactos são hipóteses, não resultados medidos. |
| Metadados GitHub | `databrickslabs-repos.json`, `databricks-solutions-repos.json` | Dados públicos usados na pesquisa. |
| Inventário de READMEs | `readme-inventory.json` | Registro da obtenção documental. |
| Triagem | `screening.json`, `screen_repos.py` | Sinais e classificação por HTML, dashboard, Genie, linguagem natural e visualização. |
| Coleta | `fetch_readmes.py` | Obtém READMEs públicos via GitHub CLI autenticado. |
| Apêndice histórico | `append_inventory.py` | Script de construção do relatório; não reaplicar cegamente à versão final. |
| Arquitetura React | `arquitetura-react-databricks-governanca.svg/.png` | Front-end separado, BFF, identidade e Unity Catalog. |
| Arquitetura HTML | `arquitetura-relatorio-html-databricks.svg/.png` | Fluxo de texto livre até relatório HTML. |
| Mapa da pesquisa | `catalogo-repositorios-por-capacidade.png` | Distribuição dos projetos por capacidade principal. |
| Galeria visual | `galeria-modelos/` | Seis modelos e 18 gráficos sintéticos, comparação, períodos, prompt e download JSON. Não consulta Databricks. |
| MVP | `app/` | Aplicação React + BFF, demonstração, integração Genie e exportação HTML. |
| Guia do MVP | `app/README.md` | Execução, configuração, segurança e limitações. |
| Playbook | `docs/PLAYBOOK-USUARIO.md` | Uso por pessoas com pouca experiência técnica. |
| Aceite real e local | `docs/ACEITE-FUNCIONAL-GOVERNANCA.md` | Evidências das duas rodadas das quatro perguntas Bakehouse, restrições originais, correções locais e nova validação real v0.2.0, além da governança pendente. |
| Skills para agentes | `.claude/skills/` | Sete skills lidas pelo Copilot e pelo Claude Code: uma por gate, `conduzir-entrega` e `corrigir-erro`. Seguem `docs/ROTEIRO-COPILOT-ENTREGA.md`, não declaram `allowed-tools` e são conferidas por `app/scripts/skills.test.mjs`. |
| Proteção e rastro dos agentes | `.claude/settings.json`, `.claude/hooks/guarda.cjs` | Um só arquivo de hooks para o Copilot e o Claude Code: bloqueia ou pergunta antes de ações perigosas e anota data, sessão, gate, skill, ação e resultado em `artifacts/agentes`. Três opções em `npm run agentes:protecao`; a completa é o padrão. Guia em `docs/PROTECAO-DOS-AGENTES.md`. |
| Apresentação única | `apresentacoes/apresentacao-unica/` | Índice central, macro fluxo, entregas, modelos de instalação e fluxo agêntico com gates, mais as quatro apresentações, em um HTML animado e em PDF; 80 lâminas. Montada por `fonte/montar.py`; os desenhos do README vêm de `fonte/fluxo.py`. |
| Estado do projeto | `apresentacoes/text-to-dashboard-v020/` | Fluxo, confiança nos números, kit, prova por visual, catálogo, evidências, limites e próximo passo; 12 lâminas, revista em 01/01/2027. |
| Módulos e comandos | `apresentacoes/modulos-e-comandos/` | Os oito módulos, o que cada um entrega ao outro, por que cada um existe, os comandos e o resultado esperado de cada um; 21 lâminas, revista em 01/01/2027. |
| Conceitos para executivos | `apresentacoes/conceitos-executivo/` | Objetivo, intenção e ganho de cada módulo e de cada passo, a origem dos dados, a regra da prova, os ganhos por área e o próximo passo, sem código; 22 lâminas animadas em um HTML que abre sem internet, revista em 01/01/2027. |
| Notas da versão | `CHANGELOG.md` | Mudanças, validações e pendências da v0.2.0 e baseline v0.1.0. |
| Configuração assistida | `docs/CONFIGURACAO-ASSISTIDA.md`, `app/scripts/setup-databricks.mjs` | Setup local ou Apps via CLI/agentes, login no navegador, Genie e confirmação de recursos. |
| Simulação Free Edition | `docs/SIMULACAO-FREE-EDITION.md`, `app/databricks.yml` | Deploy no Databricks Apps com autorização de usuário `genie`, sem account console ou OAuth App próprio. |
| Entrega e Teams | `docs/ENTREGA-E-TEAMS.md`, `app/teams/` | Modalidades de acesso, porta livre, bot externo, Adaptive Card, deep link, manifesto, ícones e limites da fase 1. |
| Migração Power BI | `docs/POWERBI-PARA-DATABRICKS.md`, `app/shared/powerbi.ts`, `app/server/powerbi*.ts` | Inventário estrutural PBIX/PBIT/PBIP, matriz de projetos, contrato, cobertura, prévia React, blueprint HTML e sete planos de destino. |
| Mapa Power BI ↔ Unity Catalog | `app/server/powerbi-entity-map.ts`, `app/server/powerbi-entity-map-html.ts` | Entidades, relacionamentos, situação de cada tabela e conferência no Unity Catalog. |
| Conversão Power BI → Databricks | `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md`, `app/server/databricks-*.ts`, `app/server/dax-expression.ts` | Linhagem, SQL, metric views, comparação com o Power BI, espaço e selo da Genie. |
| Recriação a partir do PBIX | `docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md`, `app/scripts/powerbi-pbix.mjs` | Projeto PBIP editável, alteração por changeset e homologação no Desktop. |
| Kit do trabalho | `kit-databricks/` | Conversão, réplica, HTML, projeto React e prova por visual, com o login da pessoa, no Windows. |
| Decisões de revisões externas | `docs/DECISOES-REVISOES-EXTERNAS.md` | Apontamentos já conferidos, para não reabrir. |
| Instruções de agentes | `AGENTS.md`, `.github/copilot-instructions.md` | Execução por Copilot/CLI com limites de segurança e validação. |
| Esta especificação | `docs/ESPECIFICACAO-RECONSTRUCAO.md` | Referência para análise e reconstrução. |

A coleta original da pesquisa ocorreu em 15 de dezembro de 2026 e foi atualizada por metadados em 17 de dezembro para **205 projetos**. O novo README foi lido e os candidatos de migração foram aprofundados; isso não constitui uma auditoria linha a linha dos 205 projetos nem uma releitura integral de todos os READMEs anteriores. Revisar novamente antes de decisões futuras sobre versões ou manutenção.

## 4. Arquitetura lógica

```mermaid
flowchart LR
  U[Usuário] --> R[React + ECharts]
  R -->|cookie HttpOnly| B[BFF Node.js + Express]
  B --> L[Recomendador de modelos]
  B --> D[Gerador de demonstração]
  B --> O[OAuth/OBO]
  B --> G[Adaptador Genie]
  O --> DB[Databricks OIDC/OAuth]
  G --> GA[Genie Space/Agent]
  GA --> W[SQL warehouse]
  W --> UC[Unity Catalog]
  G --> N[Normalização + DashboardSpec]
  D --> N
  N --> R
  R --> H[HTML offline autocontido]
```

### Responsabilidades

**Navegador**

- Coleta a pergunta e a escolha do layout.
- Renderiza apenas `DashboardSpec` e componentes permitidos.
- Recebe somente dados públicos da sessão: usuário, modo, host e disponibilidade da configuração.
- Gera o download HTML com dados já presentes no dashboard e runtime obtido do BFF.
- Nunca recebe access token, refresh token ou client secret.

**BFF**

- Controla sessão, OAuth, refresh e escopo das conversas.
- Valida entrada e modelo escolhido.
- Limita taxa de requisições e tamanho dos resultados.
- Fala com o Genie usando o access token do usuário.
- Normaliza resultados e seleciona heurísticas visuais.
- Entrega o runtime de exportação somente a sessões autenticadas.
- Em produção, serve o React e a API no mesmo processo/origem.

**Databricks**

- Autentica a identidade.
- Interpreta a pergunta pelo Genie e gera SQL.
- Executa no warehouse configurado pelo administrador do Space/Agent.
- Aplica as permissões de dados configuradas no Unity Catalog, sujeitas à validação real do fluxo.

### Variante Databricks Apps

```text
Usuário → proxy do Databricks Apps → React + BFF
                                  ↓
             x-forwarded-access-token somente na requisição
                                  ↓
                         Genie → warehouse → UC
```

- A plataforma fornece `DATABRICKS_HOST`, `DATABRICKS_APP_URL`, `DATABRICKS_APP_PORT`, nome do app e credenciais do runtime.
- `DATABRICKS_APPS_MODE=true` em `resources.apps.config` ativa explicitamente o comportamento; host e URL do app também permitem detecção pelo ambiente.
- O BFF lê o token e a identidade dos headers encaminhados. Sem token ou identidade, a requisição é anônima, mesmo com cookie.
- O token não entra em `req.session.auth`, não é persistido e não é retornado ao React.
- O recurso declara `user_api_scopes: ['genie']` e vincula o Genie Space com `CAN_RUN`; `databricks.yml` injeta seu ID por `value_from`.
- O perfil `dtd-workspace`, criado pelo login do assistente, define o workspace do deploy. Não interpolar `workspace.host` no bundle: o CLI usado rejeita variáveis nesse campo de autenticação.
- O Free Edition não oferece account console/APIs de conta; esse caminho não executa `account custom-app-integration create`.

### Variante Microsoft Teams — fase 1

```text
Usuário no Teams → Azure Bot → BFF externo /api/messages
                                  ↓ Teams SDK + JWT
                         Adaptive Card + deep link
                                  ↓
              React+BFF externo OU Databricks Apps
                                  ↓
               Login → modelos → dashboard → HTML
```

- O Teams SDK usa `ExpressAdapter` no mesmo servidor BFF e autentica a atividade antes do handler.
- O endpoint só é montado quando client ID, client secret e tenant estão completos; credenciais podem vir de `.env.teams` gerado pelo CLI oficial.
- O bot não recebe `x-forwarded-access-token` nem herda a identidade Databricks. Por isso o webhook não é hospedado atrás do proxy do Apps.
- `TEAMS_DASHBOARD_URL` escolhe o destino do link. O cartão diz “Revisar e gerar”, não “dashboard gerado”.
- A pergunta viaja codificada na URL e, se for preciso OAuth local, é temporariamente mantida em `sessionStorage` no navegador.
- Teams Tab, geração direta e arquivos não pertencem a esta fase. A CSP de produção continua negando framing.

### Portfólio de entrega e Genie oficial

A decisão de canal é separada da decisão de layout. O mesmo Genie Agent pode ser consumido por superfícies oficiais e pelo MVP, sem presumir que todas produzam o mesmo formato.

| Canal | Papel na arquitetura | Estado neste repositório |
|---|---|---|
| **Genie One oficial — web/desktop/mobile** | Interface oficial de negócio para perguntas, ativos compartilhados, dashboards e apps; consultas com identidade e permissões do usuário | Um caso web aprovado com Agent Bakehouse explícito e números coincidentes com o Apps; demais perguntas/superfícies e Auto pendentes |
| **Databricks Genie app oficial no Teams** | DM/canal/grupo → serviço central Databricks → OBO → Genie One/Agent; respostas, fontes, follow-ups e visualizações como imagem; PDF/agendamento em cenários documentados | Opção externa documentada; instalação, consentimento e aceite no tenant pendentes |
| **Apps + React ou React+BFF** | Caminho customizado com seis modelos, gráficos, marca, narrativa, tabela, SQL e HTML | Implementado; v0.2.0 publicada e revalidada no Apps com uma identidade e quatro perguntas; OAuth local e BFF externo ainda pendentes |
| **Teams customizado** | Adaptive Card + deep link para a experiência customizada | Fase 1 implementada/testada localmente; mensagem real pendente |
| **Teams Tab/dialog, Apps iframe e AI/BI embedding** | Experiências incorporadas ou AI/BI já publicado | Não implementados/validados; exigem incrementos e critérios próprios |
| **HTML interativo** | Snapshot offline gerado pelo React | Implementado; HTML sintético e real aprovados no Chrome offline com abertura automática, gráfico, pesquisa, filtro e zero requisições HTTP/HTTPS; correção UX-001 publicada e verificada no HTML analítico real em 1440/375 px |

O **Databricks Genie app oficial no Teams** é a recomendação inicial quando o requisito é apenas Q&A governado no Teams, pois elimina o bot e o BFF próprios para esse recorte. Ele não substitui o MVP quando são necessários escolha de layout, marca, React customizado ou HTML interativo. O app oficial usa OBO, aplica permissões Unity Catalog, permite fixar um Agent e registra a origem `teams` na auditoria. A instalação pelo marketplace e os consentimentos são ações de administradores; e-mails Microsoft/Databricks devem coincidir e a rota pelo serviço central em East US 2 precisa de revisão de segurança.

A matriz completa de prós, contras, decisão por ambiente e testes está em `docs/ENTREGA-E-TEAMS.md`, seções 1 e 9. Nenhuma modalidade externa é declarada validada apenas por estar documentada.

## 5. Sequência funcional

```mermaid
sequenceDiagram
  actor U as Usuário
  participant R as React
  participant B as BFF
  participant G as Genie
  U->>R: Escreve pergunta
  R->>B: POST /api/dashboards/recommend
  B-->>R: Três modelos, primeiro recomendado
  U->>R: Escolhe layout e confirma
  R->>B: POST /api/dashboards/generate
  alt Demonstração
    B-->>R: DashboardSpec sintético
  else Databricks
    B->>G: Inicia conversa ou adiciona mensagem
    B->>G: Consulta status até concluir
    B->>G: Busca até três resultados de query
    G-->>B: Texto, SQL, colunas e linhas
    B-->>R: DashboardSpec normalizado
  end
  R-->>U: KPIs, gráficos, narrativa, tabela e SQL
  U->>R: Baixar HTML interativo
  R->>B: GET /api/dashboards/export-runtime
  B-->>R: Runtime ECharts + licença
  R-->>U: Arquivo HTML local e offline
```

Uma sugestão de follow-up preenche uma nova pergunta e reutiliza `conversationId` somente quando o dashboard atual veio do Genie. O BFF rejeita IDs que não pertençam à sessão.

## 6. Stack e execução reproduzível

### Requisitos

- Node.js 22.12 ou superior.
- npm compatível com o lockfile incluído.
- Para conexão local: workspace Databricks, Genie Space/Agent, warehouse configurado e OAuth App confidencial.
- Para implantar no Databricks Apps/Free Edition pelo assistente: workspace com Apps e Genie, identidade com permissões adequadas e Databricks CLI. Não exige OAuth App confidencial nem account console. Para somente usar um Apps/BFF já publicado, basta o navegador; nenhum CLI é exigido.

### Tecnologias centrais

- React 19, TypeScript 5.9 e Vite 7.
- Express 5 e `tsx`.
- Apache ECharts 6 e `echarts-for-react`.
- `openid-client` para OAuth/OIDC.
- `express-session`, Helmet, `express-rate-limit` e Zod; `connect-redis` 11 + `redis` 6 para o candidato local de sessões compartilhadas, sem provisionamento real.
- `@microsoft/teams.apps` 2.3 e `@microsoft/teams.cards` 2.3 para o bot/cartão; `fflate` para o ZIP do manifesto e leitura seletiva dos pacotes Power BI.
- `@pbip-tools/tmdl-parser` 0.2.1 (MIT), somente `parseTmdl`/`detectFileType`; serializers proibidos neste projeto pelo aviso de possível perda de conteúdo da versão.
- Testes nativos do Node.js com Supertest.
- ESLint e auditoria npm.
- TypeScript, Vite, `tsx`, tipos e pacotes de CSS necessários ao build/start ficam em `dependencies`; o Databricks Apps pode omitir `devDependencies` quando `NODE_ENV=production`.

### Comandos

```bash
cd app
npm ci
cp .env.example .env
npm run dev
```

Abrir `http://localhost:7100`. Em desenvolvimento, `DEMO_MODE` fica disponível por padrão, salvo `DEMO_MODE=false`.

`server/port.ts` testa a porta solicitada antes do Vite/listen. Fora do Apps, tenta até 20 portas e, em desenvolvimento, exige também `porta + 10000` livre para HMR. Se a URL base for loopback e usar a porta original, `localBaseUrlForPort` atualiza a origem para o `sameOriginGuard`. Uma corrida `EADDRINUSE` produz orientação para reiniciar. O Apps não executa a busca e preserva sua porta. Mudança de porta exige atualização manual do redirect OAuth real.

Verificações:

```bash
npm test
npm run lint
npm run build
npm run test:offline:chrome
npm audit
```

Produção local:

```bash
APP_BASE_URL=https://seu-dominio \
SESSION_SECRET='segredo-longo-e-exclusivo' \
DEMO_MODE=false \
npm start
```

O build não é um site estático: exige o servidor Express. Não publicar apenas `dist/`.

Escolha guiada da modalidade:

```bash
npm run setup
```

Após autenticar o workspace, o assistente executa `databricks apps list`, `GET /api/2.0/genie/spaces?page_size=100` e `GET /api/2.0/sql/warehouses` com `Promise.allSettled`, para uma falha não impedir as demais leituras. `recommendedSetupMode` recomenda Apps quando sua listagem responde; sem Apps, recomenda local quando há Genie ou warehouse; sem esses recursos, recomenda HTML. A função `resolveModeChoice` aceita `1`/`apps`, `2`/`local` e `3`/`html` independentemente da detecção e recebe a recomendação como terceiro argumento opcional. Assim, o usuário pode escolher React+BFF mesmo com Apps disponível ou tentar Apps quando a detecção não for conclusiva. Listar não comprova criação; erros aparecem como “não confirmado”.

Os comandos `npm run setup:apps`, `npm run setup:local`, `npm run setup:html` e `npm run setup:no-cli` ignoram o menu conectado. O modo HTML direto não chama CLI, não faz login nem deploy e não cria recursos; prepara a demonstração para exportar snapshots. HTML com dados reais sempre depende de uma consulta prévia por Apps ou React+BFF.

Se `npm run setup` não encontra o executável `databricks`, chama `noCliSetup` em vez de falhar ou instalar automaticamente. O caminho também é acessível por `npm run setup:no-cli` e nunca invoca Azure CLI, Databricks CLI ou Teams CLI. `recommendedNoCliMode` usa somente configuração local e escolhe: URL HTTPS publicada (`published`) → quatro parâmetros OAuth/Genie completos (`local`) → HTML (`html`). `resolveNoCliChoice` aceita as três opções independentemente do padrão. `configuredPublishedAppUrl` considera `PUBLISHED_APP_URL`, `DATABRICKS_APP_URL`, `TEAMS_DASHBOARD_URL` e `APP_BASE_URL`, ignorando HTTP/loopback na recomendação; a opção publicada exige HTTPS sem caminho e salva `PUBLISHED_APP_URL`.

A rota local Sem CLI não coleta segredos: lista apenas os nomes ausentes e orienta provisionamento pelo administrador/canal seguro. Nenhuma das rotas Sem CLI cria recursos, consulta o workspace ou declara conexão validada. O aceite com navegador, números e permissões continua separado.

`npm run setup:auto` adiciona orquestração não interativa sobre o mesmo contrato. `automaticNoCliCandidates` retorna publicado/local/HTML conforme a configuração e sempre conserva HTML como última rota. `probePublishedApp` usa `redirect=manual` e timeout de 8 segundos; `publishedProbeDecision` classifica 200–399 como `ready`, 401/403 como `authentication` e os demais casos como `fallback`. Autenticação negada abre o navegador para revisão, sem tentar bypass. Falha técnica passa ao próximo candidato com log explícito.

`startLocalExperience` consulta `/api/health` antes de iniciar, reutiliza uma instância existente e evita duplicação. Quando necessário, `ensureDependenciesAutomatic` executa `npm ci` apenas se `node_modules/tsx/dist/cli.mjs` estiver ausente. O servidor usa `process.execPath` + `tsx`, sem Databricks CLI; a saída determina a porta real e o health check tem limite de 30 segundos. O processo filho fica vinculado ao assistente, com `SIGINT`/`SIGTERM` propagados e fechamento aguardado. `openBrowser` usa os comandos nativos de macOS/Windows/Linux; `DTD_SETUP_NO_BROWSER=1` existe para aceite automatizado. `--demo` restringe a execução automática ao caminho sintético. Falha local produz fallback explícito para demonstração; falha da demonstração encerra com erro.

Teams fase 1:

```bash
npm run teams:setup
npm run teams:package
```

`teams:setup` requer BFF HTTPS público e CLI oficial `teams` instalado separadamente. Abre `teams login`, mostra endpoint/destino, exige `CRIAR` e chama `teams app create --endpoint <origem>/api/messages --name text-to-dashboard --env .env.teams`. Lê as credenciais sem imprimi-las, aplica `0600`, grava somente `TEAMS_APP_ID`/URLs em `.env` e empacota o app. O CLI não é dependência porque as versões avaliadas neste incremento introduziram alertas no audit; revisar a versão vigente antes de instalar. `teams:package` usa `fflate`, manifesto e dois PNGs, e gera `teams/dist/text-to-dashboard.zip` sem segredos.

Deploy assistido no Databricks Apps:

```bash
npm run setup:apps
```

O assistente autentica o perfil `dtd-workspace`, seleciona/cria o Genie, apresenta o resumo e executa `databricks apps deploy --profile dtd-workspace --var app_name=<nome> --var genie_space_id=<id> --auto-approve` somente após o usuário digitar `CRIAR`. O `--auto-approve` não substitui essa confirmação humana. Não executar o deploy em uma reconstrução ou revisão sem autorização explícita.

## 7. Árvore e responsabilidades do MVP

```text
app/
├── shared/branding.ts               Contrato, limites e validação da identidade visual
├── shared/dashboard.ts              Contratos, seis modelos e recomendação
├── server/
│   ├── index.ts                     Entrada HTTP, Vite dev ou dist em produção
│   ├── app.ts                       Rotas, sessão, segurança e orquestração
│   ├── config.ts                    Variáveis de ambiente e limites
│   ├── port.ts                      Busca de porta HTTP/HMR livre e origem loopback
│   ├── teams.ts                     Teams SDK, endpoint /api/messages e Adaptive Card
│   ├── oauth.ts                     Discovery, PKCE, callback e refresh locais
│   ├── apps-auth.ts                 Identidade e token encaminhados pelo Databricks Apps
│   ├── genie.ts                     Conversation API e normalização
│   ├── genie-certification.ts       Selo das respostas (seção 28.5)
│   ├── sql-additive.ts              Decide pelo SQL se a medida pode ser somada
│   ├── powerbi*.ts                  Laboratório Power BI (seções 24 e 28)
│   ├── dax-expression.ts, databricks-*.ts  Conversão e comparação (seção 28)
│   ├── session-store.ts / session-policy.ts  Sessões em memória ou Redis
│   ├── demo.ts                      Dashboards sintéticos dos seis modelos
│   ├── export-runtime.ts            Leitura e cache do runtime/licença offline
│   ├── types.ts                     Tipos da sessão autenticada
│   ├── app.test.ts                  Fluxo local, segurança, modelos e sessões
│   ├── apps-auth.test.ts            Autorização Apps, ausência de persistência e Genie mockado
│   ├── port.test.ts                 Porta ocupada real, HMR, Apps e origem local
│   ├── teams.test.ts                Deep link e cartão; teams-integration.test.ts exige JWT
│   ├── genie-presentation.test.ts    Regressões AF-01 a AF-04 para medidas, KPIs, rankings e séries
│   └── offline-html.test.ts         Escape, CSP, licença e nome do arquivo
├── src/
│   ├── pages/Home.tsx               Login, pergunta, guia e escolha de modelos
│   ├── components/BrandDialog.tsx     Editor acessível de logo, cores e diretrizes
│   ├── components/BrandIdentity.tsx   Identidade corporativa no login e na navegação
│   ├── components/DashboardView.tsx Resultado, tabela, SQL e exportação
│   ├── components/DashboardChart.tsx ECharts React e redimensionamento
│   ├── charts/echarts.ts            Registro modular dos componentes ECharts
│   ├── charts/options.ts            Conversão de ChartSpec em opções ECharts
│   ├── offline/runtime.ts           Renderizador DOM do HTML autônomo
│   ├── lib/offline-html.ts          Template, escape e download seguro
│   ├── lib/api.ts                   Cliente HTTP e tratamento de erros
│   └── index.css                    Design responsivo da aplicação
├── scripts/build-offline-runtime.mjs Build IIFE autocontido do exportador
├── scripts/validate-offline-chrome.mjs Abertura automática, gráficos, filtros, pesquisa e rede no Chrome
├── scripts/setup-databricks.mjs      Assistente guiado e modos Apps, OAuth local e HTML
├── scripts/setup-databricks.test.mjs Testes locais dos assistentes, sem chamadas reais
├── scripts/powerbi-pbix.mjs         Comandos powerbi:* (seção 28.2)
├── scripts/setup-teams.mjs         Assistente do bot via CLI oficial externo e confirmação CRIAR
├── scripts/build-teams-app.mjs     Renderiza manifesto e gera ZIP sem credenciais
├── teams/manifest.template.json    Manifesto Teams fase 1, sem Tab nem suporte a arquivos
├── teams/color.png / outline.png   Ícones do pacote Teams
├── databricks.yml                   Runtime, variáveis, escopo genie e Genie Space
├── offline-runtime/                 Saída gerada; não editar manualmente
├── public/                          Recursos estáticos
├── .env.example                     Configuração sem segredos
└── package.json / package-lock.json Scripts e dependências reproduzíveis
```

## 8. Contratos canônicos

Fonte: `app/shared/dashboard.ts`.

```ts
export type Cell = string | number | boolean | null

export type ChartKind =
  | 'line' | 'area' | 'bar' | 'bar-horizontal' | 'donut'
  | 'scatter' | 'funnel' | 'gauge' | 'heatmap' | 'boxplot'
  | 'treemap' | 'waterfall' | 'radar' | 'bar-line'

export interface ChartSpec {
  id: string
  title: string
  kind: ChartKind
  columns: string[]
  rows: Cell[][]
  xField?: string
  yFields: string[]
  seriesField?: string // dimensão usada para separar séries, ex.: produto
  note?: string
}

// Trechos opcionais do fluxo Genie
export interface GenieSeal {
  trust: 'homologated' | 'certified-measures' | 'outside'
  label: string
  reason: string
  certifiedAt: string
}

export interface DashboardQuerySpec {
  title: string
  query: string
  description?: string
  sources?: string[]
  seal?: GenieSeal
}

export interface GenieTrace {
  conversationId: string
  messageId: string
  responseKind: 'query' | 'text-only' | 'empty'
  attachmentCount: number
  queryAttachmentCount: number
  processedQueryCount: number
  textAttachmentCount: number
  externalLinksOnly: boolean
  seal?: GenieSeal
}

export interface KpiSpec {
  label: string
  value: string | number
  delta?: string
}

export interface DashboardSpec {
  kind: 'DashboardSpec'
  version: 1
  title: string
  question: string
  modelId: ModelId
  source: 'synthetic' | 'genie'
  generatedAt: string
  narrative: string
  kpis: KpiSpec[]
  charts: ChartSpec[]
  table: { columns: string[]; rows: Cell[][] }
  sql: DashboardQuerySpec[]
  suggestedQuestions: string[]
  conversationId?: string
  trace?: GenieTrace
  rowCount: number
  truncated: boolean
}

export interface BrandConfig {
  organization: string
  logoDataUrl?: string // somente PNG/JPEG/WebP, data URL, até 2 MB
  colors: {
    primary: string
    secondary: string
    background: string
    text: string
    chart: [string, string, string, string, string, string]
  }
  guidelines: string // texto simples, até 2.000 caracteres
}

export interface SessionResponse {
  authenticated: boolean
  user?: { id: string; name: string; email: string }
  mode?: 'demo' | 'databricks'
  demoAvailable: boolean
  databricksConfigured: boolean
  appsMode?: boolean
  workspaceHost?: string
  starterQuestions: string[]
  defaultBrand: BrandConfig
}
```

`ModelId` é a união dos seis IDs da seção seguinte. `DashboardSpec` é a fronteira entre Databricks/demonstração e a apresentação: React e HTML consomem o mesmo formato.

## 9. Biblioteca de modelos e gráficos

| ID | Nome | Uso principal | Gráficos na demonstração |
|---|---|---|---|
| `executivo` | Visão executiva | Resultado consolidado e desvios para liderança | Linha, barras e rosca |
| `comercial` | Performance comercial | Pipeline, conversão, carteira e vendas | Funil, barras horizontais e dispersão |
| `operacional` | Operação em tempo real | Demanda, capacidade, SLA e incidentes | Área, gauge e heatmap |
| `analitico` | Explorador analítico | Coortes, distribuição e segmentos | Heatmap de coorte, boxplot e treemap |
| `financeiro` | Relatório financeiro | Orçamento, realizado, caixa e despesas | Waterfall, linha comparativa e rosca |
| `governanca` | Qualidade & governança | Qualidade, cobertura, acesso e confiança | Radar, barras e barras + linha |

Os 14 valores permitidos em `ChartKind` são:

1. `line` — evolução em linha.
2. `area` — evolução com área preenchida.
3. `bar` — comparação em barras verticais.
4. `bar-horizontal` — ranking/categorias em barras horizontais.
5. `donut` — composição percentual.
6. `scatter` — relação entre duas medidas numéricas.
7. `funnel` — etapas e conversão.
8. `gauge` — indicador de 0 a 100.
9. `heatmap` — intensidade em duas dimensões.
10. `boxplot` — distribuição por cinco medidas.
11. `treemap` — composição hierárquica proporcional.
12. `waterfall` — ponte entre valores e variações.
13. `radar` — perfil multimensional com escala de 0 a 100.
14. `bar-line` — medidas em barras e linha com dois eixos.

A conexão Genie atual não produz automaticamente todos os 14 tipos: ela escolhe entre linha, área, barras, barras horizontais, rosca e dispersão. Os demais aparecem na biblioteca/demonstração e podem ser usados por futuros adaptadores que emitam um `ChartSpec` válido.

## 10. Algoritmo de recomendação

A recomendação é local, determinística e não usa IA:

1. Normalizar a pergunta: sem acentos, em minúsculas e só com letras, números e espaços.
2. Para cada modelo, somar 1 por palavra-chave e 4 por frase de intenção (`MODEL_INTENTS`) encontrada como palavra inteira.
3. Ordenar por pontuação decrescente.
4. Se nenhum modelo pontuar, usar `executivo` como recomendação principal.
5. Retornar o recomendado e as duas primeiras alternativas, também ordenadas por pontuação.
6. Marcar somente o primeiro com `recommended: true`.

Exemplos de palavras-chave:

- Executivo: `executivo`, `diretoria`, `resumo`, `resultado`, `visão geral`, `kpi`.
- Comercial: `venda`, `vendas`, `pipeline`, `cliente`, `receita`, `funil`, `oportunidade`.
- Operacional: `operação`, `sla`, `fila`, `incidente`, `tempo real`, `atendimento`.
- Analítico: `coorte`, `retenção`, `segmento`, `distribuição`, `padrão`, `outlier`.
- Financeiro: `orçamento`, `despesa`, `custo`, `ebitda`, `caixa`, `lucro`, `margem`.
- Governança: `qualidade`, `acesso`, `permissão`, `classificação`, `conformidade`, `linhagem`.

A recomendação organiza a apresentação; ela não interpreta os dados nem gera SQL.

## 11. API do BFF

Todas as rotas ficam sob a mesma origem do aplicativo. Mutações da API própria passam pela proteção de origem. O webhook do Teams é registrado antes desse guard e usa autenticação JWT do Teams SDK, não cookie nem `Origin`. Exceto health, sessão, autenticação e webhook, as operações exigem sessão.

| Método e rota | Autenticação | Função |
|---|---|---|
| `GET /api/health` | Não | Retorna `{ "status": "ok" }`. |
| `POST /api/messages` | JWT do Teams SDK; somente com Teams configurado | Recebe texto, responde Adaptive Card com link para revisar/gerar; sem chamada Genie nesta fase. |
| `GET /api/auth/session` | Não | Retorna `SessionResponse`, sem segredos ou tokens. |
| `GET /api/auth/login` | Não; exige configuração local | Redireciona para autorização Databricks; no Apps retorna `409 APPS_MANAGED_AUTH`. |
| `GET /api/auth/callback` | Fluxo OAuth | Valida retorno, regenera sessão e redireciona para `/`. |
| `POST /api/auth/demo` | Não; demo habilitada | Cria sessão sintética independente. |
| `POST /api/auth/logout` | Sessão | Destrói a sessão e limpa o cookie. |
| `GET /api/models` | Sim | Lista os seis modelos. |
| `POST /api/dashboards/recommend` | Sim | Recebe pergunta e retorna três modelos. |
| `POST /api/dashboards/generate` | Sim + limite específico | Gera dashboard sintético ou consulta Genie. |
| `GET /api/dashboards/export-runtime` | Sim | Retorna runtime IIFE e licença Apache 2.0. |
| `POST /api/powerbi/import?filename=...` | Sim + limite específico | Recebe até 100 MB como octet-stream e retorna `PowerBIReportSpec` estrutural. |
| `POST /api/powerbi/project?filename=...` | Sim + mesmo limite da importação | Recebe PBIX ou PBIT e devolve o ZIP do projeto PBIP editável; nada fica no servidor. |
| `POST /api/powerbi/online` | Sim | Valida link Power BI/Fabric; retorna 501 até OAuth Microsoft ser configurado. |

### Corpo de recomendação

```json
{ "question": "Compare vendas com a meta por região neste ano" }
```

### Corpo de geração

```json
{
  "question": "Compare vendas com a meta por região neste ano",
  "modelId": "comercial",
  "conversationId": "opcional-somente-em-follow-up-genie"
}
```

Validação: pergunta com trim, mínimo 3 e máximo 4.000 caracteres; `conversationId` com até 128 caracteres; `modelId` deve pertencer à allowlist.

### Erros principais

- `400 INVALID_QUESTION` ou `INVALID_DASHBOARD_REQUEST`.
- `401 AUTH_REQUIRED` ou `SESSION_EXPIRED`.
- `403 ORIGIN_REJECTED` ou `CONVERSATION_FORBIDDEN`.
- `404` para demo indisponível ou rota inexistente.
- `429` para limite local ou `RATE_LIMITED` do Databricks.
- `503 OAUTH_NOT_CONFIGURED` ou `CONFIGURATION_MISSING`.
- `504 GENIE_TIMEOUT`.
- `502 GENIE_ERROR`, `GENIE_INCOMPLETE` ou `DATABRICKS_REQUEST_FAILED`.
- `500 INTERNAL_ERROR` sem detalhes internos ao cliente.

## 12. OAuth/OBO e identidade

Implementação: `server/oauth.ts` com `openid-client`.

1. Descobrir a configuração OIDC em `${DATABRICKS_HOST}/oidc`.
2. Gerar PKCE verifier, `state` e `nonce` e guardá-los na sessão.
3. Usar challenge S256 e redirect `${APP_BASE_URL}/api/auth/callback`.
4. Escopos padrão: `genie offline_access openid email profile`.
5. No callback, validar código, PKCE, estado, nonce e claims.
6. Exigir `sub`; obter nome e e-mail das claims.
7. Regenerar o identificador da sessão antes de salvar a autenticação.
8. Guardar access token, refresh token e expiração somente no BFF.
9. Renovar quando faltarem menos de 60 segundos para expirar.
10. Exigir novo login se não houver refresh token válido.

Redirect local esperado:

```text
http://localhost:7100/api/auth/callback
```

O cadastro pela interface Databricks usa **Account console → Settings → App connections**. O client secret é exibido apenas uma vez; habilitar um aplicativo personalizado pode levar até 30 minutos, segundo a documentação oficial. Esse fluxo não se aplica ao Free Edition, que não oferece account console/APIs de conta.

### Autorização de usuário no Databricks Apps

Implementação: `server/apps-auth.ts` e `databricks.yml`.

1. O proxy do Apps gerencia autenticação e consentimento do usuário.
2. O app declara somente `user_api_scopes: ['genie']` e um recurso Genie Space com `CAN_RUN`.
3. A cada requisição, o BFF lê `x-forwarded-access-token` e exige um identificador em `x-forwarded-user`, `x-forwarded-preferred-username` ou `x-forwarded-email`.
4. O nome usa preferred username/e-mail; nenhum desses valores é tratado como token ou segredo de sessão.
5. `requestAuth` usa exclusivamente os headers quando `appsMode=true`; não aceita uma sessão OAuth/demo como fallback nesse modo.
6. A geração chama `askGenie` com o token encaminhado, sem refresh local. A plataforma controla a validade e renovação da autorização.
7. O token existe apenas na requisição e em memória. Não é gravado na sessão, `.env`, HTML ou logs.
8. Sem headers, `authenticated=false`; com headers válidos, `mode='databricks'` e `appsMode=true`, sem `accessToken` no JSON.
9. O login local retorna `409 APPS_MANAGED_AUTH`. O React oculta o logout local, pois destruir o cookie não encerra a identidade gerenciada pela plataforma.
10. O cookie e os IDs de conversa continuam sendo usados apenas para contexto funcional; não comprovam autenticação no Apps.

O runtime fornece automaticamente host, URL/porta/nome do app e credenciais do serviço. O código não usa o client secret do runtime para impersonar o usuário: as consultas ao Genie dependem do token encaminhado.

## 13. Sequência Genie

Implementação: `server/genie.ts`. Base:

```text
/api/2.0/genie/spaces/{space_id}
```

### Nova conversa

```http
POST /api/2.0/genie/spaces/{space_id}/start-conversation
Authorization: Bearer <access-token-do-usuario>
Content-Type: application/json

{
  "content": "pergunta do usuário",
  "enable_visualization": false
}
```

### Continuação

```http
POST /api/2.0/genie/spaces/{space_id}/conversations/{conversation_id}/messages
```

Mesmo corpo da nova conversa. O BFF aceita somente um `conversation_id` previamente associado à sessão e guarda no máximo os 20 IDs mais recentes.

### Polling

```http
GET /api/2.0/genie/spaces/{space_id}/conversations/{conversation_id}/messages/{message_id}
```

- Intervalo: 1,5 segundo.
- Timeout total padrão: 90 segundos; configurável até 180 segundos.
- Timeout de cada fetch: 20 segundos.
- Estados finais reconhecidos: `COMPLETED`, `FAILED`, `CANCELLED`, `QUERY_RESULT_EXPIRED`.
- Somente `COMPLETED` segue para montagem do dashboard.

### Resultados

Para no máximo três attachments com query:

```http
GET /api/2.0/genie/spaces/{space_id}/conversations/{conversation_id}/messages/{message_id}/attachments/{attachment_id}/query-result
```

O BFF usa `attachment_id` ou `query.id`, exige estado SQL `SUCCEEDED` quando informado e lê:

- colunas em `statement_response.manifest.schema.columns`;
- truncamento e total em `manifest`;
- linhas inline em `statement_response.result.data_array`;
- existência de links em `statement_response.result.external_links`.

Links externos assinados não são repassados nem baixados. Se houver resultado apenas por links, a narrativa informa a limitação.

## 14. Normalização e heurísticas visuais

### Tipos numéricos

`BYTE`, `SHORT`, `INT`, `LONG`, `FLOAT`, `DOUBLE` e `DECIMAL`. Valores dessas colunas são convertidos com `Number` apenas quando o resultado é finito.

### Limites

- Padrão: 200 linhas por resultado.
- Teto: 1.000 linhas via configuração.
- `truncated = true` se o manifesto indicar truncamento ou houver mais linhas que o limite.
- Até três attachments de query; a tabela e os KPIs usam o primeiro resultado.
- A tabela React exibe no máximo 12 linhas; os gráficos usam o conjunto normalizado recebido.

### Escolha de medidas, dimensões e rankings

1. Uma medida precisa ser numérica e não pode ser identificador (`id`, `codigo`, `code`, `key`, `sk`, `pk`, `fk` e sufixos equivalentes), componente temporal ou coluna de ranking (`rank`, `rnk`, `row_number`, `ordem`, `position` etc.).
2. Sem linhas, colunas ou medidas válidas, não criar gráfico. Um resultado somente com IDs permanece tabular e não inventa KPI.
3. Dimensões categóricas múltiplas formam um campo composto com ` · `, preservando a distinção entre registros homônimos.
4. Consultas com “maior”, “maiores”, “melhores”, “top”, “ranking”, “highest” ou “leading” são ordenadas de forma decrescente pela primeira medida válida no BFF. Isso complementa, mas não corrige, o SQL exibido.

### Tempo, séries e demais gráficos

1. Tempo é detectado por tipo `DATE`/`TIMESTAMP` ou nomes de data, ano, trimestre, mês, semana e equivalentes.
2. Múltiplas partes temporais são compostas em `periodo`; ano + trimestre usa o formato `Qn/AAAA`.
3. Com mais de um período, o eixo usa o período e `seriesField` separa a dimensão categórica; o modelo operacional usa `area`, os demais usam `line`.
4. Com um único período e uma categoria, o eixo usa a categoria e o gráfico vira barras (`bar-horizontal` no comercial); `note` explica que não há evolução temporal.
5. Sem tempo e sem dimensão, com pelo menos duas medidas: `scatter`.
6. Texto com composição/distribuição/participação/mix e até oito linhas: `donut`.
7. Comercial ou analítico com duas medidas e pelo menos seis linhas: `scatter`.
8. Demais casos comerciais: `bar-horizontal`; fallback geral: `bar`.
9. Fora do ramo temporal, usar no máximo duas medidas como `yFields`; no temporal, usar a primeira medida e `seriesField` quando aplicável.

### KPIs e demais campos

- KPIs: até quatro medidas válidas do primeiro resultado, excluindo IDs, tempos e rankings.
- Com uma linha: valor da linha e delta `1 linha retornada`.
- Medida aditiva é a que a própria consulta calcula com `SUM` ou contagem sem `DISTINCT`, inclusive por consulta interna, ou uma medida da metric view listada em `additive` no `genie-selo.json`. O nome da coluna só pode impedir a soma, nunca permitir. Conta não reconhecida é tratada como não aditiva.
- Medida aditiva com múltiplas linhas: `Soma de <medida>`, soma dos valores finitos e delta com quantidade de linhas; se truncado, o delta informa que a soma cobre somente os valores incorporados.
- Resultado que chega em partes ou por links externos é tratado como truncado: só a primeira parte é incorporada, e a tela avisa.
- Medida não aditiva — por exemplo média, contagem distinta, taxa, percentual, margem, mediana, preço unitário ou acumulado — usa `<medida> · primeira linha` e delta `Valor não agregado; consulte a tabela`.
- Narrativa: concatenação dos textos dos attachments; fallback explicando origem Genie.
- SQL: título e query de cada attachment processado.
- Sugestões: remover duplicatas e limitar a quatro.
- Título: título da primeira query ou `Análise personalizada`.
- Se não houver estrutura gráfica, a interface apresenta o resultado tabular.

Essas heurísticas são intencionalmente simples e auditáveis; não garantem a melhor visualização para qualquer resultado, não inferem o calendário fiscal e não substituem a semântica de negócio. A soma de um recorte não deve ser interpretada como total da fonte quando houver truncamento ou filtros.

## 15. Exportação HTML interativa

### Geração

1. `scripts/build-offline-runtime.mjs` usa Vite em modo biblioteca.
2. A saída IIFE é `offline-runtime/offline-dashboard.iife.js`, com global `OfflineDashboard`.
3. O runtime e a licença do ECharts são lidos e cacheados pelo BFF.
4. O React serializa o `DashboardSpec` e a `BrandConfig` em blocos JSON separados, incorpora runtime, CSS e licença e cria um Blob para download.
5. O nome é normalizado, sem acentos/caminhos, limitado a 80 caracteres de slug mais `.html`.

`predev`, `prebuild` e `pretest` executam automaticamente `build:offline`.

### Conteúdo

- KPIs, gráficos, narrativa, tabela, SQL e perguntas sugeridas.
- Origem sintética ou Genie e data de geração.
- Filtro de categoria independente por gráfico.
- Pesquisa local em todas as colunas da tabela.
- Layout desktop/mobile e redimensionamento dos gráficos.
- Runtime ECharts e licença Apache 2.0, sem CDN.
- Logo corporativo como data URL, nome da empresa, cores da interface, paleta dos gráficos e diretrizes em texto simples.

### Segurança

CSP incorporada:

```text
default-src 'none';
script-src 'unsafe-inline';
style-src 'unsafe-inline';
img-src data:;
font-src data:;
connect-src 'none';
object-src 'none';
base-uri 'none';
form-action 'none'
```

Também há `referrer=no-referrer`. O JSON escapa `<`, `>`, `&`, U+2028 e U+2029, impedindo fechamento antecipado de script. O runtime escapa `</script` e textos são inseridos com `textContent`, não `innerHTML`. A marca aceita somente cores `#RRGGBB` e data URLs PNG/JPEG/WebP de até 2 MB; SVG e imagens remotas são rejeitados, sem afrouxar `img-src data:`. Diretrizes e nome da empresa são texto, nunca HTML.

### Limitação de governança

O HTML é um snapshot copiável com dados incorporados. Não autentica quem abre, não consulta Databricks, não atualiza números e não pode ser revogado após o download. O filtro opera apenas nas linhas já exportadas. Para governança contínua, usar a aplicação autenticada.

## 16. Controles de segurança do aplicativo

- Cookie `dtd.sid`: HttpOnly, SameSite=Lax, duração de oito horas e rolling.
- Em produção, cookie `Secure`; HTTPS é obrigatório.
- Sessão regenerada no login demo e no callback OAuth.
- Logout destrói a sessão no modo local; no Apps, a interface não apresenta logout local porque a identidade é gerenciada pela plataforma.
- No Apps, `trust proxy=1` é ativado para o proxy da plataforma e a autenticação depende exclusivamente dos headers encaminhados, nunca apenas do cookie.
- O token `x-forwarded-access-token` não é persistido, registrado nem incluído em respostas; o modo Apps não pode ser usado como substituto de um proxy confiável em execução local.
- Proteção de origem em métodos diferentes de GET/HEAD/OPTIONS: valida `Origin` e `Sec-Fetch-Site`.
- JSON limitado a 16 KB.
- Rate limit geral: 150 requisições por IP a cada cinco minutos.
- Geração: 12 requisições por IP a cada cinco minutos.
- Helmet; CSP de produção restrita à mesma origem e sem framing.
- `x-powered-by` desativado.
- Allowlist de modelos e tipos visuais; nenhum JavaScript arbitrário do Genie é executado.
- Tokens e segredos não aparecem em `SessionResponse` ou `DashboardSpec`.
- Erros inesperados ao cliente são genéricos.
- `TRUST_PROXY=true` somente atrás de proxy confiável.

Esses controles não substituem revisão de segurança, gestão de segredos, logs de auditoria, store externo e testes reais de autorização.

## 17. Configuração

| Variável | Padrão/obrigação | Uso |
|---|---|---|
| `APP_BASE_URL` | `http://localhost:7100`; no Apps usa `DATABRICKS_APP_URL` | Origem pública/local e redirect OAuth local. |
| `PUBLISHED_APP_URL` | Opcional; somente assistente Sem CLI | URL HTTPS de Apps/BFF já publicado; usada na recomendação e preservada sem tokens. |
| `PORT` | `7100`; no Apps usa `DATABRICKS_APP_PORT` | Porta preferida; `--port` tem precedência. Fora do Apps, busca até 20 livres e evita HMR. |
| `SESSION_SECRET` | Aleatório em dev/Apps; obrigatório em produção fora do Apps | Assinatura da sessão. |
| `DEMO_MODE` | Habilitada fora de produção e fora do Apps | `false` desativa; produção e Apps sempre desativam. |
| `DATABRICKS_APPS_MODE` | `false`; definida como `true` por `resources.apps.config` | Ativa autenticação exclusiva por headers do Apps. Não ativar em execução local sem proxy confiável. |
| `DATABRICKS_APP_NAME` + `DATABRICKS_APP_URL` | Fornecidas pelo runtime | Presença conjunta também identifica o modo Apps. |
| `DATABRICKS_HOST` | Necessário para conexão; fornecido pelo runtime Apps | HTTPS, sem caminho adicional; uma barra final é removida. O host sem protocolo fornecido pelo Apps recebe `https://`; fora do Apps, protocolo ausente continua inválido. |
| `DATABRICKS_CLIENT_ID` | Necessário somente no OAuth local | OAuth App confidencial; o runtime Apps também fornece credenciais de serviço, mas elas não substituem o token do usuário. |
| `DATABRICKS_CLIENT_SECRET` | Necessário somente no OAuth local | Segredo somente no BFF. |
| `DATABRICKS_GENIE_SPACE_ID` | Necessário para conexão | Space/Agent consultado; no Apps injetado por `value_from: genie-space`. |
| `DATABRICKS_STARTER_QUESTIONS` | Quatro sugestões genéricas; no Apps usa a variável de bundle `starter_questions` | JSON com três a cinco perguntas iniciais; valores inválidos são descartados e nenhum clique executa consulta automaticamente. |
| `BRAND_CONFIG` | `{}`; no Apps usa a variável de bundle `brand_config` | Marca padrão pública: empresa, cores, diretrizes e logo data URL opcional. Personalização manual em `localStorage` tem precedência por navegador. |
| `DATABRICKS_OAUTH_SCOPES` | `genie offline_access openid email profile` | Escopos do OAuth local; o Apps declara somente `genie`. |
| `GENIE_TIMEOUT_MS` | `90000`, teto `180000` | Espera total do Genie. |
| `GENIE_REQUEST_TIMEOUT_MS` | `20000`, teto `60000` | Espera de cada chamada HTTP ao Genie. |
| `MAX_RESULT_ROWS` | `200`, teto `1000` | Linhas inline por query. |
| `SESSION_STORE_PROVIDER`, `SESSION_STORE_URL`, `SESSION_STORE_PREFIX` | Memória; prefixo `dtd:sess:` | Candidato Redis; fora de loopback só `rediss://`. Sem troca silenciosa para memória. |
| `BFF_REPLICAS`, `ALLOW_SINGLE_INSTANCE_MEMORY_SESSION`, `REQUIRE_SHARED_SESSION_STORE` | Ver `app/README.md` | Regras para aceitar ou recusar sessão em memória na produção. |
| `GENIE_CERTIFICATION_FILE` | vazio | `genie-selo.json` que liga o selo das respostas da Genie. |
| `TRUST_PROXY` | `false` | Confiança em proxy reverso local; o modo Apps ativa um nível para seu proxy. |
| `TEAMS_CLIENT_ID` / `CLIENT_ID` | Opcional; as três credenciais são obrigatórias juntas | ID do registro Microsoft; variante sem prefixo vem de `.env.teams`. |
| `TEAMS_CLIENT_SECRET` / `CLIENT_SECRET` | Opcional; somente BFF externo | Segredo do bot; nunca entra no manifesto/ZIP ou no Apps. |
| `TEAMS_TENANT_ID` / `TENANT_ID` | Opcional | Tenant Microsoft do bot. |
| `TEAMS_APP_ID` | Gerado pelo `teams:setup` | UUID do manifesto; não precisa ser igual ao bot ID. |
| `TEAMS_DASHBOARD_URL` | `APP_BASE_URL` | Destino HTTPS do cartão: BFF externo ou Databricks Apps. |
| `TEAMS_ENV_FILE` | `.env.teams` | Arquivo opcional com credenciais criadas pelo CLI; ignorado pelo Git. |

No modo local, o botão de login só é habilitado quando host, client ID, client secret e Space ID estão presentes. No Apps, bastam host e Space ID, e a plataforma gerencia a autorização. Reiniciar após alterar `.env` ou `.env.teams`. Não versionar esses arquivos nem credenciais. Se qualquer credencial Teams estiver presente, todas são exigidas; no modo Apps, sua presença é rejeitada porque o bot deve ficar no BFF externo.

## 18. Testes e critérios de aceite

### Testes automatizados atuais

Em 01/01/2027 a suíte tem **350 testes**: 349 aprovados e 1 que só roda no Windows. Em 20/12 eram 131, e na baseline v0.2.0, 56. Os testes da conversão e do kit estão na seção 28.6; os abaixo são os do fluxo original. Onze regressões em `server/dashboard-presentation.test.ts` cobrem as cinco narrativas, outliers, metas, defesa de indicador, HTML e nomes de arquivo. Cinco regressões em `server/genie-presentation.test.ts` verificam especificamente:

- IDs fora de medidas/KPIs, nome composto e ranking ordenado pela receita;
- medida não aditiva rotulada como primeira linha, sem falso total;
- trimestre + ano no eixo, `seriesField=product` e séries alinhadas;
- período único convertido em barras, KPI de soma 66.471 e delta com seis linhas;
- resultado somente com IDs sem KPI ou gráfico inventado.

Além disso:- Sessão anônima não revela configuração sensível e não gera/exporta.
- Sessões demo são independentes; logout de uma não encerra outra.
- Origem cruzada é rejeitada.
- Recomendação retorna três modelos e escolhe financeiro no caso de referência.
- Todos os seis modelos produzem três gráficos e tabela sintéticos.
- Modelo desconhecido, pergunta curta e conversa arbitrária são bloqueados.
- Fluxo genérico pergunta → recomendação → dashboard → runtime → HTML.
- HTML impede fechamento malicioso de script, bloqueia rede e inclui licença.
- Marca padrão é normalizada; cores inválidas, SVG, logo remoto e excesso de tamanho são rejeitados.
- Paleta corporativa chega às opções ECharts e o HTML contém logo, marca e regras sem imagens externas.
- Nome de arquivo é legível, seguro e limitado.
- Normalização Genie é coberta pelos testes existentes do módulo.
- Modo Apps sem headers permanece anônimo; com headers autentica sem expor token.
- Runtime de exportação aceita a identidade encaminhada sem devolver o token.
- Login OAuth local retorna `409 APPS_MANAGED_AUTH` no Apps.
- Genie mockado recebe `Bearer apps-user-token`; depois da geração com cookie, uma requisição sem header volta a ser anônima, demonstrando que o token não foi persistido.
- O manifesto do Apps foi validado com `databricks bundle validate`; nenhum deploy foi executado por essa validação.
- O assistente recomenda Apps quando detectado, React+BFF quando há Genie/warehouse sem Apps e HTML quando nenhum desses recursos é confirmado.
- A seleção explícita de Apps, React+BFF ou HTML é aceita inclusive quando diverge da recomendação; entradas inválidas são rejeitadas.
- O caminho Sem CLI prioriza URL publicada, OAuth completo e HTML nessa ordem, aceita escolha divergente e rejeita URL publicada sem HTTPS.
- Processos reais executam `setup --html` e o setup geral com `PATH` vazio: o primeiro não chama CLI e o segundo entra no fallback Sem CLI, chegando ao HTML sem instalar dependências automaticamente.
- O modo automático ordena candidatos, classifica respostas publicadas e executa uma demonstração real em porta reservada, com health check HTTP 200, navegador desativado somente no teste e encerramento controlado sem servidor remanescente.
- Um servidor TCP real ocupa a porta preferida e a seguinte é selecionada; conflito HMR é simulado, Apps não consulta portas e origem externa não é reescrita.
- O cartão Teams codifica a pergunta, remove menção, rejeita HTTP externo e não declara geração concluída.
- O manifesto usa GUIDs e HTTPS público, omite segredos e gera ZIP com somente manifesto/ícones.
- `POST /api/messages` sem `Authorization` retorna 401 pelo Teams SDK enquanto `/api/health` continua 200.

### Validação do HTML em navegador comum

`npm run test:offline:chrome` usa o Google Chrome via DevTools Protocol, sem adicionar biblioteca de automação. O script gera um dashboard sintético comercial, grava o HTML em `artifacts/`, bloqueia DNS externo e verifica automaticamente:

- `window.OfflineDashboard` e `.offline-shell` presentes sem execução manual de scripts;
- título, três canvas e cinco linhas iniciais;
- pesquisa `Leads` com `1 de 5 linha(s) incorporadas`;
- filtro `Qualificados` aplicado ao gráfico e depois restaurado;
- nenhuma requisição HTTP/HTTPS nem recurso externo;
- captura PNG para revisão visual e encerramento do navegador/perfil temporário.

A aprovação cobre o artefato sintético v0.2.0. Depois do deploy, um validador equivalente foi executado sobre o HTML baixado do novo resultado trimestral real: abertura automática, um canvas, seis linhas, KPI 66.471, pesquisa `Tokyo` com `1 de 6 linha(s) incorporadas`, filtro `Tokyo Tidbits` aplicado/restaurado, captura revisada e ausência de requisições HTTP/HTTPS. Os artefatos dessa rodada permanecem fora do Git em `artifacts/real-v020/`; a narrativa exibiu marcadores Markdown `**` como texto, limitação cosmética pendente.

### Aceite funcional mínimo

1. Abrir a aplicação e entrar na demonstração.
2. Escrever uma pergunta e abrir o guia de quatro passos.
3. Receber exatamente três cartões e poder alterar a seleção.
4. Gerar qualquer um dos seis modelos sem erro.
5. Conferir KPIs, três gráficos, narrativa, tabela, SQL e follow-ups quando houver.
6. Baixar um HTML e abri-lo sem servidor/rede.
7. Filtrar gráfico e pesquisar tabela no HTML.
8. Verificar responsividade em 375 px sem overflow horizontal.
9. Confirmar zero tokens no front-end e no HTML.
10. Em produção, demo indisponível e runtime anônimo retorna 401.

### Aceite adicional para conexão real

- Para o modo local: login e logout reais, redirect URI e escopos aprovados.
- Para o Apps: deploy concluído, consentimento `genie`, headers presentes e ausência de botão de logout local.
- Pergunta simples concluída pelo Genie.
- Follow-up mantém a conversa correta.
- SQL e números conferidos com uma consulta de referência.
- Dois usuários com permissões diferentes observam somente os dados permitidos.
- Timeout, 401, 403, 429, erro SQL e resultado vazio apresentam falhas compreensíveis.
- Resultado externo, truncado e sem gráfico têm comportamento explicitamente comunicado.

### Aceite comparativo das modalidades de entrega

O aceite deve usar as mesmas quatro perguntas Bakehouse, registrar fontes/SQL/números quando disponíveis e separar evidência funcional de compatibilidade de canal. A matriz obrigatória cobre:

1. Genie One oficial em cada superfície disponível;
2. Databricks Genie app oficial no Teams, com OBO, Agent fixado, visualização e auditoria;
3. React+BFF local e externo;
4. Databricks Apps + React;
5. HTML offline do resultado atual;
6. Teams customizado com cartão + link;
7. Teams Tab/dialog React;
8. Databricks Apps em iframe;
9. AI/BI publicado/incorporado.

Cada modalidade recebe um estado **aprovada**, **aprovada com restrições**, **reprovada**, **pendente** ou **bloqueada por dependência**. Itens não implementados não podem ser aprovados por testes de contrato de outra modalidade. A execução detalhada e os critérios específicos estão em `docs/ENTREGA-E-TEAMS.md`, seção 9.

## 19. Limitações e riscos conhecidos

| Limitação/risco | Consequência | Ação futura |
|---|---|---|
| Cobertura real limitada | Um workspace e uma identidade foram validados com quatro perguntas; governança multiusuário e falhas reais continuam pendentes | Testar segunda identidade, permissões e falhas; repetir o aceite em cada workspace. |
| Cobertura das correções visuais | AF-01 a AF-04 foram confirmados nos quatro casos Bakehouse, mas outros schemas e formatos podem revelar novas falhas | Ampliar regressões e o aceite com novos schemas, semânticas e períodos. |
| Seleção automática de medidas/KPIs | Heurísticas de nome podem classificar incorretamente novos schemas; soma do recorte não é necessariamente total da fonte | Revisar semântica, truncamento e SQL; ampliar regressões com casos reais. |
| Eixo e séries temporais | Calendário fiscal e regras temporais fora das heurísticas podem continuar incorretos | Validar AF-06 e testar limites de ano, períodos ausentes e múltiplas categorias. |
| `MemoryStore` | Sessões somem ao reiniciar; não escala em réplicas | Adotar store externo protegido. |
| Links externos e resultados em partes | Resultado só por link fica sem linhas; em partes, só a primeira entra, com aviso de corte | Baixar no BFF com allowlist, limites e autorização. |
| Recomendação por palavras-chave | Pode sugerir narrativa inadequada | Manter escolha humana; melhorar ranking com testes. |
| Heurísticas Genie limitadas | Nem todos os 14 tipos são gerados automaticamente | Evoluir adaptador por intenção e schema. |
| Tabela React limitada a 12 linhas | Não substitui explorador tabular completo | Adicionar paginação/virtualização. |
| HTML copiável | Dados podem circular fora da governança | Classificação, aviso, política de compartilhamento e alternativa online. |
| Markdown da narrativa no HTML | UX-001 publicada e verificada no HTML analítico real: cinco elementos `strong` e nenhum `**` visível; snapshots anteriores preservam o comportamento histórico | Manter parser restrito, CSP e regressões contra XSS; repetir o aceite real em novos workspaces e formatos. |
| Bundle ECharts grande | Build avisa sobre chunk acima de 500 kB | Otimizar imports e medir desempenho. |
| Sem PDF gerado no servidor nem histórico | A apresentação vira PDF pela impressão do navegador | Planejar incrementos separados. |
| Outros deploys do Apps não executados | Runtimes e autorizações podem variar entre workspaces | Repetir o aceite controlado em cada workspace; o host sem protocolo do runtime já é normalizado e testado. |
| Teams customizado não validado no tenant | Manifesto/registro/clientes podem exigir ajustes | Executar `teams:setup` em tenant de teste e checklist de mensagem real. |
| Genie oficial no Teams ainda não aceito | Disponibilidade documentada não comprova consentimento, roteamento, rede ou resposta no workspace | Instalar em ambiente de teste com administradores; validar OBO, Agent, imagens, auditoria, segurança e segunda identidade. |
| Cobertura heterogênea de canais | Testes de React/HTML não comprovam Genie One, Teams oficial, Tabs, iframe ou AI/BI | Manter a matriz por modalidade com estados e evidências independentes. |
| Bot sem vínculo Databricks | Não pode gerar dados reais por conta própria | Manter cartão + link; fase 2 exige OAuth e store persistentes. |
| Porta local alternada | Redirect OAuth cadastrado pode não corresponder | Cadastrar nova URL ou liberar porta original. |
| CLI Teams externo | Versões podem introduzir advisories | Revisar segurança antes da instalação separada; não ocultar com overrides. |
| Conversão e kit provados só com dados fictícios | Relatório real, Power BI publicado, Fabric e permissões da empresa podem revelar falhas | Rodar o kit no trabalho com um relatório e registrar igual, diferente e não conferido. |
| Pesquisa datada | Repositórios podem mudar | Atualizar metadados antes de novas decisões. |

## 20. Plano de reconstrução por marcos

### Marco 1 — Contratos e casca

- Criar projeto React/TypeScript/Vite e BFF Express.
- Copiar os contratos e IDs deste documento.
- Implementar health, sessão, modelos e validação.
- **Verificação:** build e testes de rotas anônimas.

### Marco 2 — Biblioteca visual

- Implementar os seis modelos e `optionFor` para os 14 tipos.
- Criar pergunta, três recomendações e seleção.
- **Verificação:** todos os tipos renderizam com `ChartSpec` de amostra e não há opção arbitrária.

### Marco 3 — Demonstração ponta a ponta

- Gerar três gráficos, KPIs, tabela, narrativa, SQL e sugestões por modelo.
- **Verificação:** pergunta → escolha → dashboard funciona sem rede externa.

### Marco 4 — Identidade e Genie

- Adicionar OAuth/PKCE local ou autorização de usuário no Databricks Apps, OBO e controle de conversas.
- Para o Apps, preservar headers por requisição, escopo `genie`, manifesto e proibição de persistir token.
- Implementar polling, query results, normalização e limites.
- **Verificação:** mocks + teste real com dois usuários.

### Marco 5 — HTML offline

- Construir IIFE ECharts, template seguro, filtros, pesquisa e licença.
- **Verificação:** arquivo abre offline, zero requests externos, escape e mobile aprovados.

### Marco 6 — Endurecimento e operação

- Revisar CSP, rate limit, logs, store, segredos e deployment.
- Completar testes visuais, produção e permissões.
- **Verificação:** todos os critérios das seções 18 e 19 têm evidência e responsável.

### Marco 7 — Entrega externa e Teams fase 1

- Implementar busca limitada de porta/HMR e atualização somente de origem loopback correspondente.
- Integrar Teams SDK com ExpressAdapter e JWT no BFF externo; não usar cookie nem token do Apps no webhook.
- Criar Adaptive Card + deep link, preservação da pergunta no login e escolha de destino BFF/Apps.
- Gerar manifesto e ZIP sem segredos; assistente com login, resumo e `CRIAR`.
- **Verificação:** testes de porta/cartão/manifesto/401, pacote inspecionado e, separadamente, mensagem real no tenant.

### Marco 8 — Normalização visual e release controlado v0.2.0

- Excluir IDs/tempos/rankings das medidas, ordenar rankings e explicitar agregação dos KPIs.
- Compor dimensões e períodos, adicionar `seriesField` e fallback de período único no React/HTML.
- Adicionar regressões AF-01 a AF-04 e validação Chrome sem rede.
- **Verificação local:** 56 testes, lint, build, HTML sintético automático, captura revisada, documentação e apresentação.
- **Gate real pendente:** deploy autorizado, quatro perguntas repetidas e novo HTML real; não promover a produção sem segunda identidade e demais controles.

## 21. Referências oficiais

Consultar a versão vigente antes de mudar a integração:

- Genie Conversation API: https://docs.databricks.com/api/genie/v1/conversation
- Guia Genie Agents/Conversation API: https://docs.databricks.com/aws/en/genie-agents/conversation-api
- Configuração de Genie Agents/Spaces: https://docs.databricks.com/aws/en/genie-agents/set-up
- Genie One e superfícies oficiais: https://docs.databricks.com/aws/en/genie-one/
- Databricks Genie app oficial no Microsoft Teams: https://docs.databricks.com/aws/en/integrations/msft-teams
- Visão geral das integrações Microsoft + Genie: https://docs.databricks.com/aws/en/integrations/msft-genie
- OAuth user-to-machine e PKCE: https://docs.databricks.com/aws/en/dev-tools/auth/oauth-u2m
- Custom OAuth App Integration API: https://docs.databricks.com/api/o-auth/v1/custom-app-integration
- Habilitação por UI e App connections: https://docs.databricks.com/aws/en/integrations/enable-disable-oauth
- Free Edition: https://docs.databricks.com/aws/en/getting-started/free-edition
- Limitações do Free Edition: https://docs.databricks.com/aws/en/getting-started/free-edition-limitations
- Autorização em Databricks Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/auth
- Headers encaminhados pelo Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/http-headers
- Variáveis automáticas do runtime Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/system-env
- Recursos de Apps em bundles: https://docs.databricks.com/aws/en/dev-tools/bundles/resources
- Dependências Node.js no Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/dependencies
- Processo de deploy do Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/deploy
- Teams SDK quickstart: https://learn.microsoft.com/en-us/microsoftteams/platform/teams-sdk/get-started/quickstart-build
- Teams SDK com Express próprio: https://learn.microsoft.com/en-us/microsoftteams/platform/agents-in-teams/host-agent-server
- Adaptive Cards com Teams SDK: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/build-with-teams-sdk
- Ações em Adaptive Cards: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/cards-actions
- Formatação de cartões e ausência de HTML arbitrário: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/cards-format
- Tabs e dialogs: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/what-are-task-modules
- Arquivos em bots: https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/bots-filesv4
- Embedding de Databricks Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/embed
- AI/BI embedding: https://docs.databricks.com/aws/en/dashboards/share/embedding/
- Apache ECharts: https://echarts.apache.org/
- Licença ECharts: https://github.com/apache/echarts/blob/master/LICENSE

Na documentação de configuração consultada, o Genie usa SQL warehouse pro/serverless e o acesso aos dados é avaliado com permissões do Unity Catalog. O aplicativo delega a configuração do warehouse ao administrador do Space/Agent.

## 22. Repositórios de referência da pesquisa

A conclusão da pesquisa é que há grande parte da base necessária distribuída entre projetos, mas não foi encontrado um repositório pronto que entregue genericamente todo o fluxo texto livre → Databricks → biblioteca de layouts e gráficos → React interativo + HTML interativo para download.

Projetos especialmente relevantes:

- https://github.com/databricks-solutions/databricks-agent-foundry — base próxima para geração de relatórios HTML; o fluxo analisado produzia HTML estático, não este contrato completo.
- https://github.com/databrickslabs/kasal — orquestração de agentes e possíveis fluxos de linguagem natural.
- https://github.com/databricks-solutions/aibi-dashboards-external-embedding — embedding externo de AI/BI com governança.
- https://github.com/databricks-solutions/dbx-unifiedchat — experiência de chat unificada no ecossistema Databricks.
- https://github.com/databricks-solutions/genie-visualization-interface — referência de visualização sobre Genie.
- https://github.com/databricks-solutions/network-doctor — exemplo de experiência analítica orientada por agente.

Também foram considerados Genie App Builder, Genie Code, AI/BI e os aceleradores de Power BI detalhados na seção 24. Capacidades, restrições e os 205 projetos estão no relatório e no catálogo funcional; não presumir que qualquer referência implemente o mesmo fluxo deste MVP.

## 23. Definição de pronto para este incremento

A v0.2.0 é considerada um **MVP controlado documentado, validado localmente e em uma rodada real controlada** quando:

- AF-01 a AF-04 têm implementação compartilhada e regressões específicas;
- a suíte contém 56 testes aprovados, lint e build passam e a auditoria é executada;
- o HTML sintético abre automaticamente no Chrome, com gráficos, filtros, pesquisa, ausência de rede e captura revisada;
- especificação, playbook, aceite, README, changelog e apresentação distinguem evidência local, evidência real anterior e pendências;
- o repositório publicado não contém segredos nem artefatos temporários de teste;
- o build é publicado no Databricks Apps, as quatro perguntas reais são repetidas e AF-01 a AF-04 são confirmados nesses casos;
- um novo HTML real é baixado e aprovado em abertura automática, conteúdo, pesquisa, filtro e ausência de rede;
- o aceite histórico é preservado e a nova rodada é registrada sem ampliar indevidamente a cobertura.

Esses gates foram concluídos em 17 de dezembro de 2026 e estão registrados na seção 10 do aceite. Isso não significa prontidão irrestrita para produção. Segunda identidade, acesso negado, erros reais, auditoria persistente, store externo, calendário fiscal, Markdown da narrativa e canais externos continuam com seus próprios gates.


## 24. Laboratório Power BI → análise → reconstrução

Esta seção descreve o incremento posterior à v0.2.0, inicialmente validado localmente e depois publicado e verificado no Databricks Apps em 17 de dezembro de 2026. Os aceites Genie/HTML anteriores não são evidência de equivalência Power BI; o laboratório possui cobertura e limites próprios. A pesquisa, os projetos reutilizáveis, as referências e a matriz detalhada estão em `docs/POWERBI-PARA-DATABRICKS.md`.

### 24.1 Objetivo e fronteira

O usuário escolhe **Importar Power BI** na mesma fábrica e envia um PBIX/PBIT/ZIP ou aponta uma pasta com vários arquivos e projetos PBIP. O navegador planeja o lote e o BFF analisa cada definição, retornando especificações canônicas usadas para:

1. inventariar páginas, visuais, modelo, DAX, relacionamentos, RLS e linhagem quando legíveis;
2. criar assessment, baseline versionada por fingerprint e observabilidade de joins/regras/indicadores/big numbers;
3. homologar estrutura e evidências de valores com matriz, diagnóstico e tentativas de correção;
4. declarar cobertura e lacunas por componente;
5. mostrar prévia React estrutural por página/posição;
6. baixar blueprint HTML offline, inventário do lote, homologação e JSON para outra LLM/agente;
7. comparar sete rotas com prós, contras e requisitos;
8. planejar migração total/seletiva/aprimorada/redesenhada, escolher cinco destinos e gerar uma prévia React/HTML exclusivamente sintética com script `dbldatagen`.

A baseline não avalia DAX, não executa Power Query, não carrega dados reais e não publica AI/BI. O estúdio separado avalia somente um subconjunto de agregações DAX sobre dados fictícios; isso não é tradução nem homologação de produção. A tradução com prova é outro caminho, descrito na seção 28. Link privado depende de OAuth Microsoft e consentimento; o endpoint atual retorna 501 em vez de simular importação. Nenhum PBIX real do usuário foi fornecido.

### 24.2 Arquivos e responsabilidades

```text
app/shared/powerbi.ts                  PowerBIReportSpec, assessment v2, cobertura e planos
app/shared/powerbi-validation.ts       Evidências, matriz, diagnóstico e ciclos
app/shared/powerbi-performance.ts      Evidências e comparativo de tempos por baseline
app/shared/powerbi-migration.ts       Planos, acesso, estratégias, seleção e evidências
app/shared/powerbi-synthetic.ts       Amostra local, DAX simples e script dbldatagen
app/shared/powerbi-batch.ts            Planejamento e limites de arquivos/pastas
app/server/powerbi.ts                  ZIP seletivo, limites, cobertura e orquestração
app/server/powerbi-assessment.ts       Baseline, métricas, indicadores e linhagem Databricks
app/server/powerbi-recommendations.ts  Recomendações determinísticas priorizadas
app/server/powerbi-ast.ts              JSON UTF-16LE/UTF-8 e helpers seguros
app/server/powerbi-model.ts            DataModelSchema, model.bim, TMDL e linhagem
app/server/powerbi-report.ts           PBIR, Layout legado, visuais, filtros e tema
app/server/powerbi-datamodel.ts        Metadados do DataModel comprimido do PBIX
app/server/powerbi-tmsl.ts             Modelo reconstruído a partir dos metadados
app/server/powerbi-tmdl.ts             Escrita do TMDL do projeto editável
app/server/powerbi-project.ts          Projeto PBIP editável
app/server/powerbi-worker.ts           Leitura em processo separado, com tempo limite
app/server/powerbi-plans.ts            Matriz das sete rotas de destino/coexistência
app/src/components/PowerBIImport.tsx   Upload, múltiplos arquivos, pasta e link
app/src/components/PowerBIBatchOverview.tsx Inventário e versões do lote
app/src/components/PowerBIAssessment.tsx Baseline, recomendações, matriz e tentativas
app/src/components/PowerBIRecommendations.tsx Ações priorizadas e referências
app/src/components/PowerBIPerformance.tsx Modelo, importação e comparativo de tempos
app/src/components/PowerBIReportPreview.tsx Prévia, modelo, linhagem UC e downloads
app/src/components/PowerBIMigrationStudio.tsx Planejamento, aprimoramento e simulação
app/src/lib/powerbi-batch.ts           Execução do lote e ZIP PBIP em memória
app/src/lib/powerbi-blueprint.ts       HTML offline navegável e seguro
app/server/powerbi.test.ts             Fixtures sintéticos e casos de erro
app/server/powerbi-validation.test.ts  Baseline, valores, divergências e correção
app/server/powerbi-batch.test.ts       Pastas, versões, limites e falhas isoladas
app/server/powerbi-blueprint.test.ts   CSP, escape e nomes de download
app/server/powerbi-migration.test.ts   Estratégias, dependências, evidências e gêmeo sintético
```

`Home.tsx` alterna entre **Pergunta em texto** e **Importar Power BI**. Os fluxos compartilham sessão e marca da aplicação, mas a `PowerBIReportSpec` continua estrutural. Somente o estúdio explícito **Planejar e simular** pode derivar uma `DashboardSpec` separada com `source: 'synthetic'`; produção exige datasets reais, reconciliação semântica e identidade.

### 24.3 Contrato canônico

```ts
interface PowerBIReportSpec {
  kind: 'PowerBIReportSpec'
  version: 1
  title: string
  source: {
    fileName: string
    inputKind: 'pbix' | 'pbit' | 'pbip'
    fileSize: number
    reportFormat: 'pbir' | 'legacy' | 'mixed' | 'not-found'
    hasBinaryDataModel: boolean
    hasReadableModel: boolean
  }
  generatedAt: string
  analysisMode: 'structural'
  containsData: false
  report: { pages: PowerBIPage[]; filters: string[]; theme: { name?: string; colors: string[] } }
  model: {
    name?: string
    culture?: string
    tables: PowerBITable[]
    relationships: PowerBIRelationship[]
    roles: PowerBIRole[]
  }
  coverage: PowerBICoverage[]
  targets: PowerBITargetPlan[]
  warnings: string[]
  assessment: PowerBIMigrationAssessment
  summary: {
    pages: number; visuals: number; tables: number; columns: number
    measures: number; relationships: number; roles: number; filters: number
  }
}
```

Os tipos completos estão em `shared/powerbi.ts`. Expressões DAX/M são preservadas para análise autenticada; não são executadas. A linhagem resumida na prévia contém conector/catalog/schema/table, sem host ou connection string.

Cobertura usa `extracted`, `partial`, `unavailable` ou `requires-api` para relatório, visuais, formatação, filtros, modelo, DAX, relacionamentos, RLS, linhagem e dados. “Extraído” significa definição recuperada, não equivalência visual/numérica. `visualCoveragePct` mede apenas tipos com `mappedKind`, não fidelidade.

### 24.4 Leitura e segurança

`analyzePowerBIArchive()` usa `fflate.unzipSync` com filtro. Somente `Report/Layout`, `DataModelSchema`, `model.bim`, TMDL, PBIR e temas são selecionados. Do `DataModel`, só o catálogo de metadados é mantido (`powerbi-datamodel.ts`); as linhas de dados são descartadas.

Limites individuais: 100 MB de entrada; 6.000 entradas; 12 MB por parte; 48 MB de definições selecionadas. Lote no cliente: 12 relatórios/projetos, 6.000 arquivos e 300 MB. Exige sessão e mesma origem; rate limit específico de 24 importações por IP/5 minutos. Arquivo e conteúdo não são persistidos nem logados. Erros usam `PowerBIImportError` com status/code seguros.

TMDL usa somente leitura de `@pbip-tools/tmdl-parser`. Não utilizar serializers deste pacote na versão atual. Para PBIX, `powerbi-datamodel.ts` lê os metadados, `powerbi-tmsl.ts` reconstrói a definição e `powerbi-tmdl.ts` escreve o TMDL; se a leitura falhar, o sistema avisa e pede PBIT/PBIP.

### 24.5 Destinos e estados de prontidão

O contrato `PowerBITarget` aceita `powerbi`, `aibi`, `aibi-embedded`, `react`, `html`, `genie` e `hybrid`. A matriz sempre retorna sete planos com prós, contras, requisitos, passos e cobertura de tipos visuais. `fit` expressa aderência inicial, não aprovação.

| ID | Destino | `readiness` | O que existe nesta etapa |
|---|---|---|---|
| `powerbi` | Manter Power BI + Databricks SQL | `source-optimization` | Plano de repoint/otimização; recomendado quando a linhagem Databricks é identificada. |
| `aibi` | AI/BI + metric views | `native-path` | Plano para importação nativa; PBIT com modelo legível recebe recomendação inicial. |
| `aibi-embedded` | AI/BI publicado ou incorporado | `integration-plan` | Plano de publicação/embedding e seus testes de identidade/RLS. |
| `react` | React interativo + BFF | `structural-preview` | Prévia estrutural por páginas/posições e, separadamente, prévia local sintética no estúdio; dados reais não conectados. |
| `html` | HTML interativo autocontido | `structural-download` | Blueprint estrutural e download interativo do snapshot sintético; nenhum contém dados reais da origem. |
| `genie` | Genie + ontologia do Power BI | `semantic-plan` | Plano para reutilizar definições como conhecimento externo. |
| `hybrid` | Transição híbrida | `transition-plan` | Plano de coexistência e desativação por aceite. |

React estrutural, blueprint HTML, JSON e a simulação sintética React/HTML são artefatos/saídas implementados. As demais opções não criam recursos nem executam migração. A recomendação prioriza AI/BI para PBIT com modelo legível e manter Power BI quando há fonte Databricks; demais casos permanecem condicionais/limitados conforme o modelo recuperado.

Para React, futuras consultas devem usar datasets governados, DAX reconciliado e identidade. Dados sintéticos só são permitidos na simulação explicitamente etiquetada, nunca como substituto silencioso de produção. O HTML usa JSON escapado, `textContent`, navegação e CSP `connect-src 'none'`. Publicação, embedding e conversão exigem ação e confirmação separadas.

### 24.6 Assessment, baseline, evidências e correção

`buildPowerBIAssessment()` cria `PowerBIMigrationAssessment` v2 após a leitura. O fingerprint SHA-256 usa somente `report` e `model`; `baselineId` contém seus primeiros 16 caracteres e permanece estável quando só metadados operacionais mudam. O assessment registra métricas de páginas, visuais, tabelas, colunas calculadas, joins ativos/inativos, indicadores, big numbers, filtros, regras, RLS, partições e fontes. Indicadores DAX são identificados como `Tabela[Medida]`; cartões sem medida legível recebem ID `visual:página/visual`.

`databricksLineage` relaciona tabela Power BI, conector, catalog/schema/table, nome triplo e `mappingStatus=complete|incomplete`. Todo item usa `unityCatalogStatus=not-verified`: o mapa é extraído do arquivo, não de uma consulta ao UC. `databricksTables` conta somente nomes triplos completos e únicos. A integração oficial Power BI como fonte externa de conhecimento pode complementar linhagem/ontologia, mas seu mecanismo de metadados não substitui OAuth/OBO nas consultas do aplicativo.

`buildPowerBIRecommendations()` produz ações determinísticas de performance, governança, ontologia e segurança. A prioridade usa sinais como DirectQuery, densidade visual, lacunas de modelo, quantidade de medidas e RLS. Recomendações incluem evidências e referências, não executam alterações nem declaram validação no UC. O blueprint offline preserva as recomendações, mas remove suas URLs externas para manter o artefato sem referências de rede.

`analysisDurationMs` mede a importação estrutural no BFF. `PowerBIPerformanceEvidence` é um contrato separado, vinculado à baseline, com observação `report:open` e uma por visual. Aceita durações origem/destino e DAX, contexto e tolerâncias; máximo de 1.000 observações, IDs conhecidos/únicos e números finitos de 0 a 86.400.000 ms. O export bruto do Performance Analyzer ainda não é parseado. `comparePowerBIPerformance()` usa por padrão a maior tolerância entre 20 ms e 2%, retorna `improved`, `regressed`, `unchanged` ou `pending` e percentual positivo para destino mais rápido. Origem zero ou par incompleto não gera percentual. O resumo soma apenas pares preenchidos e não representa abertura total com visuais paralelos. Esse comparativo não altera a homologação de valores ou segurança.

`shared/powerbi-validation.ts` cria um candidato canônico e compara páginas, visuais, descrições, big numbers, tabelas, joins, indicadores, regras, papéis e linhagem. Cada check possui categoria, baseline, resultado, diagnóstico e ação corretiva. Estados: `passed`, `divergent`, `pending`, `not-applicable`; estado geral: `approved-scope`, `awaiting-evidence` ou `divergent`.

Valores usam `PowerBIValueEvidence.observations` com `indicatorId`, `context`, `sourceValue`, `targetValue`, `tolerance` e `relativeTolerance`. `null` significa ausência de evidência e nunca zero. O parser aceita no máximo 500 observações e somente números finitos. A cobertura exige pares para todos os indicadores identificados antes de homologar o escopo.

`runPowerBIHomologation()` executa até três tentativas por chamada. Se uma categoria não numérica divergir, o candidato estrutural é reconstruído da baseline e toda a matriz é repetida. Valores divergentes recebem hipóteses de filtro/join/escala/sinal/agregação/perda de registros, mas não são alterados automaticamente: é obrigatório reexecutar o destino e importar nova evidência. O histórico contém até 20 tentativas na memória da tela e no download, sem banco persistente.

A importação em lote usa `planPowerBIBatch()` no cliente. Arquivos PBIX/PBIT/ZIP seguem individualmente para o endpoint; arquivos de uma pasta são agrupados pelo prefixo `Nome.Report`/`Nome.SemanticModel`. Apenas definições selecionadas são compactadas com `fflate` em memória. O inventário agrupa possíveis versões por título normalizado e mantém cada baseline separada. Não existe endpoint de lote nem armazenamento server-side dos arquivos.

### 24.7 Evidências e gates

Os fixtures públicos `BakehouseReport.pbit` e `Simple_BakehouseReport.zip` foram lidos localmente com o mesmo resumo: 1 página, 11 visuais, 6 tabelas, 51 colunas, 1 medida, 5 relacionamentos, 0 papéis explícitos e 0 filtros. Eles permanecem em `artifacts/powerbi/`, fora do Git.

A regressão daquele incremento executou **81 testes aprovados**, lint e build; os testes Power BI cobrem PBIT/PBIR, PBIX legado UTF-16LE, PBIP/TMDL, RLS, DAX, linhagem, ZIP inválido, autenticação, link pendente, blueprint, escape, baseline determinística, cobertura e valores, diagnóstico de divergências, correção em ciclos, planejamento/falhas de lotes e pastas, além de template/comparativo de performance, tolerâncias, origem zero, baseline incorreta, durações inválidas, IDs desconhecidos/repetidos e valores omitidos.

O aceite visual real no app local cobriu upload PBIT e PBIP, páginas/visuais, cobertura, sete destinos, modelo/linhagem, downloads JSON/HTML, link online pendente e viewports 1440/1024/768/375 sem overflow. Os downloads foram inspecionados: `containsData=false`, sete targets e CSP `connect-src 'none'`. O aceite ampliado também cobriu assessment com oito cartões, evidências sintéticas, divergência 100 × 50 diagnosticada, reconciliação em três tentativas, matriz `approved-scope`, lote com duas fingerprints e pasta PBIP sem falhas. Evidências e capturas ficam em `artifacts/acceptance/`, fora do Git, e estão resumidas nas seções 11 e 12 do aceite.

Depois do deploy de 17 de dezembro de 2026, a interface do Apps repetiu o upload PBIT com a mesma baseline `5b1633268bcb97b8`, assessment e estado inicial `awaiting-evidence`; uma evidência sintética produziu `approved-scope`. O lote PBIT + PBIP gerou as baselines `5b1633268bcb97b8` e `11a3d43a1cfbcad5`, zero grupos de versões e zero falhas, sem dados. A configuração do app e os recursos de nuvem foram preservados. Essa verificação publicada comprova o fluxo estrutural e a matriz com massa de teste, não a aquisição ou homologação de valores reais; detalhes na seção 13 do aceite.

O incremento local de assessment v2 foi validado em 18 de dezembro de 2026 com ambos os fixtures. Foram observadas seis recomendações, seis linhagens Databricks `not-verified` e 12 observações de performance por arquivo. A evidência sintética cobriu ganho, regressão, equivalência e pendência, com resumo de 3.500 ms para 2.740 ms e +21,7% somente nessa massa fictícia. A navegação entre abas preservou o estado após correção; 1440/375 px ficaram sem overflow da página, a importação respondeu HTTP 200 e o console não registrou erros. A regressão final repetiu 81 testes, lint, build, audit e Chrome offline. Detalhes na seção 14 do aceite. Não houve consulta ao UC, medição real de abertura, deploy ou push deste incremento.

Antes de chamar uma futura versão de conversora completa, são gates obrigatórios: PBIX real do usuário; tenant Microsoft e link autorizado; DAX convertido e reconciliado com dados reais (com dados fictícios já foi, na seção 28); publicação AI/BI aceita; dados React com RLS/OLS e duas identidades; screenshots/diferenças por página; bookmarks, drill-through, custom visuals e interações classificados individualmente.


### 24.8 Estúdio de migração e gêmeo sintético sem origem

O incremento local adiciona **Planejar e simular** sem modificar o parser nem a baseline. O estúdio é inteiramente local no navegador depois da importação estrutural; somente o download do HTML reutiliza o endpoint autenticado já existente que fornece o runtime ECharts. Não há nova rota de dados, conexão Microsoft, execução Spark ou persistência.

#### Contratos e estados

`PowerBIMigrationPlan` (`shared/powerbi-migration.ts`) contém:

- `baselineId` e `sourceFingerprint` para impedir confusão entre versões;
- `access.mode`: `metadata_only`, `embedded_data`, `live_readonly` ou `live_full`;
- `strategy`: `as_is`, `selective`, `enhancement` ou `redesign`;
- `delivery`: `react-app`, `react-bff`, `html`, `aibi` ou `powerbi-pbip`;
- `layoutModelId`: um dos seis IDs compatíveis de `shared/dashboard.ts`;
- `selection`: páginas, visuais, medidas, tabelas, colunas, joins, papéis, filtros, dependências automáticas e pendências;
- `enhancements`: medidas ou colunas calculadas planejadas, com expressão e justificativa;
- `synthetic`: seed, perfil funcional/performance, volume plano, amostra local, período, nulos, casos-limite e destino UC isolado;
- `evidence`: origem sintética, homologação real pendente, RLS de produção não validada e comparação de performance real não validada;
- `workingCopy`: original preservado e estado `planned-not-written`.

Os modos online são somente declarações de requisito. `embedded_data` não presume que `DataModel` contenha dados Import acessíveis. Não há decodificação VertiPaq. AI/BI e PBIP/TMDL são planos; o destino Power BI não regrava PBIX/PBIT binário.

#### Fechamento de dependências

`resolvePowerBISelection()` expande página → visuais, visual → campos, medida → medidas/colunas DAX recursivas e tabelas → relacionamentos/RLS. Filtros de página/visual e filtros do relatório entram quando há página selecionada. Novas colunas calculadas são analisadas antes do fechamento dos relacionamentos. Itens ambíguos/ausentes ficam em `unresolved` e geram revisão, não dependência fictícia.

`validatePowerBIEnhancements()` exige tabela existente, nome válido, expressão de até 4.000 caracteres e ausência de colisão. Aprimoramentos só são aplicados à estratégia `enhancement` e nunca mutam `spec.model`.

#### Geração sintética

`generatePowerBISyntheticDataset()` limita a amostra a 200 linhas/tabela e separa `requestedRowCount` de `materializedRowCount`. Gera valores por tipo e nome de coluna, seed, nulos, zero/negativos e limites de data. Chaves dos relacionamentos selecionados são alinhadas e órfãos são contados. O contrato valida seed, datas, volume, taxa de nulos e identificadores de catálogo/schema; `writeToUnityCatalog` é sempre `false`.

O avaliador executa apenas agregações simples sem filtros: `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `DISTINCTCOUNT` e `COUNTROWS`. Expressões fora desse subconjunto ficam `unsupported`, com `value: null`. Novas colunas calculadas não têm DAX executado. A `DashboardSpec` resultante usa `source: 'synthetic'`, KPIs não avaliados explícitos, gráficos compatíveis/fallback identificado, narrativa de limitações e os mesmos seis modelos do produto.

`generatePowerBIDbldatagenScript()` produz Python para Databricks Runtime 13.3 LTS+, conforme o requisito documentado pelo projeto `databrickslabs/dbldatagen`. Usa seed numérica derivada da seed textual, volume independente, PK/FK e `WRITE_TO_UC = False`. O bloco de escrita requer intervenção manual; identificadores são validados e strings são escapadas. A reprodutibilidade é por motor: TypeScript e Spark não precisam coincidir valor a valor.

#### Apresentação e exportação

`PowerBIMigrationStudio.tsx` guia acesso → estratégia/destino → seleção → aprimoramentos opcionais → layout → carga. Os artefatos baixáveis são plano JSON, amostra JSON, script Python e HTML interativo. React e HTML compartilham a mesma `DashboardSpec`; a fonte do runtime em `src/offline/runtime.ts` diferencia amostra sintética truncada de resultado real limitado pelo BFF. O painel permanece montado ao trocar de aba, mas recarregar a página elimina o estado.

#### Gates e verificação

A suíte daquele incremento registrou 93 testes. O aceite PBIT no Chrome percorreu as quatro estratégias e o perfil de performance, downloads e abertura offline, em 1440/375 px sem overflow, erros de console ou HTTP. `python -m py_compile` aprovou a sintaxe do script gerado; não houve execução no Databricks. Detalhes na seção 15 do aceite.

Não ampliar essa evidência para: extração VertiPaq, tradução DAX completa, Power Query, números reais, RLS/OLS, desempenho de produção, publicação AI/BI, escrita PBIP ou deploy. Esses itens continuam gates separados.


## 25. Incremento local de narrativa e desenhos da versão madura

Em 20 de dezembro de 2026, a narrativa offline passou a usar um parser restrito e nós DOM explícitos, sem `innerHTML`. O subconjunto suporta negrito, itálico, código inline, quebras e links HTTPS sem credenciais; entradas inseguras permanecem texto. A cópia `dashboard-real-ux001.html` foi validada no Chrome em 1440/375 px com pesquisa, filtro, seis negritos, sete quebras e zero rede; a origem foi preservada. A regressão local registrou 111 testes, lint, build e audit aprovados. Detalhes na seção 19 do aceite.

Também foram preparados os ADRs propostos `docs/adr/PBI-005-aquisicao-reconciliacao.md` e `docs/adr/GOV-001-sessoes-multiusuario.md`. Eles definem adaptadores independentes de origem/destino, cobertura explícita DAX/Power Query, store externo com falha segura e 14 casos reais de governança. Nenhum adaptador online/store foi implementado ou provisionado e PBI-005/GOV-001 continuam abertos. A correção UX-001 foi inicialmente validada localmente e depois publicada e verificada no HTML analítico real, conforme a seção 24 do aceite; isso não amplia a cobertura para segunda identidade ou permissões diferentes.


## 26. Versões do mesmo relatório e rotas de evolução visual

### 26.1 Apresentações derivadas sem nova consulta

O fluxo de pergunta em texto passa a oferecer os seis modelos depois que o `DashboardSpec` já foi retornado. `Home.tsx` mantém o resultado canônico e o `modelId` apresentado; `createDashboardVariant()` em `shared/dashboard-variants.ts` deriva uma cópia de apresentação por transformação pura. A prévia de migração Power BI reutiliza `DashboardView`, mas não exibe esse seletor porque já possui sua própria escolha de layout antes da simulação.

A troca não chama recomendação, Genie nem `POST /api/dashboards/generate`. Permanecem preservados `kind`, `version`, título, pergunta, fonte, `generatedAt`, narrativa, KPIs, tabela, SQL, perguntas sugeridas, `conversationId`, `rowCount` e truncamento. As colunas e linhas dos gráficos também são preservadas; somente tipo, campos de representação e nota podem mudar. O mesmo objeto é retornado quando o modelo escolhido já está ativo.

As regras evitam representações semanticamente indevidas: gauge e radar exigem significado percentual e escala 0–100; dispersão exige duas medidas e seis linhas; heatmap exige duas categorias e uma medida; boxplot e waterfall não são convertidos. Categorias, temporalidade e composição orientam barras, linha, área, rosca e treemap. Não há inferência de novas medidas nem alteração de números.

`dashboardFileName(title, modelId)` mantém compatibilidade quando o segundo argumento é omitido e acrescenta o ID quando informado. O HTML incorpora a variante selecionada, com o mesmo `DashboardSpec` canônico nos campos preservados e a CSP offline já existente.

### 26.2 Avaliação das opções propostas

A análise abaixo é de **adequação à arquitetura atual**, não uma auditoria atualizada de recursos, segurança ou versões dos projetos sugeridos. Nenhuma integração externa foi adicionada neste incremento.

| Opção ou categoria | Ganho potencial | Decisão para este projeto |
|---|---|---|
| ECharts + variantes locais | Mais formas de leitura com o mesmo snapshot, sem infraestrutura ou nova consulta | **Implementado agora**, com allowlist e testes de compatibilidade. |
| Evidence e narrativa SQL + Markdown | Relatórios versionáveis e narrativas executivas mais ricas | Avaliar como evolução de autoria/exportação, sem substituir o fluxo Genie/OBO. |
| Rill, Lightdash e Bruin DAC | Dashboard-as-code, métricas versionáveis e destino para Git/CI | Avaliar exportadores a partir de contratos canônicos; não executar outra engine dentro do BFF atual. |
| D3 | Controle fino para visuais que a allowlist ECharts não representa | Adicionar somente sob um caso visual comprovado, com renderizador React/offline e testes próprios. |
| Netdata e Grafana | Observabilidade de aplicação, infraestrutura e séries operacionais | Usar para monitoramento, não como apresentação do relatório Genie nem como dependência de exportação. |
| Superset e Metabase | Self-service e portal de BI para equipes de negócio | Tratar como destinos/arquiteturas separadas, com identidade, camada semântica e aceite próprios. |
| Dash, Reflex, NiceGUI e Panel | Aplicações analíticas customizadas em Python | Considerar apenas se o requisito de stack mudar; não criar uma segunda stack neste incremento. |
| nao e anfra | Exploração de BI agêntico e geração orientada por camada semântica | Manter como pesquisa; exigir revisão de governança, segurança e maturidade antes de qualquer prova de conceito. |

A recomendação é preservar o núcleo `DashboardSpec` e OAuth/OBO, evoluindo primeiro para narrativa SQL+Markdown e exportação dashboard-as-code. Integrações não devem duplicar consultas nem contornar o Genie e as permissões do Unity Catalog.

### 26.3 Gates e evidência local e publicada

Sete testes novos cobrem os seis modelos, imutabilidade, campos canônicos, top 5 de receita, dispersão, gauge, radar, heatmap, boxplot/waterfall, nome do arquivo e payload exportado. Duas regressões adicionais cobrem o histórico presente/ausente nos hooks de build. A cadeia final registra **120 testes**, lint, build e auditoria sem vulnerabilidades conhecidas.

`npm run test:variants:chrome` automatiza o fluxo real da demonstração em Chrome, exigindo o servidor local ativo. O aceite percorreu os seis botões com zero novas gerações, preservou KPIs/narrativa/tabela/data, baixou a versão analítica e abriu o arquivo com três canvas e zero requisições externas. Desktop usou três colunas e mobile 375 px duas, com alvos acima de 44 px e sem overflow após o redimensionamento dos gráficos. Quatro capturas foram revisadas em `artifacts/variant-validation-qXyZ2G/`.

Em 20 de dezembro de 2026, a primeira publicação falhou porque o build remoto não tinha `melhoria-continua/registros.json` fora de `app/`; o deployment anterior permaneceu ativo. DEPLOY-005 corrigiu o hook com validação estrita no repositório e ausência explícita no pacote autônomo. O deployment `01f1fca3fd961d048448c173fab4636f` foi concluído e verificado como `RUNNING`/`ACTIVE`/`SUCCEEDED`.

A consulta das 15:38 respondeu HTTP 200 com cinco linhas e KPI 55.713. As seis variantes publicadas preservaram os campos canônicos e geraram somente um `POST /api/dashboards/generate`. O HTML analítico publicado passou offline, sem rede, sem `**` visíveis e com cinco elementos `strong`. O smoke de importação do Power BI manteve a prévia sintética separada do fluxo de pergunta. Detalhes na seção 24 do aceite.

Não houve commit ou push, nem se declara integração com D3, Netdata, Grafana ou as demais plataformas avaliadas. Segunda identidade, permissões diferentes e reconciliação independente permanecem pendentes.

## 27. Apresentações narrativas, outliers e defesa de indicador

### 27.1 Contrato e arquitetura local

`shared/dashboard-presentation.ts` acrescenta uma camada de composição sobre o `DashboardSpec`, sem alterar o contrato canônico nem os seis modelos visuais. `createDashboardPresentation(dashboard, { mode, tone, indicatorId })` produz `DashboardPresentation` com até sete `PresentationSlide`; a transformação não muta o dashboard e não executa consulta, LLM ou dependência externa. Os modos são `indicadores`, `tecnica`, `mista`, `executiva` e `indicador`; a defesa aceita `avanco` ou `risco` e um indicador elegível.

`PresentationStudio.tsx` oferece os modos, indicador/tom, outliers com exemplo, prévia paginada e download. É renderizado por `DashboardView` somente no fluxo de pergunta em texto, identificado pela presença de `onVariantChange`; a prévia Power BI permanece sem esse estúdio. Trocar narrativa não chama `POST /api/dashboards/generate`.

`src/lib/presentation-html.ts` gera o HTML autocontido e seu nome seguro. O arquivo usa CSP `default-src 'none'` e `connect-src 'none'`, imagens somente como `data:`, conteúdo escapado, navegação inline por botões/teclado e `@media print`. O download não chama `/api/dashboards/export-runtime`. **Imprimir / salvar PDF** delega a paginação ao navegador; não existe exportação PPTX nesta etapa.

### 27.2 Regras analíticas e linguagem

A detecção usa cercas de Tukey de **1,5 × IQR**, somente com quatro ou mais valores numéricos e IQR não zero. Boxplot, waterfall e gauge são excluídos. O resultado é um `OutlierInsight` para investigação, nunca classificação automática de erro, causa, fraude, impacto ou favorabilidade.

`detectTargetComparisons()` exige campos explícitos como Realizado e Meta e expõe diferença aritmética. A interface preserva a ressalva de que exceder a meta pode ser positivo ou negativo conforme a medida. A defesa de avanço apresenta evidência sem atribuir causalidade isolada; a de risco apresenta cenário e plano sem prometer consequência, exigindo revisão de causa, exposição, probabilidade e impacto.

As lâminas limitam-se a quatro KPIs principais e oito linhas de evidência visual. A narrativa técnica inclui pergunta, método, SQL original e limites; a executiva privilegia resultado e desvios; a mista combina rastreabilidade e negócio. Nenhum modo cria medidas, números ou metas.

### 27.3 Gates e estado de entrega

Onze testes novos cobrem modos, imutabilidade, evidências, SQL, IQR, amostra insuficiente, seleção por medida, meta, avanço/risco, escape/CSP e nome. A regressão final aprovou **131 testes**, lint, build e `npm audit` com zero vulnerabilidades conhecidas. O aviso de chunk ECharts acima de 500 kB permanece.

`npm run test:presentations:chrome` exige o servidor local ativo e produz `artifacts/presentation-validation-*`. O aceite `presentation-validation-s0Pxoz` percorreu os cinco modos com 5, 7, 6, 5 e 5 lâminas, zero novas gerações, defesa de risco sem causalidade e download executivo de cinco lâminas. O HTML abriu offline, navegou e fez zero requisições externas. Desktop/mobile de 375 px não tiveram overflow; quatro capturas foram revisadas. A primeira captura inadequada durante rolagem suave não foi aceita; o harness foi corrigido para rolagem instantânea e repetido.

A arquitetura aproveita princípios já documentados do Agent Foundry (relatório estruturado) e Kasal (superfícies declarativas), sem nova integração. **Estado:** `published` no deployment `01f1fcd050ae1e6ebf4df5a6866fbb33`. A consulta real das 20:55 respondeu HTTP 200 com cinco produtos e KPI 55.713; cinco narrativas e dois tons mantiveram uma única geração, o download não chamou o runtime e o HTML real passou offline em 1440/375 px. Detalhes na seção 26 do aceite. Não houve commit ou push. Segunda identidade, permissões diferentes, reconciliação independente e PPTX permanecem fora do aceite.

## 28. Do Power BI ao Databricks: conversão, kit e prova por visual

Esta seção cobre o que entrou depois da seção 27, entre 23 e 28 de dezembro de 2026. Os guias de uso são `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md`, `docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md` e `kit-databricks/LEIA-ME.md`.

### 28.1 Fluxo e princípio

```text
PBIX, PBIT ou PBIP
    ↓
Modelo, visuais e filtros lidos do arquivo
    ↓                                      ↓
DAX → SQL e metric views            Réplica PBIP, HTML e projeto React
    ↓                                      ↓
Parte 1: Databricks = Power BI      Parte 2: HTML = original publicado
    ↓                                      ↓
              prova-por-visual.html
    ↓
Espaço e selo da Genie, só com consultas aprovadas
```

O Power BI é a referência. Regras que uma reconstrução precisa manter:

1. O que não tem tradução comprovada sai como **não convertido**, com o motivo. Nunca sai um número aproximado.
2. Etapa do Power Query não traduzida bloqueia as medidas que dependem dela. Regra de acesso não lida por inteiro bloqueia a visão.
3. Falta de permissão, limite, erro e resposta cortada viram **não conferido**, nunca igual.
4. Tradução ainda não comparada com o Power BI Desktop sai marcada (`unproven`) e vale apenas onde a comparação der igual.
5. N maiores e filtro sobre medida viram uma lista de itens calculada antes, em DAX e em SQL, que filtra o visual e os totais. A ordem é a das consultas do Power BI Desktop: filtros de coluna, N maiores e, por último, filtro de medida. Fora dela, o visual fica pendente.
6. Resultado de outro plano não entra na comparação. O código do plano vem do conteúdo do relatório, do modelo e das consultas.
7. O SQL gerado não executa sozinho: o app só grava arquivos, e o kit só cria visões se a pessoa marcar, sem trocar as que já existem.

### 28.2 Comandos

| Comando em `app/` | Função | Onde roda |
|---|---|---|
| `powerbi:extrair` | PBIX → projeto PBIP editável | Qualquer sistema |
| `powerbi:alterar` | Aplica um changeset em outra cópia | Qualquer sistema |
| `powerbi:modelos` | Lista os modelos abertos no Desktop | Windows |
| `powerbi:homologar` | Compara original e réplica | Windows; `--so-definicao` em qualquer sistema |
| `powerbi:mapa` | Gera o mapa de tabelas e as consultas que o conferem no Unity Catalog | Qualquer sistema |
| `powerbi:databricks` | Gera `plano.json`, visões, metric views e verificações | Qualquer sistema |
| `powerbi:consultar` | Lê no Desktop os números de referência | Windows |
| `powerbi:comparar` | Compara SQL, metric view e Genie; gera o espaço e o selo | Qualquer sistema |
| `powerbi:exemplo` | Recria a Loja Fictícia | Qualquer sistema |

### 28.3 Módulos em `app/server/`

| Arquivo | Responsabilidade |
|---|---|
| `powerbi-datamodel.ts`, `powerbi-tmsl.ts`, `powerbi-tmdl.ts`, `powerbi-project.ts` | Ler os metadados do PBIX, reconstruir o modelo e escrever o projeto PBIP |
| `powerbi-filters.ts`, `powerbi-homologation.ts` | Filtros salvos e consulta DAX de cada visual, com seus totais e níveis |
| `powerbi-connection.ts` | Reconhecer o modelo publicado e o rótulo de confidencialidade |
| `dax-expression.ts` | Leitor das fórmulas DAX |
| `databricks-lineage.ts` | Ligar tabelas e colunas do modelo à origem física, passando pelo Power Query |
| `power-query-expression.ts` | Traduzir o cálculo de uma coluna do Power Query |
| `databricks-sql.ts` | `DatabricksConverter`: visões base, medidas, regras de acesso e consultas |
| `databricks-plan.ts` | `planDatabricks()` monta o plano; `compareWithPowerBI()` dá o parecer de cada consulta |
| `databricks-proof.ts` | `proveVisuals()` junta as duas partes da prova |
| `databricks-genie.ts`, `databricks-report.ts` | Espaço da Genie, selo e relatório |

`PowerBIDatabricksPlan` guarda alvo, medidas, tabelas, visuais, visões base, metric views, verificações e `checks`. Cada `DatabricksCheck` tem a consulta DAX de referência, o SQL e, quando cabe, a consulta na metric view. O tipo é `visual`, `measure` ou `level`. O `level` é um total: a linha Total de uma tabela, ou um total, subtotal ou nível fechado de matriz. O total de tabela existe sempre que o autor não o desligou no relatório.

A metric view lê uma visão base com as junções prontas e usa YAML 1.1. Medidas que mudam o filtro da tela, como acumulado, ano anterior, % do total e posição, ficam **só em SQL**.

### 28.4 Kit `kit-databricks`

Roda em Windows PowerShell 5.1 com Microsoft Edge, sem Node nem administrador.

| Parte | Função |
|---|---|
| `INICIAR.cmd`, `homologar.ps1` | Conferir a integridade, fazer os logins, atender a página local e chamar Power BI, Fabric e Databricks |
| `painel/` | Páginas prontas: telas, conversão no navegador, comparação da tela e modelo do HTML |
| `fonte/` | Código que gera o `painel`: `montar.mjs` empacota e `selar.mjs` grava os hashes |
| `fonte/visual/react/` | Componentes React usados no HTML e no projeto React entregue |
| `fonte/catalogo.ts`, `fonte/visual/catalogo/` | Catálogo de relatórios modernos: perguntas, leitura dos totais e oito modelos |
| `fonte/teste/` | Situações com serviços simulados e o teste que compila o projeto React |

- **Integridade:** o script guarda o SHA-256 de `INTEGRIDADE.json`, que lista o de cada arquivo da página. Uma assinatura protege o conjunto. O CI recusa um kit que não corresponde às fontes.
- **Leitura por padrão:** no Power BI só passam consultas `DEFINE` ou `EVALUATE`; no Databricks, um `SELECT` por vez. Ao criar visões, o script também confere o corpo de cada comando.
- **Sigilo:** acesso e renovação ficam na memória. `entrada`, `resultados` e `escolhas.json` ficam fora do Git.
- **Continuar depois de uma parada:** `parcial.json` guarda o que já foi lido. A próxima execução só o aproveita com o mesmo plano, modelo, atualização dos dados, endereço e texto SQL. Erros e faltas são refeitos.
- **HTML e projeto React:** saem do mesmo código e dos mesmos números, lidos do Power BI. Mostram os filtros salvos no relatório; outras combinações não foram gravadas.
- **Catálogo de relatórios:** separado da versão fiel. A pessoa indica os campos na tela, e o kit lê até 24 meses por produto, região e canal. A soma das partes precisa ser igual ao total do Power BI em cada mês e no período; senão, a medida é recusada. Os modelos ficam em `fonte/visual/catalogo/modelos/index.js`.

Um visual é **aprovado** em `prova-por-visual.html` quando o SQL no Databricks é igual ao Power BI, o HTML é igual ao original e as duas comparações leram os mesmos números do Power BI. Totais e níveis passam pela mesma regra. Aceitar a prova em duas partes, em vez de um HTML ligado ao Databricks, foi decisão do proprietário em 26/12/2026.

### 28.5 Selo da Genie e avisos

`GENIE_CERTIFICATION_FILE` aponta para o `genie-selo.json`. O BFF lê o SQL devolvido e classifica:

| `trust` | Texto na tela |
|---|---|
| `homologated` | Homologado com o Power BI |
| `certified-measures` | Medidas homologadas, recorte novo |
| `outside` | Fora do que foi homologado |

- Com várias consultas, vale o selo da menos confiável. Resultado cortado nunca fica como homologado.
- O KPI só soma uma medida quando a conta do SQL ou o campo `additive` do selo permite.
- Resultado que chega em partes ou por links é tratado como cortado, e a tela avisa.
- Na apresentação, selo, corte e dados sintéticos aparecem em cada lâmina, na tela e no PDF.

### 28.6 Provas e limites

| Prova | Resultado |
|---|---|
| Suíte do app, 01/01/2027 | 350 testes: 349 aprovados e 1 que só roda no Windows |
| Kit com serviços simulados, no Linux e no Windows | 44 de 44 situações, com erros plantados que precisam ser achados |
| DAX ampliado, Power BI Desktop contra Spark local, 31/12/2026 | 4.053 de 4.057 consultas iguais, nenhuma diferente e 4 recusadas com motivo |
| Power BI Desktop 2.161.851.0, 24/12/2026 | Réplica fictícia com os 11 visuais iguais |
| Databricks Free Edition, 26/12/2026 | 68 de 68 consultas SQL e 22 de 22 da metric view iguais ao Power BI |
| Genie real, 26/12/2026 | 24 de 24 respostas certas depois do ajuste da instrução |

Repetir com:

```bash
cd app && npm ci && npm test && npm run lint && npm run build && cd ..
node kit-databricks/fonte/montar.mjs
node kit-databricks/fonte/teste/testar.mjs
```

Tudo usou dados fictícios. **Não foram testados:** relatório real, Power BI publicado e Fabric reais no kit, permissões da empresa, volumes grandes e script assinado por uma empresa. O kit também não acrescenta indicadores nem gráficos novos; no piloto, isso depende do escopo que o proprietário aprovar.
