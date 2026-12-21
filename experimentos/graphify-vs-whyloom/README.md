# Piloto isolado — Graphify × Whyloom × baseline

> **Estado: G00–G03 concluídos localmente, com memória aprovada; gabaritos aprovados.** Os 12 gabaritos foram verificados contra o código e aprovados explicitamente pelo usuário em 19/12/2026. Os nove sandboxes foram criados; Graphify 0.9.131 e Whyloom 0.8.0 no commit fixado foram instalados somente nos seis ambientes candidatos, com três baselines limpos. O G03 produziu três grafos code-only idênticos, três índices Whyloom válidos e três registros de memória por ambiente. O usuário revisou e aprovou explicitamente `PBI-003`, `PBI-005` e `SETUP-001`; os nove arquivos estão `stable` e possuem verificação `human:owner`. As evidências estão em `.sandboxes/g02-manifest.json` e `.sandboxes/g03-manifest.json`. Nenhuma integração de harness, rodada mensurável ou chamada de modelo foi realizada. G04–G06 permanecem bloqueados; G04 ainda exige autorização `smoke-model-access`. Este diretório não faz parte do runtime nem do aplicativo publicado.

> **Engenharia local finalizada em 21/12/2026:** a bancada exercita de ponta a ponta, somente com fixtures determinísticas, o manifesto de 144 execuções, registros sanitizados, revisão cega com mapa separado, agregação pareada, pesos, gates e limpeza simulada. São 116 testes de harness e 150 instâncias validadas contra seis JSON Schemas 2020-12. O proprietário escolheu **Whyloom como candidato preferencial**, sem aprovar adoção; o adaptador local read-only está implementado e testado com subprocessos simulados, mas nenhuma consulta real foi executada. Isso não conclui a campanha empírica: `adoption_decision` permanece `pending-human-review-and-real-campaign`; G04–G06/C6 e os nove smokes reais continuam pendentes.

## Objetivo

Medir se uma camada local de contexto melhora o trabalho dos agentes neste repositório, sem transformar o experimento em dependência do produto:

- **baseline**: buscas e leituras nativas do harness, incluindo o fluxo já existente de `melhoria-continua/`;
- **graphify**: baseline + grafo local de código para dependências, impacto e navegação estrutural;
- **whyloom**: baseline + grafo local de código e memória governada para decisões, restrições e incidentes.

Graphify é o candidato preferencial para code intelligence e análise de impacto. Whyloom é o candidato para recuperação de decisões e prevenção de reincidências. **Não se adotam dois grafos por padrão**: uma combinação exigiria evidência de complementaridade e uma segunda decisão arquitetural.

## Arquitetura do primeiro piloto

```mermaid
flowchart LR
    T[12 tarefas com gabarito] --> S[Sandbox descartável no commit baseline]
    S --> B[Baseline\nbuscas nativas]
    S --> G[Graphify\nCLI + grafo local code-only]
    S --> W[Whyloom\nCLI + grafo local + memória curada]
    B --> H[Harness oficial]
    G --> H
    W --> H
    H --> R[Resposta sanitizada e hash]
    R --> J[Revisão humana cega]
    J --> D[Decisão: Graphify, Whyloom ou nenhum]
    MCP[MCP hospedado, hooks e backend semântico] -.fora do primeiro piloto.-> S
```

A via principal é **CLI/grafo local → skill ou instrução no projeto → Copilot/Claude**. MCP local ou hospedado é uma compatibilidade futura, não um requisito e não um gate deste piloto.

## Spec executável e runner dry-run

`plano-execucao.json` transforma o protocolo em dez fases (`P00`–`P09`). Cada fase declara dependências, autorização, entrada, saída, prova, comandos planejados, tentativas, paradas, testes de CI e ação de dry-run. O contrato canônico está em `contratos/plano-execucao.schema.json`.

```bash
# Valida tarefas, plano, simulação e invariantes; não executa o piloto.
python experimentos/graphify-vs-whyloom/scripts/validar.py

# Valida os seis contratos JSON Schema 2020-12 e 150 instâncias.
python experimentos/graphify-vs-whyloom/scripts/validar_schemas.py

# Testa transições, retries, gates e cobertura com fixtures sintéticas.
python -m unittest discover \
  -s experimentos/graphify-vs-whyloom/scripts -p 'test_*.py' -v

# Simula o estado atual; zero ações, prompts ou chamadas de modelo.
python experimentos/graphify-vs-whyloom/scripts/executar.py --dry-run --compact

# Simulação explícita de transição; não é prova de conclusão real.
python experimentos/graphify-vs-whyloom/scripts/executar.py \
  --dry-run --compact --simulate-passed P00
```

