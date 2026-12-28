# Evidências — Power BI as Code

**Atualizado em:** 23 de dezembro de 2026
**Escopo:** somente fixture PBIP integralmente sintética, em macOS, Docker Linux/arm64 e runner Windows, sem MCP e sem Power BI Desktop.

## Resultado atual

Os cenários **P0 / ENV-03** (macOS), **P0 / ENV-09** (Docker Linux/arm64) e **P0 / ENV-01** (runner Windows) estão `passed` para validação estrutural. O comando reproduzível do cenário macOS é:

```bash
cd app
npm run test:powerbi:as-code
```

A execução usa `app/fixtures/powerbi-as-code/`, cria cópias e evidências sob `artifacts/powerbi-as-code/`, diretório local ignorado pelo Git, e não acessa relatórios empresariais.

| Verificação | Estado | Evidência observada |
|---|---|---|
| Preflight PBIP/PBIR/PBISM | `passed` | Ponteiros sintéticos, `version.json`, vínculo relatório → modelo e versões obrigatórios; ausência de `definition.pbir` bloqueia antes da cópia |
| Baseline e fingerprint estrutural | `passed` | Divergências bloqueiam antes da criação da cópia |
| Adição de medida DAX em TMDL | `passed` | `Sales[Total Sales] = SUM(Sales[Amount])` lida novamente pelo parser |
| Atualização de medida existente | `passed` | Expressão substituída com `expectedExpression`; propriedades não relacionadas preservadas |
| Adição de cartão PBIR | `passed` | Um cartão em `Overview`, referenciando a medida no JSON PBIR e na leitura estrutural |
| Diff cirúrgico | `passed` | Somente o TMDL da tabela e o `visual.json` do novo cartão mudaram no cenário P0 |
| Preservação da origem | `passed` | Manifesto/hash da origem igual antes e depois |
| Idempotência | `passed` | Segunda execução retorna `alreadyApplied=true`, sem duplicar artefatos ou alterar o hash |
| Rollback | `passed` | Cópia removida somente com hash igual à evidência; origem preservada |
| Conflito e path traversal | `passed` | Alteração fora do escopo e segmentos como `../` são rejeitados sem escrita |
| Regressão do aplicativo | `passed` | 215/215 testes em ENV-03/ENV-09 e 216/216 em ENV-01; lint e build aprovados |
| Auditoria de dependências | `passed` | `npm audit`: zero vulnerabilidades conhecidas |

A suíte adicionou nove testes em `app/server/powerbi-as-code.test.ts`, cobrindo sucesso, alteração de indicador, falhas de baseline, duplicação, página ausente, limites do cartão, conflito de arquivo ou de conteúdo autorizado, rollback e preflight de projeto incompleto.

### Estrutura mínima da fixture

A fixture agora inclui `Synthetic.pbip`, `Synthetic.Report/definition.pbir`, `Synthetic.SemanticModel/definition.pbism` e `Synthetic.Report/definition/version.json`. O PBIR usa `datasetReference.byPath` para `../Synthetic.SemanticModel`; o cartão inclui `field.Measure`, além de `queryRef`, na projeção. Propriedades fictícias que não pertenciam aos schemas foram removidas ou substituídas por propriedades/anotações documentadas.

Esses arquivos foram alinhados às propriedades obrigatórias publicadas pela Microsoft. O preflight próprio verifica existência, JSON, campos obrigatórios e vínculos locais, mas **não é um validador JSON Schema integral nem substitui o Power BI Desktop**. Referências oficiais:

- [Power BI Desktop projects (PBIP)](https://learn.microsoft.com/en-us/power-bi/developer/projects/projects-overview)
- [Power BI Desktop project report folder](https://learn.microsoft.com/en-us/power-bi/developer/projects/projects-report)
- [Power BI Desktop project semantic model folder](https://learn.microsoft.com/en-us/power-bi/developer/projects/projects-dataset)
- [Schemas JSON oficiais da Microsoft](https://github.com/microsoft/json-schemas)

O modelo mantém uma única tabela sem `ref table`: a documentação TMDL informa que itens não referenciados são acrescentados à coleção e que coleções com um único item não emitem `ref` na serialização.

## Validação complementar ENV-09 — Docker Linux/arm64

Em 23 de dezembro de 2026, uma cópia limpa de `app/`, `melhoria-continua/` e `.github/` foi validada em container **Linux/arm64**, sem MCP/Desktop, com Docker **29.6.2**, Node.js **22.24.0** e a imagem `node:22-bookworm-slim` resolvida para `sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e`.

```bash
docker run --rm --platform linux/arm64 -v "$PWD:/src:ro" -w /work node:22-bookworm-slim bash -lc 'cp -a /src/app /src/melhoria-continua /src/.github /work/ && cd /work/app && node --version && npm ci && npm test && npm run lint && npm run build && npm audit && POWERBI_AS_CODE_SCENARIO=ENV-09 npm run test:powerbi:as-code'
```

Nesta máquina foi necessário acrescentar `--config "$PWD/artifacts/docker-public-config"` ao comando Docker, apontando para uma configuração temporária `{"auths":{}}`, porque o auxiliar `docker-credential-desktop` não estava disponível. A configuração global do Docker não foi alterada. A primeira tentativa parou antes de baixar a imagem; a segunda alcançou 210/212 testes porque o pacote temporário omitia `.github/`. A execução final, com o pacote corrigido, concluiu:

- **215/215 testes**, lint e build aprovados;
- `npm audit` com zero vulnerabilidades conhecidas;
- ENV-09 com estrutura, diff, idempotência e rollback `passed`;
- evidência local completa em `artifacts/docker-env09-validation.log`.

Essas tentativas de preparação não são regressões do aplicativo. O log final tem código de saída zero. Docker Linux/arm64 complementa a portabilidade, mas **não é ENV-01/Windows, ENV-06/Desktop nem ambiente corporativo**.

O harness aceita `POWERBI_AS_CODE_SCENARIO=ENV-01`, `ENV-03` ou `ENV-09`; o padrão continua ENV-03. A variável identifica o cenário pretendido e precisa ser acompanhada das versões/plataforma observadas, não sendo prova independente do ambiente.

## Validação ENV-01 — Windows sem MCP

Em 23 de dezembro de 2026, o workflow `.github/workflows/powerbi-windows.yml` executou o PR #11, commit `e39e38d`, em runner Windows real do GitHub Actions, no [run 51461070692](https://github.com/gustocezar/databricks-text-to-dashboard-research-clean/actions/runs/51461070692).

| Item | Observado |
|---|---|
| Sistema | Windows NT 10.0.26100.0, x64, imagem `win25-vs2026` / `20261213.340.1` |
| Ferramentas | Node.js 22.24.0 e PowerShell 7.6.11 |
| Regressão | **216/216 testes**, nenhum pulado; lint e build aprovados |
| Auditoria | `npm audit` com zero vulnerabilidades conhecidas |
| P0 sintético | `scenarioId=ENV-01`, `platform=win32`, `status=passed`; estrutura, diff cirúrgico, leitura de retorno, idempotência, rollback e origem preservada |

A primeira execução, no run `51435811161`, terminou com 213/216 testes e não chegou ao P0. As três falhas vinham de premissas do harness sobre quebras de linha CRLF e encerramento de processos; a correção não alterou o produto nem pulou testes e está registrada em CI-002.

Uma execução posterior, no run `51464067062`, teve 215/216 testes: o encerramento do assistente no Windows falhou de forma intermitente e o P0 não rodou. O harness foi corrigido e ganhou um teste próprio, sem alterar o produto; o resultado mais recente é o do check ENV-01 no PR #11. O artefato `powerbi-env01-windows-evidence` fica no run por 14 dias.

O runner é uma máquina Windows limpa e temporária. Ele não tem Power BI Desktop nesta validação e **não comprova ENV-06, DAX, números, aparência, RLS nem uma máquina corporativa**.

## Validação com a biblioteca oficial da Microsoft

Em 23 de dezembro de 2026, antes de ENV-06, a fixture e a cópia P0 foram abertas com `TmdlSerializer`, do pacote `Microsoft.AnalysisServices` 19, e os JSONs foram conferidos com os schemas publicados pela Microsoft.

| Item | Antes | Depois da correção |
|---|---|---|
| TMDL da fixture e da cópia P0 | recusado: nome de medida com espaço sem aspas | aceito, com as duas medidas |
| Descrição gerada como `description:` | recusada: propriedade não suportada | aceita como `///` antes da medida |
| JSONs de PBIP, PBIR e PBISM | nenhum erro de schema | nenhum erro de schema |

Portanto, os resultados `passed` anteriores de ENV-01, ENV-03 e ENV-09 comprovavam apenas a leitura pelo parser do projeto, que é mais tolerante; aquela cópia seria recusada pela biblioteca da Microsoft. O caso está registrado em PBI-009. Essa verificação foi manual e não faz parte da CI. Ela não substitui a abertura no Desktop.

## Ampliação P2: dados e visuais

Em 24 de dezembro de 2026 o escritor passou a cobrir, na fixture sintética:

| Grupo | Suportado | Fora desta fatia |
|---|---|---|
| Dados | tabela nova com linhas digitadas (até 500), coluna calculada de uma linha, relacionamento muitos para um | conexão com fontes, Power Query livre, hierarquias, alteração ou remoção do que já existe |
| Visuais | cartão, barras, colunas, linhas, tabela, matriz e segmentação | filtros, temas, bookmarks, interações, combinados, mapas e visuais personalizados |

O changeset `p2-synthetic` usa todas as operações novas de uma vez. O resultado foi `passed` em estrutura, leitura de retorno, repetição sem duplicar e rollback. A cópia foi aceita pelo `TmdlSerializer` (`Microsoft.AnalysisServices` 19) e os JSONs não tiveram erros nos schemas publicados. Os schemas não validam se cada papel de campo (`Category`, `Y`, `Rows`…) é o esperado pelo tipo de visual; isso só o Desktop confirma.

O preflight bloqueia, sem escrever: campo inexistente, coluna onde o visual exige medida e vice-versa, nome repetido, tipos diferentes no relacionamento, chave vazia ou repetida em tabela nova e caminho ambíguo entre tabelas. Em tabela já existente a unicidade da chave não é lida e aparece como aviso na evidência.

A repetição de um changeset com várias medidas na mesma tabela também foi corrigida: antes, cada medida era comparada sozinha e a segunda execução acusava conflito falso.

## ENV-06: Power BI Desktop

Em 23 de dezembro de 2026 (horário de Brasília), os três projetos do kit foram abertos no Power BI Desktop 2.161.851.0, no Windows. Eles abriram, mas **falharam ao atualizar os dados**. Os dois defeitos estavam na fixture, não nos visuais gerados, e estão registrados em PBI-012.

| Defeito | Efeito no Desktop | Correção |
|---|---|---|
| `model.tmdl` sem `defaultPowerBIDataSourceVersion: powerBI_V3` | recusa a atualização: "não há suporte para a versão do modelo" | propriedade incluída; projeto sem ela agora gera aviso na evidência |
| Fonte M de `Sales` sem tipo de coluna | `SUM` falha com "valores do tipo String" | coluna declarada como `Currency.Type` |

O teste foi repetido na mesma versão do Desktop com um kit gerado da fixture corrigida, sem ajuste manual:

| Projeto | Resultado |
|---|---|
| Fixture original | abre sem o aviso de formato; a atualização dela não foi executada |
| P0 | atualiza; cartão 60,00; consulta DAX devolve 60 e 60 |
| P2 | atualiza; os sete tipos de visual mostram os valores esperados; "Alta" muda o cartão para 50,00 |

ENV-06 está `passed` para esses dados sintéticos. Os arquivos continuaram idênticos aos do kit depois do teste.

A biblioteca `TmdlSerializer` e os schemas aceitavam o projeto com os dois defeitos: eles validam o formato, não a atualização.

## O que esta evidência não comprova

| Verificação | Estado |
|---|---|
| Abertura, atualização, DAX, números e visuais no Desktop | `passed` em ENV-06, somente com a fixture sintética |
| RLS/OLS, refresh agendado e desempenho | `not-run` |
| MCP e ambiente corporativo | `not-run` |
| Relatórios reais PBI-A/B/C/D | `not-run` |

TMDL/PBIR legível pelo parser não garante abertura no Desktop nem equivalência visual ou numérica. A fixture contém dados fictícios mínimos, mas os valores conferidos em ENV-06 não homologam DAX de relatórios reais.

## Capacidade implementada

- `app/shared/powerbi-changeset.ts`: contrato `PowerBIChangeSet` v1, validado e com operações `add-measure`, `update-measure`, `add-card`, `add-visual`, `add-column`, `add-table` e `add-relationship`.
- `app/server/powerbi-as-code.ts`: biblioteca local explícita, sem endpoint público, para preflight dos ponteiros, manifesto, hashes, cópia, escrita atômica, leitura de retorno, diff, idempotência e rollback.
- `app/server/powerbi-as-code-render.ts`: geração do texto TMDL e dos JSONs PBIR.
- `app/scripts/validate-powerbi-as-code.mjs`: cenários P0 e P2 reproduzíveis e evidência local, com identificação explícita de ENV-01/ENV-03/ENV-09.
- `app/scripts/powerbi-as-code-scenario.mjs`: validação do rótulo de ambiente e três regressões para padrão, cenários aceitos e valores inválidos.
- `app/fixtures/powerbi-as-code/`: fixture sintética mínima, sem credenciais ou dados empresariais.

O escritor não usa os serializers do pacote TMDL que estava com aviso de possível perda de conteúdo. Ele altera somente o trecho autorizado ou cria os arquivos previstos no changeset e rejeita diff fora do escopo. A atualização de uma expressão TMDL multilinha existente permanece bloqueada; o caso suportado nesta fatia é expressão original de linha única.

## Recriação de dashboards no Power BI

A capacidade atual **não é recriação completa de dashboards**. Ela acrescenta dados, medidas e sete tipos de visual a um PBIP existente e atualiza expressões de medida, sempre a partir de um changeset explícito. Este escritor não lê um dashboard de origem. Copiar um relatório inteiro a partir do PBIX é outro caminho: [Recriar, alterar e homologar](POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md).

A recriação controlada exige incrementos posteriores para filtros, temas, bookmarks, interações e demais visuais. Cada tipo precisa de fixture, schema/validação, leitura de retorno, diff e inspeção no Desktop. Recurso não suportado deve permanecer `blocked` ou `not-run`, sem fallback destrutivo.

## Próximos gates obrigatórios

1. **ENV-06 — Windows + Desktop:** `passed` com a fixture sintética; repetir a cada novo tipo de visual ou dado.
2. **ENV-05 — MCP bloqueado:** confirmar que o caminho por arquivos continua funcional sem contornar política.
3. **P2 — camada de relatório:** a primeira ampliação passou em ENV-06; faltam filtros, temas e interações. Não tratar como conversor completo.
4. **P4 — arquivos do usuário:** somente depois dos gates sintéticos, usar cópias PBIP exportadas e aliases PBI-A/B/C/D. PBIX/PBIT originais continuam somente leitura.

O estado completo dos demais ambientes permanece em `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`.
