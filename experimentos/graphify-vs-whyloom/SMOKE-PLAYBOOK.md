# Playbook do smoke isolado

> **Estado: G00–G03 concluídos localmente, com memória aprovada; G04–G06 bloqueados.** O smoke valida operação e limpeza dos harnesses. Não mede desempenho, não escolhe Graphify/Whyloom e não entra nas 144 execuções da campanha. Três grafos e três índices locais foram gerados e verificados; `PBI-003`, `PBI-005` e `SETUP-001` foram revisados e aprovados explicitamente pelo usuário. Nenhum caso de modelo foi executado; G04 ainda exige `smoke-model-access`.

## Objetivo e resultado esperado

Responder, com evidência: **“a infraestrutura consegue executar uma tarefa de leitura, coletar métricas permitidas e ser removida sem resíduos?”**

O smoke não responde “qual ferramenta é melhor?”. Para isso existe a campanha posterior, com gabaritos, revisão cega e comparações pareadas.

## Matriz de casos

Cada combinação ocorre uma vez. T04 exercita impacto estrutural; T11 exercita recuperação de memória. Os prompts permanecem apenas em `tarefas.json` e são referenciados por ID.

| Harness | Baseline | Graphify | Whyloom |
|---|---|---|---|
| Copilot CLI | T04, headless | T04, headless | T11, headless |
| Claude Code | T04, headless | T04, headless | T11, headless |
| VS Code Copilot Chat | T04, assistido | T04, assistido | T11, assistido |

Total: **9 smokes**, todos `planned-not-executed` até autorização.

## Gates operacionais

| Gate | Entrada essencial | Saída e prova | Retry/parada |
|---|---|---|---|
| G00 — estática | Tarefas, plano, smoke e gabaritos aprovados | Validadores e nove combinações íntegras | 0; falha determinística corrige a spec |
| G01 — sandboxes | G00 + autorização `sandbox-setup` | Nove ambientes no mesmo commit, HOME/profile descartável, sem credenciais | 1 infra; escrita externa para |
| G02 — ferramentas | Sandboxes + pins + autorização | Versões/commits comprovados; baseline sem candidatos | 1 infra; instalação global para |
| G03 — grafos/memória | Ferramentas + código + registros convertidos | Artefatos locais válidos; aprovação humana da memória necessária antes de G04 | 1 infra; backend externo ou rationale inventado para |
| G04 — pré-flight | Grafos + modelos/orçamentos + autorização `smoke-model-access` | Login humano, skills corretas, MCP bloqueado, permissões mínimas | 1 infra; auth/permissão inválida para |
| G05 — smokes | Pré-flight + `prompt_ref` + timeout | Nove registros sanitizados, métricas ou lacunas | 1 infra; retry de qualidade proibido |
| G06 — limpeza | Registros + manifests | Processos encerrados, integrações removidas, app inalterado | 1 infra; limpeza incompleta mantém bloqueio |

Uma falha de resposta não é repetida. Uma falha temporária de infraestrutura pode ter uma nova tentativa, com `infra_retry_ledger`. Violação de segurança encerra todo o smoke.

## Autorizações separadas

A aprovação dos gabaritos não autoriza o smoke. Antes de cada escopo, o operador precisa de confirmação explícita:

1. **`sandbox-setup`**: permite criar cópias/ambientes descartáveis e instalar as versões fixadas somente dentro deles.
2. **`smoke-model-access`**: permite login humano e até nove prompts não mensuráveis, usando modelos, custos e timeouts previamente aprovados.
3. **`cleanup`**: permite remover somente os ambientes e integrações identificados nos manifests.

Nenhuma autorização inclui deploy, alteração do app publicado, escrita no repositório principal, `git commit`, `git push`, hooks globais ou MCP hospedado.

## Dry-run disponível agora

```bash
# Valida tarefas, plano, smoke e demais contratos.
python experimentos/graphify-vs-whyloom/scripts/validar.py

# Executa os testes sintéticos, sem subprocessos de harness.
python -m unittest discover \
  -s experimentos/graphify-vs-whyloom/scripts -p 'test_*.py' -v

# Mostra os sete gates e nove casos; zero ações reais.
python experimentos/graphify-vs-whyloom/scripts/smoke_dry_run.py --dry-run --compact

# Simula desbloqueio, sem comprovar execução.
python experimentos/graphify-vs-whyloom/scripts/smoke_dry_run.py \
  --dry-run --compact --simulate-passed G00
```

