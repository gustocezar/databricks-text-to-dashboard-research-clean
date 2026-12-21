# Plano integrado — migração Power BI e primeira versão madura

**Estado:** planejamento aprovado para detalhamento; nenhuma migração, chamada de modelo, campanha, limpeza ou ação na nuvem foi executada nesta etapa.

**Histórico de execução local em 2026-12-20:** B3/UX-001 foi concluído e validado localmente com 111 testes e Chrome sintético/real. Os ADRs e as matrizes de B1/B2 foram preparados, mas aquisição real, OAuth, store externo e aceite multiusuário continuam bloqueados. Esse registro é preservado como evidência anterior à publicação.

**Estado vigente:** o produto tem 131 testes aprovados, lint, build e audit sem vulnerabilidades conhecidas na branch `feat/presentation-studio` (`1e25378`). O deployment `01f1fcd050ae1e6ebf4df5a6866fbb33` está publicado, com UX-001, UX-002 e UX-003; o aceite conectado mais recente usou uma identidade. O harness tem 68 testes aprovados na branch `feat/framework-harness` (`3b23c15`). F0 está concluído e o pacote A1 tem 20 direções selecionadas pelo caminho recomendado autorizado, incluindo a página Implantação como proposta de piloto; as 20 decisões de negócio, as evidências e os aceites continuam pendentes. A2 possui ADR de transição híbrida proposta, 47 linhagens candidatas com zero verificações e desenho de segurança com seis casos; núcleo compartilhado aprovado permanece vazio. Migração, aquisição online, OAuth/consentimento adicional, store externo, identidades reais, chamadas de modelo, smokes, cleanup e campanha continuam não executados.

## 1. Objetivo e fronteira

Fechar uma primeira versão madura com três resultados independentes e verificáveis:

1. **Migração consolidada:** preservar a fidelidade dos quatro relatórios, reutilizar somente a semântica comprovadamente compatível e homologar uma fatia vertical antes de expandir.
2. **Produto:** resolver as lacunas abertas de aquisição/reconciliação de valores, governança multiusuário, persistência, narrativa HTML e robustez, com regressão e aceites reais.
3. **Harness e framework:** concluir smoke, limpeza, campanha comparativa e decisão explícita sobre Graphify, Whyloom ou nenhum; só então aplicar a decisão ao fluxo real.

A aprovação dos arquivos de memória em G03 **não** aprova o produto, não escolhe um framework e não autoriza modelo, campanha ou deploy. O piloto de migração homologado também **não** equivale, sozinho, à versão madura com os quatro relatórios.

### Não objetivos desta etapa

- Não unir tabelas ou medidas apenas porque têm o mesmo nome.
- Não escolher antecipadamente Power BI, AI/BI, React ou arquitetura híbrida como vencedor universal.
- Não executar DAX, Power Query, SQL arbitrário, deploy, campanha ou remoção de ambientes.
- Não prometer paridade visual, cobertura completa de DAX ou governança a partir da extração estrutural.
- Não desligar os relatórios originais. Coexistência, corte e eventual desativação exigem decisão e autorização próprias.

## 2. Evidência atual

### 2.1 Baselines preservadas

| Relatório | Baseline | Páginas | Visuais | Tabelas | Colunas | Medidas | Relacionamentos | Visuais sem mapeamento inicial |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `RELATORIO-A.pbit` | `a3fdd0c0353ff3a0` | 3 | 160 | 21 | 157 | 20 | 15 | 59 |
| `RELATORIO-B.pbit` | `044b8e7372ba8995` | 6 | 448 | 19 | 117 | 140 | 9 | 200 |
| `RELATORIO-C.pbit` | `b55d46aa7cee0d7d` | 4 | 287 | 18 | 146 | 67 | 13 | 104 |
| `RELATORIO-D.pbit` | `2039607ee829cc4b` | 8 | 190 | 27 | 154 | 27 | 31 | 97 |
| **Total** | — | **21** | **1.085** | **85** | **574** | **254** | **68** | **460** |

Os PBITs e seus hashes estão registrados em `powerbi-models/analysis/manifest.json`. As quatro baselines e os fingerprints devem acompanhar plano, código, evidências e homologação; qualquer mudança estrutural cria uma nova comparação, sem reescrever a evidência anterior.

