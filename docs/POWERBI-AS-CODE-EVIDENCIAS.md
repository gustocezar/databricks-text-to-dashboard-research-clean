# Evidências — Power BI as Code

**Atualizado em:** 23 de dezembro de 2026
**Escopo:** somente fixture PBIP integralmente sintética, em macOS, sem MCP e sem Power BI Desktop.

## Resultado atual

O cenário local **P0 / ENV-03** está `passed` para validação estrutural. O comando reproduzível é:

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
| Regressão do aplicativo | `passed` | 206/206 testes, lint e build aprovados |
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

## O que esta evidência não comprova

| Verificação | Estado |
|---|---|
| Abertura da cópia no Power BI Desktop | `not-run` |
| Execução do DAX pelo engine do Power BI | `not-run` |
| Reconciliação de números | `not-run` |
| Conferência visual/screenshots no Desktop | `not-run` |
| RLS/OLS, refresh e desempenho | `not-run` |
| Windows, MCP e ambiente corporativo | `not-run` |
| Relatórios reais PBI-A/B/C/D | `not-run` |

TMDL/PBIR legível pelo parser não garante abertura no Desktop nem equivalência visual ou numérica. A fixture contém dados fictícios mínimos, mas nenhum valor é usado para declarar homologação DAX.

## Capacidade implementada

- `app/shared/powerbi-changeset.ts`: contrato `PowerBIChangeSet` v1, validado e com operações `add-measure`, `update-measure` e `add-card`.
- `app/server/powerbi-as-code.ts`: biblioteca local explícita, sem endpoint público, para preflight dos ponteiros, manifesto, hashes, cópia, escrita atômica, leitura de retorno, diff, idempotência e rollback.
- `app/scripts/validate-powerbi-as-code.mjs`: cenário P0 reproduzível e evidência local.
- `app/fixtures/powerbi-as-code/`: fixture sintética mínima, sem credenciais ou dados empresariais.

O escritor não usa os serializers do pacote TMDL que estava com aviso de possível perda de conteúdo. Ele altera somente o trecho da medida ou cria o visual autorizado e rejeita diff fora do escopo. A atualização de uma expressão TMDL multilinha existente permanece bloqueada; o caso suportado nesta fatia é expressão original de linha única.

## Recriação de dashboards no Power BI

A capacidade atual **não é recriação completa de dashboards**. Ela prova uma fatia de modificação estrutural: acrescentar uma medida e um cartão a um PBIP existente, além de atualizar uma expressão de medida.

A recriação controlada exige incrementos posteriores para barras, linhas, tabelas/matrizes, slicers, filtros, temas, bookmarks e interações. Cada tipo precisa de fixture, schema/validação, leitura de retorno, diff e inspeção no Desktop. Recurso não suportado deve permanecer `blocked` ou `not-run`, sem fallback destrutivo.

## Próximos gates obrigatórios

1. **ENV-01 — Windows sem MCP:** repetir a mesma fixture e o mesmo changeset.
2. **ENV-06 — Windows + Desktop:** abrir a cópia, executar consultas DAX controladas, conferir o cartão e capturar screenshots antes/depois.
3. **ENV-05 — MCP bloqueado:** confirmar que o caminho por arquivos continua funcional sem contornar política.
4. **P2 — camada de relatório:** ampliar visuais e interações com casos independentes; não tratar o cartão como conversor completo.
5. **P4 — arquivos do usuário:** somente depois dos gates sintéticos, usar cópias PBIP exportadas e aliases PBI-A/B/C/D. PBIX/PBIT originais continuam somente leitura.

O estado completo dos demais ambientes permanece em `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`.
