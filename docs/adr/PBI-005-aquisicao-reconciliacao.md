# ADR PBI-005 — aquisição governada e reconciliação de valores

**Status:** proposto, não aprovado para execução
**Data:** 2026-12-20
**Backlog:** B1
**Depende de:** A1, escopo do piloto, decisões de domínio, segurança e consentimento Microsoft quando houver rota online

## 1. Contexto

Os quatro PBITs fornecem estrutura e `containsData=false`. A matriz atual compara evidências fornecidas, mas não adquire autonomamente os valores exibidos no Power BI nem executa DAX ou Power Query. O endpoint `/api/powerbi/online` permanece deliberadamente em `501 POWERBI_ONLINE_NOT_CONFIGURED`.

Há 20 decisões humanas pendentes em A1, incluindo 17 tabelas compartilhadas, duas medidas divergentes e o recorte do piloto. Sem essas decisões não existe um conjunto legítimo de medidas e contextos para automatizar.

## 2. Decisão proposta

Adotar um **envelope canônico de aquisição e evidências**, com adaptadores independentes para origem e destino e uma política de cobertura que impeça execução fora do subconjunto aprovado.

A rota online Power BI/Fabric com OAuth por usuário é a candidata preferencial para o piloto conectado. Extração VertiPaq, automação do Power BI Desktop e `pbixray` ficam fora do caminho padrão e só podem ser avaliadas por ADR e autorização próprios. Nenhuma dessas rotas está implementada ou selecionada por este documento.

O adaptador manual atual continua disponível para evidências controladas, mas não será renomeado como aquisição autônoma.

## 3. Componentes

1. **Scope policy:** recebe somente `baselineId`, `sourceFingerprint`, indicadores e contextos aprovados em A1. Rejeita objetos desconhecidos e mudança de baseline.
2. **Source adapter:** adquire o valor original e metadados de execução sem alterar o modelo. A variante online exige OAuth Microsoft, consentimento e permissões efetivas.
3. **Target adapter:** executa separadamente o destino escolhido em A2. Nunca recebe `sourceValue` como entrada nem como parâmetro de consulta.
4. **Context guard:** fixa página, visual, indicador, filtros, período, timezone, moeda, granularidade, identidade e versão das regras.
5. **Evidence store:** conserva proveniência e hashes em repositório autorizado; brutos ficam fora do Git e segredos fora dos artefatos.
6. **Reconciliation engine:** reutiliza a matriz existente para tolerâncias, diagnóstico, `pending`, `divergent`, `not-applicable` e `approved-scope`.
7. **Coverage ledger:** registra cada capacidade como suportada, pendente, bloqueada ou não aplicável. Ausência de suporte produz `null`, nunca zero ou valor inferido.

## 4. Contrato mínimo proposto

Cada observação futura precisa acrescentar, sem quebrar o contrato V1 atual:

- `evidenceId`, `baselineId`, `sourceFingerprint`, `indicatorId` e `attempt`;
- `sourceAdapter`, `targetAdapter`, `sourceExecutionId` e `targetExecutionId`;
- contexto estruturado de filtros/período/moeda/timezone/granularidade;
- identidade ou referência pseudonimizada e política RLS/OLS aplicável;
- timestamps, duração, tolerâncias e versões dos adaptadores;
- `sourceValue` e `targetValue` observados independentemente;
- `coverageStatus`, `diagnosis`, `provenanceHash` e motivo de qualquer `null`.

A migração do contrato deve ser versionada e validada. O modelo V1 existente continua aceito para evidências manuais, sem receber silenciosamente metadados fictícios.

**Incremento local em 20/12/2026:** `app/shared/powerbi-evidence-v2.ts` implementa o contrato V2, scope policy, context guard, reconciliação por cobertura e criação de um pedido de destino sem valor ou execução da origem. As regressões sintéticas estão em `app/server/powerbi-evidence-v2.test.ts`. O V1, a interface e o endpoint 501 permanecem inalterados; nenhum adaptador online ou aquisição real foi implementado.

