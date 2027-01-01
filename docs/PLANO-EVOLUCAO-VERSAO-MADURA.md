# Plano de evolução — versão madura do produto, harness e framework

**Data de consolidação:** 23 de dezembro de 2026; critério de encerramento revisto em 25 de dezembro de 2026

**Natureza:** plano executivo de evolução e gates; não é evidência de aceite nem autorização para ações externas

**Escopo:** aplicativo Text to Dashboard, laboratório Power BI, governança, harness e adoção controlada do framework

> Este plano consolida as pendências atuais e aponta para os roteiros detalhados. Ele não substitui as evidências históricas nem altera seus resultados. O projeto continua sendo um MVP controlado até que os gates aplicáveis sejam executados e aprovados.

> **Decisão do proprietário (25/12/2026):** a versão madura termina com **um relatório piloto** em `approved-scope`. A seção 6 separa o que esse encerramento exige do que vem depois. As ondas 2 e 4 e a migração dos outros três relatórios continuam planejadas, mas não bloqueiam a versão. A base atual e a lista de trabalho estão em `TODO.md`.

## 1. Consolidação Git até o PR #11

A branch `feat/p1-session-resilience-harness` contém o trabalho local que ainda precisa ser integrado à `main`:

- `28d24fd` — hardening P1, candidato Redis, fixtures de falhas e reconciliação tabular independente;
- `e550778` — handoff Power BI as Code e matriz Windows/macOS/MCP;
- este plano executivo e sua referência no README.

A regressão registrada para `28d24fd` aprovou **197/197 testes**, 34 registros de histórico, lint, build e `npm audit` sem vulnerabilidades conhecidas. A validação foi repetida neste ciclo sobre o mesmo código, com o mesmo resultado: **197/197 testes**, 34 registros válidos, lint e build aprovados e zero vulnerabilidades conhecidas; permanece apenas o aviso de chunk acima de 500 kB. Esse resultado é local e não representa deploy, aceite multiusuário ou aprovação dos casos reais P1. O CI do commit do PR continua obrigatório antes do merge.

Os PRs #1 a #4 já foram mesclados. O PR #5 integrou este trabalho à `main` no merge commit `c7ed1b0e32395f08db92af23f8441160712133fa`, após os checks `testar` e `dry-run-e-contratos` passarem. Os workflows `Validar aplicativo` e `Validar experimento Graph Engine` também passaram no push da `main`. As cinco branches integradas foram removidas localmente e no remoto; restou somente `main`, sincronizada com `origin/main`. Este fechamento cobre Git e CI, não os aceites reais pendentes.

Em 23/12/2026, o PR **#8** integrou o Power BI as Code P0 e o escopo obrigatório do piloto no merge `1a4a367`. O check `testar` passou no PR e o workflow `Validar aplicativo` passou na `main` no run `51402110608`; a branch integrada foi removida. O run apresentou somente o aviso de depreciação do Node.js 20 nas actions, sem falha. Isso não altera os estados `not-run` de Windows, Desktop, DAX, números reais e RLS/OLS.

O PR **#9** integrou o fluxo guiado Power BI no merge `f74a7e4`, com 212 testes, lint, build, auditoria e aceite Chrome local aprovados. A frente seguinte acrescentou ENV-09/Docker Linux/arm64 e três testes de identificação de cenário, totalizando 215 testes no macOS e no container. Os workflows `Validar aplicativo` e `Validar experimento Graph Engine` passaram na `main` nos runs `51407570089` e `51407570038`. O teste de usabilidade com pessoas continua `not-run`; o roteiro Windows/Desktop e o protocolo de observação estão em `docs/ROTEIRO-VALIDACAO-EXTERNA.md`.

O PR **#10** integrou os gates de ambiente no merge `39b3d2a`. O PR **#11** acrescentou o workflow Windows e aprovou ENV-01 no run `51461070692`, com 216 testes, lint, build, auditoria e P0 sintético, sem MCP ou Desktop.

## 2. O que já está pronto e não deve ser refeito

- Fluxo texto livre → Genie/OBO → `DashboardSpec` → React/HTML, com variantes e apresentações derivadas sem repetir consulta.
- Rastreabilidade Genie sob demanda, eval JSON minimizado e tratamento de resposta textual, vazia ou com dados.
- Aceites reais anteriores em massa pública controlada, com os limites de identidade e escopo registrados.
- Leitura estrutural Power BI, baselines, assessment, simulação sintética e reconciliação por evidências.
- Hardening local de limites, logs, timeouts, autorização de conversa, categorias/rankings e visuais.
- Candidato Redis testado com backend simulado, duas instâncias, recriação do BFF, TTL e logout; não é store real provisionado.
- Comparador de exports independentes com schema, contexto, chaves, multiplicidade e tolerâncias; não adquire dados sozinho.
- Engenharia local do harness, contratos, simulação da campanha e adaptador Whyloom preparado; não é campanha real nem adoção do framework.

