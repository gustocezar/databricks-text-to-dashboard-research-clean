# Aceite funcional e de governança — Databricks Text-to-Dashboard

**Data da execução funcional:** 16 de dezembro de 2026

**Aplicativo:** `text-to-dashboard` no Databricks Apps

**Workspace:** `dbc-2fed9633-7fac.cloud.databricks.com`

**Fonte:** Genie Space `Bakehouse Sales Starter Space` (`01f1f715aab513c3a4aa84087e1bdfe2`)

**Identidade desta etapa:** usuário 1

**Estado do aceite real de 16/12:** funcional apto com restrições; governança com segunda identidade pendente

**Estado da v0.2.0 em 17/12:** build publicado no Databricks Apps; AF-01 a AF-04 confirmados nas quatro perguntas reais com uma identidade; HTML real baixado e aprovado no Chrome offline. Consulte as seções 9 e 10. Segunda identidade, acesso negado e demais gates de governança continuam pendentes.

**Estado do laboratório Power BI em 17/12:** assessment, baseline, homologação por evidências e importação em lote validados localmente; consulte as seções 11 e 12. Não houve deploy deste incremento, aquisição autônoma de valores do Power BI ou persistência do histórico em banco.

## 1. Objetivo e limites deste aceite

Esta rodada verificou o fluxo pergunta em texto livre → recomendação de modelo → Genie → SQL e dados → React, usando as quatro perguntas iniciais reais do Bakehouse.

Foram observados o `DashboardSpec`, o SQL, as linhas, os KPIs, a configuração dos gráficos, a narrativa e a interface renderizada pelo navegador. A conferência foi de **coerência interna entre pedido, SQL, dados, narrativa e especificação visual**. Não houve reconciliação independente com a fonte por SQL arbitrário fora do Genie, em conformidade com a regra do projeto.

Nesta rodada não foi refeito o download do HTML, nem foram executados testes de segunda identidade, acesso negado, timeout, resultado vazio ou códigos 401/403/429. Esses itens permanecem explicitamente pendentes.

### Classificação

- **Apto:** fluxo e apresentação coerentes para o caso observado, sem restrição material identificada.
- **Apto com restrições:** fluxo concluído e dados retornados, mas há limitação funcional, visual ou semântica que exige correção ou revisão antes do uso executivo irrestrito.
- **Não apto:** fluxo não concluído ou resposta incompatível com o pedido.

## 2. Resumo por pergunta

| # | Pergunta | Data/hora local | Modelo | Resultado técnico | Gráfico e conferência | Achado principal | Classificação |
|---|---|---|---|---|---|---|---|
| 1 | Quais são os cinco produtos com maior receita de vendas? | 16/12/2026 20:22 | `comercial` — Performance comercial | HTTP 200; 5 linhas; `truncated=false` | `bar-horizontal`; SQL, tabela, narrativa e barras usam `SUM(totalPrice)` por produto | KPI `total revenue=11595` representa a primeira linha/maior produto, não a receita total dos cinco | **Apto com restrições** |
| 2 | Quais são as cinco franquias com maior receita de vendas? | 16/12/2026 20:24 | `comercial` — Performance comercial | HTTP 200; 5 linhas; `truncated=false` | `bar-horizontal`; join com franquias e ranking por receita coerentes com o pedido | `franchiseID` entra em `yFields` e como KPI; o SQL não tem `ORDER BY` final | **Apto com restrições** |
| 3 | Quais são os cinco clientes que geraram maior receita em compras? | 16/12/2026 20:26 | `comercial` — Performance comercial | HTTP 200; 5 linhas; `truncated=false` | `bar-horizontal`; join com clientes e ranking por receita coerentes com o pedido | `customerID` entra em `yFields` e como KPI; eixo usa somente `first_name`; SQL sem `ORDER BY` final | **Apto com restrições** |
| 4 | Qual é a receita total de vendas por trimestre para os produtos? | 16/12/2026 20:26 | `comercial` — Performance comercial | HTTP 200; 6 linhas; `truncated=false` | `line`; SQL agrega produto, trimestre e ano; narrativa e tabela cobrem Q2/2024 | Eixo `fiscal_year` repete um único valor para seis produtos, sem série por produto; KPI mostra apenas a primeira linha | **Apto com restrições** |

Nas quatro execuções, a recomendação apresentou os mesmos três modelos: **Performance comercial** como recomendado, **Visão executiva** e **Operação em tempo real** como alternativas. Foi utilizado o modelo recomendado. Isso comprova a apresentação e a escolha de modelos, mas não comprova recomendação semântica avançada por intenção.

## 3. Evidências e resultados observados

As evidências abaixo vêm das respostas JSON de `/api/dashboards/generate` e da interface publicada. Os identificadores de requisição são referências da captura desta sessão; os hashes identificam os corpos JSON observados. IDs de conversa Genie, tokens, cookies e headers de autenticação não foram incluídos.

### 3.1 Produtos com maior receita

- **Evidência:** requisição `96499.8`; HTTP 200; corpo de 2.335 bytes; SHA-256 `7eb3aa31a6a5df0654dac3fa15a4b3e183dc76d36b39a5e1e5ec8a0e4c4e0b41`.
- **Geração UTC:** `2026-12-16T23:22:14.967Z`.
- **Tabela observada:** `samples.bakehouse.sales_transactions`.
- **SQL analisado:** filtra produto e `totalPrice` nulos, agrupa por `product`, ordena por `total_revenue DESC` e aplica `LIMIT 5`.

| Produto | Receita retornada |
|---|---:|
| Golden Gate Ginger | 11.595 |
| Outback Oatmeal | 11.199 |
| Austin Almond Biscotti | 11.148 |
| Tokyo Tidbits | 10.986 |
| Pearly Pies | 10.785 |

**Coerência:** a narrativa reproduz as cinco linhas e aponta Golden Gate Ginger como líder; o gráfico usa `product` e `total_revenue`, compatíveis com o pedido. A unidade monetária não foi confirmada independentemente; o cifrão exibido vem da narrativa do Genie.

```sql
SELECT
  `product`,
  SUM(`totalPrice`) AS `total_revenue`
FROM
  `samples`.`bakehouse`.`sales_transactions`
WHERE
  `product` IS NOT NULL
  AND `totalPrice` IS NOT NULL
GROUP BY
  `product`
ORDER BY
  `total_revenue` DESC
LIMIT 5;
```

### 3.2 Franquias com maior receita

- **Evidência:** requisição `96499.11`; HTTP 200; corpo de 3.154 bytes; SHA-256 `593e1779cefabf351cae7e87ac3836a4a609e9557338f0e261d1f6143ae96208`.
- **Geração UTC:** `2026-12-16T23:24:14.628Z`.
- **Tabelas observadas:** `samples.bakehouse.sales_transactions` e `samples.bakehouse.sales_franchises`.
- **SQL analisado:** join por `franchiseID`, agregação de `SUM(totalPrice)` e `RANK() OVER (ORDER BY total_revenue DESC)`, mantendo `rnk <= 5`.

| ID | Franquia | Receita retornada |
|---:|---|---:|
| 3000046 | Baked Bliss | 6.642 |
| 3000047 | Sweet Sinsations | 4.512 |
| 3000000 | The Crumbly Nook | 2.790 |
| 3000021 | Butter Bliss | 2.514 |
| 3000002 | Golden Crumbs | 2.502 |

**Coerência e restrições:** narrativa e tabela apresentam as mesmas cinco linhas. Entretanto, a especificação do gráfico contém `xField=franchise_name` e `yFields=[franchiseID,total_revenue]`, tratando um identificador como medida. O KPI `franchiseID=3000046` também é um identificador, não um indicador de desempenho. A consulta ranqueia corretamente na CTE, mas não possui `ORDER BY` no `SELECT` final; a ordem decrescente observada não é garantida pelo SQL exibido.

```sql
WITH franchise_sales AS (
  SELECT
    f.`franchiseID`,
    f.`name` AS franchise_name,
    SUM(t.`totalPrice`) AS total_revenue
  FROM
    `samples`.`bakehouse`.`sales_transactions` t
    JOIN `samples`.`bakehouse`.`sales_franchises` f ON t.`franchiseID` = f.`franchiseID`
  WHERE
    t.`franchiseID` IS NOT NULL
    AND f.`name` IS NOT NULL
  GROUP BY
    f.`franchiseID`, f.`name`
)
SELECT
  franchiseID,
  franchise_name,
  total_revenue
FROM
  (
    SELECT
      *,
      RANK() OVER (ORDER BY total_revenue DESC) AS rnk
      FROM
      franchise_sales
  )
WHERE
  rnk <= 5;
```

### 3.3 Clientes com maior receita

- **Evidência:** requisição `96499.13`; HTTP 200; corpo de 3.337 bytes; SHA-256 `2254904b5c696a143c1990103d5971831dbadbaad719067fb21bfa18b1c35af2`.
- **Geração UTC:** `2026-12-16T23:26:16.607Z`.
- **Tabelas observadas:** `samples.bakehouse.sales_transactions` e `samples.bakehouse.sales_customers`.
- **SQL analisado:** join por `customerID`, agregação por cliente e `RANK() OVER (ORDER BY SUM(totalPrice) DESC)`, mantendo `revenue_rank <= 5`.

| ID | Cliente no conjunto Bakehouse | Receita retornada |
|---:|---|---:|
| 2000112 | Lorraine James | 672 |
| 2000134 | Charles Wong | 519 |
| 2000248 | Chad Mills | 498 |
| 2000006 | Christopher Miller | 480 |
| 2000275 | Katherine Anderson | 465 |

**Coerência e restrições:** narrativa e tabela contêm as mesmas cinco linhas. O gráfico, porém, usa `xField=first_name` e `yFields=[customerID,total_revenue]`. Isso mistura ID e receita no eixo numérico e pode tornar clientes homônimos indistinguíveis no rótulo. O KPI `customerID=2000112` não é um indicador de negócio. Assim como no caso anterior, não há `ORDER BY` no `SELECT` final.

```sql
WITH ranked_customers AS (
  SELECT
    t.customerID,
    c.first_name,
    c.last_name,
    SUM(t.totalPrice) AS total_revenue,
    RANK() OVER (ORDER BY SUM(t.totalPrice) DESC) AS revenue_rank
  FROM
    samples.bakehouse.sales_transactions t
    JOIN samples.bakehouse.sales_customers c ON t.customerID = c.customerID
  WHERE
    t.customerID IS NOT NULL
    AND t.totalPrice IS NOT NULL
    AND c.first_name IS NOT NULL
    AND c.last_name IS NOT NULL
  GROUP BY
    t.customerID,
    c.first_name,
    c.last_name
)
SELECT
  customerID,
  first_name,
  last_name,
  total_revenue
FROM
  ranked_customers
WHERE
  revenue_rank <= 5;
```

### 3.4 Receita por trimestre e produto

- **Evidência:** requisição `96499.15`; HTTP 200; corpo de 3.652 bytes; SHA-256 `dd130e31141ec691017d7c78375c16d5b89438064bf8a31ac8d678b1750ae899`.
- **Geração UTC:** `2026-12-16T23:26:55.491Z`.
- **Tabela observada:** `samples.bakehouse.sales_transactions`.
- **SQL analisado:** deriva trimestre pelo mês de `dateTime`, usa `DATE_TRUNC('YEAR',dateTime)`, agrupa por trimestre, ano e produto e soma `totalPrice`.
- **Cobertura retornada:** somente Q2/2024, com seis produtos. Não se inferiu que os demais trimestres estejam ausentes na fonte; somente que não apareceram neste resultado.

| Trimestre | Ano retornado | Produto | Receita retornada |
|---|---|---|---:|
| Q2 | 2024 | Austin Almond Biscotti | 11.148 |
| Q2 | 2024 | Golden Gate Ginger | 11.595 |
| Q2 | 2024 | Orchard Oasis | 10.758 |
| Q2 | 2024 | Outback Oatmeal | 11.199 |
| Q2 | 2024 | Pearly Pies | 10.785 |
| Q2 | 2024 | Tokyo Tidbits | 10.986 |

**Coerência e restrições:** SQL, tabela e narrativa respondem ao recorte retornado. A configuração `kind=line`, `xField=fiscal_year`, `yFields=[total_revenue]` não inclui trimestre no eixo nem produto como série. Como todas as linhas têm o mesmo ano, a linha não constitui uma evolução temporal interpretável por produto. O KPI `total revenue=11148` é apenas a primeira linha, não o total do trimestre.

Há ainda um **risco semântico para outros recortes**: o SQL considera novembro, dezembro e janeiro como Q4, mas deriva o ano pelo ano civil de cada data. Janeiro pode precisar de tratamento de ano fiscal diferente de novembro/dezembro, conforme a regra de negócio. Esse risco não se manifestou no resultado Q2/2024 e exige validação com o responsável pelo calendário fiscal.

```sql
SELECT
  CASE
    WHEN MONTH(`dateTime`) IN (2,3,4) THEN 'Q1'
    WHEN MONTH(`dateTime`) IN (5,6,7) THEN 'Q2'
    WHEN MONTH(`dateTime`) IN (8,9,10) THEN 'Q3'
    WHEN MONTH(`dateTime`) IN (11,12,1) THEN 'Q4'
  END AS fiscal_quarter,
  DATE_TRUNC('YEAR', `dateTime`) AS fiscal_year,
  `product`,
  SUM(`totalPrice`) AS total_revenue
FROM `samples`.`bakehouse`.`sales_transactions`
WHERE `product` IS NOT NULL AND `totalPrice` IS NOT NULL
GROUP BY fiscal_quarter, fiscal_year, `product`
ORDER BY fiscal_year, fiscal_quarter, `product`;
```

## 4. Achados consolidados

| ID | Severidade funcional | Achado | Evidência | Ação recomendada |
|---|---|---|---|---|
| AF-01 | Alta para legibilidade do gráfico | Identificadores numéricos são selecionados como medidas | `franchiseID` e `customerID` em `yFields` | Excluir colunas de ID das medidas e dos KPIs; preservá-las como dimensões/identificadores |
| AF-02 | Média | KPI numérico representa a primeira linha sem deixar isso claro | Produtos e trimestre exibem `total revenue` da primeira linha; franquias/clientes também exibem IDs | Rotular como “maior receita” quando aplicável ou calcular um KPI agregado explicitamente |
| AF-03 | Alta para análise temporal | Gráfico de linha não modela trimestre + ano + produto | Q4 usa apenas `fiscal_year` no eixo, sem série por produto | Construir período composto e série por dimensão; com um único período, preferir barras |
| AF-04 | Média | Ordem final não é garantida em rankings com CTE | Franquias e clientes não têm `ORDER BY` no `SELECT` final | Normalizar ordenação pelo valor ranqueado ou fazer o Genie incluir ordenação final |
| AF-05 | Baixa/média | Recomendação por palavras-chave tende ao mesmo modelo | Quatro perguntas recomendaram `comercial` | Manter escolha humana e ampliar testes de recomendação por intenção |
| AF-06 | Média, condicional | Regra de ano fiscal pode ser incorreta em janeiro | SQL de trimestre usa Q4 para jan/nov/dez e ano civil | Validar calendário fiscal e testar limites de ano antes de usar esse padrão |

Esses achados não invalidam o retorno das tabelas nem a integração Genie. Eles impedem classificar a apresentação automática como pronta para uso executivo irrestrito sem revisão/correção.

## 5. Funcional validado nesta rodada

