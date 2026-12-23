# Roteiro completo — primeira versão madura integrada

> **Atualização executiva de 23/12/2026:** consulte primeiro `docs/PLANO-EVOLUCAO-VERSAO-MADURA.md`, que consolida o estado atual e as pendências restantes. Este roteiro preserva o detalhamento e as evidências históricas; contagens de testes, deployments e estados anteriores não representam necessariamente o commit atual.

**Data de referência:** 2026-12-21
**Escopo:** migração dos quatro relatórios Power BI, produto Text to Dashboard, governança, operação, apresentações e harness/framework.
**Natureza:** roteiro de execução e aceite; não é evidência de conclusão nem autorização para ações externas.

> Este documento não autoriza criação ou alteração de recursos de nuvem, leitura online, OAuth/consentimento, provisionamento de store, uso de identidades reais, chamadas de modelo, smokes, campanha, limpeza, deploy, corte, commit ou push. Cada ação desse tipo exige a autorização específica indicada nas seções 12 e 13.

## 1. Objetivo e definição de versão madura

Fechar uma primeira versão madura com três resultados independentes e verificáveis:

1. **Migração — A6:** os quatro relatórios estão homologados no escopo aprovado ou possuem exclusões formais, com semântica, valores, visuais, interações, segurança, desempenho e operação cobertos por evidências.
2. **Produto — B4:** o aplicativo tem aquisição/reconciliação real no escopo, governança multiusuário, persistência, robustez, documentação, regressão e release candidate aprovados.
3. **Harness/framework — C6:** smoke, limpeza, campanha e revisão cega foram concluídos; Graphify, Whyloom ou nenhum foi escolhido explicitamente, com runbook e aplicação controlada ou justificativa para manter o baseline.

**Gate integrado:** `A6 + B4 + C6 = primeira versão madura integrada`, seguido de aceite final do proprietário. `done-structural`, testes locais ou um piloto isolado não satisfazem esse gate.

### 1.1 O que “madura” não significa

- Suporte universal a DAX, Power Query, visuais personalizados ou qualquer PBIX.
- Paridade visual presumida a partir da estrutura extraída.
- Todas as 21 páginas obrigatoriamente migradas, caso existam exclusões formais aprovadas.
- Adoção obrigatória de Graphify ou Whyloom.
- Deploy, desativação do Power BI ou corte de produção automaticamente autorizados.
- PPTX, Teams, AI/BI publicado, escrita PBIP/TMDL ou histórico persistente como requisitos implícitos.

## 2. Regras não negociáveis

1. Toda transformação e evidência referencia `baselineId` e `sourceFingerprint`.
2. Nome, estrutura ou hash iguais não comprovam equivalência de negócio.
3. Nenhuma tabela ou medida é unificada sem compatibilidade de fonte, granularidade, chaves, relacionamentos e contexto.
4. Ausência permanece `null`, `pending`, `not-supported` ou `not-applicable`; nunca vira zero.
5. `sourceValue` nunca é copiado para `targetValue` nem fornecido à execução do destino.
6. Original e destino usam a mesma baseline, filtros, período, timezone, moeda, granularidade, identidade e tolerâncias.
7. Dados sintéticos nunca são apresentados como dados reais ou homologação de produção.
8. OAuth/OBO e permissões por usuário são preservados; PAT ou service principal compartilhado não são atalhos.
9. `x-forwarded-access-token` no Databricks Apps permanece somente na requisição e em memória.
10. Nenhum token, cookie, segredo, SQL com dados, linhas empresariais ou narrativa sensível entra em logs, prompts ou evidências públicas.
11. O HTML exportado é um snapshot copiável, sem atualização, reautenticação ou revogação posterior.
12. A troca de layout, narrativa, indicador ou tom não repete a consulta Genie.
13. Outliers são pontos para investigação, não prova de causa, meta atingida, erro ou impacto.
14. Nenhuma expansão ocorre antes do aceite da fatia vertical piloto.
15. Nenhum framework entra no runtime antes da decisão C6.
16. Falha determinística ou resposta incorreta não recebe retry de qualidade; infraestrutura temporária tem no máximo uma tentativa registrada; timeout é terminal.
17. Autorização de um escopo não se propaga para outro.

## 3. Baseline atual — o que já existe

### 3.1 Produto publicado

- Aplicativo existente `text-to-dashboard`, deployment ativo `01f1fcd050ae1e6ebf4df5a6866fbb33`.
- Fluxo texto livre → recomendação → Genie/OBO → `DashboardSpec` → React → HTML offline.
- Seis versões visuais derivadas do mesmo resultado, sem nova consulta.
- Cinco narrativas: Números & indicadores, Storytelling técnico, Mista, Diretoria/executiva e Defesa de indicador.
- Dois tons de defesa: exaltar avanço e sinalizar risco.
- Outliers por 1,5 × IQR; metas somente com campos explícitos; linguagem sem causalidade inventada.
- Apresentação HTML navegável e imprimível em PDF pelo navegador; não é PPTX.
- Regressão mais recente observada: **131 testes**, lint, build e `npm audit` sem vulnerabilidades conhecidas.
- Aceite conectado mais recente com uma identidade: consulta real, cinco produtos, KPI 55.713, uma única geração para todas as narrativas e HTML offline sem rede.
- Atualização local de 2026-12-21, ainda não publicada: **160 testes**, lint, build, `npm audit` sem vulnerabilidades conhecidas, 23 registros de histórico e aceites Chrome aprovados para AF-05, variantes, apresentações e HTMLs offline. Evidência: `regressao-robustez-residual.json`.
- UX-001, UX-002, UX-003 e DEPLOY-005 estão `published`; GENIE-002 permanece `open` por AF-06 e pelos gates reais.

**Limite:** o aceite conectado continua restrito a um workspace, uma identidade e recortes controlados. Isso não comprova multiusuário, permissões diferentes ou produção distribuída.

### 3.2 Migração estrutural

