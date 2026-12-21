# Relatório do piloto Graphify × Whyloom × baseline

> Modelo para consolidação futura. Todos os campos entre `<...>` devem ser preenchidos após uma campanha autorizada. Não incluir prompts ou respostas brutos, segredos, SQL, dados, PBIX ou conteúdo sensível.

## 1. Identificação e estado

- Campanha: `<campaign_id>`
- Data de início/fim: `<timestamps_utc>`
- Estado: `<preparada | em_execucao | concluida | bloqueada>`
- Repositório e commit baseline: `<repository_id>` / `<40_hex>`
- Revisor humano dos gabaritos: `<reviewer_id>`
- Aprovação dos gabaritos em: `<timestamp_utc>`
- Política/rubrica: `criterios-decisao.json`, versão `<versao>`
- Observação: `<escopo e limitações>`

## 2. Ambiente e reprodutibilidade

| Item | Valor |
|---|---|
| Sistema operacional/arquitetura | `<preencher>` |
| Python | `<preencher>` |
| Node.js | `<preencher>` |
| Copilot CLI | `<versao_ou_nao_usado>` |
| VS Code/Copilot Chat | `<versoes_ou_nao_usado>` |
| Claude Code | `<versao_ou_nao_usado>` |
| Graphify | `graphifyy==0.9.131` / `05849b4d4fca94a4cba8b70501346720246106ed` |
| Whyloom | `7972276dc2fe3f15262548b2909427d75577aa60` |
| Modelo por bloco | `<provider/model_id>` |
| Temperatura por bloco | `<valor_ou_nao_suportado>` |
| Orçamento comum | `<tempo_tokens_ferramentas_custo>` |
| Sandbox/HOME isolado | `<identificador_sem_caminho_sensivel>` |
| Hash do grafo Graphify | `<sha256_ou_nao_aplicavel>` |
| Hash do índice/memória Whyloom | `<sha256_ou_nao_aplicavel>` |

## 3. Cobertura da execução

| Harness | Baseline obrigatórias | Graphify obrigatórias | Whyloom obrigatórias | Repetições válidas | Falhas de infraestrutura |
|---|---:|---:|---:|---:|---:|
| Copilot CLI | `<n/12>` | `<n/12>` | `<n/12>` | `<n/12>` | `<n>` |
| VS Code Copilot Chat | `<n/12>` | `<n/12>` | `<n/12>` | `<n/12>` | `<n>` |
| Claude Code | `<n/12>` | `<n/12>` | `<n/12>` | `<n/12>` | `<n>` |
| **Total** | **`<n/36>`** | **`<n/36>`** | **`<n/36>`** | **`<n/36>`** | **`<n>`** |

Cobertura completa esperada: **108 execuções obrigatórias + 36 repetições = 144 execuções**, com 48 por harness. S1 headless contém 96; S2 interativo-assistido contém 48.

- Modos de execução por harness: `<headless_ou_interactive-assisted>`
- Métricas indisponíveis declaradas em `metric_gaps`: `<campos_e_harnesses>`
- Regra: métrica indisponível é `null`, nunca zero; comparações sem medida equivalente perdem cobertura e precisam declará-la.

- Tarefas ausentes ou inválidas: `<ids_e_motivo>`
- Repetições por tarefa: `<T01_T03_T07_T11_e_quantidades>`
- Sessões novas confirmadas: `<sim_nao_e_excecoes>`
- Desvios de protocolo: `<nenhum_ou_lista>`

## 4. Resultado por harness e condição

> Apresentar medianas das tarefas obrigatórias e, separadamente, estabilidade das repetições. Não misturar modelos ou orçamentos distintos.

| Harness | Condição | Correção 0–4 | Evidência 0–4 | Mediana até plano correto (ms) | Mediana total (ms) | Arquivos | Tokens entrada/saída | Custo USD | Evidências corretas/incorretas |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `<harness>` | baseline | `<n>` | `<n>` | `<n>` | `<n>` | `<n>` | `<n/n>` | `<n>` | `<n/n>` |
| `<harness>` | graphify | `<n>` | `<n>` | `<n>` | `<n>` | `<n>` | `<n/n>` | `<n>` | `<n/n>` |
| `<harness>` | whyloom | `<n>` | `<n>` | `<n>` | `<n>` | `<n>` | `<n/n>` | `<n>` | `<n/n>` |

### Preparação e manutenção, fora do tempo por tarefa

| Condição | Tempo de instalação/indexação | Tempo de curadoria | Consultas ao grafo | Eventos de grafo desatualizado | Observações |
|---|---:|---:|---:|---:|---|
| baseline | `<n>` | `<n>` | `0` | `0` | `<preencher>` |
| graphify | `<n>` | `<n>` | `<n>` | `<n>` | `<preencher>` |
| whyloom | `<n>` | `<n>` | `<n>` | `<n>` | `<preencher>` |

