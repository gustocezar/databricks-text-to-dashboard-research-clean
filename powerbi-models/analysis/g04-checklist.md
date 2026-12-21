# Checklist executável de G04 — preparação, não execução

**Estado atual:** bloqueado para decisões humanas e autorização `smoke-model-access`.

Este checklist não executa login, prompts, modelos, smokes, campanha, deploy ou limpeza. O estado sanitizado fica em `g04-readiness.json`; valores `null` significam “não informado”.

## 1. Escopo e autorização do proprietário

- [ ] Confirmar que código, prompts e artefatos do experimento podem ser processados pelos provedores escolhidos.
- [ ] Autorizar explicitamente **`smoke-model-access`** para G04 e até nove smokes não mensuráveis de G05.
- [ ] Reconhecer que essa autorização **não inclui** `cleanup`, `pilot-execution`, deploy, commit, push ou alteração do app publicado.
- [ ] Manter respostas e telemetria brutas somente no armazenamento previamente aprovado fora do repositório.

## 2. Decisões obrigatórias por harness

Preencher sem usar `auto` e sem deixar campos em branco. Não há valores padrão presumidos.

| Decisão | Copilot CLI | Claude Code | VS Code Copilot |
|---|---|---|---|
| Modelo fixo | pendente | pendente | pendente |
| Orçamento máximo por execução | pendente | pendente | pendente |
| Limite de tokens, se suportado | pendente | pendente | pendente |
| Timeout em segundos | pendente | pendente | pendente |
| HOME/profile descartável verificado | pendente | pendente | pendente |
| Login humano concluído | pendente | pendente | pendente |
| Permissões mínimas revisadas | pendente | pendente | pendente |
| Skills corretas revisadas | pendente | pendente | pendente |
| MCPs não aprovados desabilitados | pendente | pendente | pendente |

Para VS Code, manter modo interativo-assistido, workspace/chat novo e cronometragem manual. Tokens, custo e tempo automatizado indisponíveis devem permanecer `null` e constar em `metric_gaps`.

## 3. Revisão de segurança antes de liberar

- [ ] Não usar `--allow-all`, `--yolo` ou `--dangerously-skip-permissions`.
- [ ] Não usar `--bare` para contornar autenticação do Claude Code.
- [ ] Confirmar `GRAPHIFY_BACKEND=none` e `GRAPHIFY_QUERY_LOG_DISABLE=1` nos casos Graphify.
- [ ] Conferir que as skills pessoais não serão expostas e que somente a skill candidata esperada estará disponível em cada sandbox.
- [ ] Confirmar MCP vazio ou somente MCPs expressamente aprovados.
- [ ] Confirmar permissões de leitura, busca nativa e `history-search`; candidatos recebem somente suas consultas read-only.
- [ ] Não permitir edição, instalação adicional, deploy, commit ou push durante os smokes.

## 4. Provas necessárias para concluir G04

- [ ] Nove preflights sanitizados, um para cada combinação de harness × condição.
- [ ] Inventário de skills e matriz de permissões.
- [ ] Manifest de modelos, orçamentos, timeouts e limites sem segredos.
- [ ] Evidência de login humano quando necessário, sem tokens ou cookies.
- [ ] Revisão humana de que os nove ambientes continuam isolados e íntegros.

## 5. Critério de desbloqueio

G04 só fica pronto quando o validador local encontrar:

1. G03 íntegro e memória humana aprovada;
2. escopo de processamento aprovado;
3. `smoke_model_access_authorized=true` com texto explícito;
4. modelo, orçamento e timeout válidos para os três harnesses;
5. todos os controles de perfil, skills, MCP, permissões e login marcados após verificação real;
6. zero chamadas de modelo e zero smokes antes da execução autorizada.

Mesmo pronto, G04 não está executado. G05, G06 e a campanha continuam em gates próprios.
