# Decisões sobre as revisões externas

As revisões externas do código são conferidas aqui desde 25/12/2026. Este arquivo guarda o que se repetiu nelas e já tem decisão. Antes de apontar um destes itens de novo, traga um caso que o reproduza ou uma fonte que contradiga o motivo.

## Não é defeito

| Apontamento | Motivo |
| --- | --- |
| `fields` na metric view deveria ser `dimensions` | A documentação da versão 1.1 aceita os dois e prefere `fields`. Os dois passaram em um Databricks real em 26/12/2026. |
| Metric view só com medidas seria inválida | A documentação permite. Ainda não foi criada uma assim no Databricks real. |
| `Object.values` e `columns` numérico na resposta do Power BI | A consulta fixa a ordem das colunas, e a quantidade é conferida. Resposta com outra quantidade de colunas fica não conferida. Os níveis da matriz são lidos pelo nome. |
| `Proxy = $null` no `homologar.ps1` | As chamadas são para `127.0.0.1`. No .NET Framework, [`ServicePointManager.FindServicePoint`](https://github.com/microsoft/referencesource/blob/main/System/net/System/Net/ServicePointManager.cs) só consulta o proxy quando `!address.IsLoopback`, e isso vem antes do script PAC e de `BypassProxyOnLocal`. O `ClientWebSocket` usa o mesmo caminho. |
| Login do Databricks abre fora do Edge | É o navegador padrão da pessoa, onde a conta de trabalho costuma estar aberta. A resposta volta para um endereço local. |
| Permissão de gravar vale antes de "Tudo certo?" | Nada é gravado antes dessa tela. A criação só acontece quando a pessoa liga "Criar as visões" ou pede um espaço novo da Genie, e a escolha não fica guardada. |
| `sql.js` ausente e 14 testes falhando | O pacote está em `app/package.json`. Rode `npm ci` em `app`: a instalação local está velha. |
| Commits diretos na `main` depois do PR #42 | Não houve: `154eaec` a `45d6ae2` são os PRs #43 a #46. Os testes do Windows e do kit agora rodam também na `main`. |
| Muitos registros em `validated-local` | É o estado certo: provado com dados fictícios. Só um relatório real muda isso. |
| `gate` e `skill` vazios no rastro quando o agente só lê o `SKILL.md` | De propósito: ler o arquivo não prova que a etapa começou. Está em `docs/PROTECAO-DOS-AGENTES.md`. |
| `.databricks/` fora do `.gitignore` | A pasta traz o próprio `.gitignore`, criado pela CLI. |

## Limite conhecido, para depois do piloto

| Apontamento | Situação |
| --- | --- |
| O aplicativo não busca as outras partes de uma resposta longa da Genie | A resposta aparece como cortada, na tela, na apresentação e no PDF (PBI-032 e PBI-033). |
| O aplicativo usa um só espaço da Genie e um só selo, e responde de forma síncrona | Faz parte do multiusuário e da Genie ampliada, fora do piloto. |
| A aba Power BI do aplicativo não aciona o kit | O piloto usa o kit. Ligar os dois é decisão de produto. |
| HTML e React são uma foto dos números lidos do Power BI | Decisão de 26/12/2026: a origem é provada em duas partes por visual, em `prova-por-visual.html`. |
| Medidas só em SQL ficam fora do selo da Genie | De propósito: elas não cabem na metric view que a Genie consulta. |
| PBIX no formato antigo não gera HTML nem React | O kit avisa e pede para salvar no formato novo. |
| `EXTRACT(... FROM ...)` e textos com `and` ou `or` na origem são recusados | A recusa é segura: a tabela sai como não convertida, com o motivo. |
| Instalação do módulo da Microsoft pergunta em inglês | Só aparece quando a TI ainda não instalou o módulo. |
| Arquivo muito grande passa inteiro pela memória, e o PBIX é aberto mais de uma vez | Afeta tempo e memória, não o resultado. |
| A apresentação exportada usa barras simples no lugar dos gráficos do painel | De propósito: o arquivo abre sem internet e sem biblioteca. Trocar é melhoria, não correção. |
| `esbuild` e `@noble/hashes` não declarados em `app/package.json` | Vêm com outros pacotes e estão fixados no `package-lock.json`. |

## Falta provar

- Se o Power BI arredonda moeda no meio exato para o par. Teste no Power BI Desktop antes de mudar `divide()`.
- A renovação do login nos serviços reais, e o kit inteiro com um relatório real.
