# Roteiro de validação externa — Windows, Desktop e usabilidade

**Atualizado em:** 24 de dezembro de 2026

**Estado:** ENV-01 `passed` em runner Windows do GitHub Actions (run `51461070692`); ENV-06 `passed` com a fixture sintética no Desktop 2.161.851.0; usabilidade `not-run`

**Escopo:** somente a fixture PBIP sintética do repositório. Não usar relatórios empresariais, MCP, deploy ou dados reais neste pacote.

Este roteiro complementa `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`. Ele não transforma Docker, testes estruturais ou uma demonstração em aceite Windows, Desktop ou humano.

## 1. ENV-01 — Windows sem MCP

Já executado pelo workflow `.github/workflows/powerbi-windows.yml`; o resultado está em `docs/POWERBI-AS-CODE-EVIDENCIAS.md`. Os passos abaixo servem para repetir o gate em uma máquina Windows própria ou corporativa.

### Pré-requisitos

- máquina Windows autorizada, sem servidor MCP em execução para este teste;
- Git e Node.js 22.12 ou superior;
- PowerShell;
- rede para `npm ci` e `npm audit`, salvo se um cache previamente aprovado estiver em avaliação separada;
- commit candidato informado pelo responsável, sem alterações locais.

Não instalar Power BI Desktop para ENV-01. Ele pertence a ENV-06 e deve ser medido separadamente.

### Execução em PowerShell

Na pasta autorizada para uma cópia nova do repositório:

```powershell
$ErrorActionPreference = 'Stop'
$Commit = '<commit-completo-do-candidato>'
git clone <url-autorizada-do-repositorio> powerbi-env01
Set-Location powerbi-env01
git switch --detach $Commit
git status --short --branch
node --version
npm --version
$PSVersionTable.PSVersion.ToString()
[System.Environment]::OSVersion.VersionString
Set-Location app
npm ci
npm test
npm run lint
npm run build
npm audit
$env:POWERBI_AS_CODE_SCENARIO = 'ENV-01'
npm run test:powerbi:as-code
Remove-Item Env:POWERBI_AS_CODE_SCENARIO
```

O comando final usa a mesma fixture e o mesmo changeset de ENV-03. O rótulo `ENV-01` é deliberado e será gravado em `evidence.json`; ele não comprova Desktop, DAX, números, RLS ou compatibilidade visual.

### Evidência e decisão

Preservar localmente, sem publicar caminhos ou dados pessoais:

- commit, versões de Windows/Node/npm e comandos;
- saída completa e código de saída de cada comando;
- `artifacts/powerbi-as-code/latest.json` e a pasta `p0-*` correspondente;
- diff de arquivos, hashes, leitura de retorno, idempotência e rollback;
- confirmação de que nenhum MCP foi usado e a origem da fixture permaneceu inalterada.

`passed` exige todos os comandos íntegros e o resultado estrutural P0 aprovado. Qualquer falha permanece `failed`; indisponibilidade do host ou da rede fica `blocked`, não `passed`. Publicar somente o resumo sanitizado em `docs/POWERBI-AS-CODE-EVIDENCIAS.md`.

## 2. ENV-06 — Windows + Power BI Desktop

O responsável confirmou ter uma máquina Windows com Desktop; a primeira execução encontrou dois defeitos na fixture (PBI-012), já corrigidos, e a repetição passou. O Desktop precisa ser de setembro de 2026 ou posterior, quando os projetos PBIP deixaram de ser recurso de prévia. A fixture carrega três linhas (10, 20 e 30), portanto o total esperado é **60**. No modo de consulta DAX:

```dax
EVALUATE ROW("Total Sales", [Total Sales], "Soma direta", SUM(Sales[Amount]))
```

Usar somente cópia gerada depois da correção PBI-012.

A cópia `working-copy-p2` acrescenta faixas de valor. Resultado esperado, calculado à mão: **Baixa** = 10 (só a venda de 10) e **Alta** = 50 (20 + 30); metas 15 e 40,5, que somam 55,5.

```dax
EVALUATE SUMMARIZECOLUMNS('Faixas de Valor'[Faixa], "Vendas", [Total Sales], "Meta", [Meta Total])
```

Executar somente depois de ENV-01, em cópia sintética e com uma versão autorizada do Power BI Desktop.