| Relatório | Baseline | Páginas | Visuais | Tabelas | Colunas | Medidas | Relacionamentos | Sem mapeamento inicial |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `RELATORIO-A.pbit` | `a3fdd0c0353ff3a0` | 3 | 160 | 21 | 157 | 20 | 15 | 59 |
| `RELATORIO-B.pbit` | `044b8e7372ba8995` | 6 | 448 | 19 | 117 | 140 | 9 | 200 |
| `RELATORIO-C.pbit` | `b55d46aa7cee0d7d` | 4 | 287 | 18 | 146 | 67 | 13 | 104 |
| `RELATORIO-D.pbit` | `2039607ee829cc4b` | 8 | 190 | 27 | 154 | 27 | 31 | 97 |
| **Total** | — | **21** | **1.085** | **85** | **574** | **254** | **68** | **460** |

- A0 está concluído somente de forma estrutural: arquivos, hashes, specs e comparação preservados.
- Todos os 85 modos de partição recuperados são `import`; isso não determina o destino.
- Foram recuperadas 47 fontes Databricks, quatro de Arquivo e 34 não identificadas.
- Linhagem UC permanece candidata e `not-verified` até consulta autenticada.
- DAX e Power Query foram preservados, não executados.
- `containsData=false`: os valores exibidos pelo Power BI não foram adquiridos.
- Filtros, formatação e RLS/OLS extraídos são parciais; zero regras recuperadas não prova ausência.

### 3.3 Visuais pendentes de equivalência

| Categoria | Quantidade | Tratamento exigido |
|---|---:|---|
| Definição não resolvida (`unknown`) | 248 | Inspecionar origem antes de escolher destino. |
| Layout/decoração | 166 | Reproduzir ou registrar diferença aceita. |
| Navegação/ação | 35 | Implementar comportamento equivalente e testar. |
| Filtro/interação | 6 | Implementar filtro equivalente e validar contexto. |
| Visual analítico | 5 | Mapear nativo/customizado ou obter exceção aceita. |
| **Total** | **460** | Nenhum item pode desaparecer silenciosamente. |

Por tipo: 248 `unknown`, 134 `shape`, 32 `image`, 18 `pageNavigator`, 16 `bookmarkNavigator`, 6 `advancedSlicerVisual`, 4 `funnel`, 1 `actionButton` e 1 `shapeMap`.

### 3.4 Harness/framework

- G00–G03 concluídos localmente; 12 gabaritos aprovados.
- Nove sandboxes, três grafos Graphify e três índices Whyloom verificados.
- Harness isolado publicado na branch `feat/framework-harness` (`3b23c15`), com validação histórica de G03 e **68 testes**.
- Engenharia local atualizada em 21/12/2026: **116 testes**, seis JSON Schemas e 150 instâncias válidas; simulação determinística de 144 execuções, revisão cega e agregação, sem execução real.
- Whyloom escolhido como candidato preferencial; adaptador local read-only e checklist dos nove smokes preparados. Nenhuma consulta local real, modelo ou smoke foi executado; adoção continua pendente.
- Registros PBI-003, PBI-005 e SETUP-001 revisados e aprovados nos ambientes Whyloom.
- Zero chamadas de modelo, zero smokes e zero execuções de campanha.
- G04–G06 bloqueados; G04 exige `smoke-model-access`.
- Nenhum candidato é dependência do aplicativo publicado.

### 3.5 Atualização obrigatória da fonte de verdade — F0 concluído

A cópia sanitizada e versionada em `powerbi-models/analysis/` é a referência executiva deste roteiro. As evidências anteriores permanecem preservadas e não foram reescritas como se fossem resultados novos.

- [x] Atualizar `estado-execucao-local.json` de 111 para 131 testes e para o deployment atual.
- [x] Atualizar o backlog e as evidências de B3/UX-001 para o estado publicado atual, preservando o histórico anterior.
- [x] Registrar UX-002, UX-003 e o deployment atual no estado executivo.
- [x] Manter PBI-005 e GOV-001 como `open`.
- [x] Não apagar registros históricos nem transformar documentação em evidência de aceite.
- [x] Executar `npm run history:validate`, `git diff --check` e a busca de histórico aplicável.

## 4. Sequência integrada e dependências

```text
Agora, local e sem modelo:
F0 → A1 decisões/semântica
F0 → preparação de A2/B1/B2
C0 concluído → C1 preparação de G04

Depois das decisões e autorizações:
A1 → A2 → A3 → A4 → A5 → A6
          ↑       ↑
          B1      B2 + evidências reais de A4

Produto:
B0 + B1 + B2 + B3 + B4 → release candidate

Harness, sem pular gates:
C1/G04 → C2/G05 → C3/G06 → C4/relatório
       → C5/pilot-execution + 144 execuções → C6/decisão

Fechamento:
A6 + B4 + C6 + aceite final do proprietário
```

- A1, B2-design e C1-local podem avançar em paralelo.
- A migração não precisa esperar a campanha do harness.
- B1 bloqueia A3/A4 com dados reais.
- B2 bloqueia o aceite multiusuário de A4/A6 e a claim empresarial.
- B4 depende de B1, B2 e B3.
- C5 somente depois de C4 e autorização separada.

## 5. Frente A — migração consolidada

### A0. Congelar inventário e escopo — concluído estruturalmente

**Preservar:** quatro PBITs, manifest, hashes, specs, fingerprints e comparação.

**Pendência de escopo:** produto e domínio devem confirmar se a V1 contém todas as 21 páginas ou registrar exclusões. Páginas repetidas ou denominadas “Duplicata” não são removidas por inferência.

### A1. Reconciliar semântica e dependências — próximo bloqueador principal

#### Trabalho técnico

- [ ] Completar matriz por tabela, coluna, medida e relacionamento.
- [ ] Classificar cada objeto como `canônico-candidato`, `extensão-de-relatório`, `conflito`, `técnico/oculto` ou `não-resolvido`.
- [ ] Revisar os 15 nomes de medidas compartilhados, incluindo 13 expressões idênticas e duas divergentes.
- [ ] Expandir relacionamentos para cardinalidade, direção de filtro e estado ativo/inativo.
- [ ] Mapear dependências DAX, parâmetros, calculation groups e field parameters quando existentes.
- [ ] Levantar filtros, RLS/OLS e interações não recuperados por inspeção autorizada.
- [ ] Confirmar propósito e exposição permitida de `Catálogo`.
- [ ] Documentar granularidade, chaves, filtros e cardinalidade de `fato_propostas_vida`.