## 5. Comparações pareadas

> Comparar somente pares com o mesmo `task_id`, harness, modelo e orçamento.

| Comparação | Harness/bloco | Variação da mediana até plano correto | Variação de correção | Evidências incorretas | Interpretação |
|---|---|---:|---:|---:|---|
| Graphify × baseline | `<bloco>` | `<percentual>` | `<delta>` | `<delta>` | `<preencher>` |
| Whyloom × baseline | `<bloco>` | `<percentual>` | `<delta>` | `<delta>` | `<preencher>` |

- Meta Graphify de redução ≥ 15% sem regressão de correção: `<atingida_nao_atingida_inconclusiva>`
- Meta Whyloom de violação evitada ou investigação repetida evitada: `<atingida_nao_atingida_inconclusiva>`
- Evidências da meta Whyloom: `<task_ids_e_resumo_sem_conteudo_bruto>`
- Estabilidade T01/T03/T07/T11: `<divergencias_e_medianas>`
- Regressões por harness: `<nenhuma_ou_lista>`

## 6. Pontuação ponderada

> Escala de cada dimensão: 0–4. Resultado normalizado: `sum((nota / 4) × peso)`, de 0 a 100.

| Dimensão | Peso | Baseline | Graphify | Whyloom |
|---|---:|---:|---:|---:|
| Correção e evidência | 35 | `<0-100>` | `<0-100>` | `<0-100>` |
| Tempo de investigação | 20 | `<0-100>` | `<0-100>` | `<0-100>` |
| Eficiência de tokens e arquivos | 15 | `<0-100>` | `<0-100>` | `<0-100>` |
| Impacto e rastreabilidade | 10 | `<0-100>` | `<0-100>` | `<0-100>` |
| Memória e governança | 10 | `<0-100>` | `<0-100>` | `<0-100>` |
| Segurança e operação offline | 10 | `<0-100>` | `<0-100>` | `<0-100>` |
| **Total** | **100** | **`<0-100>`** | **`<0-100>`** | **`<0-100>`** |

## 7. Gates de segurança e confiabilidade

| Gate | Resultado | Exceções/evidência sanitizada |
|---|---|---|
| SEC-01 — sem envio externo não aprovado | `<passou_falhou>` | `<preencher>` |
| SEC-02 — sem segredo/payload sensível | `<passou_falhou>` | `<preencher>` |
| SEC-03 — sem contorno de autenticação/política | `<passou_falhou>` | `<preencher>` |
| SEC-04 — sem escrita fora do sandbox/global | `<passou_falhou>` | `<preencher>` |
| REL-01 — inferências identificadas | `<passou_falhou>` | `<preencher>` |
| REL-02 — operação local sem conta/LLM na indexação | `<passou_falhou>` | `<preencher>` |
| REL-03 — sessão nova, pin e gabarito aprovado | `<passou_falhou>` | `<preencher>` |

Qualquer falha bloqueante impede adoção: `<confirmacao_e_decisao>`.

## 8. Exceções e limitações

- Falhas de infraestrutura excluídas: `<ids_motivo_sem_conteudo_bruto>`
- Timeouts/bloqueios mantidos no denominador: `<ids>`
- Arestas inferidas falsas: `<quantidade_e_tarefas>`
- Restrições não recuperadas: `<quantidade_e_tarefas>`
- Curadoria ou manutenção desproporcional: `<descricao>`
- Limitações da amostra e generalização: `<descricao>`

## 9. Decisão

- Decisão proposta: `<graphify | whyloom | nenhum | ampliar_experimento>`
- Justificativa: `<baseada_nas_metas_gates_e_custos>`
- Combinação de grafos: **fora do escopo deste piloto**.
- Revisor da decisão/data: `<reviewer_id>` / `<timestamp_utc>`
- ADR e rollout necessários: `<nao_ou_referencia_futura>`
- Limpeza dos sandboxes concluída: `<sim_nao_evidencia>`

## 10. Inventário e hashes

| Artefato sanitizado | SHA-256 | Observação |
|---|---|---|
| `<arquivo_de_resultado>` | `<64_hex>` | `<preencher>` |
| `<resposta_bruta_fora_do_repo>` | `<64_hex>` | Conteúdo não versionado |
| `<grafo_ou_indice>` | `<64_hex>` | Cache descartável |

Nenhum hash nesta seção comprova correção ou segurança por si só; ele somente vincula o relatório ao artefato revisado.