### 2.2 O que a reconciliação estrutural encontrou

Há **17 nomes de tabelas compartilhados**. Entre essas ocorrências:

- **10** têm o mesmo conjunto de nomes de colunas;
- **16** têm os mesmos descritores de fonte recuperados — conector e, quando disponível, `catalog.schema.table`;
- **8** têm o mesmo conjunto de relacionamentos incidentes recuperado;
- **15** têm o mesmo conjunto de medidas e hashes, mas essa contagem inclui tabelas sem medidas e não comprova equivalência de negócio;
- existem **15 nomes de medidas presentes em mais de um relatório**: **13** têm expressões idênticas após normalização de espaços e **2** têm variantes divergentes.

As duas divergências que exigem decisão humana são:

1. `Conversão de Valor de Prêmio de Propostas Assinadas em Não Pagas`, entre Cotação e Implantação;
2. `Data de Atualização`, entre Cotação e Relatório D.

Hash igual de expressão normalizada não comprova igualdade de granularidade, contexto de filtro, formato, significado ou resultado. Hash diferente também não prova que uma versão esteja errada. Nenhuma das variantes será escolhida silenciosamente.

### 2.3 Candidatos e restrições de consolidação

| Objeto | Evidência observada | Decisão preliminar |
|---|---|---|
| `Catálogo` | Nove colunas, fonte e relacionamentos iguais nos quatro relatórios; sem medidas | Melhor candidato estrutural inicial a componente compartilhado, ainda sujeito a revisão de propósito e valores |
| `Calendário` | Onze colunas e fonte iguais nos quatro; relacionamentos divergem; Implantação contém quatro medidas | Candidato a dimensão comum; separar as medidas específicas e reconciliar relacionamentos |
| `fato_propostas_vida` | 36 colunas e mesma fonte em Clientes e Implantação; relacionamentos divergem | Candidato a fato compartilhado somente após confirmar granularidade, chaves, filtros e cardinalidade |
| `Produto`, `Corretores`, `Periodicidade`, `Forma de Pagamento`, `Parceria` | Mesma fonte em várias ocorrências, mas diferenças de colunas e/ou relacionamentos | Avaliar núcleo comum mais extensões por relatório; não sobrescrever o modelo mais completo nem criar union automática |
| `Indicadores` | Contém conjuntos muito diferentes de medidas | Não tratar como dimensão canônica; reconciliar medida por medida |
| `DateTableTemplate_*` e `LocalDateTable_*` | Estruturas técnicas ocultas repetidas | Não promover a dimensões de negócio; verificar se podem ser substituídas pelo calendário governado sem mudar resultados |
| `Parâmetro` e `Parâmetro Propostas` | Algumas estruturas coincidem; outras têm colunas diferentes | Preservar o comportamento de parâmetro por relatório até validar dependências e interações |

Seis nomes aparecem nos quatro relatórios: `Calendário`, `Catálogo`, `Corretores`, `Indicadores`, `Periodicidade` e `Produto`. Isso indica oportunidade de reúso, não um modelo corporativo já reconciliado.

### 2.4 Fontes, modos e apresentação

- Todas as **85 partições recuperadas** estão em modo `import`; nenhum `DirectQuery` foi recuperado. Isso descreve os arquivos, não determina o modo ideal do destino.
- Foram recuperadas **47 fontes Databricks**, **4 fontes classificadas como Arquivo** e **34 fontes não identificadas**. “Não identificada” é limite de extração, não prova de inexistência.
- A linhagem contém caminhos candidatos do Unity Catalog, inclusive objetos em domínios de produção e qualidade. Existência, atualidade, owners e permissões continuam **não verificados**.
- Dos 1.085 visuais, **625** têm mapeamento inicial e **460** não têm. Entre os não mapeados há 248 `unknown`, 134 `shape`, 32 `image`, 35 controles de navegação/ação, 6 `advancedSlicerVisual`, 4 `funnel` e 1 `shapeMap`.
- Muitos itens sem mapeamento são decorativos ou de navegação; os 460 não devem ser interpretados como 460 indicadores ausentes. Os 248 `unknown`, os visuais personalizados e as interações precisam de inspeção específica.
- Foram identificados pacotes de visuais personalizados nos quatro arquivos: 2 em Clientes e 1 em cada um dos demais. Isso não significa cinco tipos únicos nem que todos os `unknown` sejam visuais personalizados.