Nenhum desses itens deve ser apresentado como cobertura universal de Genie, DAX, Power BI, segurança ou produção distribuída.

## 3. Pendências priorizadas

| Prioridade | Frente | Pendência restante | Estado atual | Gate para concluir |
|---|---|---|---|---|
| P0 | Consolidação da release | Integrar o hardening e os planos à `main`, com CI e higiene de branches | `done` — PR #5 / `c7ed1b0` | PR mesclado, checks verdes, `main` local/remota sincronizada e branches mescladas removidas |
| P0 | Aceite P1 real | Executar os casos da matriz P1 que o piloto usa; os demais ficam para depois | `not-run`/`blocked` por caso | Casos obrigatórios aprovados; bloqueios explícitos; nenhum teste simulado promovido a real |
| P0 | CI da release | Confirmar workflows de app e experimentos no commit integrado | `passed` no merge `c7ed1b0` | Jobs concluídos com comandos corretos, sem falhas ocultas ou recursos criados |
| Depois da versão | GOV-001 | Store real, duas réplicas, reinício, revogação, três identidades e auditoria | `validated-local` com simulação | Provedor/topologia aprovados e matriz real completa, sem fallback inseguro |
| P0 | PBI-005 | Adaptadores governados de origem/destino e reconciliação real no recorte | Comparador e kit provados com dados fictícios; relatório real `not-run` | Aquisição independente, mesma baseline/contexto e números reconciliados sem cópia |
| P1 | Power BI as Code | Completar o que o piloto exigir (filtros, temas e interações novos) | P0 e P2 integrados nos PRs #8 e #14 | Windows e Desktop aprovados com dados sintéticos; falta o relatório do piloto |
| P0 | Piloto Power BI | Decisões semânticas, arquitetura e homologação de um relatório | `pending` | `approved-scope`; original preservado |
| Depois da versão | Outros três relatórios | Repetir o ciclo do piloto em cada um | `pending` | Escopos homologados ou exclusões formais; originais preservados |
| Depois da versão | Harness Whyloom | G04–G06 reais, revisão e campanha autorizada | `blocked`/`not-run` | Nove smokes, limpeza, readiness, campanha e decisão C6 registrada |
| Depois da versão | Qualidade Genie | Ampliar eval semântico, segunda identidade, negação upstream e calendário fiscal | `partial`/`blocked` | Casos reais aplicáveis, reconciliação independente e responsável de dados |
| Depois da versão | Arquivos grandes | Processar PBIX/PBIT acima de 100 MB também na tela do app | `validated-local` nos comandos (PBI-043) e no kit (KIT-012) | Leitura de um relatório real grande; limite do app revisto com memória e segurança medidas |
| P2 | Operação/release | Publicar somente o candidato aprovado, com rollback, observabilidade e runbooks | `pending` | Deploy separadamente autorizado e smoke real do mesmo commit |
| P2 | Hardening Git | Proteção da `main`, checks obrigatórios e convenção de release/tag | `proposed` | Revisão de configuração e aceite do proprietário, sem bloquear trabalho legítimo |

## 4. Ondas de execução

### Onda 0 — consolidar o que já foi testado

1. Revalidar testes, lint, build e auditoria no candidato.
2. Revisar diff, credenciais, identificadores e arquivos ignorados.
3. Publicar a branch atual, abrir PR para `main` e aguardar os checks.
4. Mesclar somente se o PR estiver íntegro e verde.
5. Atualizar a `main` local e remover somente branches cujos commits estejam mesclados.

**Saída:** uma única linha principal atualizada, sem trabalho testado preso apenas localmente.

### Onda 1 — fechar a release P1 controlada

Executar a matriz da seção 29 de `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`, mantendo cada estado por caso:

- release/startup e CI;
- geração Spark sintética e minimização do blueprint;
- limites 413, logs 500 sanitizados e timeouts;
- login, refresh, expiração, segunda identidade e negação upstream;
- categorias, ranking, duplicatas, heatmap e reconciliação independente;
- Spark/Delta somente em destino descartável previamente autorizado.

**Não autorizado por este plano:** deploy, criação de tabelas, alteração de permissões, restart, provisionamento ou uso de dados empresariais.

**Gate:** todos os casos obrigatórios com evidência real aplicável; bloqueios de ambiente identificados; falhas registradas em `melhoria-continua`; nenhuma divergência numérica ou exposição de segredo.

