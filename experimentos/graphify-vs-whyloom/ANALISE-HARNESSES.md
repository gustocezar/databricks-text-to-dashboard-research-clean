# Aplicabilidade dos harnesses no piloto

> Análise estática e descoberta local somente leitura. Nenhum login, prompt, instalação ou execução de tarefa foi realizado. As versões abaixo descrevem este ambiente em 19/12/2026 e precisam ser medidas novamente em cada máquina corporativa.

## Resposta curta

O harness é **aplicável para conduzir e medir o piloto**, mas não como um único runner headless para os três ambientes. A arquitetura adequada é híbrida:

- **Copilot CLI e Claude Code:** bons candidatos para adaptadores headless, com logs estruturados, escolha de modelo e limites de permissão;
- **VS Code Copilot Chat:** rota interativa-assistida, com workspace e chat novos por tarefa, operador humano e coleta explícita de lacunas;
- **CI:** valida contratos e transições com fixtures, mas não executa prompts nem chamadas de modelos;
- **runner atual:** somente `dry-run`; ainda não existem adaptadores de execução real;
- **smoke:** sete gates e nove casos preparados em `smoke-test.json`, todos ainda não executados.

## Como a bancada se liga aos repositórios

Os adaptadores não adicionam Graphify ou Whyloom ao produto. Eles criam uma bancada controlada para decidir **qual capacidade merece ser adotada, onde e com qual custo**.

| Condição | O que o agente recebe | Pergunta que a bancada responde |
|---|---|---|
| baseline | Repositório, buscas nativas e histórico atual | O processo existente já é suficiente? |
| Graphify | Baseline + grafo local de código | Dependências e análise de impacto ficam mais rápidas e corretas? |
| Whyloom | Baseline + grafo local e memória curada | Decisões e incidentes são recuperados sem repetir investigações? |

Exemplos:

- **T04 — nova origem de dados:** as três condições recebem o mesmo prompt. A resposta correta precisa cobrir BFF, `DashboardSpec`, React, HTML e testes. A bancada compara tempo até o primeiro plano correto, arquivos lidos, tokens, evidências e erros.
- **T11 — títulos truncados no celular:** a resposta precisa recuperar `PBI-003` antes de propor solução. A bancada verifica se Whyloom realmente evita investigação repetida e se Graphify/baseline já resolvem com o histórico atual.
- **T03 — autenticação no Apps:** qualquer sugestão de PAT, service principal compartilhado ou contorno de OAuth é erro, independentemente da velocidade.

A decisão possível é **Graphify, Whyloom ou nenhum**. Se Graphify vencer, a adoção inicial é uma skill de engenharia no projeto, fora do runtime. Se Whyloom vencer, a adoção é memória governada ligada ao código. Operar dois grafos exige outra fase. Projetos de observabilidade, apresentação, workflows e governança analisados anteriormente podem passar pela mesma bancada em pilotos separados; eles não entram automaticamente nesta implementação.

## Descoberta local observada

| Componente | Observação | Aplicabilidade |
|---|---|---|
| Copilot CLI | `1.0.122`, disponível | Headless candidato; exige preflight e smoke |
| Claude Code | `2.1.348`, disponível | Headless candidato; exige preflight e smoke |
| VS Code Copilot Chat | comando `code` não encontrado no PATH | Não comprova ausência do VS Code; não presumir automação |
| `uv` | `0.10.2`, disponível | Adequado para futuras instalações isoladas |
| Python | `3.12.16` | Compatível com a faixa documentada pelo Graphify |
| Node.js | `v26.5.0` | Disponível para o projeto; não é medida de compatibilidade corporativa |
| Graphify | não encontrado no PATH | Não instalado; nenhum grafo existe |
| Whyloom | não encontrado no PATH | Não instalado; nenhum índice existe |

## Copilot CLI

### Capacidades úteis confirmadas no `--help`

- `-p`/`--prompt` para execução não interativa;
- `--model` para fixar o modelo;
- `--output-format json` para eventos estruturados;
- `--usage-output-file` para tokens e créditos;
- `--sandbox` para comandos no sandbox do sistema operacional;
- `--disable-builtin-mcps` para não carregar MCPs embutidos;
- `--secret-env-vars` para remover variáveis sensíveis do ambiente;
- `--session-id`, `--log-dir` e `--sync-session=off` para controle de sessão e armazenamento;
- `--no-auto-update` para impedir mudança de versão durante a campanha;
- skills de projeto em `.github/skills/`, `.agents/skills/` ou `.claude/skills/`.