### 2.5 Limites que continuam abertos

A análise é estrutural e `containsData=false`: não leu os valores exibidos pelo Power BI. DAX e Power Query foram preservados, não executados. Formatação, filtros e RLS permanecem parciais; zero papéis ou filtros recuperados **não comprova ausência** dessas configurações. Não houve validação autenticada do Unity Catalog nem homologação numérica, visual, de interações ou de desempenho.

O detalhe sanitizado da comparação está em `powerbi-models/analysis/comparacao-modelos.json`; os specs completos permanecem locais e contêm definições que não devem ser promovidas a prompts ou sandboxes sem autorização.

## 3. Regras de decisão

1. **Baseline antes de transformação:** todo artefato de destino referencia `baselineId` e `sourceFingerprint`.
2. **Semântica antes de componente compartilhado:** estrutura, fonte, granularidade, chaves, relacionamentos e comportamento precisam ser compatíveis.
3. **Conflito explícito:** medida divergente fica separada, recebe nome/versão governada ou é substituída apenas por decisão registrada do responsável de negócio.
4. **Ausência é `null`:** nunca zero, valor copiado ou número inferido para preencher lacuna.
5. **Sem falsa reconciliação:** é proibido copiar `sourceValue` para `targetValue` para obter aprovação.
6. **Mesmo contexto:** original e destino usam mesma baseline, filtro, período, moeda, identidade e tolerâncias registradas.
7. **Segurança por identidade:** preservar OAuth/OBO; não usar PAT ou service principal compartilhado como atalho.
8. **Piloto antes de escala:** nenhuma expansão sem aceite da fatia vertical e sem critérios de regressão.
9. **Destino por evidência:** a escolha considera semântica, visuais, interações, segurança, operação, desempenho e custo informado pelo responsável, sem presumir vencedor.
10. **Autorização por escopo:** leitura autenticada, criação/atualização de nuvem, smoke, cleanup, campanha e deploy são ações distintas.

## 4. Frente A — migração consolidada dos quatro relatórios

### A0. Congelar inventário e escopo — concluído estruturalmente

**Entregáveis:** quatro PBITs locais, manifest com hashes, quatro specs e comparação estrutural.

**Saída já observada:** 21 páginas, 1.085 visuais, 254 medidas e quatro baselines legíveis, sem dados embutidos na análise.

**Pendência de escopo:** o responsável pelo produto precisa confirmar se a V1 inclui todas as 21 páginas ou registrar formalmente qualquer exclusão. Nenhuma página será removida por inferência de duplicidade; por exemplo, nomes repetidos e a página “Duplicata...” exigem revisão, não exclusão automática.

### A1. Reconciliar semântica e dependências

**Trabalho:**

- Criar uma matriz por tabela, coluna, medida e relacionamento com relatório, baseline, tipo, granularidade, chave, expressão/hash, formato, dependências, fonte, partição e visibilidade.
- Classificar cada objeto como `canônico-candidato`, `extensão-de-relatório`, `conflito`, `técnico/oculto` ou `não-resolvido`.
- Revisar as 17 tabelas compartilhadas, os 15 nomes de medidas compartilhados e, prioritariamente, as duas medidas divergentes.
- Expandir a comparação de relacionamentos para cardinalidade, direção de filtro e papel ativo/inativo; a comparação atual é necessária, mas insuficiente para certificação.
- Mapear dependências DAX e de parâmetros, incluindo medidas que parecem iguais, mas mudam por contexto.
- Levantar filtros, RLS/OLS e interações não recuperados por inspeção autorizada no Power BI Desktop/serviço.
- Validar a finalidade de `Catálogo` e a possibilidade de reuso sem expor metadados indevidamente.

**Entregáveis:** `matriz-semantica`, catálogo de medidas versionado, mapa de dependências e decisões de negócio assinadas.

**Responsáveis:** engenharia de dados + responsável de domínio; produto resolve conflitos de escopo.

**Gate de saída:** todos os objetos compartilhados classificados; toda divergência com decisão ou bloqueio explícito; nenhuma medida conflitante unificada sem aceite; granularidade da fato candidata documentada.

### A2. Fechar arquitetura, linhagem e segurança de destino

