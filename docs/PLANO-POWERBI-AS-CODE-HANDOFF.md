# Plano de handoff — Power BI as Code com TMDL, PBIR e evidências

**Data do plano:** 23 de dezembro de 2026

**Destinatário:** próxima LLM ou desenvolvedor que continuará este repositório

**Estado do plano:** aprovado como rota de trabalho; implementação e matriz de testes ainda não executadas

**Estado da matriz em 23/12/2026:** todos os cenários estão `not-run`

> Este documento é um plano, não evidência de funcionamento. Nenhum escritor TMDL/PBIR, integração MCP ou conversor completo Power BI → React/HTML foi implementado por esta alteração documental.

## 1. Missão

Evoluir o laboratório atual de leitura e planejamento para um fluxo **Power BI as Code** reproduzível e auditável:

> PBIP sanitizado → baseline e fingerprint → changeset declarativo → escrita cirúrgica em cópia TMDL/PBIR → validação → diff e hashes → inspeção visual/numérica quando aplicável → rollback → evidência reconciliada.

O primeiro objetivo é pequeno e verificável: **sem MCP e sem Power BI Desktop**, adicionar uma medida DAX e um cartão a uma fixture PBIP sintética, em uma cópia, sem alterar nenhum outro artefato. O caminho principal não pode depender de MCP, pois ele pode estar bloqueado no ambiente corporativo.

Depois dessa fatia vertical, ampliar visuais e regras, comparar ferramentas e sistemas operacionais e, somente com aceite sintético prévio, repetir o processo em cópias exportadas dos relatórios reais do usuário sob aliases sanitizados.

## 2. Ponto de partida verificado

O projeto já possui:

- leitura estrutural de PBIX, PBIT e PBIP, com limites e cobertura explícitos;
- leitura de PBIR, TMDL, medidas, partições, relacionamentos, papéis RLS e linhagem quando legíveis;
- `PowerBIReportSpec`, assessment, baseline e fingerprint;
- fechamento de dependências para migração seletiva;
- planejamento de medidas e colunas adicionais;
- prévia React estrutural e HTML interativo com dados sintéticos;
- reconciliação de evidências estruturais, numéricas e de desempenho;
- plano para alterações em uma cópia PBIP/TMDL.

A lacuna central está em `app/shared/powerbi-migration.ts`: `workingCopy.status` permanece `planned-not-written`. O pacote `@pbip-tools/tmdl-parser` é usado para leitura; seus serializers não são usados. Não há escritor PBIR/TMDL, regravação binária governada de PBIX/PBIT nem reconstrução React/HTML completa com dados reais.

### Decisões arquiteturais

1. **PBIP é a entrada de escrita.** PBIX/PBIT continuam como entradas de análise, dentro da cobertura atual; este plano não promete regravação lossless desses binários.
2. **TMDL representa o modelo semântico; PBIR representa o relatório.** Não misturar as responsabilidades nem tratar MCP de modelagem como editor de páginas/visuais.
3. **O caminho padrão funciona sem MCP.** Arquivos, Git, validadores e testes são a base; MCP é uma variável opcional de comparação.
4. **Embedding não é reconstrução.** `powerbi-client-react` incorpora um relatório Power BI existente; não o converte em componentes React nem gera HTML offline.
5. **Planejar não é aplicar.** O status só deixa `planned-not-written` quando houver cópia escrita, leitura de retorno, diff, validação e evidências reproduzíveis.
6. **Sem promessa de equivalência pela sintaxe.** Um TMDL/PBIR válido não comprova resultado DAX, RLS, refresh, desempenho ou fidelidade visual.

## 3. Não objetivos e limites

- Não alterar, sobrescrever, publicar ou excluir relatórios originais.
- Não prometer recriação genérica e lossless de PBIX/PBIT a partir de fragmentos extraídos.
- Não afirmar migração completa para React/HTML, equivalência DAX ou paridade visual sem evidência específica.
- Não publicar no Power BI/Fabric, Databricks ou outro serviço neste plano local.
- Não criar recursos de nuvem, instalar servidores MCP ou contornar política corporativa.
- Não usar dados sintéticos para validar números de produção.
- Não copiar código de terceiros sem revisar licença, procedência e segurança.
- Não tornar Power BI Desktop, Windows ou MCP pré-requisito do caminho principal.

## 4. Invariantes de segurança, privacidade e Git

Estas regras prevalecem sobre qualquer atalho proposto por uma ferramenta:

1. Seguir `AGENTS.md`; nunca versionar `.env`, tokens, credenciais, cache, dados embutidos ou segredos.
2. Nomes reais de empresa, clientes, workspaces, servidores, bancos, tabelas, usuários e relatórios não podem ir para o Git online.
3. Os quatro relatórios reais serão chamados somente de **PBI-A**, **PBI-B**, **PBI-C** e **PBI-D** em documentação e resultados públicos. O mapa alias ↔ arquivo fica fora do repositório.
4. Fingerprints e especificações de relatórios reais também permanecem locais: mesmo sem nome, podem identificar ou revelar a fonte. Hashes públicos são permitidos somente para fixtures sintéticas.
5. Originais reais são somente leitura. A escrita ocorre exclusivamente em cópias PBIP exportadas, em diretório local fora do Git ou sob `artifacts/`, que é ignorado.
6. Não basta que `*.pbix`, `*.pbit` e `*.pbip` estejam ignorados: uma pasta PBIP contém TMDL, PBIR, JSON e outros arquivos potencialmente sensíveis. Conferir `git status --ignored` e o conteúdo antes de qualquer commit.
7. Fixtures versionáveis devem ser integralmente sintéticas, mínimas e revisadas. Se for necessário versionar um ponteiro `.pbip` de fixture, adicionar exceção pontual no `.gitignore`, nunca liberar PBIP reais.
8. Logs, screenshots, diffs, resultados de ferramentas e prompts podem vazar metadados. Resultados brutos reais ficam fora do Git; somente agregados sanitizados podem ser publicados.
9. Não executar `npx` de pacote desconhecido, script remoto ou servidor MCP sem fixar versão e revisar pacote, licença, permissões, EULA e política do ambiente.
10. Não contornar bloqueio de MCP, proxy, endpoint ou permissão. Registrar `blocked` e usar o caminho sem MCP.
11. Não fazer deploy, publicação, merge na `main` ou operação destrutiva. Commit/push somente na branch autorizada e após revisão de diff e credenciais.
12. Toda execução usa `passed`, `failed`, `blocked` ou `not-run`. `not-run` e `blocked` nunca viram sucesso.

## 5. Arquitetura-alvo

### 5.1 Contrato `PowerBIChangeSet`

Criar um contrato versionado e validado, separado do plano de migração. Forma inicial sugerida, a refinar antes de codificar:

```ts
interface PowerBIChangeSet {
  kind: 'PowerBIChangeSet'
  version: 1
  changesetId: string
  baselineId: string
  sourceFingerprint: string
  operations: Array<
    | { op: 'add-measure'; table: string; name: string; expression: string; formatString?: string; description?: string }
    | { op: 'add-card'; page: string; name: string; measure: string; position: { x: number; y: number; width: number; height: number } }
  >
}
```

Requisitos:

- rejeitar baseline/fingerprint divergentes antes de escrever;
- IDs estáveis, operação idempotente ou conflito explícito, sem duplicação silenciosa;
- validação de nomes, referências, página, tabela, medida, limites e colisões;
- erros estruturados, sem stack ou caminho sensível na resposta pública;
- extensões futuras por novas operações, sem transformar o contrato inicial em um gravador arbitrário de qualquer arquivo.

### 5.2 Pipeline obrigatório

1. Resolver a raiz PBIP e os projetos `.Report` e `.SemanticModel`.
2. Calcular manifesto e hashes da origem sintética; validar o changeset.
3. Criar cópia de trabalho e preservar a origem.
4. Revalidar fingerprint na cópia imediatamente antes da escrita.
5. Aplicar somente as operações autorizadas, com escrita atômica e backup da cópia.
6. Preservar campos desconhecidos, schemas PBIR, encoding e conteúdo não relacionado. Evitar reescrever o projeto inteiro por serializer com risco de perda.
7. Ler novamente os arquivos escritos com parser independente ou segunda etapa de leitura; validar TMDL/PBIR e referências cruzadas.
8. Gerar diff por arquivo, hashes antes/depois e lista de operações aplicadas.
9. Executar validação oficial/estática disponível e inspeção visual quando o cenário permitir.
10. Reconciliar números, RLS e desempenho apenas quando houver evidência real equivalente.
11. Testar rollback e confirmar hash da origem inalterado.
12. Emitir relatório com limites, comandos, versões, SO e estado de cada verificação.

### 5.3 Estrutura sugerida de implementação

Ajustar aos padrões do repositório antes de criar arquivos:

```text
app/shared/powerbi-changeset.ts          # contrato e validação pura
app/server/powerbi-as-code.ts            # aplicação local explícita, sem rota pública inicial
app/server/powerbi-as-code.test.ts       # regressões e falhas de segurança
app/fixtures/powerbi-as-code/            # somente fixture sintética revisada
artifacts/powerbi-as-code/               # cópias, logs e evidências locais; não commitar
docs/POWERBI-AS-CODE-EVIDENCIAS.md       # somente resultados sintéticos ou agregados sanitizados
```

O primeiro incremento deve ser uma biblioteca/CLI local de uso explícito, não um endpoint que permita gravar caminhos arbitrários. Upload e escrita remota ficam fora do P0.

## 6. Fases de implementação

### P0 — fatia vertical sintética, sem MCP e sem Desktop

**Objetivo:** provar escrita mínima e governada em PBIP.

- Criar ou gerar offline uma fixture PBIP mínima, com tabela `Sales`, coluna `Amount` e página `Overview`.
- Changeset único: adicionar `Total Sales = SUM(Sales[Amount])` e um cartão que referencia essa medida.
- Testar primeiro em macOS sem MCP; repetir em Windows sem MCP quando houver máquina.
- Avaliar o scaffold e o validador da CLI oficial de relatório em versão fixada, sem instalação global e sem publicação.
- Fazer diff cirúrgico, leitura de retorno, validação, hashes e rollback.
- Documentar que a execução matemática do DAX não foi comprovada sem engine/Desktop.

**Aceite P0:**

- origem inalterada e cópia reaberta;
- exatamente uma medida e um cartão adicionados;
- nenhum arquivo fora do conjunto esperado modificado;
- TMDL e PBIR válidos nos validadores disponíveis;
- segunda execução não duplica artefatos;
- fingerprint incorreto, medida duplicada, página inexistente e path traversal falham sem escrita;
- testes, lint e build atuais continuam verdes;
- evidências públicas contêm apenas a fixture sintética.

### P1 — governança semântica e impacto

- Incorporar regras TMDL/DAX determinísticas e um **query registry** JSON/CSV para medidas, colunas e consultas de validação.
- Adicionar hashes before/after por arquivo e evidência explícita de somente leitura para ferramentas que apenas analisam.
- Mapear referências e impacto de renomear tabela, coluna ou medida em modelo, visuais, filtros e medidas dependentes.
- Impedir rename/delete quando o fechamento de referências estiver incompleto.
- Validar descrições, format strings, pastas de exibição e comentários sem alterar semântica inesperadamente.
- Em Windows com Desktop, abrir a cópia, executar consultas DAX controladas e comparar resultados com a baseline sintética.

**Aceite P1:** mudança de nome tem diff completo e previsível; uma referência não suportada bloqueia a operação; query registry e resultados são reproduzíveis.

### P2 — camada de relatório e rollback ampliado

Adicionar incrementalmente, cada um com fixture e teste próprios:

- cartões, barras, linhas, tabelas/matrizes e slicers;
- filtros de visual, página e relatório;
- layouts, posições, temas e formatação;
- bookmarks e estados de navegação;
- field parameters e interações somente após spike específico;
- rollback por changeset e detecção de conflito entre branches.

**Aceite P2:** validação estrutural, screenshots antes/depois, revisão de interações e diff limitado ao escopo. Recurso não suportado fica `blocked`, sem fallback destrutivo.

### P3 — dados reais, DAX/RLS e destinos React/HTML

Separar três entregas que não devem ser confundidas:

1. **Aprimorar PBIP:** manter Power BI, alterar TMDL/PBIR e homologar números, DAX, RLS/OLS, refresh e desempenho.
2. **React com Power BI Embedded:** avaliar `powerbi-client-react`, autenticação, permissões e ciclo de vida do relatório incorporado. Não é HTML offline nem conversão de código.
3. **Reconstrução React/HTML:** mapear visuais suportados para componentes próprios e adaptadores governados de dados. Cada página/medida exige reconciliação; visuais customizados e interações sem equivalente permanecem explícitos.

**Aceite P3:** números no mesmo filtro/período/moeda/identidade, RLS com identidades autorizadas e acesso negado, refresh e performance com contexto equivalente. O HTML continua um snapshot offline sem reautenticação e não pode ser revogado após o download; sua distribuição exige controle próprio.

### P4 — comparação controlada com os arquivos do usuário

Somente depois de P0 e dos cenários sem MCP obrigatórios:

1. Manter os originais PBI-A/B/C/D fora do Git e calcular baseline local.
2. Exportar cópias PBIP pelo processo autorizado; não regravar PBIX/PBIT.
3. Aplicar o mesmo changeset sanitizado e compatível em cada cópia.
4. Comparar escrita, diff, validação, abertura, números, RLS e limitações por relatório.
5. Repetir nas ferramentas/cenários aplicáveis, sem escolher vencedor antes dos resultados.
6. Publicar apenas tabela agregada por alias e capacidade. Não publicar expressões, fingerprints, screenshots, paths ou dados dos arquivos reais.

## 7. Matriz obrigatória de ambientes

Todos começam `not-run`. A mesma fixture e o mesmo changeset devem ser usados nas células aplicáveis.

| ID | Ambiente | Rota | Objetivo | Estado |
|---|---|---|---|---|
| ENV-01 | Windows, sem MCP | PBIP + TMDL/PBIR + CLI de relatório | Provar o caminho principal e comparar com macOS | `not-run` |
| ENV-02 | Windows, MCP local oficial | Modelo semântico em modo controlado | Medir ganho/limite do MCP; não exigir para PBIR | `not-run` |
| ENV-03 | macOS, sem MCP | PBIP + TMDL/PBIR + CLI de relatório | Executar P0 sem Desktop e sem servidor MCP local | `not-run` |
| ENV-04 | macOS, MCP hospedado | Somente modelo remoto autorizado | Testar opção remota separada; não acessar PBIP local por esse caminho | `not-run` |
| ENV-05 | Corporativo, MCP bloqueado | Apenas arquivos/CLI aprovados | Provar degradação controlada, sem contorno de política | `not-run` |
| ENV-06 | Windows + Desktop | Abertura, DAX, screenshots e refresh sintético | Validar o que validadores estáticos não comprovam | `not-run` |
| ENV-07 | Sem instalação de novas CLIs | Parser e escritor local suportado | Medir fallback em ambiente restrito | `not-run` |
| ENV-08 | Rede indisponível após setup | Fixture e dependências já instaladas | Verificar scaffold/execução offline real, sem fingir cobertura online | `not-run` |

**MCP local oficial:** direcionado a Windows e modelo semântico; não cobre authoring de páginas/visuais.

**MCP hospedado:** não é mecanismo de acesso a um PBIP local no macOS.

**Modo somente leitura:** usar `--readonly` quando a versão oficial fixada oferecer suporte e a tarefa for apenas análise; verificar na própria versão, não confiar em guia desatualizado.

## 8. Protocolo de comparação

Para cada combinação ferramenta × ambiente × fixture:

| Dimensão | Evidência exigida |
|---|---|
| Leitura | cobertura de modelo, relatório, DAX, RLS e campos desconhecidos |
| Escrita | operações realmente aplicadas; distinção entre plano e escrita |
| Round-trip | reabrir, serializar/ler novamente e detectar perda ou duplicação |
| Diff | arquivos e linhas alterados; conteúdo não relacionado preservado |
| Validação | schemas, parser, validador oficial e erros estruturados |
| Visual | screenshots equivalentes quando houver renderer/Desktop autorizado |
| Números | mesma consulta, filtro, período, moeda, identidade e tolerância |
| RLS/OLS | papéis, identidades autorizadas e acesso negado controlado |
| Desempenho | duração, volume, cache e condições equivalentes |
| Segurança | permissões, dados enviados a terceiros, segredos e logs |
| Portabilidade | SO, Desktop, runtime, rede e dependências |
| Governança | licença, EULA, versão fixada, hashes e rollback |
| Custo operacional | passos manuais, instalação, manutenção e diagnóstico |

Não usar “funcionou” sem artefato e comando reproduzível. Não comparar uma ferramenta que escreve com outra que apenas lê como se tivessem o mesmo escopo.

## 9. Spikes isolados de ferramentas

Cada spike deve ter branch/diretório isolado, fixture sintética, versão/commit fixado, licença e relatório próprio. Não instalar tudo de uma vez nem integrar candidatos à aplicação antes da triagem.