#### As 20 decisões humanas

| ID | Objeto | Decisão necessária |
|---|---|---|
| TABLE-001 | Calendário | Núcleo comum, extensões ou modelos separados; relacionamentos e medidas específicas. |
| TABLE-002 | Catálogo | Significado, finalidade, reuso e exposição permitida. |
| TABLE-003 | Corretores | Granularidade, colunas e relacionamentos comuns/extensões. |
| TABLE-004 | DateTableTemplate_f40777d5-17e0-44b3-94f9-00448fdd7ee7 | Tratamento como estrutura técnica oculta e possível substituição sem alterar resultados. |
| TABLE-005 | Filial | Compatibilidade de granularidade e relacionamentos entre Clientes e Implantação. |
| TABLE-006 | Forma de Pagamento | Núcleo comum e extensões por relatório. |
| TABLE-007 | Indicadores | Reconciliação medida por medida; não virar dimensão canônica. |
| TABLE-008 | LocalDateTable_215dcac6-9301-402f-9f55-378bfb7863f5 | Destino da estrutura técnica oculta. |
| TABLE-009 | LocalDateTable_25ed8b92-24c8-43c1-94f9-00448fdd7ee7 | Destino da estrutura técnica oculta. |
| TABLE-010 | LocalDateTable_72b6b4de-d8ac-4003-a96e-a820603a9ada | Destino da estrutura técnica oculta. |
| TABLE-011 | Parceria | Compatibilidade de estrutura e relacionamentos. |
| TABLE-012 | Parâmetro | Preservar comportamento e dependências por relatório antes de compartilhar. |
| TABLE-013 | Parâmetro Propostas | Compatibilidade de colunas, comportamento e dependências. |
| TABLE-014 | Periodicidade | Núcleo comum, extensões e relacionamentos. |
| TABLE-015 | Ponto de Venda | Granularidade e relacionamentos entre Clientes e Implantação. |
| TABLE-016 | Produto | Núcleo comum, extensões e relacionamentos nos quatro relatórios. |
| TABLE-017 | fato_propostas_vida | Granularidade, chaves, filtros e cardinalidade entre Clientes e Implantação. |
| MEASURE-018 | Conversão de Valor de Prêmio de Propostas Assinadas em Não Pagas | Manter variantes separadas, nomear/versionar ou substituir uma definição com aceite de negócio. |
| MEASURE-019 | Data de Atualização | Resolver diferença entre Cotação e Relatório D sem escolha silenciosa. |
| PILOT-001 | `RELATORIO-A.pbit` | Escolher página, indicadores, filtros, identidades, interações e exclusões do piloto. |

**Entregáveis:** matriz semântica, catálogo de medidas versionado, mapa de dependências, matriz visual e decisões assinadas.

**Gate de saída:** todos os objetos compartilhados classificados; divergências decididas ou bloqueadas; nenhuma medida unificada sem aceite; granularidade da fato documentada; página piloto aprovada.

### A2. Fechar arquitetura, linhagem e segurança de destino

- [ ] Comparar Power BI + Databricks SQL, AI/BI + metric views, React + BFF e transição híbrida por relatório.
- [ ] Manter HTML somente como distribuição/blueprint, não como substituto governado conectado.
- [ ] Produzir ADR com critérios, cobertura, limitações, rollback e trabalho manual.
- [ ] Definir núcleo semântico somente com objetos aprovados em A1.
- [ ] Verificar existência, owners e privilégios UC no escopo autenticado e autorizado.
- [ ] Projetar equivalência RLS/OLS, grupos e identidades.
- [ ] Definir refresh, atraso tolerado, modo de consulta e observabilidade.
- [ ] Definir coexistência, rollback e critérios de eventual corte.

**Gate:** rota justificada; dependências e permissões confirmadas ou bloqueadas; segurança e rollback revisados; nenhuma mudança de nuvem sem confirmação específica.

### A3. Construir uma fatia vertical piloto de Clientes

**Recorte:** uma página prioritária de `RELATORIO-A`, escolhida em A1.

- [ ] Fechar fato, dimensões, relacionamentos, medidas e dependências da página.
- [ ] Incluir filtros, navegação e amostra de visuais mapeados/não mapeados.
- [ ] Usar identidade real, dados governados e evidências origem/destino.
- [ ] Dar a cada não mapeado uma implementação, fallback aceito ou bloqueio explícito.
- [ ] Vincular tudo à baseline `a3fdd0c0353ff3a0`.
- [ ] Não utilizar números sintéticos na homologação real.

**Entrada:** A1, A2 e caminho B1 disponível; autorizações do ambiente.
**Saída:** fluxo ponta a ponta reproduzível e matriz visual/interativa completa do recorte.

### A4. Homologar o piloto antes de escalar

| Dimensão | Evidência obrigatória |
|---|---|
| Estrutura | Páginas, visuais, medidas, joins e regras do escopo. |
| Valores | Pares independentes origem/destino no mesmo contexto, com tolerâncias. |
| Interações | Filtros, slicers, navegação, drill, tooltips e cross-filtering quando existentes. |
| Apresentação | Comparação visual e equivalência/exceção para cada item. |
| Segurança | Usuários permitidos, segunda identidade, acesso negado, isolamento e logs seguros. |
| Desempenho | Tempos origem/destino equivalentes; ausência não vira zero. |
| Operação | Refresh, falhas, retry permitido, logs, rollback e recuperação. |

**Saída válida:** `approved-scope`, limitado ao recorte. Divergências precisam ser resolvidas ou aceitas formalmente; nenhum bloqueador de dados ou segurança pode permanecer.

### A5. Expandir em ondas controladas

1. Concluir as demais páginas de **Clientes**.
2. Avançar para **Implantação**, reutilizando somente objetos aprovados.
3. Avançar para **Cotação**, com foco nas 140 medidas e 200 visuais não mapeados.
4. Avançar para **Relatório D**, tratando domínio de qualidade, 27 tabelas, 31 relacionamentos e fontes próprias como contexto distinto.

Cada onda repete inventário de mudanças, reconciliação, testes, evidências e aceite contra sua baseline. A ordem pode mudar por prioridade de negócio, não por conveniência de automação.