- Acesso ao app publicado com a identidade do usuário 1.
- Quatro perguntas reais concluídas pelo Genie.
- Recomendação com três cartões e geração usando o modelo escolhido.
- Respostas HTTP 200 nos endpoints de recomendação e geração.
- KPIs, gráfico, narrativa, tabela, SQL e sugestões de continuação presentes.
- Linhas retornadas sem sinalização de truncamento.
- Coerência entre narrativa e tabela nos quatro casos.
- Identificação de limitações concretas de KPIs, medidas, eixos, séries e ordenação.

## 6. Governança pendente — não declarar como validada

A arquitetura possui controles de identidade, Genie, Unity Catalog, BFF, sessão HttpOnly, Helmet, rate limit e validações. Nesta rodada, porém, **não foi comprovado isolamento efetivo entre usuários nem enforcement de permissões com resultado positivo e negativo**.

| Teste | Estado | Evidência necessária |
|---|---|---|
| Segunda identidade com acesso permitido | **Pendente** | Login do usuário 2 e consulta autorizada concluída |
| Segunda identidade sem acesso a um objeto | **Pendente** | Pergunta que alcance o objeto e erro/negação compreensível, sem vazamento de dados |
| Sessões/conversas isoladas | **Pendente no workspace real** | Usuário 2 não reutiliza conversa nem dados do usuário 1 |
| 401/403/429 reais | **Não verificado** | Resposta e mensagem de interface para cada condição aplicável |
| Timeout real | **Não verificado** | Falha controlada, mensagem e possibilidade de nova tentativa |
| Resultado vazio real | **Não verificado** | Interface explica ausência de dados sem inventar gráfico/narrativa |
| Auditoria persistente | **Não implementado/validado** | Registro protegido de quem consultou, quando, Space e resultado, sem tokens |
| Store externo de sessões | **Não implementado** | Sessão compartilhada e persistente entre réplicas/reinícios |
| Ontologia formal/grafo de conhecimento | **Não existe nesta versão** | Modelo semântico formal separado, caso seja requisito |
| HTML exportado nesta rodada | **Não reexecutado** | Download e abertura offline do resultado atual; HTML continua sendo snapshot fora da governança contínua |

### Preparação para a fase com usuário 2

Antes da execução, o administrador deve definir uma segunda conta de teste e suas permissões, sem compartilhar senha ou token no chat. O usuário fará somente o login/autorizações no navegador. Também é necessário identificar um objeto ao qual essa conta **não** deva ter acesso, para testar a negação sem contornar permissões.

## 7. Conclusão e próximos passos

**Conclusão funcional:** as quatro perguntas atravessam o fluxo real e retornam dados coerentes entre SQL, tabela e narrativa, mas todas ficam **aptas com restrições** devido à apresentação automática de KPIs/gráficos e, no caso trimestral, à modelagem do tempo e das séries.

**Conclusão de governança:** pendente. Uma única identidade e respostas HTTP 200 não comprovam governança multiusuário.

Ordem recomendada:

1. corrigir AF-01, AF-02 e AF-03 e repetir as quatro perguntas;
2. tratar ordenação final e revisar a regra fiscal com o responsável pelos dados;
3. executar o aceite com a segunda identidade e um acesso negado controlado;
4. testar falhas reais e registrar evidências;
5. somente depois avaliar prontidão para um piloto ampliado, sem confundir piloto com prontidão empresarial.

## 8. Comparativo de canais — execução complementar

Esta seção registra a primeira execução da matriz de `docs/ENTREGA-E-TEAMS.md`. Ela não altera os resultados das quatro perguntas acima nem transforma o aceite de um canal em validação dos demais.

### 8.1 Baseline automatizado

- **51 testes executados e 51 aprovados**, incluindo React/HTML, Genie mockado, Apps, portas, manifesto/cartão Teams e rejeição de webhook sem autorização.
- `npm run lint`: aprovado.
- `npm run build`: aprovado, mantendo o aviso já conhecido de chunk ECharts acima de 500 kB.
- `npm audit`: **0 vulnerabilidades conhecidas** nas dependências instaladas nesta execução.
- O teste negativo do webhook emitiu o aviso esperado do Teams SDK de que client secret não atende a determinados downloads de arquivos. Nenhum download foi tentado; um futuro fluxo de arquivos deve usar credencial suportada e aceite próprio.

Esses resultados validam os contratos locais desta versão, não o comportamento real de Teams, Genie One, desktop/mobile, iframes ou AI/BI.

### 8.2 Genie One oficial web com Agent explícito

- **Pergunta:** “Quais são os cinco produtos com maior receita de vendas?”.
- **Superfície:** Genie One no navegador, Agent `Bakehouse Sales Starter Space` selecionado explicitamente.
- **Resultado:** resposta concluída; cinco linhas; fonte `samples.bakehouse.sales_transactions` identificada na consulta.
- **Valores observados:** Golden Gate Ginger 11.595; Outback Oatmeal 11.199; Austin Almond Biscotti 11.148; Tokyo Tidbits 10.986; Pearly Pies 10.785.
- **Comparação:** produtos, ordem e valores coincidem com o resultado do Databricks Apps registrado na seção 3.1.
- **Recursos observados:** narrativa, tabela, seção de SQL, indicação de uma fonte e visualização com opções de baixar PNG, editar visualização, adicionar a dashboard e abrir em canvas; também foi apresentada ação de download da resposta em PDF.
- **Classificação deste caso:** **apto para a pergunta controlada**, sem validar as outras três perguntas, segunda identidade, desktop ou mobile.

**Restrição de roteamento:** antes desse caso, a mesma pergunta foi enviada ao Genie One em modo **Auto**. A interface escolheu outro domínio de dados do workspace. A execução foi cancelada antes do resultado e refeita no Agent Bakehouse explícito. Portanto, Auto não garante o domínio analítico desejado quando existem múltiplos Agents; para testes e uso recorrente, fixar/selecionar o Agent correto e revisar a fonte exibida.

### 8.3 HTML interativo do resultado real

- O botão **Baixar HTML interativo** gerou um documento `blob:` com os dados da quarta pergunta, runtime e CSP incorporados.
- Na abertura automatizada inicial, a página permaneceu em “Carregando dashboard offline…” por mais de 15 segundos e `OfflineDashboard` não estava definido. Depois da execução manual dos scripts já incorporados, pelo mecanismo de avaliação do navegador de teste, o conteúdo renderizou corretamente. **A abertura normal em um navegador/desktop continua pendente** para distinguir limitação do harness de um possível defeito; este resultado não é uma aprovação completa nem uma falha comprovada do produto.
- Após a renderização, o HTML apresentou a mesma pergunta, narrativa, KPI, gráfico e seis linhas do React. As limitações AF-02 e AF-03 permanecem, pois o HTML reproduz o mesmo `DashboardSpec`.
- A pesquisa `Tokyo` reduziu a tabela para **1 de 6 linhas**, exibindo Tokyo Tidbits e 10.986. O filtro do gráfico estava disponível, mas o resultado trimestral possuía somente uma categoria temporal, portanto não permitiu um teste exclusivo significativo nesse caso.
- A CSP observada foi `default-src 'none'`, com scripts/estilos inline controlados, imagens/fontes somente `data:` e `connect-src 'none'`. `performance.getEntriesByType('resource')` retornou uma lista vazia após a renderização, sem recursos externos observados; isso não substitui um monitor completo de rede.
- A pasta padrão de Downloads não respondeu à listagem/busca automatizada. A abertura pelo gerenciador de arquivos, o teste sem rede do sistema e uma nova verificação em navegador comum permanecem pendentes.

### 8.4 Preflight do Databricks Genie app oficial no Teams

- Em 16 de dezembro de 2026, o produto **Databricks Genie**, publicado por **Databricks Inc.**, foi localizado no Microsoft Marketplace em `WA200011036`, como gratuito e compatível com Teams e Microsoft 365 Copilot. A página informa envio de dados pela Internet e acesso a informações pessoais da mensagem ativa; o aceite dos termos e a política do fornecedor permanecem uma ação pessoal do usuário/administrador.
- O usuário autorizou com `CRIAR` um recorte limitado a instalação em ambiente de teste, vínculo OAuth/OBO, Agent Bakehouse fixado e pergunta controlada em DM. Login Microsoft, consentimento administrativo e aceite dos termos não foram delegados ao agente.
- No workspace `dbc-2fed9633-7fac.cloud.databricks.com`, foi confirmado em **Settings → Security → External access** que **Allowed collaboration platforms = Allow all**. Portanto, não foi necessário habilitar o Teams e nenhuma configuração do workspace foi alterada.
- **Allow public messages in collaboration platforms** estava habilitado. Esse estado foi apenas observado; o primeiro teste continua restrito a DM e nenhum canal público/privado está autorizado neste recorte.
- **Estado após o login:** a sessão foi autenticada em uma conta identificada pelo Teams como **Personal**, na superfície `teams.live.com`. A interface não apresentou o item **Apps** na barra lateral exigido pelo procedimento oficial, e a ação **Actions and apps** da conversa consigo mesma ofereceu somente formatação e opções de entrega; nenhuma DM do Databricks Genie foi localizada.
- O e-mail dessa conta pessoal é diferente do e-mail do usuário Databricks. A documentação oficial exige correspondência para o vínculo OAuth/OBO; os endereços não são reproduzidos aqui por minimização de dados pessoais.
- **Bloqueio atual:** é necessário usar uma conta Microsoft 365 corporativa ou de estudante em um tenant de teste, com o app instalado/autorizado pelo administrador e o mesmo e-mail da identidade Databricks. Instalação nesse tenant, consentimentos, vínculo de identidade e pergunta controlada permanecem pendentes; nenhum aplicativo foi instalado pelo agente.

### 8.5 Estado das demais modalidades

| Modalidade | Estado após esta execução | Limite/dependência |
|---|---|---|
| Genie One web | **Um caso aprovado com Agent explícito** | Demais perguntas, Auto, usuário 2 e outras superfícies pendentes |
| Databricks Genie app oficial no Teams | **Bloqueado pelo ambiente Microsoft atual** | Workspace permite Teams; conta Personal não expõe o catálogo exigido e e-mail difere do Databricks; tenant Microsoft 365 e instalação/admin consent pendentes |
| React+BFF local | Contratos aprovados | OAuth real ainda não validado |
| React+BFF externo | Pendente | Hospedagem HTTPS e store persistente ausentes |
| Databricks Apps + React | Apto com restrições, usuário 1 | AF-01 a AF-06 e governança multiusuário permanecem |
| HTML interativo | **Apto com restrições de verificação** | Dados, CSP e pesquisa confirmados após renderização manual; abertura automática normal e teste offline do sistema pendentes |
| Teams customizado cartão + link | Contratos aprovados | Tenant e mensagem real pendentes |
| Teams Tab/dialog | Bloqueado por implementação | Não implementado |
| Databricks Apps iframe | Bloqueado para incorporação | CSP atual proíbe framing; aceite específico ausente |
| AI/BI incorporado | Pendente/bloqueado por configuração | Dashboard publicado e implementação de teste ausentes |

O agente não instalou aplicativos, não alterou configurações de tenant/workspace e não realizou deploy nesta execução complementar.

## 9. Validação local da v0.2.0 — 17 de dezembro de 2026

Esta seção registra as correções posteriores ao aceite real. Ela **não substitui nem altera retroativamente** as evidências das seções 1 a 8. O app publicado no Databricks Apps não foi atualizado nesta etapa; portanto, AF-01 a AF-04 continuam pendentes de confirmação no ambiente real.

### 9.1 Correções implementadas

| Achado | Correção local | Evidência automatizada |
|---|---|---|
| AF-01 | IDs e colunas de ranking deixam de ser medidas e KPIs; dimensões múltiplas formam rótulos como `first_name · last_name` | Clientes com mesmo nome são distinguidos; `customerID` não aparece nos KPIs; resultado somente com IDs não inventa KPI/gráfico |
| AF-02 | Medidas aditivas mostram soma e quantidade de linhas; medidas não aditivas identificam “primeira linha” e avisam que não houve agregação | Receita de referência soma corretamente; margem não é somada |
| AF-03 | Ano + trimestre formam `Qn/AAAA`; múltiplos períodos usam `seriesField`; período único usa barras por categoria | Séries alinhadas por produto/período; seis produtos em Q2/2024 usam `bar-horizontal` |
| AF-04 | Pedidos de maior/maiores/top/ranking são ordenados pela primeira medida válida no BFF | Ranking de clientes fica em ordem decrescente de receita, mesmo sem `ORDER BY` final no SQL |

O contrato `ChartSpec` ganhou `seriesField?: string`. O React e o runtime offline consomem a mesma configuração, e o React passou a apresentar `chart.note`.

### 9.2 Evidências locais

- **56 testes executados e 56 aprovados**, incluindo cinco regressões de apresentação em `app/server/genie-presentation.test.ts`.
- `npm run lint`: aprovado na regressão final, incluindo o novo script Chrome.
- `npm run build`: aprovado, mantendo o aviso conhecido de chunk `DashboardChart` de 708,05 kB.
- `npm audit`: **0 vulnerabilidades conhecidas** nas dependências instaladas nesta execução.
- `node --import tsx scripts/validate-offline-chrome.mjs`: abertura automática aprovada no **Google Chrome headless**, três canvas renderizados, pesquisa retornando **1 de 5 linha(s) incorporadas**, filtro `Qualificados` aplicado/restaurado e nenhuma requisição HTTP/HTTPS observada.
- O teste usa dados sintéticos e DNS externo bloqueado. O HTML e a captura são gerados em `artifacts/`, fora do Git; o navegador de teste é encerrado ao final.
- No caso sintético que reproduz o resultado trimestral, seis produtos em Q2/2024 somam **66.471**, o KPI informa “Soma de 6 valores em 6 linhas retornadas” e o gráfico usa `bar-horizontal`.

Essas evidências resolvem a pendência de abertura automática para o **HTML sintético da v0.2.0**. Elas não comprovam o HTML de um novo resultado real nem o comportamento do build ainda publicado.

### 9.3 Gate para nova aprovação real

1. Obter autorização explícita para atualizar o Databricks Apps.
2. Publicar o build v0.2.0 sem alterar identidades, Genie, warehouse ou permissões.
3. Repetir as quatro perguntas das seções 3.1 a 3.4 e comparar SQL, linhas e números.
4. Confirmar que IDs não viram medidas/KPIs, rankings estão ordenados, KPIs indicam o recorte agregado e o trimestre aparece como barras por produto quando houver somente Q2/2024.
5. Baixar e abrir automaticamente o HTML desse novo resultado real; repetir pesquisa, filtro e verificação de rede.
6. Manter AF-05, AF-06, segunda identidade, acesso negado, erros reais, auditoria e store externo como itens separados.

Até a conclusão desse gate, o estado correto é: **correções locais aprovadas; nova validação real pendente**.

## 10. Nova validação real da v0.2.0 — 17 de dezembro de 2026

Esta seção registra o deploy e a repetição das quatro perguntas depois das correções locais. Ela preserva as evidências históricas das seções 1 a 9 e não amplia a cobertura para outros usuários, workspaces ou perguntas.

### 10.1 Publicação e configuração preservada

- O usuário autorizou a atualização com `ATUALIZAR` e depois pediu nova tentativa/continuação.
- `databricks bundle validate`: aprovado.
- A validação do projeto pelo CLI concluiu geração de tipos, lint AST-grep, verificação de tipos e build.
- O deploy foi concluído, o app iniciou e o tráfego foi comutado para o novo build.
- Permanecem o mesmo app `text-to-dashboard`, o mesmo Genie Space, o escopo de usuário `genie` e os recursos de autorização já configurados. Nenhuma identidade, permissão, tabela ou warehouse foi alterada.
- A primeira chamada de atualização omitiu os parâmetros auxiliares e fez as sugestões iniciais voltarem ao conjunto genérico. Antes dos testes, um novo deploy restaurou as quatro perguntas Bakehouse e a marca padrão vazia já existente. O estado final exibido na interface contém as quatro perguntas esperadas.