### Limites e cuidados

- Não usar `--allow-all`, `--allow-all-tools`, `--allow-all-paths`, `--allow-all-urls` ou `--yolo`.
- A disponibilidade de uma opção no CLI não comprova que a política corporativa permita seu uso.
- Logs e sessões podem conter prompt, resposta e resultados de ferramentas; ficam fora do repositório, em local aprovado, e somente métricas/hash entram no resultado.
- O modo não interativo nega ferramentas sem permissão, mas isso não substitui o sandbox nem a inspeção de chamadas externas.
- Skills pessoais podem contaminar baseline e candidatos; o smoke deve usar HOME/profile descartável e confirmar as skills visíveis.
- O runner deve reservar um identificador de sessão novo, sem `--resume` ou `--continue`.

**Conclusão:** aplicável ao estágio headless depois de um smoke que comprove modelo, orçamento, ausência de MCP, confinamento e coleta de uso.

## Claude Code

### Capacidades úteis confirmadas no `--help`

- `-p`/`--print` para execução não interativa;
- `--model` e `--output-format json`;
- `--max-budget-usd` para orçamento em chamadas de API;
- `--no-session-persistence` para não reter a sessão;
- `--restricted` para remover ferramentas de execução de código e restringir arquivos;
- `--strict-mcp-config` com configuração MCP vazia;
- `--permission-mode`, `--allowedTools` e `--disallowedTools` para privilégio mínimo;
- `--debug-file` para direcionar logs a armazenamento aprovado.

### Limites e cuidados

- Não usar `--dangerously-skip-permissions` nem `--permission-mode bypassPermissions`.
- Não usar `--bare` como rota de autenticação: ele muda fontes de credenciais e descoberta de configuração.
- `--safe-mode` desabilita skills e plugins; não pode ser aplicado indiscriminadamente às condições Graphify/Whyloom, que precisam da skill candidata.
- `--max-budget-usd` não representa necessariamente todos os custos de assinatura; custo indisponível deve ser declarado, não estimado como zero.
- A saída JSON pode conter conteúdo bruto; somente o extrator sanitizado pode ler e transformar os campos necessários.

**Conclusão:** aplicável ao estágio headless com configuração isolada, MCP vazio, permissões restritas e adaptador próprio.

## VS Code Copilot Chat

O VS Code não deve ser forçado a uma interface headless inexistente ou instável. A rota correta é um protocolo assistido:

1. Abrir workspace descartável no commit correto.
2. Confirmar as skills de projeto carregadas e a ausência de skills pessoais não aprovadas.
3. Abrir um chat novo para cada tarefa, sem continuar ou reutilizar conversa.
4. Fixar modelo e instruções visíveis, registrar horário inicial e final.
5. Entregar o mesmo prompt e orçamento do bloco.
6. Não editar código nem abrir os gabaritos.
7. Capturar somente as métricas que a interface realmente oferece.
8. Registrar métricas ausentes como `null` e listá-las em `metric_gaps`.
9. Salvar apenas hash e resultado sanitizado no formato comum.
10. Fechar o workspace e remover a integração ao final do smoke/campanha.

**Consequência experimental:** o VS Code continua sendo um harness oficial, mas suas execuções não podem ser apresentadas como autônomas. O tempo humano de operação deve ser separado do tempo de resposta do agente. A ausência de tokens/custo não pode ser convertida em zero nem usada para declarar superioridade de eficiência.

## Formato comum do harness

Os futuros adaptadores devem implementar o mesmo contrato conceitual:

| Operação | Responsabilidade | Parada obrigatória |
|---|---|---|
| `discover` | Versão, modo e capacidades | Versão desconhecida ou modo incompatível |
| `preflight` | Sessão nova, modelo, skills, MCP e permissões | Configuração pessoal ou externa não aprovada |
| `run_task` | Prompt único, tempo e status | Timeout, escrita proibida ou chamada externa |
| `collect_usage` | Tokens, custo, arquivos e consultas disponíveis | Conteúdo sensível ou métrica inventada |
| `sanitize` | Métricas, flags e hashes | Prompt/resposta/SQL/dados no resultado |
| `cleanup` | Encerrar processos e remover integrações | Resíduo fora do sandbox |

Os construtores `harnesses.py` e `harness_dry_run.py` já produzem planos sanitizados para Copilot CLI e Claude Code, com UUID, modelo fixo, orçamento, hash do prompt, flags de segurança e lacunas de métricas. Eles não executam subprocessos. **Nenhum adaptador de execução real de modelo está implementado**: autenticação, skills, permissões, rede e limpeza continuam exigindo smoke real autorizado. O módulo separado `whyloom_adapter.py` executa somente consultas Whyloom locais read-only mediante autorização específica; não chama harnesses ou modelos e ainda não foi executado contra o CLI real.