### A6. Fechar a migração V1

- [ ] Quatro escopos homologados ou exclusões formais.
- [ ] Catálogo semântico versionado.
- [ ] Matriz de equivalência completa para o escopo.
- [ ] Evidências sanitizadas e rastreáveis.
- [ ] Runbooks de refresh, falhas, permissões, publicação e rollback.
- [ ] Plano de coexistência/corte aprovado separadamente.
- [ ] B4 aprovado e nenhum item crítico aberto.

## 6. Frente B — produto maduro

### B0. Regressão da release

Executar no início de cada ciclo e em cada candidato:

```bash
cd app
npm ci
npm test
npm run lint
npm run build
npm audit
```

Complementar conforme o escopo alterado:

```bash
npm run test:offline:chrome
npm run test:offline:real:chrome
npm run test:variants:chrome
npm run test:variants:real:chrome
npm run test:presentations:chrome
npm run history:validate
git diff --check
```

- [ ] Revisar TypeScript, desktop/mobile, console, rede e artefatos.
- [ ] Revisar segredos e ausência de credenciais em pacotes/evidências.
- [ ] Não reutilizar resultado antigo como prova de um novo estado.

### B1. PBI-005 — aquisição e reconciliação real de valores

#### Arquitetura mínima

1. **Scope policy:** somente baseline, fingerprint, indicadores e contextos aprovados.
2. **Source adapter:** adquire valor original e metadados sem alterar a origem.
3. **Target adapter:** executa independentemente e nunca recebe `sourceValue`.
4. **Context guard:** fixa página, visual, indicador, filtros, período, timezone, moeda, granularidade, identidade e regras.
5. **Evidence store:** retenção autorizada, hashes e brutos fora do Git.
6. **Reconciliation engine:** tolerâncias, diagnóstico e aprovação somente por escopo.
7. **Coverage ledger:** suportado, pendente, bloqueado ou não aplicável.

#### Cobertura que precisa ser decidida e testada

| Capacidade | Estado/rota exigida |
|---|---|
| `structure-pbit` | Disponível somente para estrutura; não adquire valores. |
| `manual-evidence` | Fallback controlado; não renomear como aquisição autônoma. |
| `online-definition` | Candidata; exige OAuth Microsoft, consentimento e tenant validado. |
| `online-dax` | Candidata depois de A1; somente medidas/contextos aprovados e read-only. |
| `power-query` | Fora da rota padrão; credenciais, gateway e refresh exigem ADR próprio. |
| `vertipaq` | Fora da rota padrão; Desktop/DataModel exigem ADR e autorização próprios. |
| `target-genie` | Fluxo existente; candidato depois de A2, sem SQL arbitrário. |
| `target-native` | AI/BI, metric views ou SQL governado pendente de A2. |
| `reconciliation` | Núcleo reutilizável; evidência atual não homologa valores reais. |
| `dax-simple` | Somente avaliador sintético; não é tradução/homologação real. |
| `dax-filter-context` | CALCULATE/filtros exigem suporte explícito e casos reais. |
| `dax-time` | Time intelligence depende do calendário fiscal e AF-06. |
| `dax-relationships` | USERELATIONSHIP/bidirecional exige reconciliação de relações. |
| `dax-semiadditive` | Estoques/saldos nunca agregados por heurística de nome. |
| `dax-advanced` | Calculation groups/field parameters exigem suporte específico. |
| `security-rls-ols` | Gate real obrigatório com identidades permitida/negada. |
| `evidence-context` | Contrato V2 estruturado e validação cruzada obrigatórios. |
| `evidence-retention` | Persistência, retenção e hashes antes das execuções reais. |

#### Contrato mínimo de evidência V2

- `evidenceId`, `baselineId`, `sourceFingerprint`, `indicatorId`, `attempt`;
- adaptadores e IDs de execução de origem/destino;
- contexto estruturado completo;
- identidade pseudonimizada e política RLS/OLS;
- timestamps, duração, tolerâncias e versões;
- valores observados independentemente;
- cobertura, diagnóstico, hash de proveniência e motivo de qualquer `null`.

#### Falhas e respostas

| Condição | Estado/resposta |
|---|---|
| OAuth/consentimento ausente | `blocked-authorization`; rota desabilitada/501, sem simulação. |
| 401/sessão expirada | `pending-auth`; login/renovação autorizada. |
| 403/permissão negada | `blocked-permission`; nenhuma identidade privilegiada de contorno. |
| 429/5xx/timeout | `pending-retryable`; backoff e limite, sem retry de qualidade. |
| Resultado vazio | `pending-evidence` ou valor observado; nunca confundir com zero/falha. |
| Recurso não suportado | `not-supported`, valor `null`. |
| Contexto/baseline divergente | `divergent-evidence`; rejeitar comparação. |
| Divergência numérica | `divergent`; diagnosticar, corrigir destino e gerar nova evidência. |

**Gate:** aquisição e reconciliação reais no escopo V1 ou exclusões aprovadas. Não é necessário suportar todo DAX/Power Query, mas toda limitação precisa estar explícita.

### B2. GOV-001 — sessões, réplicas, auditoria e multiusuário

#### Implementação

- [ ] Escolher e aprovar provedor/topologia, criptografia, retenção, custo e rollback.
- [ ] Store externo compatível com `express-session`; MemoryStore somente em desenvolvimento/teste.
- [ ] TTL de oito horas alinhado ao cookie, expiração no servidor e limpeza.
- [ ] `get`, `set`, `destroy`, `regenerate` e `touch` consistentes entre réplicas.
- [ ] Logout, revogação e rotação de segredos reproduzíveis.
- [ ] Rede privada/TLS, identidade mínima, segredos no BFF/secret manager e criptografia adequada.
- [ ] Tokens OAuth locais protegidos; token encaminhado pelo Apps nunca persistido.
- [ ] Nenhum fallback silencioso para memória; store indisponível falha de forma segura.
- [ ] Conversa vinculada à sessão e identidade; autorização reavaliada no servidor.
- [ ] Troca de conta regenera/limpa estado e não herda conversas ou permissões.
- [ ] Auditoria persistente separada de histórico de dashboards e com retenção própria.