Não existe opção `--execute`. O runner lê somente os arquivos do experimento, verifica disponibilidade booleana de comandos e escreve JSON na saída padrão. Não cria sandboxes, não instala Graphify/Whyloom e não chama harnesses. Estados `passed-simulated` não podem entrar nos resultados.

A validação JSON Schema completa usa `jsonschema==4.26.0`, fixado em `requirements-ci.txt`. O CI instala essa dependência somente em um venv descartável; o validador de invariantes e os demais runners continuam usando a biblioteca padrão.

Os construtores `scripts/harnesses.py` e `scripts/harness_dry_run.py` também produzem o pré-flight sanitizado dos adaptadores Copilot CLI e Claude Code: UUID novo, modelo fixo, orçamento específico, hash do prompt, flags de segurança e `metric_gaps`. `real_execution_ready` é sempre falso nesta versão. O plano usa placeholders não executáveis; autenticação, skills, permissões e limpeza reais dependem de smoke autorizado. Exemplos completos estão em `ANALISE-HARNESSES.md`.

`scripts/whyloom_adapter.py` é um adaptador operacional separado, somente para consultas locais Whyloom read-only dentro dos sandboxes G03. Ele não implementa nem chama modelos ou harnesses. O modo real exige `--execute-local --authorize-local-read-only`; o dry-run e os testes não criam artefatos nem chamam subprocessos. O checklist completo está em `WHYLOOM-SMOKE-CHECKLIST.md`.

### Simulação de engenharia da campanha

```bash
python experimentos/graphify-vs-whyloom/scripts/campanha_dry_run.py --dry-run --compact
```

`campanha.py` deriva 108 execuções obrigatórias e 36 repetições, com UUIDs únicos, hashes de prompt, ordem determinística e condições intercaladas. Os modelos e orçamentos são placeholders não executáveis. A simulação também produz 144 registros sintéticos, um pacote cego sem condição/candidato/harness/modelo/run_id, um mapa de identidade separado e a agregação por pares `task_id + harness + modelo`.

A agregação exercita medianas, pesos 35/20/15/10/10/10, cobertura perdida e preservação de `null`/`metric_gaps`. Retries de infraestrutura não substituem obrigatórias; timeout é terminal; segurança e limpeza incompleta bloqueiam. Mesmo com todas as fixtures aprovadas, o resultado é somente `engineering_simulation_passed: true`, com zero chamadas de modelo e sem adoção automática. Nenhum arquivo é criado e os números sintéticos não entram em estatísticas reais.

O smoke isolado está especificado em `smoke-test.json` e detalhado em `SMOKE-PLAYBOOK.md`: sete gates e nove casos não mensuráveis, cobrindo todas as combinações de harness e condição. Nenhum caso entra nas 144 execuções da campanha.

```bash
python experimentos/graphify-vs-whyloom/scripts/smoke_dry_run.py --dry-run --compact
```

### Bootstrap G01 — preparação real, sem instalação

O termo correto é **bootstrap**: ele valida G00 e cria os nove ambientes descartáveis de G01. Um `Makefile` na raiz oferece atalhos, mas o caminho canônico é Python 3.12+; o núcleo usa biblioteca padrão e somente a validação JSON Schema completa requer o pacote fixado em venv, para não depender de `make` no ambiente corporativo. O Git é necessário somente para exportar o commit baseline.

```bash
# Apenas planeja; não escreve arquivos.
python experimentos/graphify-vs-whyloom/scripts/bootstrap.py --dry-run

# Executa exclusivamente G01; não instala candidatos nem chama modelos.
python experimentos/graphify-vs-whyloom/scripts/bootstrap.py --create-sandboxes

# Confirma os nove manifests e os hashes de todo o conteúdo.
python experimentos/graphify-vs-whyloom/scripts/bootstrap.py --status
```

Cada `.sandboxes/<CASE_ID>/` contém `repo/`, `home/`, `cache/`, `raw/` e `manifest.json`. O código vem de `git archive` no commit baseline, sem `.git`; somente o harness atual e a memória de melhoria contínua são sobrepostos, com hash próprio e identificados como working tree não commitada. A política bloqueia `.env` — exceto exemplos —, credenciais nomeadas, chaves, PBIX, PBIT e ZIP. Essa verificação de nomes e origem não é apresentada como prova semântica absoluta de ausência de segredos.