### 10.2 Resultado das quatro perguntas reais

Todas as gerações retornaram HTTP 200 e `truncated=false`. As linhas e os valores coincidem com a rodada anterior. O Genie regenerou o SQL com pequenas variações de aliases e filtros; no caso trimestral, a nova consulta não retornou `fiscal_year`, portanto a nota corretamente menciona somente Q2, sem inventar o ano.

| Pergunta | Linhas | KPI apresentado | Apresentação verificada | Resultado |
|---|---:|---:|---|---|
| Cinco produtos com maior receita | 5 | **55.713**, soma de cinco valores | `yFields=[total_revenue]`; `bar-horizontal`; ordem 11.595, 11.199, 11.148, 10.986, 10.785 | AF-02 e AF-04 aprovados neste caso |
| Cinco franquias com maior receita | 5 | **18.960**, soma de cinco valores | `franchiseID` somente na tabela; `yFields=[total_revenue]`; ordem 6.642, 4.512, 2.790, 2.514, 2.502 | AF-01, AF-02 e AF-04 aprovados neste caso |
| Cinco clientes com maior receita | 5 | **2.634**, soma de cinco valores | `customerID` somente na tabela; rótulo `first_name · last_name`; ordem 672, 519, 498, 480, 465 | AF-01, AF-02 e AF-04 aprovados neste caso |
| Receita por trimestre e produto | 6 | **66.471**, soma de seis valores | `xField=product`; `yFields=[total_sales]`; `bar-horizontal`; nota “Período único: Q2. Barras comparam as categorias; não representam evolução temporal.” | AF-02 e AF-03 aprovados neste caso |

As somas foram conferidas com as linhas retornadas. Nos três rankings, o SQL final continuou sem `ORDER BY`, mas o BFF apresentou as linhas em ordem decrescente da medida, confirmando a normalização implementada. No trimestre, os seis valores foram 11.148, 11.595, 10.758, 11.199, 10.785 e 10.986, totalizando 66.471.

### 10.3 HTML de um novo resultado real

O botão **Baixar HTML interativo** foi usado no dashboard trimestral real. O arquivo baixado foi copiado para a pasta local ignorada `artifacts/real-v020/` e validado no Google Chrome headless, com DNS externo bloqueado.

- Abertura automática aprovada, sem execução manual de scripts: `window.OfflineDashboard` e `.offline-shell` presentes.
- Um canvas e seis linhas iniciais.
- KPI **66.471** com “Soma de 6 valores em 6 linhas retornadas”.
- Nota de período único presente.
- Pesquisa `Tokyo`: **1 de 6 linha(s) incorporadas**, exibindo Tokyo Tidbits e 10.986.
- Filtro `Tokyo Tidbits`: aplicado ao gráfico e depois restaurado.
- Nenhuma requisição HTTP/HTTPS nem recurso externo observado.
- Captura PNG gerada e revisada; o navegador e o perfil temporário foram encerrados.

**Limitação cosmética observada:** a narrativa do HTML mostra os marcadores Markdown `**` como texto, em vez de aplicar negrito. Isso não altera os dados, o KPI, o gráfico, a pesquisa ou o filtro aprovados, mas merece correção em incremento visual futuro.

### 10.4 Conclusão deste gate

- **AF-01 a AF-04:** aprovados nos quatro casos reais controlados da v0.2.0.
- **HTML real v0.2.0:** aprovado para abertura automática, conteúdo, pesquisa, filtro e ausência de rede neste artefato.
- **Estado do produto:** MVP controlado, validado localmente e novamente no Databricks Apps com uma identidade; não é prontidão empresarial irrestrita.
- **Continuam pendentes:** AF-05, AF-06 e revisão do calendário fiscal; segunda identidade; acesso negado; isolamento real de sessões/conversas; 401/403/429; timeout; resultado vazio; auditoria persistente; store externo de sessões; aceites dos demais canais.
- **Limitação adicional registrada:** renderização de Markdown da narrativa no HTML.

Os JSON, o HTML, o validador e a captura desta rodada são artefatos locais de evidência em `artifacts/real-v020/`, ignorados pelo Git e não destinados à publicação.

## 11. Laboratório Power BI — validação local em 17 de dezembro de 2026

Este aceite é separado das seções anteriores. O laboratório **não estava no build v0.2.0 publicado no Databricks Apps**, não foi implantado neste incremento e não herda o aceite Genie/OAuth real. Também não comprova governança multiusuário nem equivalência com o Power BI.

### 11.1 Escopo exercitado

- Upload autenticado e análise concluída do fixture público `BakehouseReport.pbit`.
- Importação HTTP 200 do fixture público `Simple_BakehouseReport.zip`, contendo PBIP.
- Em ambos: **1 página, 11 visuais, 6 tabelas, 51 colunas, 1 medida, 5 relacionamentos, 0 papéis RLS explícitos e 0 linhas de dados**.
- Navegação por páginas/visuais, cobertura, modelo/linhagem e as sete rotas: Power BI + Databricks SQL, AI/BI, AI/BI incorporado, React, HTML, Genie/ontologia e transição híbrida.
- Modelo com seis tabelas, cinco relacionamentos e expressões preservadas para leitura, sem execução.
- Link Microsoft fictício, porém com formato válido: resposta `501 POWERBI_ONLINE_NOT_CONFIGURED`, comunicando a pendência de OAuth/consentimento sem simular importação.

Os fixtures e downloads ficaram em `artifacts/`, fora do Git. Eles são exemplos públicos Databricks, não um relatório fornecido pelo usuário nem evidência de um tenant Microsoft real.

### 11.2 Downloads e inspeção visual

- O navegador baixou de fato `BakehouseReport-spec.json` e `BakehouseReport-blueprint.html`; cópias locais ficaram em `artifacts/acceptance/`.
- O JSON foi lido e confirmou `kind=PowerBIReportSpec`, `analysisMode=structural`, `containsData=false`, sete targets e o resumo acima, incluindo `filters=0`.
- O blueprint HTML apresenta CSP com `connect-src 'none'`; não contém dados nem DAX avaliado.
- Foram revisadas as capturas `powerbi-paginas-1440.png`, `powerbi-destinos-1440.png` e `powerbi-mobile-375.png`.
- Não houve overflow horizontal nos viewports medidos: 1440, 1024, 768 e 375 px. Em 1024 px e abaixo, os destinos passaram a uma coluna; em 375 px, os cartões e botões permaneceram dentro da página.
- Nenhum erro JavaScript foi observado no fluxo PBIP e nenhuma requisição 404 ocorreu. O 501 da rota online era o resultado esperado do cenário.

### 11.3 Regressão técnica

- **65 testes executados e 65 aprovados**, incluindo PBIT/PBIR, PBIX legado UTF-16LE, PBIP/TMDL, DAX, RLS, relacionamentos, linhagem, API, autenticação, blueprint, CSP e escape.
- `npm run lint` e `npm run build`: aprovados; permanece o aviso conhecido de chunk ECharts acima de 500 kB.
- `npm run test:offline:chrome`: aprovado com três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e nenhuma requisição HTTP/HTTPS.
- `npm audit`: **0 vulnerabilidades conhecidas** nas dependências instaladas nesta execução.

### 11.4 Limites e próximo aceite

A prévia React, o blueprint HTML e o JSON são saídas **estruturais**. Manter Power BI, AI/BI, AI/BI incorporado, Genie/ontologia e transição híbrida aparecem como planos comparáveis, não como conversões executadas. Não houve avaliação DAX/Power Query, dataset conectado, publicação AI/BI, extração VertiPaq, migração RLS/OLS ou reconciliação numérica/visual com o original.

O próximo aceite deve usar um PBIX/PBIT/PBIP real do trabalho, preferencialmente primeiro sem dados sensíveis, e comparar medidas, números, filtros, RLS e interações. Link online exige tenant Microsoft e OAuth por usuário; publicação AI/BI e dados React exigem gates próprios e duas identidades.

## 12. Assessment, homologação e lotes Power BI — validação local em 17 de dezembro de 2026

Esta seção amplia o laboratório descrito na seção 11. O aceite foi executado no aplicativo local, em modo demonstração, com fixtures públicos e evidências numéricas sintéticas. Não houve deploy, acesso a um tenant Microsoft, leitura de dados do Power BI ou validação de um relatório empresarial do usuário.

### 12.1 Assessment individual e baseline

- O fixture `BakehouseReport.pbit` foi importado pela interface e gerou assessment com fingerprint e baseline de 16 caracteres.
- Foram exibidos oito cartões de inventário, três indicadores/big numbers e 11 verificações estruturais iniciais.
- O estado inicial foi **Aguardando evidências**, sem confundir estrutura compatível com homologação numérica.
- O modelo `PowerBIValueEvidence` foi baixado pelo navegador com três observações e valores inicialmente ausentes.

### 12.2 Divergência, diagnóstico e reconciliação

- Para exercitar o motor, todas as observações receberam inicialmente `sourceValue=100` e `targetValue=100`; na primeira, o valor do destino foi propositalmente definido como 50.
- A matriz mudou para **Divergências encontradas**, com 11 verificações aprovadas, uma divergente, nenhuma pendente e duas não aplicáveis.
- A linha `Valor · TransactionMonth · Geral` apresentou 100 × 50 e o diagnóstico de destino abaixo do original, orientando investigar perda de registros, filtro mais restritivo ou relacionamento ausente.
- Depois de nova evidência com 100 × 100, o estado mudou para **Escopo homologado**. O download da matriz confirmou `status=approved-scope`, três tentativas e cobertura de todos os indicadores.
- O JSON baixado não contém `accessToken`. O histórico exibido e baixado permanece somente em memória durante a sessão da tela.

Esses valores são uma massa de teste para comprovar comparação, diagnóstico e histórico. Eles não foram adquiridos do Power BI nem comprovam que um destino real foi corrigido. O teste também verificou que a interface orienta reexecutar o destino, em vez de copiar o número original para mascarar a divergência.

### 12.3 Múltiplos arquivos, versões e pasta PBIP

- Um lote com o PBIT original, uma cópia idêntica e um projeto PBIP em ZIP produziu três entradas no inventário.
- Os dois PBITs idênticos foram agrupados como possíveis versões e compartilharam o fingerprint `5b1633268bcb97b8`; o PBIP manteve baseline diferente, `11a3d43a1cfbcad5`.
- O inventário agregado apresentou **3 relatórios, 3 páginas, 33 visuais, 18 tabelas, 9 indicadores, 6 big numbers, 15 joins e 0 regras**.
- Uma pasta PBIP crua, com 25 definições selecionadas e um `localSettings.json` sintético, gerou uma baseline, **zero falhas** e um arquivo auxiliar ignorado.
- O inventário do lote pôde ser aberto por relatório e baixado em JSON. Cópias idênticas não foram tratadas como estruturas diferentes, e títulos diferentes não foram forçados no mesmo grupo.

### 12.4 Evidências visuais e técnicas do navegador

Foram revisadas as capturas locais em `artifacts/acceptance/powerbi-assessment/`:

- `assessment-desktop-1440.png`: baseline, indicadores e matriz inicial;
- `homologacao-divergente-1440.png`: divergência, diagnóstico e segunda tentativa;
- `assessment-mobile-375.png`: escopo homologado e três tentativas em viewport móvel;
- `lote-versoes-1440.png`: três entradas, duas fingerprints e grupo de versões;
- `pasta-pbip-1440.png`: pasta válida com zero falhas e um auxiliar ignorado.

Não houve overflow horizontal em 1440 px ou 375 px. O aceite não observou erros JavaScript nem respostas HTTP com status igual ou superior a 400. Os downloads do modelo de evidências e da matriz foram abertos e validados. As capturas e os downloads ficam fora do Git.

### 12.5 Regressão final

- **74 testes executados e 74 aprovados**.
- `npm run lint`: aprovado.
- `npm run build`: aprovado; permanece o aviso conhecido do chunk `DashboardChart` de 708,05 kB.
- `npm run test:offline:chrome`: aprovado, com três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro `Qualificados` aplicado/restaurado e nenhuma requisição HTTP/HTTPS da página.
- `npm audit`: **0 vulnerabilidades conhecidas** nas dependências instaladas nesta execução.
- O aviso do Teams SDK no teste negativo do webhook é o mesmo já registrado na seção 8.1; nenhum download de arquivo foi tentado.

### 12.6 Limites que permanecem

A aquisição autônoma de valores exibidos no Power BI, consultas DAX ao modelo original e leitura do DataModel/VertiPaq continuam pendentes. A homologação numérica opera sobre evidências fornecidas e sua aprovação é limitada ao escopo dessas evidências. Não há histórico persistente em banco, conexão de dados na prévia React, avaliação DAX/Power Query, publicação AI/BI ou migração de RLS/OLS. O próximo aceite deve repetir o fluxo com um relatório real do trabalho e evidências obtidas do original e do destino no mesmo contexto de filtros, período, moeda e identidade.

## 13. Publicação do laboratório Power BI no Databricks Apps — 17 de dezembro de 2026

Esta seção registra o deploy posterior às validações locais das seções 11 e 12. Ela não altera retroativamente aqueles resultados nem transforma fixtures públicos e evidências sintéticas em homologação de um relatório empresarial.

### 13.1 Deploy e configuração preservada

- `databricks bundle validate`: **Validation OK**.
- A validação do projeto pelo CLI concluiu geração de tipos, AST-grep, TypeScript e build. O CLI pulou os testes; a suíte local completa de **74 testes** já havia sido aprovada antes do deploy, junto com lint, build, Chrome offline e `npm audit`.
- Foram enviados **26 arquivos** e nenhum foi removido. O inventário do bundle reportou **0 recursos criados, 0 alterados, 0 removidos e 1 inalterado**.
- O app `text-to-dashboard` foi iniciado, o tráfego foi comutado com sucesso e o deploy terminou em `https://text-to-dashboard-7474652013054006.aws.databricksapps.com/`.
- Permaneceram preservados o workspace, o Genie Space, o escopo de usuário `genie`, a marca padrão vazia e as quatro perguntas Bakehouse. Nenhum outro recurso de nuvem foi criado ou modificado nesta ação.

### 13.2 Verificação individual publicada

Com a identidade já autenticada no Apps, a interface apresentou as quatro perguntas Bakehouse e a opção **Importar Power BI**. O fixture público `BakehouseReport.pbit` foi enviado pela interface publicada e gerou:

- baseline `5b1633268bcb97b8`;
- **1 página, 11 visuais, 6 tabelas, 51 colunas, 1 medida, 5 relacionamentos e 0 papéis RLS**;
- assessment com oito cartões, **3 indicadores, 2 big numbers, 6 partições e 6 fontes Databricks**;
- estado inicial **Aguardando evidências**, como esperado para uma baseline sem pares de valores.

A evidência sintética `evidence-corrected.json`, já utilizada no aceite local, foi importada no app publicado e produziu **Escopo homologado**. Isso confirma o funcionamento publicado da comparação e do estado da matriz somente para essa massa de teste. Os números não foram adquiridos do Power BI, de um DataModel ou de um destino conectado e **não comprovam homologação real de valores**.

### 13.3 Verificação de lote publicada

Os fixtures públicos `BakehouseReport.pbit` e `Simple_BakehouseReport.zip` foram enviados juntos pela interface do Apps. O inventário apresentou:

- **2 baselines, 0 grupos de versões e 0 falhas**;
- totais de **2 páginas, 22 visuais, 12 tabelas, 6 indicadores, 4 big numbers, 10 joins e 0 regras**;
- baseline PBIT `5b1633268bcb97b8` e baseline PBIP `11a3d43a1cfbcad5`;
- ambos os relatórios marcados como **Não carregados**, sem dados, corretamente.

### 13.4 Conclusão e limites deste aceite

O laboratório Power BI está **publicado e funcionalmente verificado no Databricks Apps** para upload individual, baseline/assessment, importação de evidências sintéticas e lote de dois fixtures públicos. A cobertura permanece limitada a um workspace, uma identidade e saídas estruturais.

Continuam fora desta homologação: dados conectados, aquisição autônoma de valores do Power BI/DataModel, avaliação DAX/Power Query, publicação AI/BI, migração RLS/OLS, histórico persistente e aceite de um relatório empresarial real. Os fixtures e a evidência permanecem em `artifacts/`, fora do Git.


## 14. Assessment v2, recomendações, linhagem e performance — validação local em 18 de dezembro de 2026

Esta seção registra somente o incremento local posterior ao deploy descrito na seção 13. Não houve novo deploy, commit ou push, consulta ao Unity Catalog ou aceite com relatório empresarial real.

### 14.1 Fixtures, recomendações e linhagem

Os fixtures públicos `BakehouseReport.pbit` e `Simple_BakehouseReport.zip` foram importados pela interface local. Foram preservadas as baselines `5b1633268bcb97b8` e `11a3d43a1cfbcad5`, respectivamente. Cada análise apresentou:

- seis recomendações distribuídas entre performance, governança, ontologia e segurança;
- 12 observações no modelo de performance: abertura do relatório e 11 visuais;
- seis relações Power BI ↔ Databricks, todas com caminho completo e estado **UC não verificado**.

Os objetos exibidos foram `samples.bakehouse.media_gold_reviews_chunked`, `media_customer_reviews`, `sales_customers`, `sales_franchises`, `sales_suppliers` e `sales_transactions`. A interface informa que os caminhos vieram das definições M/SQL e que existência, owner e permissões no Unity Catalog não foram consultados.

### 14.2 Comparativo de desempenho com massa sintética

Foi importado `performance-synthetic.json`, vinculado à baseline PBIT e identificado na interface como **evidência sintética**. Quatro pares receberam tempos fictícios; os outros oito permaneceram `null`. O resultado observado foi:

- **2 mais rápidos, 1 mais lento, 1 equivalente e 8 pendentes**;
- tempo somado dos pares preenchidos: **3.500 ms → 2.740 ms**, variação calculada de **+21,7%**;
- DAX origem/destino exibido somente nas linhas preenchidas;
- nenhum valor ausente tratado como zero ou como equivalência.

Esses números verificam somente o motor e a apresentação do comparativo. **Não representam ganho real de performance**, não vieram do Performance Analyzer e não homologam valores ou segurança.

O aceite também detectou que trocar de aba desmontava o assessment e apagava os tempos importados. O painel passou a permanecer montado quando oculto. Na repetição, os quatro pares e o resumo permaneceram após **Assessment → Modelo e linhagem → Assessment**. A mesma mudança preserva o estado da homologação durante a navegação entre abas, sem criar persistência após recarregar a página.

### 14.3 Responsividade, downloads, rede e console

- Em 1440 px, recomendações, comparativo e linhagem foram revisados visualmente.
- Em 375 px, recomendações usaram uma coluna; os três botões de performance ocuparam 301 px, a largura disponível do painel; `document.body.scrollWidth=375`.
- A tabela de performance manteve rolagem somente no contêiner interno: 301 px visíveis e 1.120 px de conteúdo.
- Os downloads do comparativo e do blueprint foram acionados pela interface sem alertas; o blueprint também passou na regressão de CSP/escape e na ausência de URLs externas.
- Na passagem monitorada, foram registradas 40 requisições locais concluídas com HTTP 200, incluindo `POST /api/powerbi/import?filename=BakehouseReport.pbit`.
- Nenhum erro JavaScript, rejeição não tratada, `console.error` ou alerta de interface foi observado nessa passagem.

Capturas e massa de teste em `artifacts/acceptance/powerbi-insights/`, fora do Git: `recommendations-desktop-1440.png`, `lineage-desktop-1440.png`, `performance-mobile-375.png` e `performance-synthetic.json`.

### 14.4 Regressão final e limites

A regressão final após a correção de estado concluiu **81/81 testes**, lint, build, `npm audit` com **0 vulnerabilidades conhecidas** e Chrome offline. O HTML offline manteve três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e nenhuma requisição HTTP/HTTPS. O aviso conhecido de chunk ECharts acima de 500 kB permanece.

Continuam pendentes: validação autenticada dos objetos e permissões no Unity Catalog, importação direta do JSON bruto do Performance Analyzer, automação da coleta de tempos no destino, aquisição de valores do Power BI/DataModel, avaliação DAX/Power Query, dados conectados, publicação AI/BI, migração RLS/OLS, histórico persistente e aceite com relatório empresarial real. O incremento desta seção não está no Databricks Apps nem foi enviado ao GitHub.


## 15. Aceite local — migração sem origem e gêmeo sintético

**Data:** 18 de dezembro de 2026

**Escopo:** incremento local, não publicado no Databricks Apps e sem execução Spark.

**Entrada:** fixture público `BakehouseReport.pbit`, baseline `5b1633268bcb97b8`.

### 15.1 Fluxos exercitados no navegador

O aceite automatizado em Google Chrome entrou na demonstração, importou o PBIT e abriu **Planejar e simular**. Foram geradas e renderizadas prévias para:

1. **Migrar como está:** escopo legível completo, plano React no Apps e gráfico sintético de fallback identificado.
2. **Migração seletiva:** seleção limpa seguida de um visual `donutChart`; uma página, um visual e uma tabela, com dependências registradas.
3. **Migrar e aprimorar:** medida `Receita sintética adicional` declarada em uma cópia planejada; a baseline não foi alterada.
4. **Redesenhar com modelos:** seleção de visual e aplicação do sexto layout; a `DashboardSpec` conservou `strategy=redesign` e `source=synthetic`.
5. **Performance:** volume de 10.000 linhas/tabela no plano e 200 na amostra local. O aviso correto informou amostra limitada, sem atribuir a limitação ao BFF.

O fixture possui medida DAX fora do subconjunto suportado e visuais sem campos totalmente resolvidos. Esses itens ficaram como **Não avaliado**/avisos, sem números inventados. O fallback de exploração foi identificado como não equivalente ao visual original.

### 15.2 Downloads e script `dbldatagen`

Foram baixados de fato:

- `...-plano-migracao.json`: estratégia `redesign`, perfil `performance`, `destination.writeToUnityCatalog=false` e `productionPerformanceComparison=false`;
- `...-dados-sinteticos.json`: `kind=PowerBISyntheticDataset` e até 200 linhas materializadas por tabela;
- `...-dbldatagen.py`: `python -m py_compile` aprovado;
- `...-previa-sintetica.html`: aberto diretamente por `file://`, com um canvas, etiqueta **Dados sintéticos**, sem overflow e sem novas respostas HTTP de erro.

O script não foi executado no Databricks. Não houve instalação de PySpark/`dbldatagen`, criação de catálogo/schema/tabela, carga ou benchmark. A sintaxe aprovada não comprova compatibilidade de runtime nem desempenho.

### 15.3 Desktop, mobile, HTML e erros

- Desktop 1440 px: todas as etapas e a prévia renderizaram; captura `as-is-desktop-1440.png` revisada.
- Mobile 375 px: `document.documentElement.scrollWidth > innerWidth` foi `false`; captura `performance-mobile-375.png` revisada.
- HTML sintético: gráfico, narrativa, tabela, filtros incorporados e etiqueta fictícia; captura `html-sintetico-offline-1440.png` revisada.
- A inspeção visual detectou texto genérico de truncamento no HTML; `src/offline/runtime.ts` foi corrigido para diferenciar amostra sintética de resultado BFF. A repetição do aceite confirmou a nova mensagem no React e no download offline.
- Console JavaScript: nenhum erro.
- Respostas HTTP ≥400: nenhuma.

Artefatos e downloads ficam em `artifacts/acceptance/powerbi-migration/`, fora do Git.

### 15.4 Regressão final e fronteira

A suíte executou **93/93 testes**, incluindo 12 casos do novo núcleo de migração. Lint, TypeScript React/servidor, build e `npm audit` passaram; auditoria com **0 vulnerabilidades conhecidas**. O teste Chrome offline existente manteve três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e ausência de rede. O aviso conhecido de chunk ECharts acima de 500 kB permanece.

Este aceite comprova planejamento, seleção/dependências, aprimoramentos declarados, geração sintética, prévias React/HTML e downloads. **Não comprova** extração VertiPaq, números reais, DAX completo, Power Query, RLS/OLS de produção, desempenho real, publicação AI/BI, escrita PBIP/TMDL ou deploy. O Git não foi atualizado neste incremento.


## 16. Aceite local — configuração Sem CLI

**Data:** 18 de dezembro de 2026

**Escopo:** rotas locais de configuração, sem deploy, provisionamento ou chamada a workspace.

### 16.1 Fluxos exercitados

- `npm run setup:no-cli -- --help` confirmou o comando público e suas opções.
- Processos reais executaram o script com `PATH` vazio, sem o executável `databricks`:
  - `setup --html` chegou ao modo HTML sem verificar o CLI e sem instalar dependências automaticamente;
  - o setup geral detectou a ausência do executável e ofereceu o fallback Sem CLI, permitindo concluir em HTML;
  - `setup --no-cli` entrou diretamente no caminho alternativo e concluiu em HTML.
- Testes de contrato confirmaram a prioridade **Apps/BFF publicado → OAuth local completo → HTML**, a escolha manual divergente, a detecção das quatro variáveis OAuth/Genie e a rejeição de URL publicada sem HTTPS.

A recomendação usa somente presença de configuração local. Não houve teste de URL publicada, login OAuth real, consulta Genie ou validação de permissões; esses itens continuam exigindo aceite separado.

### 16.2 Regressão e fronteira

A suíte executou **99/99 testes**, incluindo seis novos casos Sem CLI. Lint, build e `npm audit` passaram, com **0 vulnerabilidades conhecidas**. O teste Chrome offline manteve três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e ausência de rede. O aviso conhecido de chunk ECharts acima de 500 kB permanece.

Nenhum Azure CLI, Databricks CLI ou Teams CLI é chamado pela rota Sem CLI. Ela não cria OAuth App, Genie, Databricks App ou registro Teams, não solicita segredos no terminal e não transforma a demonstração HTML em conexão real. O incremento está somente no workspace; não houve commit, push ou deploy.


## 17. Aceite local — configuração agêntica e automática

**Data:** 18 de dezembro de 2026

**Escopo:** orquestração local Sem CLI, com detecção, health checks, fallback explícito e abertura do navegador, sem provisionamento ou deploy.

### 17.1 Fluxo automático exercitado

Três novos testes cobriram a ordenação dos candidatos, a classificação das respostas HTTP publicadas e uma execução real de `npm run setup:auto -- --demo` com `PATH` vazio, sem o executável Databricks. A ordem implementada é **Apps/BFF publicado → React+BFF com OAuth pronto → demonstração HTML**.

Na execução real, o assistente iniciou a demonstração em uma porta livre controlada, aguardou `GET /api/health` e recebeu **HTTP 200** com `{status:'ok'}`. As mensagens identificaram corretamente o health check e o uso de dados sintéticos. A abertura do navegador foi desativada somente nesse teste por `DTD_SETUP_NO_BROWSER=1`; portanto, a integração real com o navegador não foi exercitada neste aceite.

O teste enviou `SIGTERM`, confirmou encerramento controlado com código 0 e não deixou servidor remanescente. O comando público `npm run setup:auto -- --help` também foi verificado. O assistente reutiliza uma instância local saudável quando ela já existe e mantém o servidor iniciado vinculado ao próprio processo.

### 17.2 Regressão e fronteira

A suíte executou **102/102 testes**. Lint, build e `npm audit` passaram, com **0 vulnerabilidades conhecidas**. O Chrome offline manteve três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e nenhuma requisição HTTP/HTTPS da página. O aviso conhecido de chunk ECharts acima de 500 kB permanece.

Não houve teste real de URL publicada, autenticação OAuth ou permissões de workspace. Respostas 401/403 foram verificadas somente por contrato: a rota prevê abrir o navegador para login/revisão de acesso, nunca contornar autorização. Nenhum recurso de nuvem foi criado, e não houve commit, push ou deploy neste incremento.



## 18. Aceite local — integridade visual com nomes longos

**Data:** 18 de dezembro de 2026

**Escopo:** prévias estruturais e sintéticas da migração Power BI em React, blueprint HTML e HTML offline. Incremento local, sem dados reais, homologação de valores, deploy, commit ou push.

### 18.1 Massa de teste e correções

Foi derivado um PBIT do fixture público com **11 visuais** e nomes propositalmente longos em página, indicadores e visuais. O aceite verificou os quatro KPIs e os demais componentes em desktop e celular.

- Títulos, nomes de KPIs, deltas, valores e categorias passaram a quebrar linha sem reticências; os cartões mantêm altura e alinhamento consistentes.
- O React e o blueprint passaram a incluir a seção **Nomes completos dos visuais**, fora do canvas, com título integral, tipo, mapeamento e estado. O canvas conserva posição e dimensões estruturais mesmo quando um bloco é pequeno demais para exibir todo o texto.
- Categorias longas usam quebra e rotação controlada; barras horizontais reservam espaço dinâmico para rótulos, limitado a 180 px.
- No blueprint, uma chamada `.catch()` após função síncrona foi substituída por `try/catch`, eliminando o erro JavaScript `Cannot read properties of undefined (reading 'catch')` encontrado durante o aceite.

### 18.2 Verificação visual no Google Chrome

Foram revisadas oito capturas de **React estrutural, dashboard React, blueprint e HTML offline**, cada um em **1440 px e 375 px**.

- Inventário estrutural React: **11 visuais**; nomes longos de página e visual presentes integralmente.
- `document.documentElement.scrollWidth > innerWidth`: **falso** nas verificações; não houve overflow horizontal da página.
- Nenhum dos quatro KPIs inspecionados apresentou reticências: `white-space: normal`, `overflow-wrap: anywhere` e `text-overflow: clip`.
- Erros de console JavaScript: **0** na passagem final.

Evidências em `artifacts/acceptance/layout-long-names/`, fora do Git: `react-structure-desktop-1440.png`, `react-structure-mobile-375.png`, `react-dashboard-desktop-1440.png`, `react-dashboard-mobile-375.png`, `blueprint-desktop-1440.png`, `blueprint-mobile-375.png`, `offline-desktop-1440.png` e `offline-mobile-375.png`.

### 18.3 Regressão final e limites

A regressão final concluiu **106/106 testes**, incluindo quatro novas verificações de integridade visual e blueprint. Lint, TypeScript React/servidor e build passaram; `npm audit` reportou **0 vulnerabilidades conhecidas**. O teste Chrome offline manteve três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e nenhuma requisição HTTP/HTTPS da página. O aviso conhecido de chunk ECharts acima de 500 kB permanece.

Este aceite comprova apresentação, responsividade e acesso aos nomes completos. **Não comprova fidelidade visual pixel a pixel ao Power BI**, equivalência de valores, avaliação DAX/Power Query completa ou comportamento com todos os visuais proprietários. Não houve dados conectados, validação de números reais, publicação no Databricks Apps, commit ou push neste incremento.