1. Repetir o harness com `POWERBI_AS_CODE_SCENARIO=ENV-01`; ENV-06 usa a cópia produzida, mas não deve ser reetiquetada como aprovada apenas por essa execução estrutural.
2. Registrar a versão do Desktop e abrir a cópia `working-copy` pelo ponteiro PBIP sintético. Não abrir nem modificar PBI-A/B/C/D.
3. Confirmar que o modelo abre, a medida `Total Sales` aparece em `Sales` e o novo cartão referencia essa medida.
4. Executar a consulta DAX controlada e comparar `SUM(Sales[Amount])` com o valor esperado da fixture, no mesmo contexto. Registrar a consulta e o resultado no artefato local.
5. Capturar antes/depois e conferir posição, título, referência, formatação e ausência de erro de renderização.
6. Executar refresh sintético se a fixture e as permissões o permitirem; ausência de refresh configurado fica `not-run` ou `blocked`, com motivo.
7. Fechar o Desktop, verificar locks e diff inesperado e repetir a leitura estrutural. Não salvar alterações manuais por cima do changeset sem registrar um novo diff.
8. Testar rollback da cópia e confirmar o hash da origem inalterado.

ENV-06 só fecha quando abertura, DAX, conferência visual e os demais itens aplicáveis têm evidência. Um parser ou JSON Schema não substitui nenhum desses passos.

## 3. Usabilidade do fluxo guiado Power BI

**Estado do aceite humano:** `not-run`. O harness Chrome já valida comportamento sintético, mas não mede compreensão nem facilidade de uso.

### Participantes e preparação

- convidar de três a cinco pessoas não técnicas que não participaram da implementação, para um teste formativo; não apresentar o resultado como significância estatística;
- usar apenas fixture/dados sintéticos e identificar os participantes como P01, P02 etc.;
- preparar uma instalação candidata e um arquivo sintético idêntico para todos;
- informar que o teste avalia o produto, não a pessoa; não gravar áudio, tela ou dados pessoais sem consentimento específico;
- manter um facilitador e um observador, quando possível. O facilitador não deve ensinar o caminho antes da tentativa.

### Roteiro de aproximadamente 30 minutos

Apresentar somente o objetivo de cada tarefa, sem indicar botões ou nomes de etapas:

| ID | Objetivo dado ao participante | Resultado observável |
|---|---|---|
| UX-PBI-01 | Analisar um relatório Power BI de demonstração. | Encontra a importação, cria a baseline e distingue análise de alteração do original. |
| UX-PBI-02 | Planejar uma migração com aprimoramento para uma cópia Power BI. | Escolhe acesso, estratégia e destino sem interpretar o plano como escrita concluída. |
| UX-PBI-03 | Manter somente o escopo desejado e acrescentar um indicador. | Revisa dependências e declara o aprimoramento no destino, sem esperar mudança no original. |
| UX-PBI-04 | Interromper e retomar o trabalho por um rascunho. | Baixa o JSON, recarrega a página, retoma a baseline correta e entende os limites de privacidade. |
| UX-PBI-05 | Gerar uma prévia fictícia e explicar o que ela comprova. | Confirma a revisão, gera a simulação e identifica que os números não homologam produção. |
| UX-PBI-06 | Guardar o resultado e indicar o próximo passo real. | Localiza os downloads e explica que Desktop, números reais, RLS e reconciliação ainda exigem aceite próprio. |

### Registro por tarefa

```text
participantId: P01
taskId: UX-PBI-01
commit:
completedWithoutHelp: true | false
assistance: none | hint | facilitator-completed
errorsAndRecoveries:
hesitations:
timeSeconds:
easeScore1to7:
participantComment:
severity: none | low | medium | high | critical
status: passed | failed | blocked | not-run
```

Depois de cada tarefa, perguntar: “O que você esperava que acontecesse?” e “O que este resultado significa para o seu relatório?”. Não sugerir a resposta. Ao final, pedir uma nota geral de 1 a 7 e os três pontos mais confusos.

### Gate formativo

- nenhum bloqueio crítico ou risco de o participante acreditar que alterou/homologou o original sem ter feito isso;
- pelo menos 80% das tarefas concluídas sem ajuda no conjunto das sessões, com cada falha e exclusão visível;
- todas as tarefas centrais UX-PBI-02, UX-PBI-04 e UX-PBI-05 concluídas sem conclusão do facilitador;
- achados `high`/`critical` corrigidos e repetidos antes de declarar o gate aprovado;
- resultados agregados e anônimos documentados, sem transformar três a cinco participantes em validação estatística ou empresarial.

Uma falha de compreensão deve gerar correção e novo teste. O teste Chrome continua necessário após a correção, mas não substitui essa repetição humana.

## 4. O que permanece fora deste roteiro

- MCP local/hospedado e ambiente corporativo;
- PBIX/PBIT originais e cópias PBIP empresariais;
- novo Power BI + React/HTML alimentados por dados reais;
- reconciliação origem × destino, RLS/OLS e desempenho real;
- deploy, publicação ou alteração de permissões.

Esses itens permanecem nos planos e matrizes existentes e exigem autorização e evidência próprias.