#### Matriz real de 14 casos

| Caso | Aceite necessário |
|---|---|
| GOV-R01 | Usuário 1 acessa somente objetos autorizados com sessão própria. |
| GOV-R02 | Usuário 2 não herda sessão/conversas; acesso cruzado é negado. |
| GOV-R03 | Identidade sem acesso recebe 401/403 aplicável sem dados/bypass. |
| GOV-R04 | Permissões diferentes produzem recortes compatíveis com RLS/OLS. |
| GOV-R05 | Reinício preserva somente o estado previsto; token Apps ausente. |
| GOV-R06 | Duas réplicas compartilham sessão sem MemoryStore. |
| GOV-R07 | Logout/revogação vale em qualquer réplica. |
| GOV-R08 | Troca de conta não herda estado da conta anterior. |
| GOV-R09 | Store indisponível falha sem fallback para memória. |
| GOV-R10 | 401, 403 e 429 reais têm mensagens seguras e retry/backoff correto. |
| GOV-R11 | Timeout e resultado vazio permanecem distintos de zero/sucesso. |
| GOV-R12 | Auditoria persiste sem tokens, cookies ou linhas sensíveis. |
| GOV-R13 | Token encaminhado pelo Apps nunca aparece em store/logs/reinício. |
| GOV-R14 | Rotação de segredos e rollback são reproduzíveis. |

**Ambiente mínimo:** três identidades reais, duas réplicas, store externo autorizado, reinício controlado, observabilidade e auditoria.

**Gate:** todos os casos aplicáveis aprovados no ambiente real, exceções formais revisadas e nenhum vazamento. Testes locais não fecham B2.

### B3. UX-001 — narrativa HTML segura e offline

Concluído e publicado. Manter regressões para:

- Markdown restrito, escape, links seguros e ausência de `innerHTML` direto;
- XSS/HTML bruto tratado como texto;
- pesquisa, filtro, gráficos e narrativa preservados;
- zero rede e CSP;
- desktop/mobile de 1440/375 px.

Não reabrir por hipótese. Nova falha exige reincidência no mesmo ID com evidência.

### B4. Robustez residual, documentação e release candidate

#### Obrigatório para a V1

- [x] AF-05 local/Chrome: 12 intenções, seis IDs preservados, três opções, recomendação por regras locais e escolha humana divergente confirmada; não inferir qualidade semântica nem generalizar para dados reais.
- [ ] AF-06: validar calendário fiscal e limites de ano com responsável pelos dados. Os rótulos são preservados e uma nota local evita inferência; nenhuma regra fiscal foi implementada ou homologada.
- [ ] Manter AF-01 a AF-04 sem regressão.
- [ ] Validar erros reais 401/403/429, timeout, 5xx quando aplicável e resultado vazio.
- [ ] Validar refresh, recuperação, logs, auditoria e rollback.
- [x] Testar limites de 200/1.000 linhas com mocks de 201/1.001 linhas, preservar truncamento da origem e comunicar que KPIs/gráficos truncados não representam o total da fonte.
- [ ] Definir comportamento para resultados disponíveis somente por links assinados externos, atualmente não incorporados.
- [x] Revisar timeout Genie: padrão de 90 segundos, teto de 180 segundos, inteiros positivos e testes de valores inválidos; erros reais de timeout continuam pendentes.
- [x] Medir o aviso de chunk ECharts acima de 500 kB: principal 448,68 kB minificado/141,06 kB gzip e DashboardChart 708,24 kB/240,10 kB gzip; nenhuma otimização presumida.
- [ ] Manter documentação de setup Sem CLI, OAuth local e redirect ao trocar porta.
- [ ] Documentar partida/indisponibilidade do Apps: perfil → `apps get` → start autorizado → sessão → consulta simples.
- [ ] Atualizar playbook, limites visuais/DAX, segurança, operação, troubleshooting e evidências.
- [ ] Executar regressão final, aceite real e revisão de segredos.

#### Limites que devem permanecer explícitos

- HTML não atualiza nem revoga dados após download.
- Variantes não acrescentam campos, filtros ou dados novos.
- Apresentações não são PPTX; PDF é produzido pela impressão do navegador.
- Não há compartilhamento persistente ou histórico de dashboards em banco nesta baseline.
- Recomendações iniciais usam regras locais; interpretação e SQL reais vêm do Genie.
- A troca automática de porta não altera o redirect OAuth cadastrado.

## 7. Frente C — harness maduro e aplicação do framework

### C0. Base concluída — não repetir

- G00–G03 e 12 gabaritos aprovados.
- Nove sandboxes e artefatos verificados.
- Memória Whyloom revisada/aprovada.
- **Engenharia local madura concluída:** manifesto determinístico com 144 descritores, fixtures sanitizadas, pacote cego com mapa separado, agregação por pares, pesos, cobertura perdida, retries, timeout, gates e limpeza simulada.
- **Regressão atual:** 116 testes de harness; seis contratos JSON Schema 2020-12 e 150 instâncias válidas; CI sem modelos; histórico com 25 registros, incluindo EXP-006 e EXP-007.
- **Direção preferencial:** Whyloom; `whyloom_adapter.py` e `WHYLOOM-SMOKE-CHECKLIST.md` preparados com 16 testes sintéticos, zero consultas locais reais e zero chamadas de modelo.
- A simulação retorna `engineering_simulation_passed: true`, mas mantém `adoption_decision: pending-human-review-and-real-campaign`; fixtures não entram em estatísticas reais.
- Nenhum modelo, smoke ou campanha real executado. G04–G06/C6 continuam pendentes.

### C1. Preparar e executar G04 — pré-flight

- [x] Isolar o manifesto oficial do Git público, com nove testes sintéticos e opção `--no-write`; o template continua bloqueado.
- [ ] Preencher a cópia local somente no ambiente oficial, sem publicar modelos, autorizações ou evidências operacionais.

#### Decisões por harness

Preencher para Copilot CLI, Claude Code e VS Code Copilot:

- [ ] modelo fixo, sem `auto`;
- [ ] orçamento máximo por execução;
- [ ] limite de tokens quando suportado;
- [ ] timeout em segundos;
- [ ] HOME/profile descartável;
- [ ] login humano quando necessário;
- [ ] permissões mínimas;
- [ ] skills corretas e ausência de skills pessoais contaminantes;
- [ ] MCPs não aprovados desabilitados.