**Trabalho:**

- Comparar por relatório as rotas Power BI + Databricks SQL, AI/BI + metric views, React + BFF e transição híbrida. HTML offline continua sendo distribuição/blueprint, não substituto governado do relatório conectado.
- Produzir ADR com critérios, capacidades suportadas, limitações, rollback e itens que permanecem manuais.
- Definir núcleo semântico compartilhado somente para objetos aprovados em A1; extensões ficam isoladas por domínio/relatório.
- Validar, mediante autorização e identidade apropriada, existência e privilégios dos caminhos candidatos no Unity Catalog, sem confundir linhagem extraída com linhagem oficial.
- Projetar equivalência de RLS/OLS, grupos e identidades; testar acesso permitido e negado.
- Definir modo de atualização, refresh, tolerância a atraso e observabilidade. O modo `import` atual não impõe a mesma escolha no destino.

**Entregáveis:** ADR por arquitetura, mapa de linhagem verificado no escopo autorizado, desenho de segurança e plano de rollback/coexistência.

**Responsáveis:** arquitetura de dados/app + segurança/administração + responsável de domínio.

**Gate de saída:** rota escolhida e justificada; dependências e permissões confirmadas ou bloqueadas; nenhuma criação/atualização de nuvem sem confirmação específica; segurança e rollback revisados.

### A3. Construir uma fatia vertical piloto

**Piloto proposto:** uma fatia de `[Vida] Clientes`, e não os quatro relatórios de uma vez. É o candidato inicial por reunir o menor número de páginas, visuais e medidas entre os quatro e compartilhar a fato de propostas com Implantação. A página e os indicadores exatos serão escolhidos com o responsável de domínio depois de A1; essa preferência não dispensa o gate.

**Recorte mínimo:**

- uma página prioritária e seus indicadores essenciais;
- fato, dimensões, relacionamentos e medidas necessários, com dependências fechadas;
- filtros, navegação e uma amostra representativa de visuais mapeados e não mapeados;
- identidade real, dados governados e evidências original/destino;
- comportamento explícito para qualquer item sem equivalência.

**Entregáveis:** candidato executável em ambiente de teste, matriz de equivalência visual/interativa e pacote de evidências vinculado à baseline `a3fdd0c0353ff3a0`.

**Responsáveis:** engenharia app/dados + QA + responsável de domínio.

**Gate de entrada:** A1 e A2 aprovados para o recorte; caminho de aquisição de valores de B1 disponível; autorização para qualquer recurso real utilizado.

**Gate de saída:** fluxo ponta a ponta reproduzível; nenhum valor sintético apresentado como real; todo não mapeado tem implementação, fallback aceito ou bloqueio.

### A4. Homologar o piloto antes de escalar

**Dimensões obrigatórias:**

1. **Estrutura:** páginas, visuais, medidas, joins e regras no escopo.
2. **Valores:** pares origem/destino no mesmo contexto, com tolerâncias e diagnóstico de divergência.
3. **Interações:** filtros, slicers, navegação, drill/tooltips/cross-filtering quando existirem.
4. **Apresentação:** comparação visual original/destino e equivalência ou exceção registrada para cada visual.
5. **Segurança:** usuário permitido, segunda identidade, acesso negado, isolamento e ausência de vazamento.
6. **Desempenho:** tempos origem/destino em contexto equivalente, sem transformar ausência em zero ou somar eventos paralelos como tempo de abertura.
7. **Operação:** refresh, logs sem segredos, falhas, retry permitido e rollback.

**Gate de saída:** todas as verificações aplicáveis aprovadas; divergências resolvidas ou exceções aceitas formalmente; nenhum bloqueador de segurança ou dados; aceite humano do responsável de domínio e de produto. O resultado válido é `approved-scope`, limitado às evidências do recorte.

### A5. Expandir em ondas controladas

**Sequência proposta, condicionada ao piloto:**

1. concluir as demais páginas de **Clientes**;
2. avançar para **Implantação**, reutilizando somente os objetos da fato e dimensões aprovados;
3. avançar para **Cotação**, com trabalho específico nas 140 medidas, seis páginas e 200 visuais ainda não mapeados;
4. avançar para **Relatório D**, tratando seu domínio de qualidade, 27 tabelas, 31 relacionamentos e fontes de qualidade como contexto próprio, não como simples extensão de Vida.