Não existe opção `--execute` no runner dry-run. A saída JSON contém `smoke_runs_executed: 0`, `campaign_runs_executed: 0` e `campaign_results_allowed: false`.

## Bootstrap real de G01

`scripts/bootstrap.py` valida estaticamente G00 e cria nove sandboxes quando recebe `--create-sandboxes`; não instala Graphify/Whyloom, não faz login, não chama modelos e não executa os nove smokes. Instalações e artefatos posteriores têm evidências e verificadores próprios em G02 e G03.

```bash
python experimentos/graphify-vs-whyloom/scripts/bootstrap.py --dry-run
python experimentos/graphify-vs-whyloom/scripts/bootstrap.py --create-sandboxes
python experimentos/graphify-vs-whyloom/scripts/bootstrap.py --status
```

A evidência agregada fica em `.sandboxes/manifest.json`; cada caso também tem seu manifest. O status só fica pronto para G02 com nove manifests, baseline/overlay atuais e hashes íntegros. Arquivos posteriores em `home/`, caches ou grafos alteram o hash e impedem uma falsa resposta `unchanged`. Divergência nunca é resolvida por sobrescrita.

Os gates estão **integrados por contratos, ordem de dependência, dry-run e CI**, mas ainda não formam uma execução autônoma ponta a ponta. G00/G01 têm caminho local comprovável; G02 tem instalação e verificação reais; G03 tem artefatos locais, memória aprovada e verificação real. G04 autenticação, G05 modelos e G06 limpeza ainda exigem execução e autorizações separadas. O CI valida o bootstrap apenas em dry-run e não cria sandboxes reais.

### Evidência de G02

As versões fixadas foram instaladas manualmente com `uv venv` + `uv pip install --strict`, sempre com HOME, cache e ambiente dentro do sandbox. Não se usou `uv tool install`, instalação global, extra opcional ou comando de integração. `scripts/verify_g02.py` é o gate de conferência, não um instalador:

```bash
python experimentos/graphify-vs-whyloom/scripts/verify_g02.py
# ou
make smoke-g02-check
```

O resultado aprovado contém seis instalações e três baselines limpos. Graphify respondeu `0.9.131`; Whyloom `0.8.0` preserva o commit fixado em `direct_url.json`. Não há MCP, watchdog, OpenAI, integrações ou processos candidatos. O código dos nove repositórios permanece idêntico ao baseline; os grafos posteriores pertencem a G03. A evidência local de G02 está em `.sandboxes/g02-manifest.json`.

### Evidência de G03

`scripts/verify_g03.py` confere código, artefatos, baselines e processos sem regenerar grafos, aceitar memória ou chamar modelos:

```bash
python experimentos/graphify-vs-whyloom/scripts/verify_g03.py
# ou
make smoke-g03-check
```

O gate local passou com três grafos Graphify idênticos de 2.222 nós e 5.763 arestas, todos `code_only`; 2.189 nós são AST e 33 são stubs externos referenciados por importações. Os três ambientes Whyloom têm cobertura idêntica de 179/179 arquivos, índices válidos, `doctor` pronto e três registros por ambiente: `PBI-003`, `PBI-005` e `SETUP-001`. Após revisão e aprovação explícita do usuário, todos estão `stable`, com verificação `human:owner`, aceite comprovado e `human_memory_approval: approved`. O conteúdo das decisões permanece idêntico entre ambientes; os timestamps de verificação são independentes.

Cada índice Whyloom tem 12 comunidades, uma com registros e 11 sem rationale. Permanecem os avisos `LANG002` por gramáticas JavaScript/TypeScript ausentes, `CFG001` em dois `tsconfig` e `CFG003` por truncamento de chaves; cobertura de arquivos não comprova extração completa de símbolos.

A evidência está em `.sandboxes/g03-manifest.json` e nos arquivos `g03-index.json`, `g03-validate.json`, `g03-doctor.json` e `g03-accept.json` de cada ambiente. **G04 permanece bloqueado**: a memória já está aprovada, mas ainda são necessários modelos, orçamento, timeout, skills/MCPs e autorização `smoke-model-access`.

