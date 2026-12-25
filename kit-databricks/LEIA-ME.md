# Kit: do Power BI ao Databricks, no computador do trabalho

O kit lê o seu relatório e o modelo publicado dele com a sua conta, converte as medidas para SQL e metric views e compara os números com o Power BI. Os seus relatórios, os endereços da empresa e os resultados ficam só no seu computador.

Precisa de Windows com PowerShell e Microsoft Edge. Não precisa de Node, Python, VS Code nem de administrador.

## Rodar
1. **Baixe.** No GitHub, abra **Code > Download ZIP**. Antes de extrair, clique com o botão direito no ZIP, abra **Propriedades**, marque **Desbloquear** se a empresa permitir e clique em OK. Extraia em uma pasta local. Quem usa Git pode clonar o repositório.
2. **Abra `INICIAR.cmd`** com dois cliques e entre com a sua conta de trabalho.
3. **Responda às telas.** O kit pergunta tudo o que precisa. Você não abre nem edita nenhum arquivo de configuração.
4. **Veja o resultado**, que abre sozinho.

Na próxima vez, as telas já vêm preenchidas com as suas respostas.

Se o kit avisar que o computador só aceita scripts assinados, nada foi executado. Envie a pasta `kit-databricks` para a TI: `PARA-A-TI.md` explica o que revisar e como assinar.

## O que cada tela pede
| Tela | O que você faz |
|---|---|
| Quais relatórios? | Escolhe o PBIX, um ou mais. O kit guarda uma cópia na pasta `entrada`, no seu computador. |
| Onde está publicado? | Só aparece se o PBIX não disser onde está o modelo. Cole o endereço do relatório, copiado do navegador. A área pessoal ("Meu workspace") não serve. |
| O modelo não foi entregue | Só aparece se o Fabric recusar a leitura. Escolha o arquivo do modelo, se já o tiver, ou envie o pedido pronto ao administrador. |
| Comparar com o Databricks? | Cole o endereço do Databricks e entre com a sua conta, ou siga sem ele. |
| Como comparar no Databricks? | Escolhe em listas o SQL warehouse, o catálogo, o esquema e a Genie, os grupos de cada papel de acesso e os limites. Se a sua conta não puder listar algo, dá para digitar. |
| Tudo certo? | Confere o resumo, com o que será gravado no Databricks, e começa. |

- **Custo:** as consultas ligam o SQL warehouse escolhido.
- **Gravar no Databricks:** criar visões ou um espaço da Genie só acontece se você marcar, e a escolha vale só para aquela execução. O kit nunca troca uma visão que já existe.
- **Sem catálogo e esquema**, só o SQL é comparado.

## Se o Fabric não entregar o modelo
A Microsoft só entrega a definição a quem tem leitura **e gravação** no modelo. Se a sua conta não tiver, o kit grava `pedido-ao-administrador.md` em `resultados`, pronto para enviar. A saída mais simples é o administrador mandar o arquivo do modelo (`.bim`, `.pbit`, `.pbix` do modelo ou o projeto em `.zip`). Depois é só escolher esse arquivo na tela.

## O que sai em `resultados\<data>\<relatorio>\`
- `relatorio.html`: medidas, linhagem até a coluna de origem e a comparação de cada visual.
- `nao-converte.md`: o que não converte, com o motivo.
- `1` a `5`, em `.sql`: visões, metric views, verificações, linhagem no Unity Catalog e consultas.
- `genie-espaco.json` e `genie-selo.json`: a Genie, só com perguntas que já bateram, e o selo para o aplicativo.

## Como ele compara
O Power BI é a referência. O SQL roda direto nas tabelas de origem, sem criar nada. A metric view e a Genie entram quando as visões existem. Falta de permissão, limite e resposta incompleta saem como **não conferido**, nunca como igual.

- **Datas:** um modelo importado mostra os dados da última atualização, e o Databricks mostra os de agora. Rode logo depois de uma atualização.
- **Acesso por linha:** os números são comparados sem as regras de acesso, como quem edita o modelo os vê. Teste as regras com uma pessoa de cada papel.
- **Origem fora do Databricks:** tabela que vem de outro lugar, ou com etapa do Power Query sem tradução, fica como não convertida.

## Cuidados
- `entrada`, `resultados` e `escolhas.json` (as suas respostas, sem senha) estão no `.gitignore`. Mesmo assim, não os envie para o Git nem os force com `git add -f`.
- O Copilot do VS Code pode enviar o conteúdo de arquivos abertos. Não abra `resultados` nem `entrada` nele, a menos que a empresa permita.

## O que já foi provado
O caminho completo, com todas as telas, roda com um relatório fictício e serviços simulados, no Linux e no Windows PowerShell 5.1. Ainda falta rodar com Fabric, Databricks e Genie de verdade e com o script assinado por uma empresa.

O kit não refaz a aparência do relatório nem compara imagens. Para recriar um PBIX como projeto, veja `docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md`.

## Para quem mantém o kit
Com Node 22 e `npm ci` já feito em `app`, na raiz do repositório:

- `node kit-databricks/fonte/montar.mjs`: empacota as regras de conversão do projeto em `painel/databricks.js` e sela o kit. Rode depois de mudar `app/server`, `fonte/pagina.ts`, `fonte/telas.ts` ou qualquer arquivo de `painel`.
- `node kit-databricks/fonte/teste/testar.mjs`: roda as situações de teste em uma cópia do kit, clicando nas telas como uma pessoa.
- `fonte/teste/spark.py`: só é preciso para regravar as respostas do Databricks simulado, quando uma consulta muda.