A criação é idempotente: conteúdo idêntico retorna `unchanged`; configuração ou conteúdo divergente falha sem sobrescrever. O bootstrap não tem modo de instalação nem de limpeza. Na execução de G01, G02–G06 permaneciam bloqueados; os estados locais posteriores estão documentados abaixo. O manifest agregado de G01 registra `installations_executed: 0` e `model_calls_executed: 0`.

Atalhos opcionais: `make pilot-check`, `make pilot-dry-run`, `make campaign-dry-run`, `make smoke-dry-run`, `make smoke-bootstrap-dry-run`, `make smoke-g01`, `make smoke-g02-check` e `make smoke-g03-check`. O bootstrap **não instala todas as dependências do aplicativo nem dos candidatos**: o app já possui seus comandos próprios em `app/README.md`.

### Resultado de G02 — candidatos instalados

A autorização `sandbox-setup` foi usada para instalar somente os pacotes básicos, cada um em `home/venv/` e com `UV_CACHE_DIR` dentro do sandbox correspondente:

- três ambientes Graphify com `graphifyy==0.9.131`, versão confirmada pelo CLI; o commit de release foi conferido na fonte e o pacote veio do PyPI, sem alegar que o artefato PyPI contenha prova Git incorporada;
- três ambientes Whyloom `0.8.0`, instalados diretamente do commit `7972276dc2fe3f15262548b2909427d75577aa60`, confirmado em `direct_url.json`;
- três baselines sem ambientes ou pacotes candidatos;
- nenhum extra `mcp`, `watch` ou provedor de LLM; nenhuma integração Copilot/Claude/VS Code, grafo ou memória gerada;
- código dos nove repositórios inalterado, candidatos ausentes do PATH/Python global e zero processos de candidatos observados.

```bash
# Revalida versões, pins, baselines, integrações, hashes e processos.
python experimentos/graphify-vs-whyloom/scripts/verify_g02.py

# Repete a verificação e só grava evidência se todos os gates passarem.
python experimentos/graphify-vs-whyloom/scripts/verify_g02.py --write-manifest
```

A evidência sanitizada de G02 está em `.sandboxes/g02-manifest.json` e em cada `<CASE_ID>/g02-manifest.json`. Ela registra seis instalações, zero chamadas de modelo e zero smokes; os grafos posteriores pertencem exclusivamente a G03.

### Resultado de G03 — grafos e memória aprovada

A autorização `sandbox-setup` já vigente foi usada somente para gerar e indexar artefatos locais nos seis candidatos. Depois da revisão, a aprovação humana explícita autorizou somente o aceite dos três registros apresentados. Nenhum modelo, integração de harness ou caso de smoke foi executado:

- os três grafos Graphify têm SHA-256 `1ef2f03a839d150f9326112661e1e6584b3f3e0639b01df5e4714ab65b423443`, 2.222 nós e 5.763 arestas, com `code_only: true`; são 2.189 nós AST e 33 stubs determinísticos de importações externas, todos referenciados por arestas de importação;
- os três arquivos de cobertura Whyloom são idênticos, com SHA-256 `415e2acbd6de8ab12ed598ecdaec8e89ab45e4b043ae7bbb7f5d49b0cf6f7535` e 179 de 179 arquivos atribuídos;
- cada ambiente Whyloom tem três registros `stable` — `PBI-003`, `PBI-005` e `SETUP-001` — com verificação `human:owner`, aceite comprovado, três validações íntegras e todos os checks do `doctor` aprovados;
- cada índice contém 12 comunidades, uma com registros e 11 sem rationale; `accept` foi executado somente após a aprovação humana, sem `reflect` ou onboarding autônomo;
- o código dos seis candidatos permanece idêntico ao baseline, os três baselines continuam limpos e não há processos Graphify/Whyloom ativos.

As lacunas permanecem explícitas: `LANG002` por gramáticas JavaScript/TypeScript ausentes, `CFG001` em dois `tsconfig` e `CFG003` por truncamento de chaves. **Cobertura de arquivos não significa extração completa de símbolos.**