## 19. Aceite local — narrativa Markdown restrita no HTML real

**Data:** 20 de dezembro de 2026
**Escopo:** correção local UX-001/B3, sem publicação, aquisição de novos dados ou alteração na nuvem.

### 19.1 Implementação e segurança

A narrativa passou por um parser restrito e um adaptador DOM separado. O subconjunto aceito contém negrito, itálico, código inline, quebras de linha e links HTTPS sem credenciais. HTML bruto, delimitadores incompletos, `javascript:`, `data:` e URLs com credenciais permanecem texto visível. Não há `innerHTML`; links seguros usam `noopener noreferrer nofollow`.

Cinco testes novos cobrem tokens, HTML bruto, links, delimitadores e código literal. O lint e o TypeScript cliente/servidor passaram após separar o parser puro do adaptador DOM. Tentativas frustradas e duas premissas incorretas do harness de aceite foram conservadas no registro UX-001.

### 19.2 Evidência sintética e real

O teste sintético confirmou abertura automática, três canvas, pesquisa, filtro, negrito/itálico/código/quebra, um único link HTTPS seguro, HTML bruto como texto, zero elementos injetados, zero rede e página de 375 px sem overflow.

Uma cópia do HTML real anterior foi regenerada como `artifacts/real-v020/dashboard-real-ux001.html`, sem sobrescrever a origem. O aceite Chrome observou:

- abertura automática, um canvas e seis linhas incorporadas;
- seis trechos de negrito e sete quebras, conforme os tokens da narrativa;
- pesquisa com uma linha correspondente e restauração, filtro aplicado/restaurado;
- zero elementos injetados, links inseguros ou alvos inseguros;
- viewport/página de 1440/1440 px e 375/375 px;
- nenhuma requisição ou recurso HTTP/HTTPS;
- capturas desktop/mobile revisadas e hash da origem inalterado.

### 19.3 Regressão e fronteira

A cadeia final aprovou **111/111 testes**, lint, build TypeScript cliente/servidor, `npm audit` com **0 vulnerabilidades conhecidas** e os comandos `test:offline:chrome` e `test:offline:real:chrome`. Uma repetição intermediária apresentou `readline was closed` no teste do fallback geral; o caso isolado e a suíte completa seguinte passaram sem alteração de código. A ocorrência e a ausência de causa raiz confirmada foram registradas em SETUP-001. O aviso conhecido de chunk ECharts acima de 500 kB permanece.

UX-001 está **validated-local** e B3 está concluído no backlog local. Isso não significa publicação nem novo aceite do aplicativo conectado. PBI-005 e GOV-001 continuam abertos; seus ADRs e matrizes são desenhos propostos, não evidência de aquisição real ou governança multiusuário.


## 20. Restabelecimento do acesso no Databricks Apps

**Data:** 20 de dezembro de 2026
**Escopo:** incidente operacional DEPLOY-004, com inicialização autorizada do app existente. Sem alteração de código, deployment, criação de recursos ou mudança de permissões.

### 20.1 Diagnóstico e ação

A tela local sem configuração OAuth mantinha **Entrar com Databricks** desabilitado, conforme o contrato. No ambiente publicado, porém, a plataforma gerencia o login e não utiliza esse botão. O app `text-to-dashboard`, localizado explicitamente no perfil `dtd-workspace`, apresentava `compute_status.state=STOPPED`, mensagem de parada por status do workspace ou da conta e resposta HTTP 503. A condição exata da conta não foi exposta pela API e não foi presumida.

Depois da confirmação específica do usuário, foi executado somente `databricks apps start text-to-dashboard -p dtd-workspace`. O recurso existente alcançou `app_status.state=RUNNING` e `compute_status.state=ACTIVE`, com uma instância. O deployment, as variáveis, o Genie Space e o escopo de usuário `genie` foram preservados; nenhum PAT, service principal compartilhado ou OAuth App adicional foi utilizado.

### 20.2 Validação e fronteira

A URL publicada abriu a home autenticada no navegador, no workspace esperado, com as quatro perguntas iniciais e os modos **Pergunta em texto** e **Importar Power BI**. A leitura same-origin de `GET /api/auth/session` retornou HTTP 200 e os estados `authenticated=true`, `mode=databricks`, `appsMode=true` e `databricksConfigured=true`.

O aceite comprova o restabelecimento do acesso gerenciado, não uma nova consulta ou reconciliação de dados. Nenhuma pergunta Genie foi executada neste incidente. A suíte local e a validação do histórico foram repetidas após o registro; não houve commit ou push.


## 21. Aceite conectado após restabelecimento do acesso

**Data:** 20 de dezembro de 2026
**Escopo:** uma pergunta Bakehouse no Apps publicado, revisão de SQL e consistência interna dos valores, download e teste do HTML real. Sem alteração de código, deployment, permissões ou configuração da nuvem.

### 21.1 Pergunta, SQL e números

Com a sessão gerenciada autenticada, foi selecionada a pergunta **“Quais são os cinco produtos com maior receita de vendas?”** e o modelo recomendado **Performance comercial**. `POST /api/dashboards/generate` respondeu HTTP 200, com origem `genie`, um gráfico de barras horizontais e cinco linhas.

O SQL consulta `samples.bakehouse.sales_transactions`, agrega `SUM(totalPrice)` por `product` e usa `RANK() OVER (ORDER BY SUM(totalPrice) DESC)` com `rank <= 5`. O resultado apresentado foi:

| Produto | Receita |
|---|---:|
| Golden Gate Ginger | 11.595 |
| Outback Oatmeal | 11.199 |
| Austin Almond Biscotti | 11.148 |
| Tokyo Tidbits | 10.986 |
| Pearly Pies | 10.785 |

A ordem está decrescente e a soma das cinco linhas é **55.713**, igual ao KPI. O texto do KPI informa corretamente que agrega somente os cinco valores retornados, não toda a tabela. SQL, tabela, gráfico, narrativa e KPI estão internamente consistentes neste recorte. Não foi feita consulta independente à fonte nem reconciliação externa; esta verificação não substitui homologação numérica.

### 21.2 HTML real exportado

O arquivo baixado foi copiado, sem alterar o original, para `artifacts/acceptance/apps-access-2026-12-20/dashboard-top5-produtos.html`, com SHA-256 `0129ab6f39b3479faf4147f30fd8bac214faa032dcad537a2e37aa412b4864ad`. Um harness isolado abriu esse arquivo diretamente no Google Chrome headless e comparou os dados incorporados às cinco linhas observadas no Apps.

- abertura automática, um canvas e cinco linhas incorporadas;
- pesquisa por `Golden Gate Ginger`: uma linha correspondente e cinco após restauração;
- filtro do gráfico aplicado e rótulo restaurado;
- desktop 1440/1440 px e mobile 375/375 px, sem overflow horizontal;
- zero requisições/recursos HTTP ou HTTPS, zero erros de console e nenhum padrão de credencial detectado;
- ranking decrescente e soma **55.713** preservados no artefato offline.

A narrativa exportada ainda contém marcadores `**` e nenhum elemento `strong`. Isso confirma que a correção **UX-001 continua somente local**; o Apps não foi republicado neste aceite. A limitação cosmética não alterou dados, pesquisa, filtro ou isolamento de rede.

Evidências estruturadas: `artifacts/acceptance/apps-access-2026-12-20/html-validation.json` e `artifacts/acceptance/apps-access-2026-12-20/validate-html.mjs`. O perfil temporário do Chrome foi removido. O aceite permanece limitado a uma identidade, uma pergunta e um recorte Bakehouse; não comprova segunda identidade, permissões diferentes ou reconciliação com outra fonte.


## 22. Aceite local — seis versões do mesmo relatório

**Data:** 20 de dezembro de 2026
**Escopo:** seletor de apresentações no fluxo de pergunta em texto, exportação da versão escolhida e responsividade. Demonstração sintética local, sem Genie, deploy, commit ou push.

### 22.1 Contrato e regressões

`shared/dashboard-variants.ts` cria uma apresentação derivada sem mutar o `DashboardSpec` original. Os testes comparam todos os campos canônicos e as colunas/linhas dos gráficos nos seis modelos, além de verificar top 5 de receita, duas medidas para dispersão, percentual para gauge/radar, estrutura de heatmap e preservação de boxplot/waterfall. O download foi testado com sufixo do modelo e payload da variante, mantendo tabela, KPIs, narrativa, SQL, data e conversa.

A compilação inicial identificou que `PowerBIMigrationStudio` reutiliza `DashboardView` sem o novo estado. O callback passou a ser opcional e o seletor aparece somente no fluxo de pergunta em texto; a prévia de migração conserva sua escolha de layout existente. Lint e TypeScript cliente/servidor passaram depois desse ajuste.

### 22.2 Chrome, rede e download

`npm run test:variants:chrome` iniciou um Chrome isolado contra `http://localhost:7100/`, entrou na demonstração e gerou uma única vez o dashboard comercial. O roteiro clicou nos seis modelos e confirmou:

- seis botões, um item pressionado e três gráficos por apresentação;
- KPIs, narrativa, tabela e data idênticos em todas as trocas;
- tipos de gráfico alterados apenas quando compatíveis;
- zero `POST /api/dashboards/generate` durante as trocas;
- download `pipeline-e-eficiencia-comercial-analitico.html`, com `modelId=analitico` e os mesmos dados estruturados;
- abertura offline com três canvas, cinco linhas e zero requisições/recursos HTTP/HTTPS;
- nenhum erro JavaScript não tratado.

O seletor apresentou três colunas no desktop de 1440 px e duas em 375 px, alvos mínimos de 76 px e nenhum overflow depois da estabilização do ResizeObserver/ECharts. O harness aguarda esse redimensionamento, em vez de medir o canvas ainda na largura anterior. A comparação da tabela offline considera a formatação `1.280` sem confundi-la com alteração do valor `1280`.

Foram revisadas as capturas `dashboard-variantes-desktop.png`, `dashboard-variantes-mobile-375.png`, `dashboard-variante-offline-desktop.png` e `dashboard-variante-offline-mobile-375.png` em `artifacts/variant-validation-qXyZ2G/`. O servidor e o Chrome temporários foram encerrados.

### 22.3 Regressão e fronteira

Duas repetições intermediárias apresentaram `readline was closed` somente nos testes do assistente de configuração (116/118 e 117/118). A execução serial passou **118/118**, e os casos isolados confirmaram as regras do produto. O harness passou a responder somente depois de cada prompt e a fechar `stdin` após a última resposta; duas novas execuções completas passaram **118/118**. Nenhuma regra do assistente foi alterada, e a reincidência foi registrada em SETUP-001.

A regressão final aprovou **118/118 testes** em duas execuções consecutivas, lint, build e `npm audit` com **0 vulnerabilidades conhecidas**. O aviso conhecido de chunk ECharts acima de 500 kB permanece.

Este aceite comprova variantes locais sobre um snapshot sintético e a exportação correspondente. Não comprova novo comportamento no Apps publicado, novos dados reais ou compatibilidade semântica para todos os schemas. D3, Netdata, Grafana, Rill, Lightdash, Evidence, Bruin, Superset, Metabase, frameworks Python e plataformas de BI agêntico foram avaliados como rotas futuras ou destinos separados; nenhum foi integrado.


## 23. Rodada de variantes com snapshot real e nova consulta conectada

**Data:** 20 de dezembro de 2026
**Escopo:** restabelecimento autorizado do app existente, nova pergunta Bakehouse no Apps, exportação do HTML atual e aplicação local das seis versões ao novo `DashboardSpec` real. Sem deploy, alteração de permissões ou configuração.

### 23.1 Diagnóstico, login e nova consulta no Apps

A interface local apresentou **Entrar com Databricks** desabilitado porque o OAuth local não está configurado; nenhuma credencial foi copiada do Apps para contornar essa condição. Na primeira tentativa, `POST /api/dashboards/generate` e `GET /api/health` responderam **HTTP 503**, com a página da plataforma **App Not Available**. A consulta somente de leitura `databricks apps get text-to-dashboard -p dtd-workspace --output json` confirmou `app_status.state=UNAVAILABLE` e `compute_status.state=STOPPED`, caracterizando reincidência de DEPLOY-004, não uma falha atribuída às variantes. A evidência foi preservada em `artifacts/acceptance/real-variants-2026-12-20/generate-503.html`.

Depois de autorização específica, foi executado somente `databricks apps start text-to-dashboard -p dtd-workspace`. O app alcançou `RUNNING` e `ACTIVE`, com uma instância; o deployment e seus nomes de variáveis permaneceram preservados. O usuário concluiu o login oficial gerenciado pelo Databricks. `GET /api/auth/session` respondeu HTTP 200 com `authenticated=true`, `mode=databricks`, `appsMode=true` e `databricksConfigured=true`.

A pergunta **“Quais são os cinco produtos com maior receita de vendas?”** foi então enviada com o modelo Performance comercial. `POST /api/dashboards/generate` respondeu **HTTP 200 application/json**, com origem `genie`, `generatedAt=2026-12-20T18:05:07.836Z` e cinco linhas. O SQL atual consulta `samples.bakehouse.sales_transactions`, agrega `SUM(totalPrice)` por `product` e aplica diretamente `ORDER BY total_revenue DESC LIMIT 5`:

```sql
SELECT `product`, SUM(`totalPrice`) AS `total_revenue`
FROM `samples`.`bakehouse`.`sales_transactions`
WHERE `product` IS NOT NULL AND `totalPrice` IS NOT NULL
GROUP BY `product`
ORDER BY `total_revenue` DESC
LIMIT 5;
```

| Produto | Receita |
|---|---:|
| Golden Gate Ginger | 11.595 |
| Outback Oatmeal | 11.199 |
| Austin Almond Biscotti | 11.148 |
| Tokyo Tidbits | 10.986 |
| Pearly Pies | 10.785 |

A ordem está decrescente e a soma das cinco linhas é **55.713**, igual ao KPI. SQL, tabela, gráfico, narrativa e KPI estão internamente consistentes neste recorte. A resposta real foi preservada em `artifacts/acceptance/real-variants-2026-12-20/generate-200-dashboard.json`. Não foi feita consulta independente à fonte nem reconciliação externa.

### 23.2 HTML publicado da resposta das 15:05

Entre quatro downloads homônimos, o arquivo correto foi identificado pelo `generatedAt=2026-12-20T18:05:07.836Z` e pelo `conversationId=01f1fc9fd9ec19eabbf1a23474f6f4b4`, não somente pela data do arquivo. Foi copiado, sem alterar o original, para `artifacts/acceptance/real-variants-2026-12-20/dashboard-top5-produtos-1505.html`, com SHA-256 `1def6da3601f5bea61e498decbce3c5a2a7dba3bce2a556c4d1e6e6b25cf51bb`.

O harness em `artifacts/acceptance/real-variants-2026-12-20/published-html/validate-html.mjs` abriu esse HTML diretamente no Chrome headless e aprovou:

- origem `genie`, abertura automática, um canvas, cinco linhas e ranking decrescente;
- pesquisa com uma linha correspondente e cinco após restauração;
- filtro aplicado e rótulo do gráfico restaurado;
- desktop 1440 px e mobile 375 px sem overflow horizontal;
- zero requisições/recursos HTTP ou HTTPS, zero erros de console e nenhum padrão de credencial detectado;
- soma **55.713** preservada no artefato offline.

A narrativa publicada ainda contém marcadores `**` e nenhum elemento `strong`. Isso confirma que a correção **UX-001 continua somente local**; a limitação cosmética não alterou dados ou interações. Evidência estruturada: `artifacts/acceptance/real-variants-2026-12-20/published-html/html-validation.json`.