### Onda 2 — governança multiusuário real (depois da versão)

1. Escolher e revisar provedor, rede, TLS, criptografia, retenção, backup, custo e rollback em ADR operacional.
2. Provisionar somente após autorização específica.
3. Configurar duas réplicas, segredo fixo gerenciado e health fail closed.
4. Executar reinício, logout/revogação, TTL, troca de identidade, isolamento de conversa e falha do store.
5. Testar usuário autorizado, segunda identidade e identidade sem acesso ao objeto controlado.
6. Revisar logs/auditoria para excluir tokens, cookies, SQL com dados e narrativas sensíveis.

**Gate:** GOV-001 somente fecha após a matriz real completa. O candidato Redis local não fecha este item.

### Onda 3 — aquisição, Power BI as Code e piloto

Executar duas trilhas locais independentes antes de uni-las ao piloto:

**Aquisição/reconciliação:**

- escolher a rota autorizada de leitura original/destino;
- implementar adaptadores mínimos para os indicadores do recorte;
- preservar identidade, filtros, período, moeda, granularidade, timestamp e hashes;
- usar `IndependentTableEvidence` para comparar exports realmente independentes;
- manter cobertura não suportada como `null`, `pending`, `blocked` ou `not-applicable`.

**Power BI as Code:**

- seguir `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`;
- começar por uma medida e um cartão em fixture PBIP sintética, sem MCP/Desktop;
- validar diff, round-trip, hashes, idempotência e rollback;
- executar a matriz Windows/macOS, com MCP e sem MCP, sem contornar bloqueios;
- testar PBI-A/B/C/D somente em cópias PBIP e após o gate sintético.

**Piloto obrigatório ponta a ponta:** somente após decisões semânticas e arquitetura do recorte, executar **análise → recriação/atualização → aprimoramento → reconciliação** em uma nova cópia PBIP/Power BI. O piloto deve acrescentar dados, indicadores e gráficos aprovados e gerar React/HTML dos mesmos escopos suportados, com a origem dos números provada em duas partes por visual (decisão de 26/12/2026): Databricks igual ao Power BI e HTML igual ao original, com os mesmos números do Power BI nas duas. A homologação compara **original × novo Power BI × React/HTML** no mesmo filtro, período, moeda, granularidade e identidade. Indicadores novos exigem evidência independente da fonte; não podem ser validados copiando o resultado do próprio destino. Estrutura, números, visuais, interações, refresh, RLS/OLS, desempenho, rastreabilidade e rollback precisam de evidência ou exclusão formal. Expandir para os demais relatórios somente após `approved-scope`; simulação sintética não fecha este gate.

### Onda 4 — harness e framework reais (depois da versão)

Whyloom é o candidato preferencial, não uma dependência adotada. Manter os gates existentes:

1. **G04/preflight:** autorização `smoke-model-access`, modelos fixados, orçamento, timeout, skills/MCPs, login e isolamento.
2. **G05/smokes:** nove combinações, registros sanitizados, lacunas como `null`, sem retries de qualidade.
3. **G06/cleanup:** autorização `cleanup`, escopo limitado aos manifests e evidência de limpeza.
4. **Readiness:** revisão humana do relatório antes de qualquer campanha.
5. **Campanha:** somente com `pilot-execution`; 144 execuções, revisão cega e ledgers.
6. **C6/decisão:** Whyloom, alternativa ou nenhum/baseline, com ADR, rollback e aplicação controlada.

**Gate:** smoke ou simulação não substituem campanha; preferência não substitui decisão; framework não entra no runtime antes de C6.

### Onda 5 — release madura e expansão

- Executar regressão completa e harnesses Chrome aplicáveis no commit final.
- Revalidar desktop/mobile, HTML offline, eval, limites e ausência de segredos.
- Atualizar documentação de suporte, limitações, operação, troubleshooting e rollback.
- Publicar o commit aprovado somente com autorização específica e repetir smoke real.
- Expandir migração por ondas, sem desativar originais ou cortar produção automaticamente.
- Definir tag/release somente depois dos gates; não usar versão como sinônimo de certificação.

## 5. Dependências e caminho crítico

```text
Prova com dados fictícios em Databricks de teste (feita em 26/12/2026)
        ↓
Kit no computador do trabalho, com um relatório
        ↓
Escopo do piloto aprovado (medidas, tabelas e página)
        ↓
Piloto reconciliado: original × novo Power BI × React/HTML
        ↓
Casos P1 usados pelo piloto + regressão do commit final
        ↓
VERSÃO MADURA
        ↓
Outros três relatórios · GOV-001 · G04 → C6
```