A ordem pode mudar por prioridade de negócio, mas não por conveniência de automação. Cada onda repete inventário de mudanças, reconciliação, testes, evidências e aceite contra sua própria baseline.

**Gate por onda:** escopo homologado, regressões das ondas anteriores aprovadas e decisões canônicas atualizadas sem reescrever histórico.

### A6. Fechar a migração V1

**Entregáveis:** quatro escopos homologados ou exclusões formais, catálogo semântico versionado, matriz de equivalência completa, evidências sanitizadas, documentação operacional e plano de coexistência/corte.

**Gate de saída:** aceite final de produto e domínio, qualidade de B4 aprovada, nenhum item crítico aberto e nenhuma promessa além da cobertura demonstrada. Deploy/corte continua condicionado a autorização própria.

## 5. Frente B — produto maduro

### B0. Restabelecer uma regressão completa da release

Antes de novas mudanças e em cada candidato de release:

```bash
cd app
npm ci
npm test
npm run lint
npm run build
npm audit
```

Incluir verificação de tipos já prevista pelo projeto, Chrome offline, `git diff --check`, revisão de segredos e conferência de artefatos. Os utilitários locais dos quatro PBITs passaram em ESLint, TypeScript de servidor e nos cinco testes próprios do importador; a suíte completa precisa constar na evidência da release, sem reutilizar resultados antigos como prova do novo estado.

**Responsável:** engenharia de app + QA.

### B1. `PBI-005` — aquisição e reconciliação real de valores

**Trabalho:**

- Consultar o histórico `PBI-005` antes de alterar código e manter o duplo diamante, evidências e regressões atualizados.
- Definir o caminho governado de aquisição original e destino, com OAuth/consentimento Microsoft quando a rota online for escolhida.
- Implementar primeiro as medidas e os contextos necessários ao piloto; ampliar por uma matriz explícita de suporte DAX/Power Query, sem prometer avaliação universal.
- Preservar proveniência, identidade, filtros, período, moeda, timestamp, tolerâncias e hashes das evidências.
- Automatizar reconciliação e diagnóstico para o subconjunto suportado; manter itens não suportados como `null`, `pending` ou `not-applicable` justificado.
- Impedir cópia de origem para destino, agregação de contextos diferentes e números sintéticos em homologação real.
- Adicionar testes de contrato, falhas de autenticação/permissão, timeout, vazio, divergência e cobertura parcial.

**Entregáveis:** adaptador governado, matriz de suporte, reconciliação reproduzível e evidências reais do recorte.

**Gate para fechar na V1:** aquisição e reconciliação demonstradas no escopo real dos quatro relatórios ou exclusões aprovadas; limitações restantes documentadas. Fechar o item para a V1 não significa declarar suporte a todo DAX/Power Query.

**Dependência:** bloqueia A3/A4 com dados reais e A6.

### B2. `GOV-001` — sessões, réplicas e multiusuário

**Trabalho:**

- Substituir o `MemoryStore` por store externo protegido, com TTL, rotação/revogação, isolamento e comportamento verificado após reinício e entre réplicas.
- Manter segredos somente no BFF e tokens no escopo previsto; no Databricks Apps, `x-forwarded-access-token` somente na requisição e em memória.
- Executar aceite com usuário 1, usuário 2 autorizado e uma identidade sem acesso a objeto controlado.
- Demonstrar isolamento de sessões/conversas/dados e permissões diferentes, sem contornar 401/403.
- Testar respostas reais aplicáveis a 401, 403, 429, timeout e resultado vazio, com mensagens seguras e possibilidade de nova tentativa quando couber.
- Implementar/validar auditoria persistente sem tokens ou linhas sensíveis desnecessárias.

**Entregáveis:** store e configuração documentados, matriz de identidades/permissões, evidências de réplicas/reinício e testes positivos/negativos.

**Gate para fechar:** todos os casos multiusuário e de falha do escopo aprovados no ambiente real; nenhum compartilhamento de identidade; nenhum vazamento em logs/interface.

**Dependência:** bloqueia o aceite multiusuário de A4/A6 e a claim de prontidão empresarial.

### B3. `UX-001` — narrativa HTML segura e offline

**Trabalho:**