| Candidato | Hipótese a testar | Limite/pergunta obrigatória | Estado |
|---|---|---|---|
| `@microsoft/powerbi-report-authoring-cli` / `powerbi-report-author` | scaffold PBIP, authoring/validação PBIR e preview | Fixar versão; confirmar comandos e cobertura da versão, sem publicação | `not-run` |
| Microsoft Power BI Modeling MCP | modelagem semântica com opção somente leitura | Windows local versus hospedado; EULA, dados enviados ao provedor de LLM; não edita PBIR | `not-run` |
| `copilot-collection` — `powerbi-reverse-engineer` | query registry, hashes, evidência e checklist | Aproveitar práticas, não substituir parser por regex nem adotar one-big-table automaticamente | `not-run` |
| `copilot-collection` — `powerbi-tmdl-specialist` | regras e revisão TMDL/DAX | É orientação de agente, não runtime/escritor autônomo | `not-run` |
| `pbix-mcp` | capacidades adicionais de inspeção/manipulação | Confirmar repositório oficial, manutenção, SO, escopo e segurança antes de executar | `not-run` |
| `nl2pbip` | geração/alteração PBIP por linguagem natural | Confirmar projeto exato, formato suportado, round-trip e dependência de LLM | `not-run` |
| `pbi-tools` | extração/compilação e automação em Windows | Separar suporte a relatório e modelo; Desktop/APIs não documentadas; comparar perda no round-trip | `not-run` |
| `pbixray` | leitura ampliada de PBIX, DAX/M/RLS/VertiPaq | Não lê toda a camada de relatório; dados extraídos exigem contenção; não é escritor | `not-run` |
| TrailsBI / polyglot analyzer | análise estática ou regras complementares | Confirmar repositório exato, licença, formato e cobertura; nome ainda não é evidência de capacidade | `not-run` |
| `powerbi-client-react` | embedding React de relatório existente | Não comparar como reconstrução ou HTML offline; testar auth/permissões separadamente | `not-run` |

### O que aproveitar do `copilot-collection`

- query registry JSON/CSV;
- hashes before/after;
- evidência de operações somente leitura;
- regras e revisão TMDL/DAX;
- checklist de acesso, refresh, gateway e fontes.

Não adotar como padrão: one-big-table, parsers regex no lugar do parser atual ou automação de ingestão/publicação sem autorização. O repositório contém `skills/powerbi-reverse-engineer` e `agents/powerbi-tmdl-specialist`; não foi identificado um módulo independente `/powerbi-modeling-mcp` nesse repositório. O MCP oficial é um componente separado.

## 10. Cenários adicionais ainda não testados

Registrar cada um como caso independente, sem transformar a lista em promessa de suporte:

- PBIR aprimorado versus layout legado;
- PBIP com TMDL versus `model.bim`;
- unicode, acentos, nomes longos, espaços e caracteres especiais;
- paths case-sensitive, arquivos somente leitura e locks do Desktop;
- medidas/tabelas calculadas, relações inativas, relações muitos-para-muitos e bidirecionais;
- RLS/OLS, field parameters, calculation groups e disconnected tables;
- bookmarks, drillthrough, tooltips, slicers sincronizados e interações editadas;
- temas, visuais customizados e visuais sem equivalente React/HTML;
- conflito de IDs, operação repetida, baseline obsoleta e escrita interrompida;
- rollback e merge de duas alterações no mesmo TMDL/PBIR;
- ZIP com traversal, symlinks, excesso de entradas e payloads não declarados;
- PBIX/PBIT grandes, inclusive acima do limite atual de upload de 100 MB.

### Arquivos grandes

O limite de 100 MB pertence ao upload atual; ele não deve ser simplesmente aumentado para resolver um PBIX de centenas de MB. Criar spike separado para análise local/streaming, limites de memória/disco, exclusão de `DataModel`, tempo e segurança. Escrita governada continua restrita a PBIP; leitura ampliada por `pbixray`/`pbi-tools` não implica regravação binária.

## 11. Critérios de aceite da versão madura desta frente

“Madura” aqui significa uma fatia PBIP as Code controlada, não conversão universal de Power BI.

Mínimo obrigatório:

- [ ] P0 aprovado em Windows e macOS sem MCP.
- [ ] ENV-05 aprovado sem contorno de política ou `blocked` documentado com caminho alternativo funcional.
- [ ] Escrita cirúrgica, round-trip, diff, hashes, idempotência e rollback cobertos por testes.
- [ ] Nenhum campo desconhecido perdido nas fixtures de compatibilidade.
- [ ] Validação PBIR/TMDL e inspeção Desktop em Windows para os casos suportados.
- [ ] Matriz de ferramentas preenchida com evidências e escopo comparável.
- [ ] Números e RLS não declarados a partir de validação estática.
- [ ] Relatórios reais testados somente em cópias e após gate sintético.
- [ ] Nenhum identificador/dado real no Git; revisão de artefatos e histórico concluída.
- [ ] README e documentação atualizados com o que passou, falhou, foi bloqueado e não executado.
- [ ] Regressões existentes, lint, build e auditoria de dependências aprovados após a implementação.