#### Revisão de segurança

- [ ] Confirmar que código, prompts e artefatos podem ser processados pelos provedores.
- [ ] Aprovar armazenamento bruto fora do repositório.
- [ ] Não usar `--allow-all`, `--yolo` ou `--dangerously-skip-permissions`.
- [ ] Não usar `--bare` para contornar autenticação.
- [ ] Manter `GRAPHIFY_BACKEND=none` e `GRAPHIFY_QUERY_LOG_DISABLE=1` nos casos Graphify.
- [ ] Proibir edição, instalação adicional, deploy, commit e push durante smokes.
- [ ] Obter autorização `smoke-model-access`.

**Saída:** nove preflights sanitizados, inventário de skills, matriz de permissões, manifest de modelos/orçamentos/timeouts e evidência de isolamento/login.

### C2. Executar G05 — nove smokes não mensuráveis

| Harness | Baseline | Graphify | Whyloom |
|---|---|---|---|
| Copilot CLI | T04 headless | T04 headless | T11 headless |
| Claude Code | T04 headless | T04 headless | T11 headless |
| VS Code Copilot | T04 assistido | T04 assistido | T11 assistido |

- [ ] Sessão/chat novo por caso.
- [ ] Somente `prompt_ref`, sem revelar gabaritos.
- [ ] Telemetria permitida e lacunas em `metric_gaps`.
- [ ] Métrica ausente como `null`, nunca zero.
- [ ] Nenhum retry por qualidade; timeout terminal.
- [ ] Nove registros sanitizados fora das estatísticas da campanha.

### C3. Executar G06 — limpeza autorizada

- [ ] Obter autorização `cleanup` separada.
- [ ] Encerrar processos, watchers e sessões.
- [ ] Remover somente integrações/ambientes dos manifests.
- [ ] Confirmar app, repositório principal e configurações pessoais inalterados.
- [ ] Preservar somente evidências sanitizadas e hashes.
- [ ] Registrar bloqueadores restantes.

### C4. Aprovar prontidão do smoke

Consolidar `smoke_readiness_report` com nove resultados, segurança, lacunas, retries, flags e limpeza. Revisor humano aprova antes de qualquer campanha. O relatório não escolhe framework nem autoriza C5.

### C5. Campanha — somente com `pilot-execution`

- **108 execuções obrigatórias:** 12 tarefas × 3 condições × 3 harnesses.
- **36 repetições de estabilidade:** T01, T03, T07 e T11 × 3 condições × 3 harnesses.
- **Total:** 144, sendo 48 por harness.
- **S1 headless:** Copilot CLI + Claude Code = 96.
- **S2 assistido:** VS Code Copilot = 48.

Regras:

- [ ] Blocos comparáveis por harness/modelo/versões e ordem registrada.
- [ ] Sessões novas, mesmo orçamento por par e sem reutilizar histórico.
- [ ] Não alterar código.
- [ ] Brutos fora do repositório; resultados sanitizados com hashes.
- [ ] Revisão cega antes de revelar a condição.
- [ ] Retries de infraestrutura não substituem tarefas obrigatórias.
- [ ] Resultados por harness permanecem visíveis; média não esconde regressão.

### C6. Decidir e aplicar o framework

#### Métricas e pesos

| Dimensão | Peso |
|---|---:|
| Correção e evidência | 35% |
| Tempo de investigação | 20% |
| Eficiência de tokens/arquivos | 15% |
| Impacto e rastreabilidade | 10% |
| Memória/governança de restrições | 10% |
| Segurança e operação offline | 10% |

Métrica primária: `time_to_first_correct_plan_ms`. Secundárias: tempo total, arquivos, tokens, custo, evidências corretas/incorretas, relações inferidas falsas, grafo desatualizado e restrições recuperadas.

#### Regras de escolha

- **Graphify:** meta de pelo menos 15% de redução na mediana até o primeiro plano correto, sem regressão de correção.
- **Whyloom:** pelo menos uma violação ou investigação repetida evitada, com curadoria proporcional.
- **Nenhum:** gates falhos, ganho insuficiente ou manutenção maior que o benefício.
- **Ambos:** não por padrão; exige nova fase e ADR de complementaridade.

Se houver adoção: ADR, rollout, escopo limitado, rollback e aplicação inicial a um item controlado de A1/B1. Se não houver: formalizar baseline nativo + `melhoria-continua` como fluxo vigente e preservar o harness para reavaliação.

## 8. Matriz integrada de aceite

| Área | Casos mínimos | Evidência |
|---|---|---|
| Semântica | Tabelas, medidas, granularidade, relações, calendário, parâmetros | Matriz e decisões de domínio. |
| Valores | Zero, vazio, `null`, não finito, tolerância, divergência, cobertura parcial | Pares independentes e coverage ledger. |
| Contexto | Filtros, período, timezone, moeda, granularidade, identidade | Context guard e rejeição de divergências. |
| Visuais | 460 pendências, nomes longos, responsividade, fallbacks | Matriz visual e capturas revisadas. |
| Interações | Slicers, navegação, bookmarks, drill, tooltip, cross-filter | Roteiro original/destino. |
| Genie/app | Perguntas reais, IDs fora de KPIs, ranking, medidas, períodos | SQL/números revisados e DashboardSpec. |
| Variantes | Seis versões com uma geração | Rede e campos canônicos preservados. |
| Apresentações | Cinco modos, dois tons, outliers, metas, defesa | Uma geração, HTML offline e zero runtime. |
| Offline | Pesquisa, filtros, narrativa, CSP, zero rede, desktop/mobile | HTML aberto e evidência de rede. |
| Autenticação | Login, expiração, troca de conta, logout/revogação | Sessões reais e logs redigidos. |
| Autorização | Permitido, negado, RLS/OLS, acesso cruzado | Três identidades e matriz de permissões. |
| Sessões | Reinício, duas réplicas, store indisponível | Store externo e testes reais. |
| Falhas | 401, 403, 429, timeout, 5xx aplicável, vazio | Respostas seguras e retry ledger. |
| Desempenho | Abertura e visuais origem/destino | Medições equivalentes e ausências `null`. |
| Operação | Refresh, auditoria, rotação, rollback, recuperação | Runbooks executados. |
| Harness | Nove smokes, limpeza, 144 execuções, revisão cega | Manifests, ledgers e relatório sanitizado. |