- Implementar subconjunto restrito de Markdown com escape sanitização e política segura de links; não usar `innerHTML` direto nem permitir HTML arbitrário.
- Cobrir negrito, texto simples, entrada maliciosa, links inseguros e preservação da narrativa.
- Validar um HTML de resultado real em desktop e celular, sem rede, mantendo CSP, pesquisa, filtro, gráfico e dados.
- Atualizar `UX-001` com duplo diamante, evidências e regressão antes de alterar seu estado.

**Gate para fechar:** marcadores renderizados conforme o subconjunto escolhido, XSS/links inseguros rejeitados, nenhuma requisição externa observada e aceite visual desktop/mobile aprovado.

**Dependência:** independente da reconciliação semântica; obrigatória para B4 quando HTML fizer parte da entrega.

### B4. Robustez residual, documentação e release candidate

**Trabalho:**

- Revisar `AF-05` com casos de recomendação por intenção e escolha humana, sem afirmar qualidade semântica por quatro perguntas semelhantes.
- Revisar `AF-06` com o responsável pelos dados, cobrindo calendário fiscal e limites de ano.
- Manter regressões de `AF-01` a `AF-04`, já aceitos nos casos reais anteriores, sem reabri-los por hipótese.
- Documentar setup, limites, suporte visual/DAX, segurança, operação, solução de problemas, evidências e rollback.
- Executar regressão completa, aceite real da release e revisão de artefatos/segredos. Qualquer deploy exige autorização específica e verificação posterior da configuração preservada.

**Gate de saída:** testes/lint/build/audit aprovados, débitos bloqueantes fechados, aceites reais registrados e versão identificada de forma reproduzível.

## 6. Frente C — harness maduro e aplicação do framework

### C0. Base concluída — não repetir

G00–G03 estão concluídos localmente; os 12 gabaritos e os registros `PBI-003`, `PBI-005` e `SETUP-001` foram revisados/aprovados. Os nove arquivos Whyloom estão `stable`, com verificação humana, e `index`, `validate` e `doctor` passaram nos três ambientes. O último `pilot-check` registrou 68 testes aprovados.

O manifest de G03 continua com `ready_for_G04=false`, zero chamadas de modelo e zero smokes. O defeito de `accept` foi contornado apenas nos arquivos gerados e registrado como `EXP-005`; o pacote Whyloom não foi alterado.

### C1. Preparar e executar G04 — pré-flight autorizado

**Checklist de entrada:**

- confirmar que código, prompts e artefatos do escopo podem ser processados pelos provedores;
- fixar modelo por harness, sem `auto`, e manter condições comparáveis;
- aprovar orçamento, limites de tokens quando disponíveis e timeout por bloco, sem inventar valores neste plano;
- preparar HOME/profile descartável e confirmar as skills corretas;
- desabilitar MCPs embutidos/não aprovados e manter permissões mínimas;
- concluir login humano pelo navegador, sem credenciais no chat;
- obter autorização separada **`smoke-model-access`**.

**Saída:** pré-flight e evidências de autenticação, modelo, orçamento, ferramentas e isolamento aprovados.

**Parada:** auth/permissão inválida, escopo externo não aprovado ou configuração divergente. G04 permanece bloqueado até esse gate.

### C2. Executar G05 — nove smokes não mensuráveis

Executar as nove combinações de harness × condição com sessão nova, `prompt_ref`, timeout e telemetria permitida. Não editar código, instalar fora do sandbox, fazer deploy, commit ou push. Resposta incorreta não recebe retry de qualidade; infraestrutura temporária tem no máximo uma nova tentativa registrada; timeout é terminal.

**Saída:** nove registros sanitizados, com métricas disponíveis e `metric_gaps`; ausência é `null`, nunca zero. Esses casos não entram nas estatísticas da campanha.

### C3. Executar G06 — limpeza autorizada

Obter **`cleanup`** e remover somente integrações/ambientes identificados nos manifests. Encerrar processos, watchers e sessões; preservar somente evidências sanitizadas e hashes; confirmar que app, repositório principal e configurações pessoais não mudaram.

**Saída:** evidência de limpeza e bloqueadores restantes. Limpeza incompleta mantém o bloqueio.

### C4. Aprovar a prontidão do smoke