Os cenários MCP podem permanecer opcionais/bloqueados sem impedir o caminho sem MCP, mas sua indisponibilidade e a falta de cobertura devem aparecer no relatório. A comparação com PBI-A/B/C/D não pode ser chamada de concluída enquanto qualquer um dos quatro estiver `not-run`.

## 12. Formato obrigatório das evidências

Para cada execução, registrar em artefato local:

```text
runId:
date:
scenarioId:
tool + pinnedVersion:
os + runtime + desktopVersion:
fixtureAlias:
changesetId:
commands:
sourceHashBefore / sourceHashAfter:
targetHashBefore / targetHashAfter:
changedFiles:
validation:
visualCheck:
numericCheck:
rlsCheck:
performanceCheck:
status: passed | failed | blocked | not-run
limitations:
rawEvidencePath: somente local
```

Para publicação, remover caminhos, hashes e detalhes de relatórios reais. O documento público deve conter apenas resultados sintéticos ou uma tabela agregada e sanitizada.

## 13. Ordem de execução para a próxima LLM

1. Ler `AGENTS.md`, este plano, `docs/POWERBI-PARA-DATABRICKS.md`, `app/shared/powerbi-migration.ts`, `app/server/powerbi-migration.test.ts` e `app/package.json`.
2. Confirmar branch, working tree e ausência de artefatos sensíveis:

   ```bash
   git status --short --branch
   git status --short --ignored
   git log -5 --oneline
   ```

3. Criar branch específica a partir da branch que contém este plano, sem merge na `main`:

   ```bash
   git switch -c feat/powerbi-as-code-p0
   cd app
   npm ci
   npm test
   npm run lint
   npm run build
   ```

4. Registrar a baseline de testes sem reescrever resultados anteriores. Se já houver falha, separar falha preexistente de regressão.
5. Revisar as versões candidatas por metadados e documentação oficial; não executar pacote desconhecido. Fixar somente o necessário para P0 e revisar licença/EULA/permissões antes da instalação.
6. Implementar fixture, `PowerBIChangeSet`, validação e escritor local cirúrgico. Não criar endpoint público nem integração de nuvem.
7. Executar P0 primeiro sem MCP. Só depois executar ENV-01/03/05 e as demais linhas aplicáveis.
8. Isolar cada spike de ferramenta e preencher o protocolo da seção 8. Não escolher ferramenta por popularidade ou README.
9. Somente após o gate sintético, preparar P4 com cópias reais e aliases. Não trazer arquivos reais para este repositório.
10. Atualizar documentação com evidências reais. Não alterar `planned-not-written` apenas porque um comando de scaffold funcionou.
11. Antes de publicar código/documentação:

    ```bash
    git diff --check
    git status --short
    git diff --cached --check
    ```

    Revisar staged e procurar credenciais/identificadores; commitar/push somente na branch autorizada. Não fazer merge na `main`.

## 14. Referências para revisão na execução

As capacidades e comandos devem ser reconfirmados na versão efetivamente fixada.

- Power BI Desktop Projects: <https://learn.microsoft.com/en-us/power-bi/developer/projects/projects-overview>
- Microsoft Skills for Fabric, incluindo `powerbi-report-cli`: <https://github.com/microsoft/skills-for-fabric>
- CLI de authoring: <https://www.npmjs.com/package/@microsoft/powerbi-report-authoring-cli>
- Power BI Modeling MCP oficial: <https://github.com/microsoft/powerbi-modeling-mcp>
- Coleção analisada: <https://github.com/rafaelolsr/copilot-collection>
- `pbi-tools`: <https://github.com/MAQSoftware/pbi-tools>
- `pbixray`: <https://github.com/Hugoberry/pbixray>
- Power BI Embedded para JavaScript/React: <https://github.com/microsoft/PowerBI-JavaScript> e <https://www.npmjs.com/package/powerbi-client-react>
- Contexto e limites do laboratório atual: `docs/POWERBI-PARA-DATABRICKS.md`

## 15. Resultado deste handoff

Neste commit foram alterados somente este plano e sua referência no README. Não houve instalação de novas ferramentas, escrita em Power BI, deploy, uso de MCP, teste Windows/macOS da matriz ou comparação com PBI-A/B/C/D. O próximo passo executável é **P0 em fixture sintética, sem MCP e sem tocar nos relatórios reais**.