## 9. Roteiro de release, deploy e rollback

### Antes

- [ ] Identificar versão, baseline, deployment anterior e arquivos alterados.
- [ ] Regressão completa aprovada no estado atual.
- [ ] Revisão de segredos, configuração, variáveis e recursos.
- [ ] Confirmar workspace/perfil correto.
- [ ] Registrar plano de rollback e critérios de abortamento.
- [ ] Obter autorização específica de deploy.

### Durante

- [ ] Atualizar somente o app/recursos expressamente autorizados.
- [ ] Preservar Genie Space, escopo `genie`, variáveis, perguntas e marca pública.
- [ ] Não criar recursos ou permissões adicionais por efeito colateral.
- [ ] Não fazer commit/push sem pedido explícito.

### Depois

- [ ] Confirmar deployment ativo e estado `RUNNING`/`ACTIVE`/`SUCCEEDED` quando aplicável.
- [ ] Validar configuração preservada.
- [ ] Concluir login humano gerenciado.
- [ ] Executar pergunta simples real, revisar SQL/números e permissões.
- [ ] Repetir fluxos alterados, exportação e offline.
- [ ] Registrar deployment, evidências, limites e identidade utilizada.

### Rollback

- [ ] Interromper expansão se houver regressão crítica.
- [ ] Restaurar somente a versão/recursos previstos no plano autorizado.
- [ ] Não apagar evidências nem recursos fora do escopo.
- [ ] Validar configuração e fluxo após rollback.
- [ ] Registrar reincidência no ID existente da memória de erros.

## 10. Evidências e artefatos obrigatórios

### Migração

- `manifest.json` e quatro specs;
- `comparacao-modelos.json`;
- `matriz-semantica.json` e catálogo de medidas;
- `fila-decisoes-negocio.json/.md` com decisões;
- `matriz-equivalencia-visuais.json`;
- ADRs de arquitetura, linhagem, RLS/OLS e rollback;
- evidências origem/destino por onda.

### Produto

- resultados de testes/lint/build/audit;
- aceites Chrome e conectados;
- `matriz-suporte-aquisicao.json` atualizada;
- `matriz-aceite-multiusuario.json` com evidências reais;
- ADRs PBI-005 e GOV-001 atualizados quando aprovados;
- registros `melhoria-continua/registros.json` com duplo diamante;
- runbooks e release candidate.

### Harness

- manifests G03/G04;
- budget/model/timeout manifest;
- nove preflights e nove smokes;
- retry/security ledgers e `metric_gaps`;
- evidência de limpeza;
- `smoke_readiness_report`;
- campaign manifest e 144 registros;
- revisão cega e relatório final;
- ADR/runbook de adoção ou não adoção.

## 11. Papéis e responsabilidades

| Função | Responsabilidade |
|---|---|
| Produto | Escopo V1, página piloto, prioridades, exclusões e aceite final. |
| Domínio/dados | Granularidade, medidas, calendário, moeda, valores e owners. |
| Engenharia de app | Adaptadores, reconciliação, sessões, UI, contratos, testes e documentação. |
| Arquitetura Databricks | Destino, UC, metric views/SQL, desempenho e linhagem. |
| Segurança/admin | OAuth/OBO, consentimentos, identidades, grupos, RLS/OLS e auditoria. |
| QA | Regressão, evidências e aceites reproduzíveis. |
| Operações | Store, réplicas, refresh, segredos, backup, rollback e recuperação. |
| Operador do harness | Sandboxes, preflight, execuções, ledgers, brutos aprovados e limpeza. |
| Revisor cego | Pontuação anonimizada sem conhecer condição/harness. |
| Proprietário/autorizador | Decisões e autorizações explícitas por escopo. |

Uma pessoa pode acumular funções, mas aceite de negócio, revisão cega e autorização precisam permanecer explícitos.

## 12. Registro de autorizações

| Autorização | Libera somente | Não inclui |
|---|---|---|
| Decisões A1/produto/domínio | Escopo, semântica e piloto | Nuvem, online, modelos ou deploy. |
| `authenticated-cloud-validation` | Leitura autenticada autorizada de UC/linhagem/permissões | Criar/alterar recursos. |
| Consentimento OAuth Microsoft + leitura online | Adaptadores e escopo online aprovados | Refresh, escrita, PAT ou acesso irrestrito. |
| Store/ambiente multiusuário | Provedor, configuração e testes reais aprovados | Governança presumida ou outros recursos. |
| `smoke-model-access` | G04 e até nove smokes G05 | Cleanup, campanha, deploy, commit/push. |
| `cleanup` | Remover itens identificados nos manifests | Apagar evidências ou itens fora do manifest. |
| `pilot-execution` | Campanha selada de 144 execuções | Adoção automática ou deploy. |
| Decisão humana C6 | Adoção controlada ou baseline | Promoção automática ao runtime. |
| Deploy/corte | Somente versão/recursos do plano | Commit/push ou desativação não aprovada. |
| Aceite final do proprietário | Encerramento da versão | Novas capacidades não evidenciadas. |

## 13. Riscos e controles

| Risco | Controle |
|---|---|
| Falso reuso por nomes iguais | A1, granularidade, relações e aceite de domínio. |
| Medida divergente escolhida silenciosamente | Versionamento/separação e decisão registrada. |
| Paridade aparente sem números | Aquisição independente e proibição de copiar valores. |
| `null` ou ausência virar zero | Contrato V2 e coverage ledger. |
| Contextos diferentes comparados | Context guard e rejeição. |
| `unknown`, custom visuals ou interações ignorados | Matriz visual/interativa por item. |
| RLS/filtros ausentes na extração | Inspeção autorizada e testes reais. |
| Linhagem candidata tratada como oficial | UC `not-verified` até validação autenticada. |
| Dados sensíveis em specs/prompts/logs | Minimização, brutos aprovados, hashes e sanitização. |
| HTML compartilhado indevidamente | Orientação de autorização e reconhecimento de não revogação. |
| Store falhar e cair em memória | Fail closed e teste GOV-R09. |
| Framework adotado antes da evidência | Gates C1–C6 e revisão cega. |
| Métrica indisponível virar vantagem | `null`, `metric_gaps` e comparação somente de pares equivalentes. |
| Deploy/limpeza por efeito colateral | Autorizações separadas e manifests. |
| Escopo crescer indefinidamente | Exclusões formais e backlog pós-V1. |