Consolidar `smoke_readiness_report` com nove resultados, gates de segurança, lacunas de métricas, retry/security ledgers e limpeza.

**Gate:** revisor humano aprova o relatório e nenhum bloqueador impeditivo permanece. Nem esse relatório nem o smoke escolhem framework ou autorizam campanha.

### C5. Executar a campanha — somente com `pilot-execution`

Depois de C4 e de autorização **`pilot-execution`** separada:

- realizar **144 execuções**: 108 obrigatórias + 36 repetições de estabilidade, 48 por harness;
- usar sessões novas, ordem registrada, blocos comparáveis e orçamento selado;
- preservar respostas/telemetria brutas fora do repositório, em local aprovado;
- gerar registros sanitizados, hashes, ledgers e lacunas de métricas;
- anonimizar respostas para revisão cega antes de revelar a condição;
- não repetir por qualidade e não substituir execuções obrigatórias por retries de infraestrutura.

**Saída:** dataset completo ou bloqueios explícitos, revisão cega e relatório sanitizado. Nenhum resultado de smoke entra nessas estatísticas.

### C6. Decidir e aplicar o framework

Aplicar `criterios-decisao.json`, comparar medianas por pares e declarar cobertura perdida. Um gate bloqueante falho impede adoção mesmo com pontuação alta.

**Decisões válidas:** Graphify, Whyloom ou nenhum/baseline. “Nenhum” é resultado legítimo se o ganho não compensar complexidade, custo ou risco.

**Se houver adoção:** criar ADR e rollout separados, integrar somente ao escopo aprovado, sem hooks globais ou promoção automática ao runtime, e aplicar primeiro a um item controlado do backlog de A1/B1 com rollback e evidência comparável.

**Se não houver adoção:** formalizar o baseline nativo + `melhoria-continua` como fluxo vigente e conservar o harness reproduzível para futura reavaliação.

**Gate de harness maduro:** execução e revisão concluídas, limpeza comprovada, decisão humana registrada, runbook reproduzível e aplicação controlada ou decisão fundamentada de não adotar.

## 7. Sequência integrada e dependências

```text
Agora, local e sem modelo:
A0 concluído → A1 reconciliação semântica
B0 regressão da release → desenho de B1/B2/B3
C0 concluído → preparação documental de C1

Dados e ambiente real, com autorizações próprias:
A1 → A2 → A3 → A4 → A5 → A6
          ↑       ↑
          B1      B2 + demais evidências de A4
B0 + B1 + B2 + B3 + B4 → release candidate do produto

Harness, sem pular gates:
C1/G04 → C2/G05 → C3/G06 → C4/relatório aprovado
      → C5/`pilot-execution` + 144 execuções → C6/decisão + aplicação

Fechamento conjunto:
A6 + B4 + C6 → primeira versão madura integrada
```

A migração não precisa esperar a campanha para produzir evidências locais, mas não pode usar Graphify/Whyloom como dependência antes da decisão. A aprovação de A3/A4 é somente do piloto; A6 exige a expansão ou exclusões formais. O fechamento integrado exige as três frentes.

## 8. Papéis e responsabilidades

| Função | Responsabilidade principal |
|---|---|
| Responsável pelo produto | Escopo da V1, página piloto, prioridades, exclusões e aceite final |
| Responsável de domínio/dados | Granularidade, medidas, conflitos, calendário fiscal, moeda, valores e owners |
| Engenharia de app | Adaptadores, reconciliação, sessões, Markdown, contratos, testes e documentação |
| Engenharia/arquitetura Databricks | Semântica de destino, Unity Catalog, metric views/SQL quando escolhidos, desempenho e linhagem |
| Segurança/administração | OAuth/OBO, consentimentos, identidades, grupos, RLS/OLS, acesso negado e auditoria |
| QA/revisor | Regressão, evidências original/destino, aceites e revisão independente |
| Operador do harness | Sandboxes, pré-flight, execuções, ledgers, armazenamento bruto aprovado e limpeza |
| Revisor cego | Pontuar respostas anonimizadas sem conhecer harness/condição |
| Usuário/administrador autorizador | Login, consentimentos e autorizações de escopo; nenhuma delegação implícita |

Uma mesma pessoa pode acumular funções, mas aceite de negócio, revisão cega e autorização precisam permanecer explícitos nos registros.