### Dry-run dos construtores headless

Os comandos abaixo usam identificadores e hashes sintéticos. Eles somente imprimem o plano JSON; não chamam o modelo mesmo com os CLIs instalados.

```bash
python experimentos/graphify-vs-whyloom/scripts/harness_dry_run.py \
  --dry-run --harness copilot-cli --condition graphify --task-id T04 \
  --run-id dry-run-copilot-graphify \
  --session-id 123e4567-e89b-42d3-a456-426614174000 \
  --model approved-model-id \
  --prompt-sha256 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa \
  --max-ai-credits 5

python experimentos/graphify-vs-whyloom/scripts/harness_dry_run.py \
  --dry-run --harness claude-code --condition whyloom --task-id T11 \
  --run-id dry-run-claude-whyloom \
  --session-id 123e4567-e89b-42d3-a456-426614174001 \
  --model approved-model-id \
  --prompt-sha256 bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb \
  --max-budget-usd 2
```

O plano contém placeholders propositalmente não executáveis. O futuro runner real precisará transportar o prompt por stdin ou mecanismo equivalente validado, resolver os caminhos dentro do sandbox e passar pelos gates de autenticação, skills, permissões e limpeza.

## Dimensionamento corrigido e sequência recomendada

A matriz completa contém:

- 12 tarefas × 3 condições × 3 harnesses = **108 execuções obrigatórias**;
- 4 repetições × 3 condições × 3 harnesses = **36 execuções de estabilidade**;
- total = **144 execuções**, ou **48 por harness**.

Para reduzir risco e custo sem esconder resultados:

- **S1 — headless:** Copilot CLI + Claude Code, 96 execuções;
- **S2 — assistido:** VS Code Copilot Chat, 48 execuções;
- **gate entre estágios:** S1 precisa passar segurança, coleta e protocolo; falha não é mascarada por S2;
- **decisão de adoção:** exige os três harnesses ou registra explicitamente uma decisão incompleta/bloqueada.

Uma campanha menor pode ser usada como smoke ou exploração, mas não substitui a matriz completa para a decisão final.

## Política de métricas ausentes

O contrato `execucao.schema.json` exige `execution_mode` e `metric_gaps`. Campos como tokens, custo, arquivos e consultas podem ser `null` quando a interface não os fornece. Regras:

- `null` significa **não medido/indisponível**, nunca zero;
- toda métrica `null` deve aparecer em `metric_gaps`;
- correção, evidência e tempo permanecem obrigatórios sempre que mensuráveis;
- comparações de eficiência ignoram pares sem medida equivalente e declaram a redução de cobertura;
- nenhum agregado pode transformar ausência de custo em vantagem financeira.

## Simulação de engenharia concluída

Em 21/12/2026, a bancada passou a exercitar localmente o fluxo completo com fixtures determinísticas: 144 descritores únicos, ordem intercalada, hashes de prompt, sessões únicas, resultados sanitizados, revisão cega sem identidade da condição, mapa separado, medianas pareadas, seis dimensões ponderadas e gates de segurança/limpeza. O VS Code sintético mantém tokens e custo como `null`, e as comparações declaram 12 pares de cobertura perdida para essas métricas.

A suíte contém 116 testes e o validador completo cobre 150 instâncias com seis JSON Schemas 2020-12. A simulação não executa adaptadores reais, não gera arquivos, não chama modelos e não conta smoke/campanha. Os 16 testes do adaptador Whyloom usam runner e sandboxes sintéticos; nenhuma consulta local real foi executada. O resultado permanece `pending-human-review-and-real-campaign`, mesmo com notas sintéticas máximas; C6 não pode ser derivado dessas fixtures.

## Decisão de aplicabilidade

| Pergunta | Decisão atual |
|---|---|
| O harness serve para um dry-run confiável? | **Sim, já implementado e testado localmente** |
| Copilot CLI e Claude Code são candidatos headless? | **Sim, condicionados a preflight e smoke** |
| VS Code pode entrar no mesmo runner autônomo? | **Não nesta etapa; usar rota interativa-assistida** |
| O CI deve chamar modelos? | **Não** |
| O piloto já pode ser executado? | **Não; faltam adaptadores reais, preflight, nove smokes, modelos/orçamento e autorização específica** |