`make smoke-g01` é um atalho opcional para o mesmo bootstrap. Em máquinas sem `make`, use diretamente Python; nenhuma das rotas instala “tudo” automaticamente ou contorna restrições corporativas.

## Adaptador Whyloom e checklist operacional

O proprietário escolheu Whyloom como candidato preferencial, sem dispensa do baseline, Graphify ou revisão cega. `scripts/whyloom_adapter.py` prepara e, somente com autorização local separada, executa consultas read-only no índice do sandbox. Ele não implementa chamadas de modelo e não substitui G04/G05. O passo a passo sanitizado dos três adaptadores e dos nove smokes está em `WHYLOOM-SMOKE-CHECKLIST.md`. Nenhuma consulta local real foi executada nesta atualização.

## Checklist para uma futura execução autorizada

### Antes de G01

- [ ] Confirmar que código e prompts podem ser processados pelos provedores escolhidos.
- [x] Registrar o commit baseline e os pins dos candidatos.
- [x] Aprovar os diretórios de sandbox e armazenamento bruto fora do Git.
- [x] Não copiar `.env`, tokens, PBIX ou dados empresariais; aplicar e testar política de nomes/origem.
- [x] Criar e verificar nove sandboxes com o bootstrap G01.

### Antes de G04

- [x] Confirmar versões e hashes dos grafos e índices locais em G03.
- [x] Revisar e aprovar explicitamente `PBI-003`, `PBI-005` e `SETUP-001`; o histórico original permanece intacto.
- [ ] Definir modelo fixo por harness; `auto` não é aceito.
- [ ] Definir orçamento e timeout comuns por bloco.
- [ ] Preparar HOME/profile descartável e confirmar skills visíveis.
- [ ] Desabilitar MCPs embutidos ou não aprovados.
- [ ] Concluir login pelo navegador quando necessário, sem colar credenciais no chat.

### Durante G05

- [ ] Abrir sessão/chat novo para cada caso.
- [ ] Entregar somente o prompt referenciado; não expor gabaritos.
- [ ] Não permitir edição, instalação, deploy, commit ou push.
- [ ] Registrar horário, status, uso disponível e flags de segurança.
- [ ] Manter resposta e logs brutos fora do repositório.
- [ ] Tratar métrica ausente como `null` + `metric_gaps`, nunca zero.
- [ ] Marcar timeout como terminal e resposta incorreta como resultado do smoke.

### Durante G06

- [ ] Encerrar processos, watchers e sessões.
- [ ] Remover somente integrações e sandboxes listados nos manifests.
- [ ] Confirmar que configurações pessoais e o app principal não mudaram.
- [ ] Preservar somente registros sanitizados e hashes.
- [ ] Registrar bloqueadores restantes; não promover o smoke à campanha automaticamente.

## Formato mínimo de evidência

Cada caso futuro deve produzir um registro sanitizado com:

- ID do caso, harness, condição, modo e tarefa;
- versões e hashes dos manifests;
- UUID de sessão nova, sem histórico reutilizado;
- início/fim, status e tempo;
- uso disponível e `metric_gaps`;
- flags de segurança e retries de infraestrutura;
- hash da resposta bruta mantida fora do Git;
- prova de limpeza;
- `example: false` somente quando houver execução real autorizada;
- `campaign_results_allowed: false`.

Não incluir prompt, resposta, SQL, linhas de dados, tokens ou segredos.

## CI

O workflow `.github/workflows/experimentos-graph-engine.yml` valida memória, tarefas, plano, smoke, schemas, testes e saídas dry-run. O CI não instala Graphify/Whyloom, não consulta contas e não chama modelos. O smoke real, quando autorizado, ocorre fora do CI em ambiente isolado.

## Critério de encerramento

O smoke só está pronto para subsidiar uma futura autorização de campanha quando:

- os nove casos tiverem status e evidência;
- todos os gates de segurança tiverem passado;
- as lacunas de métricas estiverem explícitas;
- a limpeza tiver sido comprovada;
- nenhum bloqueador impeditivo permanecer;
- um revisor humano aprovar o `smoke_readiness_report`.

Mesmo nesse caso, a campanha exige autorização `pilot-execution` separada.