## 9. Definição objetiva de pronto

### Produto e migração — prontos somente quando

- [ ] As quatro baselines/fingerprints estão vinculados a todos os planos e evidências.
- [ ] As 17 tabelas e 15 medidas compartilhadas foram classificadas; as duas divergências têm decisão registrada.
- [ ] Nenhum objeto foi consolidado sem compatibilidade de estrutura, fonte, granularidade e relacionamentos.
- [ ] A fatia piloto foi homologada antes da expansão.
- [ ] Os quatro relatórios estão homologados no escopo aprovado ou têm exclusões formais.
- [ ] Valores origem/destino foram adquiridos de forma governada e comparados no mesmo contexto; ausências continuam `null`.
- [ ] Visuais não mapeados, interações e formatação têm equivalência, exceção aceita ou bloqueio explícito.
- [ ] `PBI-005`, `GOV-001` e `UX-001` estão fechados para o escopo da V1 com evidências reais e regressões.
- [ ] Segunda identidade, permissões diferentes, acesso negado, réplicas/reinício e falhas reais foram verificados.
- [ ] Testes, lint, build, audit, TypeScript, Chrome offline, desktop/mobile e revisão de segredos passaram na release final.
- [ ] Documentação, runbooks, limites, rollback e evidências sanitizadas estão atualizados.
- [ ] Qualquer deploy/corte foi separadamente autorizado e verificado; planejamento ou build local não conta como deploy.

### Harness e framework — prontos somente quando

- [ ] G04 passou após `smoke-model-access`, com modelos, orçamento, timeout, skills/MCPs e login verificados.
- [ ] Os nove smokes de G05 têm registros e lacunas explícitas, sem entrar na campanha.
- [ ] G06 comprovou limpeza após autorização `cleanup`.
- [ ] Um revisor humano aprovou `smoke_readiness_report`.
- [ ] As 144 execuções foram concluídas após `pilot-execution`, ou a campanha permanece formalmente bloqueada/incompleta.
- [ ] Revisão cega, métricas ausentes como `null`, dados brutos fora do repositório e ledgers foram verificados.
- [ ] Graphify, Whyloom ou nenhum foi escolhido com base nos critérios e aprovado explicitamente.
- [ ] A decisão tem ADR, runbook e aplicação controlada com rollback, ou justificativa documentada para manter o baseline.

## 10. Riscos e controles

| Risco | Controle obrigatório |
|---|---|
| Falso reúso por nomes iguais | Matriz semântica, granularidade, relacionamentos e aceite de domínio em A1 |
| Escolha silenciosa de medida divergente | Versionamento/separação e decisão humana antes de qualquer métrica canônica |
| Paridade aparente sem números | Aquisição governada, pares de evidências e proibição de copiar valores |
| `unknown`, custom visuals e interações ignorados | Matriz por visual/interação e comparação original/destino |
| RLS/filtros ausentes na extração | Inspeção autorizada e testes reais positivos/negativos |
| Linhagem candidata tratada como validada | Verificação autenticada de objetos e privilégios; estado `not-verified` até lá |
| Dados sensíveis em specs, prompts ou resultados | Minimização, armazenamento aprovado, hashes e saídas sanitizadas |
| Métrica indisponível virar zero | `null` + `metric_gaps` e cobertura declarada |
| Framework adotado antes da evidência | Gates C1–C6, revisão cega e ADR posterior |
| Deploy ou limpeza por efeito colateral | Autorizações separadas, manifests e verificação pós-ação |

## 11. Primeiro pacote executável recomendado

1. **A1-local:** gerar a matriz semântica detalhada e a fila de decisões, sem rede e sem alterar os PBITs.
2. **A1-negócio:** obter as decisões sobre as duas medidas divergentes, a granularidade de `fato_propostas_vida` e a página piloto.
3. **B0:** registrar uma regressão completa do aplicativo no início do ciclo de implementação.
4. **C1-local:** preencher o checklist de G04 com modelos, orçamento, timeout, skills e MCPs para revisão; isso ainda não executa G04.
5. **B1/B2-design:** preparar os desenhos de aquisição/reconciliação e store multiusuário antes dos respectivos desenvolvimentos.

Esse pacote destrava decisões e evidências sem antecipar migração, modelo, deploy ou adoção de framework.