## 14. Itens separados ou posteriores — não bloqueadores por padrão

Estes itens só entram na V1 mediante decisão explícita de escopo:

- PPTX nativo e exportação PDF direta sem impressão do navegador;
- Teams oficial/customizado, geração pelo bot, anexo HTML, Teams Tab e iframe;
- publicação AI/BI, embedding e escrita PBIP/TMDL;
- tradução universal DAX/Power Query, VertiPaq/Desktop e avaliador DAX universal;
- histórico persistente de dashboards e compartilhamento online;
- refresh/escrita Power Query fora da rota de leitura aprovada;
- desativação dos relatórios originais e corte de produção;
- adoção combinada de Graphify + Whyloom;
- otimização do chunk ECharts sem medição que justifique a mudança.

Se qualquer item for promovido à V1, criar entregáveis, dependências, testes e gate próprios antes de comprometer a release.

## 15. Primeiro pacote executável

### Etapa 1 — local, sem rede e sem modelo

1. **F0 concluído:** fonte de verdade sanitizada alinhada ao deployment atual e histórico preservado.
2. **Engenharia local do harness concluída:** campanha sintética de ponta a ponta, revisão cega, agregação, contratos, 116 testes e CI sem modelo; adaptador Whyloom local preparado sem consulta real; não confundir com C5/C6 reais.
3. **Pacote A1 com direções selecionadas:** guia com ordem, opções e evidências para as 20 decisões; o caminho recomendado foi autorizado e as 20 opções estão registradas. A página Implantação é a proposta de piloto pelo funil e pela representatividade estrutural. Produto e domínio ainda precisam reconciliar evidências e aprovar; A1 não está concluído enquanto essas decisões e os demais gates permanecerem abertos.
4. Selecionar página/indicadores do piloto de RELATORIO-A.
5. Confirmar quais páginas/visuais terão exclusões formais, se houver.
6. Proposta de arquitetura A2 preparada: transição híbrida por recorte, 47 linhagens candidatas com zero verificações, núcleo compartilhado aprovado vazio, desenho RLS/OLS e rollback/coexistência; aceites e validações reais continuam pendentes.
7. Revisar ADR/matriz de B1 e escolher provedor/ambiente de B2.
8. Preencher modelos, orçamento, timeout, skills e MCPs do checklist C1.

### Etapa 2 — depois das aprovações

1. Implementar B1 para o recorte, com feature flag desabilitada por padrão.
2. Implementar/testar B2 em ambiente descartável antes do real.
3. Executar validação autenticada de A2.
4. Executar G04 somente após `smoke-model-access`.

### Etapa 3 — provas controladas

1. Construir A3 e homologar A4.
2. Executar G05, G06 e C4.
3. Só então avaliar autorização de C5.

### Etapa 4 — expansão e fechamento

1. Expandir por A5 somente após piloto aprovado.
2. Executar C5/C6 após autorização e revisão.
3. Fechar B4 e A6.
4. Realizar aceite final e autorizar deploy/corte separadamente, se aplicável.

## 16. Checklist final de pronto

### Migração

- [ ] Quatro baselines/fingerprints vinculados a planos e evidências.
- [ ] Dezessete tabelas e 15 medidas compartilhadas classificadas.
- [ ] Duas divergências com decisão registrada.
- [ ] Escopo das 21 páginas aprovado ou exclusões formais.
- [ ] Piloto homologado antes da expansão.
- [ ] Quatro escopos homologados ou exclusões aprovadas.
- [ ] Valores independentes comparados no mesmo contexto.
- [ ] Visuais/interações/formatação com equivalência, exceção ou bloqueio explícito.
- [ ] RLS/OLS, desempenho, refresh e operação validados no escopo.

### Produto

- [ ] PBI-005 fechado para o escopo V1 com evidências reais.
- [ ] GOV-001 fechado com três identidades, duas réplicas e 14 casos aplicáveis.
- [ ] UX-001, UX-002 e UX-003 sem regressão.
- [ ] AF-05 e AF-06 revisados no escopo real. AF-05 está validado localmente/Chrome; AF-06 continua aguardando o responsável pelos dados.
- [ ] Segunda identidade, acesso negado e erros reais aprovados.
- [ ] Store, reinício, revogação, auditoria e rollback aprovados.
- [ ] Testes, lint, build, audit, TypeScript, Chrome e mobile aprovados na release final.
- [ ] Documentação, runbooks, limites e evidências atualizados.
- [ ] Nenhum item crítico aberto.

### Harness

- [x] Engenharia local validada com 116 testes, seis JSON Schemas, 150 instâncias e simulação determinística de 144 execuções, sem modelo ou campanha real.
- [x] Whyloom definido como preferência do proprietário; adaptador local read-only e checklist sanitizado dos nove smokes preparados sem consulta real.
- [ ] G04 concluído após autorização e preflights aprovados.
- [ ] Nove smokes G05 com registros e lacunas explícitas.
- [ ] G06 comprovou limpeza.
- [ ] `smoke_readiness_report` aprovado.
- [ ] 144 execuções concluídas após `pilot-execution`, ou versão não declarada madura nessa frente.
- [ ] Revisão cega, sanitização, brutos externos e ledgers verificados.
- [ ] Graphify, Whyloom ou nenhum escolhido explicitamente.
- [ ] ADR/runbook e aplicação controlada ou justificativa de não adoção concluídos.

### Fechamento integrado

- [ ] A6 = `done`.
- [ ] B4 = `done`.
- [ ] C6 = `done`.
- [ ] Aceite final de produto, domínio, segurança, QA e proprietário registrado.
- [ ] Deploy/corte, quando desejado, autorizado e verificado separadamente.