O harness pode avançar em paralelo ao produto, mas não deve se tornar dependência da migração antes de C6. A release controlada e a migração completa têm escopos distintos: uma não deve ser usada para declarar a outra concluída.

## 6. Definição objetiva de versão madura

### Exigido para encerrar

**Piloto Power BI, com um relatório**

- [ ] Decisões semânticas e escopo do piloto registrados.
- [ ] Escrita PBIP cirúrgica aprovada nas fixtures e ambientes obrigatórios.
- [ ] Aquisição/reconciliação independente aprovada no escopo real escolhido.
- [ ] Novo Power BI recriado/atualizado em cópia, com dados, indicadores e gráficos adicionais aprovados e original preservado.
- [ ] HTML e projeto React, os dois obrigatórios (decisão de 26/12/2026), gerados para os mesmos escopos suportados, com a origem dos números provada em duas partes por visual (decisão de 26/12/2026): Databricks igual ao Power BI e HTML igual ao original, com os mesmos números do Power BI nas duas, sem evidência sintética no aceite real.
- [ ] Original × novo Power BI × React/HTML reconciliados no mesmo contexto; novos indicadores validados contra a fonte independente.
- [ ] Piloto homologado em estrutura, números, visuais, interações, refresh, RLS/OLS, desempenho, rastreabilidade, rollback e operação, ou com exclusões formais.
- [ ] Nenhum original modificado e nenhum identificador/dado real publicado.

**Produto**

- [ ] Candidato integrado à `main`, com CI verde.
- [ ] Casos da matriz P1 que o piloto usa executados no ambiente real, com desvios e bloqueios registrados; os demais ficam `not-run`.
- [ ] Regressão, lint, build, audit, Chrome e revisão de segurança aprovados no commit final.
- [ ] Se o piloto usar o app publicado: deploy autorizado do mesmo commit, smoke e rollback verificados.

Encerrar a versão não libera o app para várias pessoas; essa liberação depende de GOV-001.

### Etapas seguintes, que não bloqueiam a versão

**Uso por várias pessoas e operação**

- [ ] Store persistente, réplicas, reinício, revogação e três identidades aprovados (GOV-001).
- [ ] Restante da matriz P1 real.
- [ ] Qualidade Genie avaliada em conjunto representativo, incluindo erros e acesso negado.

**Outros relatórios**

- [ ] Os três relatórios restantes homologados no escopo aprovado ou com exclusões formais.

**Harness e framework**

- [ ] G04–G06 reais e readiness aprovado.
- [ ] Campanha e revisão cega concluídas ou adoção formalmente bloqueada/incompleta.
- [ ] Decisão C6 baseada nas evidências, com lacunas de métrica explícitas.
- [ ] ADR, runbook, rollback e aplicação controlada ou decisão de manter baseline.

## 7. Próximo pacote executável

Segue a "Ordem até o piloto", na seção 4 de `TODO.md`. ENV-01 e ENV-06 já passaram com dados sintéticos; repita ENV-06 a cada novo tipo de visual, conforme `docs/ROTEIRO-VALIDACAO-EXTERNA.md`. Os resultados e limites estão em `docs/POWERBI-AS-CODE-EVIDENCIAS.md`. Runner Windows e Docker não substituem o Desktop.

## 8. Fontes de verdade relacionadas

- `docs/ACEITE-FUNCIONAL-GOVERNANCA.md` — evidências históricas e matriz real P1, seção 29.
- `docs/POWERBI-AS-CODE-EVIDENCIAS.md` — resultado P0/ENV-03, capacidades, limites e próximos gates.
- `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md` — arquitetura PBIP/TMDL/PBIR, ferramentas e matriz de SO/MCP.
- `docs/adr/GOV-001-sessoes-multiusuario.md` — requisitos e gates de store, réplicas e identidades.
- `docs/adr/PBI-005-aquisicao-reconciliacao.md` — aquisição e reconciliação independente.
- `docs/adr/PBI-006-arquitetura-transicao-hibrida.md` — arquitetura de transição.
- `experimentos/graphify-vs-whyloom/WHYLOOM-SMOKE-CHECKLIST.md` — gates do candidato Whyloom.
- `melhoria-continua/README.md` — memória de erros e prevenção.

## 9. Fronteira desta alteração

Esta consolidação documental não executa deploy, provisionamento, leitura de dados empresariais, MCP, smokes de modelo, campanha, escrita Power BI ou alteração de permissões. Os merges e a limpeza de branches são operações de Git solicitadas pelo proprietário e não alteram, por si só, o estado funcional dos aceites pendentes.