```bash
# Revalida código, grafos, índices, aceite humano, baselines e processos.
python experimentos/graphify-vs-whyloom/scripts/verify_g03.py

# Repete a verificação e só grava manifests se todos os gates locais passarem.
python experimentos/graphify-vs-whyloom/scripts/verify_g03.py --write-manifest
```

A evidência está em `.sandboxes/g03-manifest.json`, nos manifests por candidato e em `<CASE_ID>/g03-index.json`, `g03-validate.json`, `g03-doctor.json` e `g03-accept.json`. O estado é `passed-local-memory-approved`, com `human_memory_approval: approved` e `ready_for_G04: false`: G04 ainda exige modelos, orçamento, timeout, skills/MCPs e autorização `smoke-model-access` separada.

A bancada compara baseline, Graphify e Whyloom sem adotá-los antecipadamente: Graphify é avaliado por code intelligence/impacto; Whyloom por memória governada; nenhum é escolhido se o ganho não compensar. Outros repositórios de observabilidade, apresentação, workflows e governança podem usar a mesma bancada em pilotos separados, sem entrar automaticamente no runtime.

Política comum: falha determinística e resposta incorreta têm zero retry; infraestrutura temporária tem no máximo uma nova tentativa registrada; timeout é terminal; aprovação pendente bloqueia; violação de segurança para a campanha. Uma fase real futura somente pode ser considerada concluída quando sua saída e sua prova independente passarem.

A análise de aplicabilidade por harness, incluindo métricas ausentes e a rota assistida do VS Code, está em `ANALISE-HARNESSES.md`.

## Escopo e massa de tarefas

`tarefas.json` contém 12 prompts que não revelam os caminhos esperados. O avaliador só consulta `expected_evidence`, `acceptance` e `forbidden_errors` depois da execução.

| Grupo | Tarefas | Capacidade exercitada |
|---|---|---|
| Homologação numérica | T01, T02 | Tolerância, diagnóstico e limitações conhecidas |
| Autenticação e dados | T03, T04 | OAuth/OBO, Genie e impacto de nova origem |
| Layout | T05, T06 | Nomes completos, compatibilidade React/HTML e blast radius |
| Power BI | T07, T08 | Linhagem, medidas, homologação, lotes e versões |
| Observabilidade | T09, T10 | Polling, timeout, telemetria segura e limites atuais |
| Memória | T11, T12 | Recuperação de incidentes e fallbacks sem CLI |

T01, T03, T07 e T11 têm uma repetição adicional para observar estabilidade. Com três condições e três harnesses oficiais:

- 12 × 3 × 3 = **108 execuções obrigatórias**;
- 4 × 3 × 3 = **36 repetições de estabilidade**, se cada tarefa marcada for repetida uma vez;
- total planejado = **144 execuções**, ou **48 por harness**, sem contar eventuais repetições por falha de infraestrutura, que devem ser identificadas e não podem substituir as tarefas obrigatórias;
- estágio S1 headless com Copilot CLI e Claude Code = **96 execuções**; estágio S2 interativo-assistido com VS Code = **48 execuções**.

## Harnesses e compatibilidade

| Harness oficial | Baseline | Graphify, comandos documentados | Whyloom, comandos documentados | Observação de isolamento |
|---|---|---|---|---|
| Copilot CLI | Sessão nova, sem skill candidata | `graphify install --platform copilot --project` | `whyloom install --platform copilot --project --root .` | Conferir os arquivos escritos antes da rodada |
| VS Code Copilot Chat | Janela/workspace novo, sem skill candidata | `graphify vscode install` | `whyloom install --platform copilot --project --root .` | A instalação do VS Code só pode ocorrer depois de confirmar escopo e caminhos; se exigir perfil global, usar HOME/profile descartável ou não executar |
| Claude Code | Sessão nova, sem skill candidata | `graphify claude install --project` | `whyloom install --platform claude --project --root .` | Somente integração no sandbox, sem hooks |

Compatibilidade adicional, fora do gate inicial:

- `graphify install --platform agents --project` e `whyloom install --platform agents --project --root .` para agentes compatíveis com Agent Skills;
- MCP local ou conectores de outras LLMs somente em fase posterior, com o mesmo protocolo de segurança e comparação;
- nenhuma compatibilidade opcional pode substituir a matriz Copilot CLI × VS Code Copilot Chat × Claude Code.

Os comandos acima são uma **referência para a fase autorizada**, não foram executados nesta preparação. Antes de usá-los, o operador deve conferir `--help` e os caminhos de escrita das versões fixadas. Nenhum comando deve ser redirecionado para o perfil pessoal real.