### 23.3 Harness local sobre o novo snapshot real

O harness `npm run test:variants:real:chrome` recebeu explicitamente o HTML das 15:05. No Chrome isolado, somente a geração inicial local foi interceptada e respondida com o `DashboardSpec` extraído desse arquivo; as demais rotas usaram o aplicativo local atual. Esse mecanismo testa a interface e a exportação com o recorte real, mas **não estabelece OAuth local nem executa outra consulta ao Genie**.

Os seis botões foram percorridos e produziram `bar`, `bar-horizontal`, `bar`, `treemap`, `bar` e `bar`, respectivamente. Em todas as versões:

- cinco produtos, KPI **55.713**, narrativa, SQL, data, conversa, origem e demais campos canônicos foram preservados;
- nenhum novo `POST /api/dashboards/generate` foi executado ou interceptado após a carga inicial;
- o seletor manteve três colunas no desktop e duas em 375 px, sem overflow da página;
- a versão analítica exportou `analise-personalizada-analitico.html`, com `modelId=analitico` e o payload esperado.

O HTML analítico abriu offline com um canvas, cinco linhas e origem `genie`. Foram observados zero recursos/requisições HTTP ou HTTPS, nenhum padrão de credencial, nenhum marcador Markdown bruto e cinco elementos `strong` na narrativa. Desktop e mobile em 375 px passaram sem overflow. Quatro capturas foram revisadas.

Evidências estruturadas, exportação e capturas: `artifacts/real-variant-validation-1s62X1/`, especialmente `evidence.json`. O aceite anterior, sobre o snapshot exportado às 03:57, permanece preservado em `artifacts/real-variant-validation-44NySC/`.

### 23.4 Conclusão e fronteira

**Aprovado no Apps:** inicialização autorizada do app existente, login gerenciado, sessão autenticada e nova consulta conectada com HTTP 200, SQL e números internamente consistentes. O HTML publicado também passou nos testes de dados, interações, responsividade, rede e credenciais.

**Aprovado localmente:** seleção das seis versões, compatibilidade dos gráficos, preservação do novo snapshot real, exportação analítica, narrativa formatada e isolamento offline.

**Pendente naquela rodada:** aceite do incremento das variantes no ambiente publicado, pois seu código ainda não havia sido implantado. A rodada continua limitada a uma identidade e ao recorte Bakehouse; não comprova OAuth local, segunda identidade, permissões diferentes ou reconciliação independente com a fonte. Não houve deploy, commit ou push **naquela etapa**; a publicação posterior está registrada na seção 24.

## 24. Publicação e aceite das variantes, narrativa e empacotamento

**Data:** 20 de dezembro de 2026

**Escopo:** deploy autorizado no app `text-to-dashboard` existente, diagnóstico da falha inicial de build, regressão completa e aceite conectado das seis apresentações, do HTML exportado e do smoke estrutural Power BI. Nenhum recurso de nuvem ou permissão foi criado, alterado ou removido.

### 24.1 Referência de rollback e falha inicial de build

Antes do deploy, o deployment ativo `01f1fbe3956d1ebab61295ac3b595cc5` foi preservado como referência. Seu snapshot `/Workspace/Users/usuario-sanitizado/src/01f1fbe3956d1ebab61295ac3b595cc5` foi confirmado como acessível, junto com o modo `SNAPSHOT`, o escopo `genie` e os nomes das cinco variáveis esperadas. Evidências: `artifacts/acceptance/deploy-2026-12-20/rollback-reference.json` e `before-apps-get.json`.

A primeira tentativa, deployment `01f1fca3067917eeb0f5ea3390577667`, enviou 21 arquivos e falhou no build remoto; o deployment anterior permaneceu ativo. O log BUILD em `/logz` identificou `ENOENT ... /app/python/melhoria-continua/registros.json`: os hooks exigiam o histórico da raiz, mas o pacote do Apps contém somente `app/`. O erro foi registrado como **DEPLOY-005**, sem reincidência de um item anterior.

A correção acrescentou `app/scripts/validate-history-if-present.mjs` e duas regressões. No repositório completo, `prebuild` e `pretest` continuam validando o histórico obrigatoriamente; no pacote autônomo, a ausência externa é informada sem fingir uma validação. `npm run history:validate` permanece estrito. A regressão final aprovou **120/120 testes**, lint, build, `npm audit` com zero vulnerabilidades conhecidas e `git diff --check`. Evidência da tentativa: `artifacts/acceptance/deploy-2026-12-20/deploy-output.log`.

### 24.2 Deployment ativo e configuração preservada

A segunda tentativa enviou três arquivos, não removeu arquivos e manteve um recurso inalterado. O tráfego foi comutado com sucesso para o deployment **`01f1fca3fd961d048448c173fab4636f`**, em modo `SNAPSHOT`, com `app_status=RUNNING`, `compute_status=ACTIVE` e deployment `SUCCEEDED`. O recurso `genie-space`, o escopo de usuário `genie` e as cinco variáveis esperadas permaneceram preservados.

Evidências: `artifacts/acceptance/deploy-2026-12-20/deploy-output-retry.log` e `after-apps-get.json`.

### 24.3 Consulta das 15:38 e seis versões publicadas

A sessão respondeu HTTP 200 autenticada, em modo Databricks/Apps, com as quatro perguntas iniciais preservadas. Uma nova pergunta sobre os cinco produtos com maior receita gerou o requestId `79230.20`, HTTP 200, origem `genie`, `generatedAt=2026-12-20T18:38:04.563Z` — **15:38 no horário local** — e `conversationId=01f1fca4753814a18c936dc6b298ae20`. A resposta contém cinco linhas, KPI **55.713** e SQL com CTE `ranked_products`, `RANK() OVER (ORDER BY SUM(totalPrice) DESC)` e `rank <= 5`.

Os valores permanecem Golden Gate Ginger 11.595, Outback Oatmeal 11.199, Austin Almond Biscotti 11.148, Tokyo Tidbits 10.986 e Pearly Pies 10.785. SQL, tabela, gráfico, narrativa e KPI são internamente consistentes, sem reconciliação independente com a fonte. Resposta: `artifacts/acceptance/deploy-2026-12-20/generate-200-dashboard.json`.

As seis versões foram percorridas no próprio Apps:

| Modelo | Gráfico resultante |
|---|---|
| Executivo | `bar` |
| Comercial | `bar-horizontal` |
| Operacional | `bar` |
| Analítico | `treemap` |
| Financeiro | `bar` |
| Governança | `bar` |

KPI, data e cinco linhas permaneceram preservados em todas as versões. A captura de rede registrou **somente um** `POST /api/dashboards/generate`, o da geração inicial; nenhuma troca de apresentação repetiu a consulta. A medição DOM confirmou três colunas e página de 1.425 px no viewport de 1.440 px, e duas colunas e página de 375 px no viewport de 375 px, sem overflow horizontal. As duas capturas foram revisadas; as dimensões dos PNGs não são usadas como evidência de viewport porque o mecanismo de captura não preservou a emulação.

Evidência consolidada: `artifacts/acceptance/deploy-2026-12-20/apps-variant-acceptance.json`.

### 24.4 HTML publicado e smoke Power BI

O HTML analítico exportado pelo deployment ativo tem SHA-256 `26388e9de536f3410da763c1d170335615d705f81ba84eeeacda0314c9e8ebf5`. O Chrome headless aprovou um canvas, cinco linhas, ranking decrescente, soma **55.713**, pesquisa e filtro. Não houve requisições ou recursos HTTP/HTTPS, erros de console ou padrões de credencial. A narrativa não apresenta `**` visíveis e contém **cinco elementos `strong`**, confirmando UX-001 publicado. Desktop e mobile não apresentaram overflow. Evidência: `artifacts/acceptance/deploy-2026-12-20/published-html/html-validation.json`.

O smoke publicado usou o fixture `RELATORIO-D.pbit`, SHA-256 `2b0a8b2eab779a482e3e0be72a9f43563c2ef4ea11a2187e1725998e1fcdfb1f`. A importação `79230.23` respondeu HTTP 200 e gerou a baseline `2039607ee829cc4b`, com 8 páginas, 190 visuais, 27 tabelas, 154 colunas, 27 medidas, 31 relacionamentos e zero papéis RLS. A prévia explicitamente sintética gerou dois canvas e 40 linhas. O seletor de variantes não apareceu nesse fluxo, como previsto, pois pertence à pergunta em texto. Não houve aquisição de dados reais nem migração de permissões. Evidência: `artifacts/acceptance/deploy-2026-12-20/powerbi-smoke.json`.

### 24.5 Conclusão e fronteira

**Aprovado:** publicação do incremento, correção DEPLOY-005, consulta real das 15:38, seis versões sem nova geração, narrativa HTML corrigida e smoke estrutural/sintético Power BI. UX-001, UX-002 e DEPLOY-005 passam a `published`.

**Limites:** o aceite continua restrito a uma identidade e ao recorte Bakehouse. Segunda identidade, permissões diferentes, acesso negado controlado e reconciliação independente continuam pendentes. O Power BI não foi homologado quanto a números reais, RLS, performance ou migração empresarial. Não houve commit nem push.

## 25. Aceite local — apresentações, outliers e defesa de indicador

**Data:** 20 de dezembro de 2026

**Escopo:** incremento somente local no fluxo de pergunta em texto. Foram acrescentadas cinco narrativas sobre o `DashboardSpec` já retornado: Números & indicadores, Storytelling técnico, Mista, Diretoria/executiva e Defesa de indicador, com os tons Exaltar avanço e Sinalizar risco. Os seis modelos visuais e a publicação anterior permanecem preservados. Não houve deploy, nova dependência, chamada de LLM ou alteração de recursos/permissões.

### 25.1 Regras funcionais e regressões

`shared/dashboard-presentation.ts` contém a transformação pura, limitada a sete lâminas, oito linhas de evidência visual e quatro KPIs principais. A troca de narrativa não chama `POST /api/dashboards/generate`; o download não chama `/api/dashboards/export-runtime`. `src/lib/presentation-html.ts` gera HTML autocontido com navegação por botões/teclado, impressão e CSP `default-src 'none'`/`connect-src 'none'`. O estúdio aparece somente no fluxo de pergunta em texto, não na prévia Power BI.

Onze regressões cobrem os cinco modos, imutabilidade, KPIs, SQL, limites, outliers, realizado × meta, segurança do HTML e nome do download. Outliers usam **1,5 × IQR**, exigem quatro valores e excluem boxplot, waterfall e gauge. Menos de quatro valores ou IQR zero não produz achado artificial. O ponto extremo é apresentado para investigação, sem classificação automática de favorabilidade.

A defesa positiva não transforma um indicador em prova isolada de causalidade ou meta atingida. A defesa de risco apresenta cenário e plano sem afirmar impacto certo e solicita causa, exposição, probabilidade e impacto. Comparações de meta usam somente campos explícitos e preservam a ressalva de semântica.

### 25.2 Chrome, modos e exportação

`npm run test:presentations:chrome` percorreu a demonstração no Google Chrome headless, com servidor local preexistente. Resultado: **passed**, evidência em `artifacts/presentation-validation-s0Pxoz/evidence.json`.

| Narrativa | Lâminas | Título observado |
|---|---:|---|
| Indicadores | 5 | Resultado consolidado do negócio |
| Técnica | 7 | Resultado consolidado do negócio |
| Mista | 6 | Resultado consolidado do negócio |
| Executiva | 5 | Resultado consolidado do negócio |
| Indicador | 5 | Receita líquida: evidência de avanço |

Foram registradas **zero novas gerações** depois da abertura do estúdio. A seleção de Receita líquida e a defesa de risco passaram sem alegação causal. O download `apresentacao-resultado-consolidado-do-negocio-executiva.html` contém cinco lâminas e o controle **Imprimir / salvar PDF**; nenhuma chamada ao runtime de dashboard foi feita.

O HTML baixado abriu offline, navegou da lâmina 1 para a 2 e fez **zero requisições externas**. Desktop apresentou cinco colunas de narrativa; mobile de 375 px apresentou uma coluna, alvos de pelo menos 44 px e ausência de overflow. As quatro capturas do diretório de evidência foram revisadas: prévia paginada e navegação no desktop, modos/outlier no mobile e capa/controles offline nos dois viewports. Uma captura anterior feita durante rolagem suave não mostrava a prévia; o harness foi corrigido para rolagem instantânea e repetido, sem alterar regras do produto para contornar o teste.

### 25.3 Regressão final e fronteira

A cadeia final aprovou **131/131 testes**, lint, TypeScript/build e `npm audit` com **0 vulnerabilidades conhecidas**. O build mantém somente o aviso conhecido de chunk ECharts acima de 500 kB. `history:validate` e `git diff --check` também passaram antes do registro UX-003; a validação documental final é repetida após a atualização do histórico.

**Aprovado localmente:** cinco narrativas, dois tons de defesa, detecção/exemplo de outlier, comparação explícita com meta, navegação, download, impressão, isolamento de rede e responsividade.

**Limites:** a massa é sintética e não comprova números reais, causalidade, reconciliação independente ou comportamento com segunda identidade/permissões diferentes. A entrega é **HTML imprimível em PDF pelo navegador, não PPTX**. Este incremento não foi publicado; o deployment `01f1fca3fd961d048448c173fab4636f` continua sendo a referência publicada anterior. Não houve commit ou push.

## 26. Publicação e aceite conectado das apresentações

**Data:** 20 de dezembro de 2026

**Escopo:** deploy autorizado no app `text-to-dashboard` existente, preservação da configuração e aceite das cinco narrativas sobre uma nova resposta Genie. Nenhum recurso ou permissão foi criado; não houve commit ou push.

### 26.1 Deployment e configuração preservada

Antes do deploy, o deployment `01f1fca3fd961d048448c173fab4636f` foi salvo como referência de rollback em `artifacts/acceptance/deploy-presentations-2026-12-20/before-apps-get.json`. O app estava `RUNNING`/`ACTIVE`, com o mesmo Genie Space e escopo `genie`.

O deployment enviou nove arquivos, não removeu arquivos e atualizou somente o app existente. O tráfego foi comutado para **`deployment-anterior`**, em modo `SNAPSHOT`, com `app_status=RUNNING`, `compute_status=ACTIVE` e deployment `SUCCEEDED`. As cinco variáveis, o recurso `genie-space` e o escopo de usuário foram preservados. Evidências: `deploy-output.log` e `after-apps-get.json` no mesmo diretório.

A sessão publicada respondeu HTTP 200 autenticada, em modo Databricks/Apps, com as quatro perguntas Bakehouse e a marca pública preservadas.

### 26.2 Consulta real, cinco narrativas e defesa de indicador

Às **20:55**, a pergunta sobre os cinco produtos com maior receita executou `POST /api/dashboards/generate` com requestId `79230.33`, HTTP 200 e cinco linhas. O KPI foi **55.713**, com Golden Gate Ginger 11.595, Outback Oatmeal 11.199, Austin Almond Biscotti 11.148, Tokyo Tidbits 10.986 e Pearly Pies 10.785. A conferência foi interna entre resposta, tabela, KPI e apresentação, sem reconciliação independente.

| Narrativa | Lâminas | Resultado |
|---|---:|---|
| Indicadores | 5 | Selecionada, título Análise personalizada |
| Técnica | 7 | Selecionada, pergunta/método/SQL/limites |
| Mista | 6 | Selecionada, negócio com rastreabilidade |
| Executiva | 5 | Selecionada e exportada |
| Indicador | 5 | Avanço para Soma de total revenue |

