# Para a TI: revisar, assinar ou liberar

O kit lê a definição de um modelo publicado no Power BI, converte as medidas para o Databricks e compara os números. Se a pessoa pedir, também recria o relatório e compara a tela com a do original publicado e cria um catálogo de relatórios com os totais do modelo. Roda no computador da pessoa, com a conta dela e só com as permissões que ela já tem. Não instala serviço, não pede administrador e não muda a configuração do Windows.

## As duas opções
**Opção 1: a empresa aceita scripts sem assinatura.** Não há nada a fazer. `INICIAR.cmd` respeita a regra existente. Se nenhuma regra foi definida, usa `RemoteSigned` só naquela execução. Se não conseguir ler a regra, para sem executar nada. Se o Windows marcou o arquivo como baixado da internet, o `INICIAR.cmd` para e avisa; ele não remove essa marca sozinho.

**Opção 2: a empresa exige assinatura (AllSigned) ou desliga scripts.** O `INICIAR.cmd` para sem executar nada. Para liberar:
1. Revise `homologar.ps1` (o único script) e a pasta `painel` (a página local).
   `databricks.js`, `comparar.js`, `textos.js`, `relatorio-modelo.html`, `projeto-react.json`, `catalogo-modelo.html` e `projeto-catalogo.json` são gerados por `fonte/montar.mjs` a partir de `fonte` e de `app/server`, neste mesmo repositório. `powerbi.min.js` é a biblioteca oficial da Microsoft (`powerbi-client`), sem alteração.
2. Assine com o certificado de código da empresa:
   `Set-AuthenticodeSignature .\homologar.ps1 -Certificate <certificado> -TimestampServer <servidor da empresa>`
3. Confira: `(Get-AuthenticodeSignature .\homologar.ps1).Status` deve responder `Valid`.
4. O fornecedor do certificado precisa ser confiável no computador da pessoa, pelo meio que a empresa já usa.

Se scripts estiverem desligados (`Restricted`), a assinatura não basta: a TI precisa também permitir scripts assinados para essa pessoa.

**Uma assinatura protege o kit inteiro.** O script guarda o SHA-256 de `INTEGRIDADE.json`, que lista o de cada arquivo da página. Se algum mudar, ele para antes do login. Ficam fora da lista: `escolhas.json` (as respostas dadas na tela, conferidas antes de cada uso), `entrada`, `fonte` e os textos de ajuda. Qualquer versão nova do kit precisa ser assinada de novo, inclusive as correções do ciclo autônomo (`INICIAR.cmd -Automatico`, que repete as últimas respostas e nunca cria nada no Databricks).

## O que ele acessa
| Endereço | Para quê |
|---|---|
| Login da Microsoft (`login.microsoftonline.com`) | Entrar, pelo módulo oficial `MicrosoftPowerBIMgmt.Profile` |
| `api.powerbi.com` | Achar a área e o modelo, ver a data da última atualização e executar consultas DAX de leitura. Na comparação da tela, também a lista de relatórios da área. |
| `app.powerbi.com` | Só na comparação da tela: mostrar o relatório publicado dentro da segunda janela, pelo recurso oficial de incorporação |
| `www.powershellgallery.com` | Só na primeira vez, se o módulo não estiver instalado. A TI pode instalá-lo antes. |
| `api.fabric.microsoft.com` | Ler a definição do modelo ("Get Semantic Model Definition") |
| O endereço do Databricks informado na tela | Login da pessoa, lista do que a conta dela vê (warehouses, catálogos, esquemas, espaços da Genie e grupos), consultas de leitura e perguntas à Genie. Só aceita endereços terminados em `azuredatabricks.net`, `cloud.databricks.com` ou `gcp.databricks.com`. |

## Permissões
- Leitura e Build no modelo, e leitura no relatório.
- Opção do locatário "Dataset Execute Queries REST API".
- Leitura **e gravação** no modelo, que a Microsoft exige para entregar a definição, mesmo só para ler. Quem não quiser dar essa permissão pode entregar o arquivo do modelo, sem dados, para a pasta `entrada`.
- Se o rótulo de confidencialidade tiver criptografia, o direito de uso que permite removê-lo (Microsoft Purview).
- No Databricks: acesso ao SQL, "Can use" em um SQL warehouse, `SELECT` nas tabelas de origem e, para a Genie, "Can view" no espaço. O login usa o aplicativo oficial `databricks-cli` (OAuth com PKCE), que volta em `http://localhost:8020`. Ele pede as permissões `all-apis` e `offline_access`: a segunda permite renovar o acesso, que dura cerca de uma hora, sem parar a execução. O acesso e o código de renovação ficam só na memória e nunca são gravados.

## A segunda janela, da comparação da tela
Só abre se a pessoa pedir a comparação.
- É um Edge com perfil temporário e o canal de automação do próprio navegador ligado (`--remote-debugging-port`), em uma porta sorteada que só atende neste computador. O kit o usa para fotografar a página e ler o texto desenhado. Enquanto a janela está aberta, outro programa da mesma pessoa neste computador também poderia usar esse canal.
- Se a política `RemoteDebuggingAllowed` do Edge estiver desligada, o kit segue sem fotos e sem ler a tela, e marca esses pontos como não conferidos. Ele não contorna a política.
- Para mostrar o relatório, a página dessa janela recebe o acesso temporário da pessoa ao Power BI, só na memória. A primeira janela não o recebe.
- As fotos do relatório e a versão em HTML, com números, ficam em `resultados`.
- O kit não publica, não altera e não apaga nada no Power BI.
- Exportar dados do visual depende da permissão que a empresa já deu. Sem ela, esse ponto fica como não conferido.

## Cuidados embutidos
- Se a rede usa proxy com autenticação, o script responde com a conta do Windows da pessoa, só para esta execução.
- A senha nunca passa pelo script. O código de acesso temporário fica só na memória e não é gravado.
- No Power BI só aceita consultas que começam com `DEFINE` ou `EVALUATE`. No Databricks, só um `SELECT` por vez; comandos que gravam são recusados.
- Criar visões e criar um espaço da Genie vêm desligados na tela. A pessoa precisa marcar a cada execução, e uma tela de resumo mostra o que será gravado antes de começar. O kit nunca troca uma visão que já exista e só usa o esquema escolhido.
- Perguntas à Genie só acontecem se a pessoa escolher um espaço. As conversas ficam no histórico dela, com o nome da pessoa.
- O acesso do Power BI só vai para a Microsoft e o do Databricks só para o endereço do Databricks.
- A página local atende só em `localhost`, em um endereço sorteado a cada execução, e o navegador a impede de enviar dados para outros sites.
- O Edge abre com perfil temporário, apagado no fim.
- Os resultados têm números e as fórmulas do modelo. Ficam em `resultados`, sem criptografia própria: use uma pasta protegida e apague quando não precisar mais.