**Incremento local em 22/12/2026:** `app/shared/independent-reconciliation.ts` e `npm run reconcile:table` permitem comparar exports tabulares independentes, com hashes de consulta/contexto, schema, multiplicidade, chaves opcionais e tolerâncias. O relatório omite os valores das linhas. O harness não executa SQL nem adquire origem/destino; serve P1-GEN-15/17 e P1-PBI-06 somente depois que adaptadores autorizados produzirem as evidências reais.

## 5. Fluxo e invariantes

1. Validar escopo e fingerprint antes de autenticar ou consultar.
2. Confirmar cobertura do indicador e do contexto; se não houver suporte, registrar pendência sem executar uma aproximação.
3. Adquirir origem e destino em chamadas isoladas, com timeout, limites e logs redigidos.
4. Validar que os contextos e a baseline coincidem antes de comparar.
5. Calcular diferença e tolerância sem copiar valores entre lados.
6. Em divergência, classificar hipótese e exigir nova execução do destino; não tentar até passar.
7. Aprovar somente o escopo coberto e manter exclusões explícitas.

**Invariantes proibitivos:** PAT ou service principal compartilhado como atalho, token em log/HTML/JSON, SQL arbitrário fora do fluxo governado, união de contextos, `null → 0`, dados sintéticos apresentados como reais e promoção automática de `approved-scope` para toda a migração.

## 6. Falhas e respostas

| Condição | Estado exigido | Ação |
|---|---|---|
| OAuth não configurado/consentimento ausente | `blocked-authorization` | Manter 501/rota desabilitada; solicitar configuração humana |
| 401/sessão expirada | `pending-auth` | Renovar pelo fluxo autorizado ou pedir login; não contornar |
| 403/permissão negada | `blocked-permission` | Identificar objeto/permissão; não usar identidade mais privilegiada |
| 429/5xx/timeout | `pending-retryable` | Respeitar backoff e limite; nenhum retry de qualidade |
| Resultado vazio | `pending-evidence` ou valor observado conforme contrato da API | Distinguir vazio de zero e de falha |
| Medida/recurso não suportado | `not-supported` com valor `null` | Ampliar cobertura somente por incremento revisado |
| Contexto/baseline diferente | `divergent-evidence` | Rejeitar a comparação |
| Divergência numérica | `divergent` | Diagnosticar, corrigir destino e executar nova evidência |

## 7. Testes necessários

- Contrato V1/V2, fingerprint, limite de observações e metadados obrigatórios.
- Prova de independência: alterar `sourceValue` não pode alterar a execução do destino.
- Ausência, zero, vazio, `null`, tolerância absoluta/relativa e valores não finitos.
- Filtros, timezone, moeda, granularidade e identidade divergentes rejeitados.
- OAuth/consentimento, 401, 403, 429, timeout, 5xx e logs sem segredos.
- Cobertura parcial e expressões DAX/Power Query não suportadas.
- Evidência real original/destino para cada indicador do recorte aprovado.

Testes locais de contrato são pré-requisitos, não evidência de aquisição real.

## 8. Alternativas consideradas

- **Somente transcrição manual:** já funciona como contorno, mas não atende aquisição autônoma e aumenta risco operacional.
- **Automação Desktop/VertiPaq como padrão:** adiciona dependência de sistema, formato binário e credenciais locais; fica fora da rota preferencial.
- **Consultar apenas o destino e copiar a origem:** rejeitada porque elimina a reconciliação independente.
- **Avaliador DAX universal próprio:** rejeitado para V1; cobertura deve ser explícita e incremental.

## 9. Gates para mudar o status

1. A1 aprovado para o recorte e A2 define origem/destino.
2. Segurança aprova OAuth, consentimento, escopos, retenção e identidades.
3. Matriz de suporte marca o subconjunto do piloto como executável.
4. Adaptadores e testes de contrato implementados com feature flag desabilitada por padrão.
5. Autorização online específica e login humano concluídos.
6. Evidências reais repetíveis e revisão de segurança/valores aprovam somente o recorte.

Até lá, PBI-005 permanece aberto e B1 não pode ser marcado como concluído.

## 10. Artefatos relacionados

- `powerbi-models/analysis/matriz-suporte-aquisicao.json`
- `powerbi-models/analysis/fila-decisoes-negocio.json`
- `repo/app/shared/powerbi-validation.ts`
- `repo/app/server/app.ts`
- `repo/docs/POWERBI-PARA-DATABRICKS.md`
