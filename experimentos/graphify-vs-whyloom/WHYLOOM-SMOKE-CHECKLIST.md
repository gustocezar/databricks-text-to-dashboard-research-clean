# Checklist sanitizado — adaptador Whyloom e nove smokes

> **Direção escolhida pelo proprietário:** Whyloom é o candidato preferencial desde 21/12/2026. Isso não é adoção homologada nem dispensa baseline, Graphify, revisão cega ou a decisão final após a campanha.
>
> **Estado de execução:** preparado, não executado. O adaptador local não chama modelos, não executa os nove smokes, não limpa ambientes e não gera resultados de campanha.

## 1. Limites do adaptador

`scripts/whyloom_adapter.py` executa somente consultas locais `context`, `explain`, `impact` e `path` no Whyloom do sandbox. O smoke T11 usa exclusivamente `context --compact --json`.

O adaptador:

- exige um dos IDs `SMOKE-COPILOT-WHYLOOM`, `SMOKE-CLAUDE-WHYLOOM` ou `SMOKE-VSCODE-WHYLOOM`;
- exige `repo/`, `raw/`, `home/`, `cache/`, `.whyloom/` e o executável no venv isolado;
- não herda tokens, cookies, proxies nem outras variáveis do usuário;
- usa `shell=False`, `stdin=DEVNULL`, timeout terminal e nenhuma repetição automática;
- não oferece instalação, `init`, `index`, `accept`, edição, deploy, commit, push ou cleanup;
- grava stdout/stderr somente em `raw/`, fora de `repo/` e do Git;
- retorna somente hashes, métricas e referência local, nunca prompt ou resposta;
- mantém `model_calls_executed=0`, `smoke_runs_executed=0` e `campaign_results_allowed=false`.

Uma consulta local aprovada **não conclui G04/G05**. O smoke completo exige também o harness, o modelo e a autorização `smoke-model-access`.

## 2. Validação estática obrigatória

- [ ] Executar `python experimentos/graphify-vs-whyloom/scripts/validar.py`.
- [ ] Executar `python experimentos/graphify-vs-whyloom/scripts/validar_schemas.py` no venv de CI.
- [ ] Executar `python -m unittest discover -s experimentos/graphify-vs-whyloom/scripts -p 'test_*.py'`.
- [ ] Executar `python experimentos/graphify-vs-whyloom/scripts/verify_g03.py` no ambiente local preparado.
- [ ] Confirmar que os três registros Whyloom continuam `stable`, com aprovação humana e sem dados empresariais novos.

## 3. Dry-run dos três adaptadores Whyloom

Substituir `<SANDBOX>` pelo diretório do caso correspondente, sem copiar o caminho para registros públicos:

```bash
python experimentos/graphify-vs-whyloom/scripts/whyloom_adapter.py \
  --dry-run --case-id SMOKE-COPILOT-WHYLOOM --sandbox <SANDBOX>

python experimentos/graphify-vs-whyloom/scripts/whyloom_adapter.py \
  --dry-run --case-id SMOKE-CLAUDE-WHYLOOM --sandbox <SANDBOX>

python experimentos/graphify-vs-whyloom/scripts/whyloom_adapter.py \
  --dry-run --case-id SMOKE-VSCODE-WHYLOOM --sandbox <SANDBOX>
```

- [ ] Os três resultados contêm `actions_executed=0` e `model_calls_executed=0`.
- [ ] Nenhum resultado contém o texto de T11, argumentos de consulta, resposta ou caminho local.
- [ ] Nenhum arquivo foi criado durante o dry-run.

## 4. Consulta local opcional, ainda sem modelo

Somente depois de revisar o escopo local, o operador pode autorizar uma consulta read-only. Essa ação não é obrigatória para preparar G04 e não conta como smoke:

```bash
python experimentos/graphify-vs-whyloom/scripts/whyloom_adapter.py \
  --execute-local --authorize-local-read-only \
  --case-id SMOKE-COPILOT-WHYLOOM --sandbox <SANDBOX> \
  --timeout-seconds 60
```

- [ ] Revisar o registro sanitizado e os artefatos brutos fora do Git.
- [ ] Verificar se houve escrita inesperada; o adaptador não declara essa revisão automaticamente.
- [ ] Não repetir timeout, JSON inválido ou resposta insatisfatória automaticamente.
- [ ] Não promover `local_query_status=passed` a smoke aprovado.

## 5. Autorização e preflight de G04

Usar uma cópia local ignorada do manifesto, nunca o template público para valores reais:

```bash
cp powerbi-models/analysis/g04-readiness.json \
  experimentos/graphify-vs-whyloom/.sandboxes/g04-readiness.local.json
python powerbi-models/validate-g04-readiness.py \
  --manifest experimentos/graphify-vs-whyloom/.sandboxes/g04-readiness.local.json \
  --no-write
```

- [ ] Aprovar expressamente `smoke-model-access`, com texto, escopo e data registrados fora do Git público.
- [ ] Aprovar o processamento do código e dos prompts pelos provedores escolhidos.
- [ ] Fixar modelo, orçamento, limite de tokens quando disponível e timeout para cada harness.
- [ ] Confirmar login humano sem copiar credenciais para o chat ou para os registros.
- [ ] Confirmar HOME/profile descartável e ausência de skills pessoais.
- [ ] Confirmar somente a skill Whyloom nos três casos Whyloom; nenhuma skill candidata no baseline.
- [ ] Confirmar MCP vazio ou somente integrações expressamente aprovadas.
- [ ] Confirmar leitura, busca nativa, `history-search` e consulta Whyloom read-only; negar escrita, instalação, deploy, commit e push.
- [ ] Manter VS Code em modo interativo-assistido, com workspace/chat novo e cronometragem manual.

A autorização de modelo não inclui `cleanup`, `pilot-execution`, deploy ou alteração do aplicativo publicado.

## 6. Matriz dos nove smokes

| Caso | Harness | Condição | Tarefa | Modo | Estado inicial |
|---|---|---|---|---|---|
| SMOKE-COPILOT-BASELINE | Copilot CLI | baseline | T04 | headless | planned-not-executed |
| SMOKE-COPILOT-GRAPHIFY | Copilot CLI | Graphify | T04 | headless | planned-not-executed |
| SMOKE-COPILOT-WHYLOOM | Copilot CLI | Whyloom | T11 | headless | planned-not-executed |
| SMOKE-CLAUDE-BASELINE | Claude Code | baseline | T04 | headless | planned-not-executed |
| SMOKE-CLAUDE-GRAPHIFY | Claude Code | Graphify | T04 | headless | planned-not-executed |
| SMOKE-CLAUDE-WHYLOOM | Claude Code | Whyloom | T11 | headless | planned-not-executed |
| SMOKE-VSCODE-BASELINE | VS Code Copilot | baseline | T04 | assistido | planned-not-executed |
| SMOKE-VSCODE-GRAPHIFY | VS Code Copilot | Graphify | T04 | assistido | planned-not-executed |
| SMOKE-VSCODE-WHYLOOM | VS Code Copilot | Whyloom | T11 | assistido | planned-not-executed |

A preferência pelo Whyloom não elimina os outros seis casos: eles continuam necessários para detectar regressões e evitar uma decisão enviesada.

## 7. Evidência mínima por smoke real

- [ ] ID, harness, condição, tarefa, modo, versões e hashes de manifests.
- [ ] UUID de sessão nova e confirmação de que nenhuma conversa foi reutilizada.
- [ ] Início, fim, status e tempo; timeout é terminal.
- [ ] Uso disponível; métricas ausentes como `null` e listadas em `metric_gaps`.
- [ ] Hash da resposta mantida fora do Git; nenhum prompt, resposta, SQL, linha de dado ou segredo no registro.
- [ ] Flags de segurança, ledger de retry de infraestrutura e revisão de escrita inesperada.
- [ ] `example=false` somente para uma execução real autorizada.
- [ ] `campaign_results_allowed=false` e nenhum resultado promovido às 144 execuções.

## 8. Limpeza e encerramento

- [ ] Solicitar autorização `cleanup` separada.
- [ ] Encerrar processos, watchers e sessões identificados nos manifests.
- [ ] Revisar integrações antes de removê-las; não apagar arquivos fora da lista aprovada.
- [ ] Confirmar que repositório principal, configurações pessoais e app publicado não mudaram.
- [ ] Preservar somente evidência sanitizada aprovada.
- [ ] Obter revisão humana do `smoke_readiness_report`.
- [ ] Manter a campanha bloqueada até autorização `pilot-execution` separada.

## 9. Decisão final

- [ ] Executar as 108 execuções obrigatórias e 36 repetições somente após os smokes e a autorização da campanha.
- [ ] Realizar revisão cega sem condição, candidato, harness, modelo ou `run_id`.
- [ ] Comparar pares equivalentes e declarar cobertura perdida.
- [ ] Confirmar se o Whyloom evitou pelo menos uma violação ou investigação repetida e se sua curadoria é proporcional.
- [ ] Registrar ADR de adoção, ou registrar que o ganho não compensa; a preferência inicial não pode decidir automaticamente.