A captura de rede manteve **uma única geração** depois de percorrer todos os modos, o indicador e os dois tons. O estúdio detectou **um outlier** por 1,5 × IQR: `total_revenue` em Golden Gate Ginger, 11.595, acima da cerca, sem alegação causal.

A defesa de risco para `total_revenue · Consulta 1` apresentou “Como sinalizar o risco sem transformar cenário em certeza”, exigiu causa, exposição, probabilidade e impacto e informou que não havia dupla explícita Realizado × Meta. Não declarou meta batida/perdida nem consequência certa.

O estúdio apresentou cinco colunas no desktop e uma coluna em 375 px, alvo mínimo de 44 px e ausência de overflow. A superfície publicada não estava pintada para captura de pixels; esse aceite usou DOM, snapshot, rede e métricas de viewport, sem fingir captura. O artefato consolidado é `apps-presentation-acceptance.json`.

### 26.3 Download e HTML real offline

O download `apresentacao-analise-personalizada-executiva.html`, com 18.885 bytes, contém cinco lâminas e **Imprimir / salvar PDF**. Não houve chamada a `/api/dashboards/export-runtime`.

O arquivo foi aberto no Google Chrome headless com HTTP/HTTPS bloqueados. Apresentou cinco lâminas, valores reais do recorte, uma lâmina visível, navegação da primeira para a segunda, zero requisições externas e zero exceções. Desktop mediu 1.440/1.440 px e mobile 375/375 px, sem overflow. As duas capturas `apresentacao-publicada-offline-desktop.png` e `apresentacao-publicada-offline-mobile-375.png` foram revisadas. Evidência: `offline-validation.json` e `validate-offline.mjs`.

### 26.4 Conclusão e fronteira

**Aprovado e publicado:** cinco narrativas, dois tons, outlier real no recorte, defesa condicional, ausência de nova geração, download sem runtime, HTML real offline e responsividade. UX-003 passa a `published`.

**Limites:** uma identidade e o recorte Bakehouse; não houve segunda identidade, permissões diferentes ou reconciliação independente. A entrega permanece **HTML imprimível em PDF, não PPTX**. O deployment publicado é `deployment-anterior`.

## 27. Aceite local — fallback Genie, fontes, SQL e evidência de eval

**Data:** 21 de dezembro de 2026

**Escopo:** incremento somente local no fluxo de pergunta em texto, registrado como GENIE-003. Foram corrigidos o tratamento de respostas sem consulta e acrescentados rastreabilidade sob demanda e download de evidência estruturada. Não houve conexão com Databricks, deploy, alteração de recursos/permissões, commit ou push.

### 27.1 Comportamento e contratos

- `genieResponseKind` classifica o resultado como `query`, `text-only` ou `empty`. Esclarecimentos e respostas exclusivamente textuais não exibem mais tabela fictícia nem mensagem que prometa estrutura tabular; consulta sem linhas e resposta vazia têm estados distintos.
- O `DashboardSpec` pode preservar `trace` com IDs de conversa/mensagem, tipo de resposta, contagens de anexos/consultas e indicação de conteúdo somente com links externos. Cada consulta pode conter descrição, SQL e referências de origem.
- O painel **Fontes e rastreabilidade** fica recolhido por padrão no React e no HTML offline. IDs, descrições, referências e SQL são exibidos somente sob demanda; o botão **Baixar eval JSON** usa o mesmo snapshot.
- `extractSqlSources` é um auxiliar determinístico de leitura para referências em `FROM`/`JOIN`: remove comentários e literais, ignora CTEs e funções e não afirma linhagem oficial. SQL dinâmico, sintaxe não coberta e dependências semânticas do Genie Space ainda exigem conferência no ambiente.
- O eval contém pergunta, narrativa, colunas, contagens de linhas/KPIs, SQL, fontes extraídas e IDs técnicos. **Não contém as linhas nem os valores dos KPIs.** Apesar disso, SQL, nomes de objetos, narrativa e IDs podem ser internos; o arquivo não deve ser publicado sem revisão.

### 27.2 Regressões e aceite Chrome simulado

A bateria focada aprovou **17/17 testes** em Genie, rastreabilidade, HTML offline e variantes. Uma execução intermediária da suíte completa registrou 164 aprovações e uma falha intermitente no teste de porta: outro processo ocupou a porta adjacente e o seletor corretamente avançou, enquanto a asserção exigia exatamente `+1`. TEST-001 corrigiu o harness para separar o contrato real “próxima porta livre” do caso determinístico `+1`, sem alterar o produto.

A regressão final aprovou **166/166 testes**, validação dos 27 registros de histórico, lint, TypeScript/build e `npm audit` com **0 vulnerabilidades conhecidas**. Permaneceu somente o aviso conhecido de chunk ECharts acima de 500 kB.

`npm run test:genie-trace:chrome` usou duas respostas Genie simuladas e interceptou duas gerações, sem conexão real. A primeira execução passou funcionalmente, mas falhou ao remover o perfil temporário do Chrome com `ENOTEMPTY`; a finalização foi corrigida para aguardar o encerramento do processo e a execução foi repetida, sem contornar os critérios funcionais.

A execução final aprovou:

- esclarecimento sem tabela fictícia e painel recolhido inicialmente;
- fonte `samples.public.sales` e SQL visíveis sob demanda;
- valor-armadilha `ROW_VALUE_MUST_NOT_EXPORT` presente no relatório e ausente do eval;
- HTML offline com fontes sob demanda e zero requisições externas;
- viewport de 375 px sem overflow horizontal e três capturas revisadas;
- nenhuma exceção registrada.

Evidências: `artifacts/genie-trace-validation-jVSgot/evidence.json`, os dois arquivos `*.eval.json`, o HTML analítico e as três capturas no mesmo diretório. Esses artefatos são locais e não versionados.

### 27.3 Bateria sanitizada para aceite real no Apps

Executar esta matriz somente depois de publicar explicitamente o incremento no ambiente de trabalho. Usar um Genie Space e objetos já autorizados, massa não confidencial ou nomes genéricos nos registros e uma identidade de teste por vez. Não alterar permissões nem criar recursos durante o aceite sem aprovação específica. Guardar evidências reais fora do Git público; no repositório, registrar apenas resultado, data, versão e caminho sanitizado.

| Caso | Procedimento | Critério e evidência mínima |
|---|---|---|
| GA-01 · Esclarecimento | Fazer pergunta intencionalmente ambígua que exija detalhamento. | Tipo `text-only`; nenhum SQL/tabela fictícia; narrativa e painel coerentes; eval sem linhas/KPIs inventados. |
| GA-02 · Consulta simples | Pedir uma agregação conhecida, com período, medida e dimensão explícitos. | Tipo `query`; colunas e contagens coerentes; SQL e origem visíveis; reconciliação independente aprovada. |
| GA-03 · Outlier controlado | Usar massa com ao menos quatro valores e um extremo previamente conhecido; abrir a apresentação de indicador. | Mesmo outlier calculado independentemente por 1,5 × IQR; nenhum outlier quando houver menos de quatro valores ou IQR zero; nenhuma causalidade automática. |
| GA-04 · Fonte conhecida | Consultar objeto cuja origem esperada já esteja documentada no Genie Space. | Referências `FROM`/`JOIN` compatíveis com a origem esperada; divergência investigada no espaço semântico, não corrigida apenas na interface. |
| GA-05 · Resultado vazio | Aplicar filtro válido que comprovadamente não retorna linhas. | Estado vazio explícito; nenhum zero ou KPI fabricado; SQL preservado para diagnóstico; eval registra zero linhas sem inventar dados. |
| GA-06 · Continuação | Fazer pergunta inicial e refinamento na mesma conversa. | `conversationId` preservado, novo `messageId`, contexto da continuação correto e cada SQL/fonte associado à respectiva resposta. |
| GA-07 · Nova análise após reabrir | Recarregar o app e iniciar conscientemente uma nova análise. | Nova conversa, sem reutilizar ID indevidamente; erro 403, se ocorrer, classificado separadamente de origem/sessão/permissão, sem bypass. |
| GA-08 · Permissão negada | Com identidade de teste já autorizada para o app, mas sem acesso ao objeto/Genie Space, repetir GA-02. | Acesso negado explícito e diagnosticável; nenhum dado exibido, troca de identidade ou contorno; evidência sanitizada contém classe do erro, não segredos nem dados. |

Para cada caso, registrar pergunta sanitizada, versão/deployment interno, horário, resultado esperado/obtido, tipo de resposta, IDs técnicos no cofre interno de evidências e conclusão `passed`/`failed`/`blocked`. Falhas reais devem reabrir ou complementar o ID correspondente, sem apagar tentativas anteriores.

### 27.4 Reconciliação independente de SQL e números

Para GA-02 e para uma amostra de GA-06, uma pessoa autorizada deve executar consulta equivalente em editor SQL governado, sem depender do resultado renderizado pelo app. A conferência deve usar os mesmos objetos, filtros, período, granularidade e regra de agregação e comparar colunas, contagem de linhas e valores dos KPIs, com tolerância explícita apenas para arredondamento documentado.

O eval ajuda a transportar contrato e rastreabilidade, mas não comprova correção numérica. Diferenças devem ser classificadas como semântica do Genie Space, SQL, filtro/período, agregação, renderização ou origem; nenhuma divergência deve ser mascarada copiando o valor esperado para o resultado.

### 27.5 Conclusão e fronteira

**Aprovado localmente:** classificação de resposta, estados vazios, rastreabilidade recolhida, SQL/fontes sob demanda, eval sem valores de linhas/KPIs, exportação offline, responsividade e regressões automatizadas.

**Pendente:** toda a bateria GA-01 a GA-08 no deployment que contiver este incremento, reconciliação independente e revisão de segurança das evidências reais. O aceite simulado não comprova comportamento do Genie, permissões, segunda identidade, 403 intermitente ou qualidade semântica dos números. GENIE-003 permanece `validated-local`; não houve deploy, commit ou push.

## 28. Publicação, aceite real GA-01 a GA-08 e reconciliação

**Data:** 21 de dezembro de 2026

**Escopo:** deploy autorizado no app `text-to-dashboard` existente, aceite real com uma identidade e massa pública Bakehouse, reconciliação SQL independente e correção das divergências de apresentação encontradas. Nenhum recurso ou permissão foi criado, alterado ou removido; não houve commit ou push.

### 28.1 Referência de rollback, falha de startup e deployment da matriz

Antes do deploy, o deployment `deployment-anterior` foi preservado como referência de rollback. A primeira tentativa concluiu o build, mas falhou no startup com `SESSION_MEMORY_NOT_ALLOWED_IN_PRODUCTION`; o deployment anterior permaneceu ativo. A política fail closed foi mantida e o bundle do piloto passou a declarar `ALLOW_SINGLE_INSTANCE_MEMORY_SESSION=true` e `BFF_REPLICAS=1`, registrados como DEPLOY-006.

O retry comutou o tráfego para **`deployment-da-matriz`**, em modo `SNAPSHOT`, com `app_status=RUNNING`, `compute_status=ACTIVE` e deployment `SUCCEEDED`. Foi confirmada uma réplica, sete variáveis, o recurso Genie e o escopo de usuário `genie`. Esse aceite de MemoryStore é volátil e restrito ao piloto de uma réplica; não implementa persistência nem governança multiusuário. Evidências: `rollback-reference.json`, `deploy-output.log`, `apps-logs-after-failure.log`, `deploy-output-retry.log` e `after-apps-get.json` em `artifacts/acceptance/deploy-genie-trace-2026-12-21/`.

### 28.2 Resultado da matriz real

| Caso | Resultado | Evidência principal |
|---|---|---|
| GA-01 · Esclarecimento | **passed** — `text-only`, zero SQL/linhas/KPIs, sem tabela fictícia; requestId interno preservado no artefato local. | `ga01-generate.json` |
| GA-02 · Consulta simples | **passed** — cinco produtos, KPI **55.713** e SQL preservado; requestId interno preservado no artefato local. | `ga02-generate.json` e eval baixado |
| GA-03 · Outlier | **passed** — um outlier por 1,5 × IQR, Golden Gate Ginger 11.595, sem nova geração nem causalidade. | cálculo independente no aceite consolidado |
| GA-04 · Fonte conhecida | **passed** — `samples.bakehouse.sales_transactions` compatível com a origem esperada. | `ga02-generate.json` |
| GA-05 · Resultado vazio | **passed** na terceira formulação — zero linhas/KPIs e SQL de filtro exato; requestId interno preservado no artefato local. | `ga05-generate.json` e eval baixado |
| GA-06 · Continuação | **passed** — requestId interno preservado no artefato local, mesmo `conversationId` de GA-02 e novo `messageId`. | `ga06-generate.json` |
| GA-07 · Nova análise | **passed** — nova conversa observada, sem reutilizar a anterior. | aceite consolidado |
| GA-08 · Permissão negada | **blocked** — só havia uma identidade; nenhuma identidade controlada sem permissão foi disponibilizada. | limite registrado, sem teste simulado |

GA-05 não foi aprovado nas duas primeiras formulações: os requestIds internos, preservados nos artefatos locais, retornaram uma linha com zero por construções SQL com `COALESCE`, literal ou `UNION ALL`. Essas respostas foram preservadas e demonstram por que a aprovação exige inspecionar o SQL, não apenas a narrativa. A terceira consulta usou `SELECT DISTINCT product ... WHERE product = 'PRODUTO_INEXISTENTE_GA05'` e retornou efetivamente zero linhas.

Evidência consolidada: `artifacts/acceptance/deploy-genie-trace-2026-12-21/apps-genie-trace-acceptance.json`. Os arquivos reais permanecem locais e fora do Git.

### 28.3 Reconciliação independente de GA-02

O SQL retornado foi executado independentemente no warehouse existente autorizado, sem criar recursos. O statement terminou `SUCCEEDED`, com cinco linhas, mesma ordem e valores do app e soma **55.713**. Os IDs internos de warehouse e statement permanecem somente nos artefatos locais:

| Produto | Receita |
|---|---:|
| Golden Gate Ginger | 11.595 |
| Outback Oatmeal | 11.199 |
| Austin Almond Biscotti | 11.148 |
| Tokyo Tidbits | 10.986 |
| Pearly Pies | 10.785 |

Para GA-03, o cálculo independente obteve Q1 10.986, Q3 11.199, IQR 213 e cercas 10.666,5/11.518,5; somente 11.595 excedeu a cerca superior. Evidências: `ga02-reconciliation-request.json` e `ga02-reconciliation-response.json`.

### 28.4 Divergências encontradas e mitigação local

Em GA-02, `sql[0].description` fala de clientes acima de $150, embora pergunta, SQL e dados tratem dos cinco produtos. A causa upstream não foi estabelecida e não se afirma alucinação. **GENIE-004** preserva o valor bruto, mas o apresenta como **Descrição original do Genie — não validada**, com aviso de que pode divergir e serve somente para diagnóstico. O aviso foi implementado no React e no HTML offline.

GA-05 também revelou que a interface do deployment da matriz exibia “A consulta retornou dados...” mesmo com zero linhas. Como reincidência de classificação/UX de **GENIE-003**, o estado passou a ser **Consulta concluída sem linhas**, explicando que ausência de linhas não equivale a zero e que nenhum KPI foi criado. O eval mantém zero linhas/KPIs e o SQL para diagnóstico.

A bateria focada aprovou **17/17 testes**. O harness Chrome final interceptou três respostas simuladas — texto, consulta vazia e consulta com dados — e aprovou estados vazios, eval, aviso de descrição não validada no React/offline, SQL/fontes sob demanda, zero rede externa, mobile sem overflow e ausência de exceções. Quatro capturas foram revisadas em `artifacts/genie-trace-validation-7766Wd/`.

