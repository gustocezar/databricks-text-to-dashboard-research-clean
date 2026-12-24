# Kit: do Power BI ao Databricks, no computador do trabalho

O kit lê o seu relatório e o modelo publicado dele com a sua conta, converte as medidas para SQL e metric views e compara os números com o Power BI. Os seus relatórios, os endereços da empresa e os resultados ficam só no seu computador.

Precisa de Windows com PowerShell e Microsoft Edge. Não precisa de Node, Python, VS Code nem de administrador.

## Rodar
1. **Baixe.** No GitHub, abra **Code > Download ZIP**. Antes de extrair, clique com o botão direito no ZIP, abra **Propriedades**, marque **Desbloquear** se a empresa permitir e clique em OK. Extraia em uma pasta local. Quem usa Git pode clonar o repositório.
2. **Coloque o relatório.** Copie o PBIX para `kit-databricks\entrada`. Pode pôr mais de um.
3. **Abra `INICIAR.cmd`** com dois cliques e entre com a sua conta de trabalho.
4. **Veja o resultado**, que abre sozinho. Na primeira vez, ele mostra o que converte e o que não converte.
5. **Compare com o Databricks.** Preencha a parte `databricks` do `config.json`, que o kit cria na primeira vez, e abra o `INICIAR.cmd` de novo. O navegador pede o login do Databricks.

Se o kit avisar que o computador só aceita scripts assinados, nada foi executado. Envie a pasta `kit-databricks` para a TI: `PARA-A-TI.md` explica o que revisar e como assinar.

Para um relatório só, no terminal: `.\INICIAR.cmd -Relatorio vendas`

## Como o kit acha o modelo publicado
- **PBIX ligado a um modelo publicado:** o arquivo já diz qual é o modelo e a área. Não há nada a preencher.
- **PBIX com o modelo dentro, ou área não encontrada:** abra o relatório no Power BI, copie o endereço do navegador e escreva em `config.json`, com o nome do arquivo sem a extensão. Espaços e pontos do nome viram `-`:
  `"relatorios": { "vendas": "https://app.powerbi.com/groups/.../reports/..." }`

Sem esse endereço, um PBIX com o modelo dentro ainda é convertido, mas os números não são comparados. Relatórios na área pessoal ("Meu workspace") não são lidos.

## O que preencher em `config.json`, na parte `databricks`
| Campo | O que é |
|---|---|
| `endereco` | O começo do endereço do Databricks, como `https://adb-123.4.azuredatabricks.net` |
| `warehouse` | O código no fim do endereço do SQL warehouse. As consultas ligam esse warehouse, e isso tem custo. |
| `catalogo`, `esquema` | Onde as visões estão ou serão criadas. Sem eles, só o SQL é comparado. |
| `gruposPorPapel`, `grupoAcessoTotal` | Os grupos do Databricks que correspondem aos papéis de acesso do modelo |
| `genie` | O código do espaço da Genie. Vazio, nenhuma pergunta é feita. |
| `criarVisoes`, `criarGenie` | Desligados. Só mude para `true` se você puder criar objetos nesse esquema. O kit nunca troca uma visão que já existe. |
| `maximoDeConsultas`, `maximoDePerguntas` | Limites por relatório |

## Se o Fabric não entregar o modelo
A Microsoft só entrega a definição a quem tem leitura **e gravação** no modelo. Se a sua conta não tiver, o kit grava `pedido-ao-administrador.md`, pronto para enviar. A saída mais simples é o administrador mandar o arquivo do modelo (`.bim`, `.pbit`, `.pbix` do modelo ou o projeto em `.zip`). Crie uma pasta em `entrada`, coloque nela o PBIX do relatório e o arquivo do modelo, e rode de novo.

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
- `entrada`, `resultados` e `config.json` estão no `.gitignore`. Mesmo assim, não os envie para o Git nem os force com `git add -f`.
- O Copilot do VS Code pode enviar o conteúdo de arquivos abertos. Não abra `resultados` nem `entrada` nele, a menos que a empresa permita.

## O que já foi provado
O caminho completo roda com um relatório fictício e serviços simulados, no Linux e no Windows PowerShell 5.1. Ainda falta rodar com Fabric, Databricks e Genie de verdade e com o script assinado por uma empresa.

O kit não refaz a aparência do relatório nem compara imagens. Para recriar um PBIX como projeto, veja `docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md`.

## Para quem mantém o kit
Com Node 22 e `npm ci` já feito em `app`, na raiz do repositório:

- `node kit-databricks/fonte/montar.mjs`: empacota as regras de conversão do projeto em `painel/databricks.js` e sela o kit. Rode depois de mudar `app/server`, `fonte/pagina.ts` ou qualquer arquivo de `painel`.
- `node kit-databricks/fonte/teste/testar.mjs`: roda as situações de teste em uma cópia do kit.
- `fonte/teste/spark.py`: só é preciso para regravar as respostas do Databricks simulado, quando uma consulta muda.