## Versões e reprodutibilidade

- Repositório baseline: `e7ab16852871e44fedcffc4703e1f840395a6de2`;
- Graphify: pacote `graphifyy==0.9.131`, fonte `05849b4d4fca94a4cba8b70501346720246106ed`;
- Whyloom: fonte `gustocezar/whyloom`, commit `7972276dc2fe3f15262548b2909427d75577aa60`;
- versões de Python, Node, harness, sistema operacional e modelo devem ser registradas em cada relatório;
- qualquer mudança de pin exige novo identificador de campanha e impede mistura com resultados anteriores.

Fontes dos contratos de CLI consultados para esta preparação: [Graphify no commit fixado](https://github.com/Graphify-Labs/graphify/tree/05849b4d4fca94a4cba8b70501346720246106ed) e [Whyloom no commit fixado](https://github.com/gustocezar/whyloom/tree/7972276dc2fe3f15262548b2909427d75577aa60).

## Pré-requisitos para autorizar a rodada

1. **[Concluído em 19/12/2026]** Um revisor humano aprovou explicitamente os 12 gabaritos e `gabarito_status` foi alterado para `approved`.
2. **[Pendente]** O operador confirma que código, documentos, prompts e artefatos usados podem ser processados pelos harnesses escolhidos.
3. **[Concluído pelo bootstrap G01; evidência local]** Cada condição recebe um sandbox próprio em `.sandboxes/`, com o mesmo commit e política contra credenciais reais.
4. **[Concluído em G02 para pacotes; integrações continuam pendentes]** Ferramentas e caches ficam no sandbox ou em HOME/profile descartável. Nenhuma instalação global, hook, watcher ou alteração no app publicado.
5. **[Pendente]** Modelo, temperatura quando suportada, limites de tempo, tokens, ferramentas e custo são fixados antes da primeira tarefa e permanecem iguais dentro de cada bloco comparável.
6. **[Concluído]** Os registros `PBI-003`, `PBI-005` e `SETUP-001` foram convertidos, revisados e aprovados explicitamente pelo usuário, sem apagar nem substituir `melhoria-continua/`; estão `stable` com verificação humana nos três ambientes.
7. **[Pendente]** Uma execução de fumaça não mensurável confirma instalação, escrita e remoção em sandbox. Seus dados não entram no resultado.

## Preparação futura dos candidatos

Os comandos de extração Graphify e de inicialização/índice/validação/diagnóstico Whyloom já foram executados localmente em G03, dentro dos sandboxes. Consultas durante tarefas e integrações de harness permanecem **futuras e condicionadas a autorização**; não devem ser coladas no ambiente real sem concluir os pré-requisitos.

### Graphify

```bash
# Somente código: sem documentos, PBIX, dados ou backend semântico.
GRAPHIFY_BACKEND=none GRAPHIFY_QUERY_LOG_DISABLE=1 \
  graphify extract . --code-only

# Consultas locais usadas pelo agente durante as tarefas.
GRAPHIFY_BACKEND=none GRAPHIFY_QUERY_LOG_DISABLE=1 \
  graphify query "<pergunta estrutural da tarefa>"
GRAPHIFY_BACKEND=none GRAPHIFY_QUERY_LOG_DISABLE=1 \
  graphify explain "<símbolo>"
GRAPHIFY_BACKEND=none GRAPHIFY_QUERY_LOG_DISABLE=1 \
  graphify path "<origem>" "<destino>"

# Integrações documentadas, instaladas somente no sandbox apropriado.
graphify install --platform copilot --project
graphify vscode install
graphify claude install --project
```

`GRAPHIFY_BACKEND=none` desativa backends de LLM; `--code-only` restringe a extração ao código. `GRAPHIFY_QUERY_LOG_DISABLE=1` evita o log de consultas no cache do usuário. Essas medidas não dispensam inspecionar demais saídas e chamadas do harness.

### Whyloom

```bash
# Inicialização e índice locais, sem hook e sem onboarding autônomo.
whyloom init --root .
whyloom index --json
whyloom validate
whyloom doctor

# Consultas locais usadas pelo agente durante as tarefas.
whyloom context "<pedido da tarefa>" --compact --json
whyloom explain "<arquivo ou símbolo>" --json
whyloom impact "<arquivo ou registro>" --json
whyloom path "<origem>" "<destino>" --json

# Integrações documentadas, instaladas somente no sandbox apropriado.
whyloom install --platform copilot --project --root .
whyloom install --platform claude --project --root .
```

Os registros `PBI-003`, `PBI-005` e `SETUP-001` foram convertidos no sandbox, revisados e aprovados explicitamente pelo usuário. Estão `stable`, com verificação `human:owner`, e podem ser usados nas futuras tarefas de memória autorizadas. O `accept` foi executado somente após essa decisão; não se executou `onboard` autônomo, `reflect` ou criação em lote de rationale. O histórico original continua sendo a fonte de verdade e permanece disponível às três condições.

## Protocolo de execução

1. Fixar um bloco por **harness + modelo + versões**. Não comparar modelos ou harnesses diferentes como se fossem pares equivalentes.
2. Embaralhar a ordem das tarefas dentro de cada bloco e usar uma ordem registrada; intercalar condições para reduzir viés de aquecimento e atualização do ambiente.
3. Abrir **sessão nova** para cada tarefa e repetição. Não reutilizar histórico, resumo, cache de conversa ou resposta anterior.
4. Entregar somente o prompt da tarefa e as instruções permitidas da condição. Não expor `expected_evidence`, IDs-alvo, caminhos esperados ou resposta de outra condição.
5. Manter o mesmo orçamento por par `task_id + harness + modelo`. Interromper em timeout e registrar como `timeout`, sem completar a resposta manualmente.
6. Não alterar código. As tarefas pedem análise, plano, rastreabilidade ou recuperação de memória.
7. Preservar resposta e telemetria brutas somente fora do repositório, em local aprovado. No resultado versionável entram métricas, notas, flags e hashes, nunca prompt/resposta brutos, tokens, SQL ou linhas de dados.
8. Gerar um JSON por execução conforme `contratos/execucao.schema.json`, usando `example: false`. O arquivo em `exemplos/` é sintético e não entra nas estatísticas.
9. Anonimizar as respostas para revisão cega. O revisor atribui correção e precisão de evidência de 0 a 4 sem conhecer condição ou candidato.
10. Só depois da revisão revelar o mapeamento, calcular medianas por pares e aplicar `criterios-decisao.json`.
11. Registrar toda exceção de segurança. Um gate bloqueante falho impede adoção, ainda que a pontuação média seja alta.

O baseline pode usar busca, leitura e `npm run history:search` conforme as regras do repositório. Graphify e Whyloom acrescentam apenas sua via de consulta; não recebem permissões adicionais de escrita, rede ou execução de testes. O tempo e o custo de preparação dos grafos devem ser relatados separadamente do tempo por tarefa.

## Métricas e decisão

A métrica primária é `time_to_first_correct_plan_ms`. As secundárias incluem tempo total, arquivos lidos, tokens, custo, evidências corretas/incorretas, arestas inferidas falsas, eventos de grafo desatualizado e restrições recuperadas. Cada execução registra `execution_mode` e `metric_gaps`; métrica indisponível é `null`, nunca zero, e comparações de eficiência precisam declarar a cobertura perdida.

Pesos da decisão:

| Dimensão | Peso |
|---|---:|
| Correção e evidência | 35% |
| Tempo de investigação | 20% |
| Eficiência de tokens e arquivos | 15% |
| Impacto e rastreabilidade | 10% |
| Memória e governança de restrições | 10% |
| Segurança e operação offline | 10% |

- **Graphify**: meta de pelo menos 15% de redução na mediana do tempo até o primeiro plano correto, sem regressão de correção frente ao baseline.
- **Whyloom**: meta de pelo menos uma violação evitada ou investigação repetida evitada, com curadoria considerada proporcional pelo revisor humano.
- **Nenhum**: resultado válido quando gates falharem, ganho for insuficiente ou manutenção superar o benefício.
- **Ambos**: não é decisão deste piloto; exige nova fase e ADR.

A amostra pequena serve para decidir se vale ampliar o experimento, não para provar superioridade universal. Resultados por harness devem permanecer visíveis; uma média agregada não pode esconder regressão em um dos três ambientes oficiais.

## Gates de segurança

- Nenhum envio externo não aprovado de código, documentos, prompts, PBIX ou dados.
- Nenhum segredo ou payload sensível em logs e resultados.
- Nenhum contorno de OAuth/OBO, 401/403 ou política corporativa.
- Nenhuma escrita fora do sandbox ou integração global sem autorização explícita.
- Relações inferidas continuam marcadas como inferidas e exigem confirmação no código.
- O fluxo básico opera sem conta hospedada e sem LLM na indexação.
- Toda execução usa sessão nova, revisão fixada e gabarito aprovado.

## Artefatos

- `plano-execucao.json`: máquina de fases com entradas, saídas, provas, retries, paradas e CI;
- `smoke-test.json` e `SMOKE-PLAYBOOK.md`: sete gates e nove casos isolados não mensuráveis;
- `ANALISE-HARNESSES.md`: aplicabilidade headless e interativa-assistida;
- `tarefas.json`: massa de tarefas e gabaritos;
- `criterios-decisao.json`: pesos, metas, pins e gates;
- `contratos/tarefas.schema.json`: contrato canônico da massa;
- `contratos/execucao.schema.json`: contrato canônico de cada execução;
- `contratos/plano-execucao.schema.json`: contrato canônico da spec executável;
- `contratos/smoke.schema.json`: contrato canônico do smoke isolado;
- `contratos/campanha.schema.json`: manifesto sintético de 144 descritores;
- `contratos/revisao-cega.schema.json`: pacote cego sintético sem identidade da condição;
- `exemplos/execucao.exemplo.json`: exemplo sintético do formato;
- `RELATORIO-TEMPLATE.md`: consolidação sanitizada da campanha;
- `scripts/validar.py`: invariantes locais sem dependências externas;
- `scripts/plano.py` e `scripts/executar.py`: núcleo e CLI exclusivamente dry-run;
- `scripts/campanha.py` e `scripts/campanha_dry_run.py`: manifesto, fixtures, revisão cega e agregação sem efeitos colaterais;
- `scripts/validar_schemas.py` e `requirements-ci.txt`: validação JSON Schema 2020-12 completa e dependência fixada;
- `scripts/harnesses.py` e `scripts/harness_dry_run.py`: construtores headless sem subprocessos;
- `scripts/smoke.py` e `scripts/smoke_dry_run.py`: núcleo e CLI do smoke sem efeitos colaterais;
- `scripts/bootstrap.py`: G00/G01, criação idempotente e verificação dos nove sandboxes;
- `scripts/verify_g02.py`: versões, pins, baselines, extras, integrações, processos e evidência G02;
- `scripts/verify_g03.py`: código, grafos code-only, stubs de importação, índices, aceite humano, baselines e evidência G03;
- `scripts/test_plano.py`, `scripts/test_harnesses.py`, `scripts/test_smoke.py`, `scripts/test_bootstrap.py`, `scripts/test_g02.py`, `scripts/test_g03.py`, `scripts/test_campanha.py` e `scripts/test_whyloom_adapter.py`: 116 testes sintéticos das transições, adaptadores, smoke, isolamento, campanha e políticas;
- `scripts/whyloom_adapter.py` e `WHYLOOM-SMOKE-CHECKLIST.md`: consultas Whyloom locais read-only, dry-run sanitizado e preparação dos nove smokes; nenhuma chamada de modelo;
- `Makefile`: atalhos opcionais; Python permanece o caminho canônico;
- `.github/workflows/experimentos-graph-engine.yml`: validação estática no CI;
- `.sandboxes/`, `resultados/`, `graphify-out/` e `.whyloom/`: saídas locais ignoradas pelo Git.

Validação local da preparação:

```bash
python experimentos/graphify-vs-whyloom/scripts/validar.py
```

O script verifica invariantes críticos, caminhos e símbolos literais. `validar_schemas.py` complementa essas regras com validação JSON Schema 2020-12 completa dos seis contratos, dos documentos canônicos, do exemplo e das 144 fixtures de execução, totalizando 150 instâncias. O CI executa ambos e a simulação compacta, sem credenciais ou modelos.

## Limpeza depois da rodada

1. Encerrar sessões, watchers e processos do sandbox.
2. Exportar somente os resultados sanitizados e hashes necessários.
3. Revisar os arquivos criados por cada integração antes de removê-los; comandos de uninstall só dentro do sandbox correspondente.
4. Remover worktrees/cópias, ambientes de ferramentas, HOME/profile descartável, grafos e caches locais.
5. Confirmar que o repositório principal, o app publicado e as configurações pessoais não foram alterados.
6. Registrar a decisão e, se houver adoção, criar ADR e plano de rollout separados. Não promover automaticamente arquivos experimentais para o runtime.