### 28.5 Fronteira desta etapa

**Aprovado no deployment da matriz:** sete casos funcionais, origem esperada, continuação/nova análise e reconciliação numérica independente de GA-02. **Aprovado localmente:** aviso de descrição não validada e apresentação específica de consulta sem linhas.

A regressão pré-deploy aprovou **167/167 testes**, 29 registros de histórico, lint, TypeScript/build e `npm audit` com **0 vulnerabilidades conhecidas**. Permaneceu somente o aviso conhecido de chunk ECharts acima de 500 kB.

### 28.6 Deployment final e smoke das correções

O deployment `deployment-da-matriz` foi preservado como rollback e seu snapshot foi confirmado antes da publicação. O incremento final comutou o tráfego para **`deployment-final`**, em modo `SNAPSHOT`, `RUNNING`/`ACTIVE`/`SUCCEEDED`, com uma réplica, sete variáveis, recurso Genie e escopo `genie` preservados. As perguntas e a marca pública foram lidas na sessão anterior e reaplicadas sem expor segredos. Evidências: `before-final-apps-get.json`, `final-rollback-source-status.json`, `current-public-config.json`, `deploy-final-output.log` e `after-final-apps-get.json`.

| Smoke | Resultado |
|---|---|
| GA-02 · requestId interno no artefato local | **passed** — cinco linhas, KPI **55.713**, painel aberto e descrição original divergente preservada sob o aviso de metadado não validado. |
| GA-05 · requestId interno no artefato local | **passed** — zero linhas/KPIs, título **Consulta concluída sem linhas**, ausência da mensagem genérica, SQL com `WHERE product = 'PRODUTO_INEXISTENTE_GA05'` e eval com o mesmo `emptyState`. |

Antes do GA-05 aprovado, a tentativa intermediária identificada somente no artefato local retornou seis produtos porque o SQL continha somente `WHERE product IS NOT NULL`; a narrativa também divergiu das linhas. A tentativa foi rejeitada como teste de vazio e preservada em `final-ga05-unfiltered-generate.json`. Somente a formulação com predicado explícito foi aceita. Isso não é contado como aprovação semântica do Genie e reforça a necessidade de revisar SQL, narrativa e dados.

**Conclusão:** GENIE-003, GENIE-004 e DEPLOY-006 passam a `published`. A matriz completa foi executada no deployment anterior e o smoke dirigido das duas mudanças de apresentação no deployment final. GA-08 permanece `blocked`; GOV-001, persistência, múltiplas réplicas, qualidade semântica universal do Genie e produção ampla continuam fora do aceite. Não houve commit ou push.

## 29. Matriz planejada — aceite real das correções P1 da auditoria

**Data do planejamento:** 22 de dezembro de 2026

**Escopo:** roteiro de homologação das correções locais AUD-02, AUD-03, AUD-04, AUD-06, AUD-07, AUD-08 e AUD-09. AUD-01 já havia sido corrigido e aceito no startup; AUD-05 e AUD-10 a AUD-12 não pertencem a esta matriz. **Nenhum caso abaixo foi executado nesta etapa.** Não houve deploy, push, criação/alteração de recursos ou consulta a dados empresariais.

A regressão local de referência aprovou **182/182 testes**, 34 registros de histórico, lint, build e `npm audit` com zero vulnerabilidades conhecidas. Os contratos dos experimentos validaram 150 instâncias e 144 registros de campanha, sem chamadas de modelo. Esses resultados são pré-requisitos locais, não aprovação no Databricks.

### 29.1 Regras e pré-requisitos

1. Publicar somente mediante autorização explícita, preservando uma referência de rollback e confirmando deployment `RUNNING`/`ACTIVE`/`SUCCEEDED` antes dos testes.
2. Usar workspace, warehouse, Genie Space, catálogo/schema e identidades já autorizados. Criar tabelas, alterar permissões, reiniciar o app ou provisionar store exige autorização específica e separada.
3. Usar massa pública ou sintética com valores esperados conhecidos. Nomes internos, SQL, IDs, logs, telas e arquivos reais ficam no cofre interno de evidências; no Git entram somente resultados sanitizados.
4. Executar primeiro os casos sem escrita. O caso Spark com Delta permanece `blocked` até existir destino descartável autorizado; não usar tabelas de produção.
5. Para cada execução, registrar versão/commit candidato, deployment, data/hora, identidade pseudonimizada, ambiente, procedimento, resultado `passed`/`failed`/`blocked`, evidência sanitizada e responsável pelo aceite.
6. Um teste unitário ou simulado não pode transformar um caso real em `passed`. Se a condição necessária não puder ser produzida com segurança, registrar `blocked` e a limitação.
7. Falhas devem reabrir ou complementar o ID correspondente em `melhoria-continua/registros.json`, preservando tentativas anteriores e sem incluir segredos ou dados empresariais.

**Artefatos sugeridos:** `artifacts/acceptance/p1-auditoria-AAAA-MM-DD/`, mantidos localmente e fora do Git público. Guardar `summary.json`, respostas sanitizadas, HTML gerado, script Spark, logs mínimos, capturas e reconciliações. Antes de arquivar, remover cookies, tokens, headers, endpoints internos e valores não autorizados.

### 29.2 Porta de entrada e CI

| Caso | Cobertura | Procedimento | Critério de aprovação | Estado inicial |
|---|---|---|---|---|
| P1-REL-01 | AUD-01 / release | Confirmar o candidato e executar smoke de abertura, sessão e health autenticado no deployment autorizado. | Startup sem `SESSION_MEMORY_NOT_ALLOWED_IN_PRODUCTION`; uma réplica e configuração preservadas; nenhum segredo na resposta; rollback identificado. | pending |
| P1-CI-02 | AUD-02 / experimentos | Após push autorizado, abrir a execução de `experimentos-graph-engine.yml` e inspecionar o comando Python e os jobs. | Job materializado; executável e script separados; validação concluída sem `No such file or directory`; nenhuma chamada de modelo inesperada. | pending |
| P1-CI-03 | AUD-02 / aplicativo | Após push autorizado de mudança em `app/**`, abrir a execução de `app.yml`. | `npm ci`, testes, lint, build e audit executados e aprovados no Node 22; histórico validado; nenhum recurso de nuvem criado. | pending |

### 29.3 Power BI: Spark e minimização do blueprint

| Caso | Cobertura | Procedimento | Critério de aprovação | Estado inicial |
|---|---|---|---|---|
| P1-PBI-04 | AUD-03 / geração | Importar PBIP/PBIT sintético contendo tabela com espaços, acento, parênteses e apóstrofo; coluna `id` preexistente; comentário com quebra de linha controlada. Baixar o script sem executá-lo. | Script Python compila; contagem de linhas é inteiro; não há `ROWS_PER_TABLE` como coluna SQL; comentários permanecem em uma linha; identificadores Delta sanitizados/backticks; auxiliar não colide com `id`. | pending |
| P1-PBI-05 | AUD-03 / Spark | Em warehouse e destino descartável previamente autorizados, executar o script de P1-PBI-04 com escrita Delta explícita. | Execução termina sem `UNRESOLVED_COLUMN`/`ParseException`; linhas e integridade referencial conferem com a massa; tabela esperada é escrita; `_dtd_source_row_id` não permanece no resultado; nenhum objeto fora do destino autorizado é alterado. | blocked até autorização de escrita |
| P1-PBI-06 | AUD-03 / independência | Reconciliar contagem, chaves, amostra de valores e relacionamentos do Delta com a especificação sintética, sem copiar o resultado do aplicativo como esperado. | Diferenças iguais a zero ou explicadas por regra previamente documentada; nenhum valor inventado; evidência contém apenas massa sintética. | blocked até P1-PBI-05 |
| P1-PBI-07 | AUD-04 / blueprint | Gerar blueprint do arquivo sintético com marcadores fictícios em Power Query M, DAX, RLS e identificador interno. Inspecionar o HTML e o payload `powerbi-spec`. | Nenhum marcador, expressão M/DAX/RLS ou `model` aparece no HTML; páginas, métricas, avisos e destinos continuam navegáveis; cor primária inválida não entra no CSS; zero requisições externas. | pending |

**Fronteira:** P1-PBI-05 não autoriza migração de modelo empresarial nem valida DAX completo. O limite atual de upload continua sendo 100 MB; um arquivo de 400 MB deve ser rejeitado de forma explícita ou processado somente após uma mudança separada de arquitetura/limites, sem contornar o BFF.

### 29.4 API, observabilidade e OAuth

| Caso | Cobertura | Procedimento | Critério de aprovação | Estado inicial |
|---|---|---|---|---|
| P1-OPS-08 | AUD-06 / limites | Em homologação, enviar JSON autenticado acima de 16 KB a uma rota JSON e arquivo Power BI acima de 100 MB à importação, com massa não confidencial. | JSON retorna 413 `REQUEST_BODY_TOO_LARGE`; Power BI retorna 413 `POWERBI_FILE_TOO_LARGE`; nenhum upload parcial é processado; demais rotas continuam responsivas. | pending |
| P1-OPS-09 | AUD-06 / log sanitizado | Somente em ambiente de homologação, induzir uma exceção controlada por fixture/endpoint de teste, sem inserir segredos reais. Consultar o log operacional autorizado. | Resposta externa não contém stack nem detalhe interno; log 500 contém somente método, rota e nome do erro; não contém corpo, headers, cookies, query sensível ou marcador secreto fictício. | pending |
| P1-AUTH-10 | AUD-07 / login | Executar login OAuth real e callback, depois uma pergunta simples e uma continuação. | Redirect e callback concluídos; estado/sessão preservados; pergunta e follow-up pertencem à mesma identidade/conversa; tokens nunca aparecem na sessão pública, HTML ou logs. | pending |
| P1-AUTH-11 | AUD-07 / refresh concorrente | Em janela natural de expiração ou IdP de teste controlado, disparar requisições paralelas da mesma sessão e observar telemetria sanitizada do provedor/BFF. | Uma única concessão de refresh por sessão/usuário; todas as requisições usam o novo estado; nenhuma rotação duplicada ou resposta 500; se a concorrência não puder ser comprovada, marcar `blocked`. | pending |
| P1-AUTH-12 | AUD-07 / expiração | Com sessão real expirada e refresh inválido em ambiente controlado, repetir uma geração. | HTTP 401 `SESSION_EXPIRED`; interface oferece novo login; nenhum 500 genérico, loop de redirect ou reutilização de token antigo. | pending |
| P1-AUTH-13 | AUD-07 / segunda identidade | Criar conversa com identidade A; autenticar identidade B autorizada no mesmo navegador/sessão e tentar reutilizar o `conversationId` de A. | HTTP 403 `CONVERSATION_FORBIDDEN`; IDs anteriores são limpos; nenhum dado, SQL ou narrativa de A é exibido para B; B consegue iniciar conversa própria. | blocked até segunda identidade |
| P1-AUTH-14 | AUD-07 / negação upstream | Com identidade de teste autorizada no app, mas sem acesso ao Genie Space/objeto, repetir uma consulta simples. | Negação explícita e diagnosticável; nenhum dado retornado; nenhum fallback para outra identidade, PAT ou service principal; evidência sanitizada. | blocked até identidade sem permissão |

**GOV-001 permanece aberto:** estes casos não implementam store persistente/distribuído nem validam réplicas. Reinício do app, invalidação de cookies por segredo efêmero, revogação, TTL e duas réplicas pertencem à matriz GOV-001 e exigem desenho/configuração próprios. Não reiniciar o serviço apenas para este aceite sem autorização específica.

### 29.5 Genie e integridade visual

| Caso | Cobertura | Procedimento | Critério de aprovação | Estado inicial |
|---|---|---|---|---|
| P1-GEN-15 | AUD-08 / categoria composta | Consultar massa com duas dimensões e um único período no modelo Comercial; inspecionar tabela, gráfico e eval. | Cada categoria composta aparece uma única vez por linha; colunas não duplicam; KPIs e valores reconciliam com SQL independente; nenhuma nova consulta ao trocar apenas a apresentação. | pending |
| P1-GEN-16 | AUD-08 / intenção de rosca | Pedir em português “composição”, “participação” ou “mix” sobre consulta cuja descrição retornada esteja em inglês, quando essa condição ocorrer naturalmente. | Recomendação considera a pergunta e admite rosca compatível; campos, linhas e KPIs permanecem inalterados; se metadados em inglês não ocorrerem, manter a parte real `blocked` e conservar o teste unitário como evidência separada. | pending |
| P1-GEN-17 | AUD-08 / ranking | Consultar ranking com mais de 200 linhas desordenadas na origem controlada e limite configurado suficiente; comparar com SQL independente ordenado. | Todos os registros recebidos são ordenados antes do top N; o maior valor não é cortado; truncamento e recorte continuam explícitos; ordem e valores conferem com a reconciliação. | pending |
| P1-GEN-18 | AUD-08 / timeout | Em cold start ou atraso controlado do warehouse/Genie, observar uma requisição que exceda o timeout configurado, sem alterar limites para forçar aprovação. | HTTP 504 `GENIE_TIMEOUT`, mensagem recuperável e ausência de 500 genérico; nenhum dashboard parcial apresentado como válido; se o atraso não puder ser produzido com segurança, `blocked`. | pending |
| P1-VIS-19 | AUD-09 / duplicatas | Renderizar linha, barra e barra horizontal com categorias repetidas e valores distintos previamente conhecidos; comparar React e HTML offline. | Nenhum ponto é descartado; rótulos e valores permanecem alinhados; comportamento sem duplicatas não muda; tabela e reconciliação independente conferem. | pending |
| P1-VIS-20 | AUD-09 / heatmap | Usar duas dimensões e uma medida, alterar a ordem das colunas/campos e comparar o heatmap no React e no HTML. | Eixos seguem `xField`, `yFields` e dimensão restante; células não mudam por reordenação posicional; valores correspondem à tabela; ausência de overflow em desktop/mobile. | pending |

### 29.6 Registro de execução e decisão

Usar uma linha por tentativa, inclusive falhas e bloqueios:

| Caso | Candidato/deployment | Identidade fictícia | Data/hora | Resultado | Evidência sanitizada | Observação/desvio |
|---|---|---|---|---|---|---|
| P1-REL-01 … P1-VIS-20 | preencher | preencher | preencher | pending | preencher | Não executado |

**Critério para concluir esta onda:** P1-REL-01, P1-CI-02/03, P1-PBI-04/07, P1-OPS-08/09, P1-AUTH-10/12/13/14, P1-GEN-15/17 e P1-VIS-19/20 aprovados no ambiente aplicável; P1-PBI-05/06 aprovados antes de afirmar compatibilidade Spark/Delta; P1-AUTH-11, P1-GEN-16/18 aprovados ou mantidos explicitamente `blocked`, sem alegação de cobertura. Toda divergência numérica ou exposição de dado/segredo é bloqueante.

**Critério que esta onda não altera:** GOV-001, persistência de sessões, múltiplas réplicas, aquisição/reconciliação Power BI completa e AUD-05/AUD-10/AUD-11/AUD-12 continuam pendentes. A aprovação desta matriz permitirá marcar como `published` somente os IDs efetivamente publicados e verificados; não declarará maturidade empresarial ampla.

**Atualização de 24/12/2026:** AUD-05, AUD-10, AUD-11 e AUD-12 foram corrigidas no código e validadas localmente com dados sintéticos. Continuam sem homologação no Databricks Apps, em um tenant do Teams e em uma máquina Windows; não alteram o resultado da matriz acima.
