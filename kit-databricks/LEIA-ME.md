# Kit: do Power BI ao Databricks, no computador do trabalho

O kit faz três coisas com o seu relatório, e você escolhe na tela quais quer:

- **Converter para o Databricks:** lê o modelo publicado com a sua conta, converte as medidas para SQL e metric views e compara os números com o Power BI.
- **Recriar o relatório:** cria uma réplica editável para o Power BI Desktop e uma versão em HTML, e compara a tela das duas com a do original publicado.
- **Criar o catálogo de relatórios modernos:** abre oito modelos prontos, do resumo da diretoria à simulação, com os números do seu relatório.

Os seus relatórios, os endereços da empresa e os resultados ficam só no seu computador.

Precisa de Windows com PowerShell e Microsoft Edge. Não precisa de Node, Python, VS Code nem de administrador.

## Rodar
1. **Baixe.** No GitHub, abra **Code > Download ZIP**. Antes de extrair, clique com o botão direito no ZIP, abra **Propriedades**, marque **Desbloquear** se a empresa permitir e clique em OK. Extraia em uma pasta local. Quem usa Git pode clonar o repositório.
2. **Abra `INICIAR.cmd`** com dois cliques e entre com a sua conta de trabalho.
3. **Responda às telas.** O kit pergunta tudo o que precisa. Você não abre nem edita nenhum arquivo de configuração.
4. **Veja o resultado**, que abre sozinho.

Na próxima vez, as telas já vêm preenchidas com as suas respostas.

**Sem responder de novo:** `INICIAR.cmd -Automatico -Relatorio <nome>` repete as últimas respostas. Pede só o login, nunca cria nada no Databricks, deixa o catálogo de fora e, se faltar uma resposta, para e diz qual. É o que o ciclo autônomo usa ([roteiro](../docs/ROTEIRO-COPILOT-ENTREGA.md)).

Use uma pasta deste computador em que você possa gravar, como Documentos. Aberto de uma pasta de rede, de dentro do ZIP ou de uma pasta só de leitura, o kit para e diz o que fazer.

Se o kit avisar que o computador só aceita scripts assinados, nada foi executado. Envie a pasta `kit-databricks` para a TI: `PARA-A-TI.md` explica o que revisar e como assinar.

## O que cada tela pede
| Tela | O que você faz |
|---|---|
| Quais relatórios? | Escolhe o PBIX, um ou mais. O kit guarda uma cópia na pasta `entrada`, no seu computador. |
| Onde está publicado? | Só aparece se o PBIX não disser onde está o modelo. Cole o endereço do relatório, copiado do navegador. A área pessoal ("Meu workspace") não serve. |
| O que você quer fazer? | Escolhe converter, recriar, criar o catálogo ou mais de uma coisa. |
| O modelo não foi entregue | Só aparece se o Fabric recusar a leitura. Escolha o arquivo do modelo, se já o tiver, ou envie o pedido pronto ao administrador. Recriar o relatório não depende disso. |
| Comparar a tela? | Escolhe o relatório original e, se já publicou, a réplica. Também dá para só criar os arquivos, sem comparar. |
| Catálogo: o que é cada campo? | Confere qual campo é a data, a receita ou prêmio, o produto ou ramo e, se houver, região, canal, perdas, comissões, despesas e meta. O kit sugere pelos nomes. |
| Comparar com o Databricks? | Cole o endereço do Databricks e entre com a sua conta, ou siga sem ele. |
| Como comparar no Databricks? | Escolhe em listas o SQL warehouse, o catálogo, o esquema e a Genie, os grupos de cada papel de acesso e os limites. Se a sua conta não puder listar algo, dá para digitar. |
| Tudo certo? | Confere o resumo, com o que será gravado no Databricks, e começa. |

- **Custo:** as consultas ligam o SQL warehouse escolhido.
- **Gravar no Databricks:** criar visões ou um espaço da Genie só acontece se você marcar, e a escolha vale só para aquela execução. O kit nunca troca uma visão que já existe.
- **Sem catálogo e esquema**, só o SQL é comparado.
- **Se parar no meio:** o que já foi lido fica guardado a cada 30 segundos. Rode de novo e deixe marcado **Continuar de onde a última execução parou**. Só vale com o mesmo relatório, o mesmo modelo e a mesma atualização dos dados; o resultado avisa que parte veio da execução anterior. As perguntas à Genie são feitas de novo.
- **Consulta com problema:** uma consulta recusada fica como não conferida, e as outras seguem. Depois de três recusas seguidas, ou se o acesso for negado, o kit para. Consulta com mais de 10 minutos é cancelada no Databricks, e o resultado avisa se ele não aceitar o cancelamento.
- **PBIX acima de 300 MB:** o kit lê só as páginas dele e pede o modelo ao serviço. Se o serviço recusar, junte um PBIT. A réplica desse relatório não sai no kit; use o comando `powerbi:extrair` do app.

## Comparar original, réplica e HTML
1. Na primeira vez, o kit cria `replica-power-bi.zip` e compara a versão em HTML com o original.
2. Extraia a réplica, abra no Power BI Desktop e publique. **O kit não publica nada por você.** Use um nome com a palavra "replica": assim ela já vem escolhida.
3. Rode o kit de novo e escolha a réplica na tela "Comparar a tela?". Agora saem as três lado a lado.

A comparação abre uma segunda janela, que passa por cada página sozinha. Deixe as duas janelas abertas até o fim. Um visual com números só sai como **aprovado** quando tudo isto dá certo:
- as consultas ao modelo, escritas por dois leitores diferentes do PBIX, devolvem o mesmo resultado inteiro;
- os números do original publicado batem com o modelo em pelo menos um caminho: o texto da tela, os dados exportados ou a consulta que o próprio Power BI fez;
- os textos do HTML são os do original, ou não puderam ser lidos e a imagem é igual;
- a posição, a imagem e, se for um filtro, a seleção são iguais;
- se você escolheu uma réplica, ela passa pelas mesmas conferências de texto e imagem.

Qualquer diferença sai como **diferente**. O que faltou ver, inclusive uma tabela ou exportação que só mostra parte das linhas, sai como **não conferido**. Em gráfico sem rótulo de valor, a forma é conferida só pela imagem.

Limites da versão em HTML:
- É uma foto dos dados do momento em que foi criada. Os filtros gravados no relatório valem, mas ao mudar um filtro nela aparece "Esta combinação de filtros não foi gravada".
- Clicar em um gráfico não filtra os outros.
- Tipos de visual que ela ainda não desenha (combinado, medidor, KPI, treemap, dispersão e outros) mostram um aviso no lugar e ficam como não conferidos.
- PBIX no formato antigo só gera a réplica. Salve de novo no Power BI Desktop atual para ter também o HTML.

## Catálogo de relatórios
É uma página só, que abre sem internet, com modelos para escolher conforme a situação. Os filtros e a simulação recalculam na hora, sem consultar o Power BI de novo.

| Precisa de | Modelos |
|---|---|
| Data, receita e produto | Resumo da diretoria, Resultado em telas, Agente de plantão e Explorador completo |
| Também perdas ou sinistros | Risco em movimento |
| Também perdas, comissões e despesas | Ponte do resultado, Caminho do dinheiro e E se… |

- **Não substitui a versão fiel.** O catálogo não imita o relatório original e não entra na comparação da tela. Use `relatorio-em-html.html` para homologar.
- **Os filtros do relatório não valem.** Os números são os do modelo. Se o relatório tem filtros gravados, o kit os lista antes de criar o catálogo e no topo dele.
- **Os totais são conferidos.** Em cada mês e no período todo, a soma das partes precisa dar o total que o próprio Power BI calcula. Medida que não soma, como média, taxa ou contagem de itens distintos, é recusada na tela.
- **Período:** até os últimos 24 meses com dados. Região e canal que não existirem ficam em "Não tem".
- **Filtros gravados no relatório não valem aqui.** Os números vêm do modelo, com o seu acesso. Se o relatório filtra, por exemplo, um tipo de contrato, o total pode ser outro.
- **Mais de cinco itens** em produto, região ou canal: aparecem os quatro maiores, e os outros somam em "Outros".
- **O agente e a busca usam regras, não IA.** Nada sai do seu computador.

Para retirar um modelo, apague a entrada dele em `src/modelos/index.js` do projeto React ou em `fonte/visual/catalogo/modelos/index.js` do kit.

## Se o Fabric não entregar o modelo
A Microsoft só entrega a definição a quem tem leitura **e gravação** no modelo. Se a sua conta não tiver, o kit grava `pedido-ao-administrador.md` em `resultados`, pronto para enviar. A saída mais simples é o administrador mandar o arquivo do modelo (`.bim`, `.pbit`, `.pbix` do modelo ou o projeto em `.zip`). Depois é só escolher esse arquivo na tela.

## O que sai em `resultados\<data>\<relatorio>\`
- `replica-power-bi.zip`: a réplica para abrir no Power BI Desktop.
- `relatorio-em-html.html`: o relatório em um arquivo só, que abre sem internet. **Leva os números dentro dele.**
- `projeto-react.zip`: o mesmo painel como projeto React, para a equipe continuar. Precisa do Node, que não é usado pelo kit. Usa o mesmo código e os mesmos números da versão em HTML, que é a comparada com o original. **Leva os números em `dados/numeros.json`**, que o `.gitignore` dele deixa fora do Git.
- `catalogo-de-relatorios.html`: o catálogo de relatórios modernos. **Leva os números dentro dele.**
- `catalogo-react.zip`: o catálogo como projeto React. **Leva os números em `dados/catalogo.json`**, que o `.gitignore` dele deixa fora do Git.
- `comparacao-visual.html`: original, réplica e HTML lado a lado, com o que está igual, diferente ou sem conferir.
- `prova-por-visual.html`: um resultado só por visual, quando a conversão e a comparação da tela rodam juntas. O visual é aprovado quando o Databricks é igual ao Power BI, o HTML é igual ao original e as duas comparações viram os mesmos números do Power BI. O Total da tabela e, na matriz, os totais, os subtotais e os níveis que se abrem também precisam bater. O HTML lê o Power BI, não o Databricks. Visuais só de texto ficam em `comparacao-visual.html`.
- `relatorio.html`: medidas, linhagem até a coluna de origem e a comparação de cada visual.
- `mapa-de-tabelas.html`: todas as tabelas do Power BI, os relacionamentos e quais vêm do Unity Catalog, em parte ou não. Quando você entra no Databricks, o kit também confere se cada tabela existe lá, quais ligações são chave declarada e o que alimenta cada uma. Sai mesmo se nenhuma medida converter.
- `nao-converte.md`: o que não converte, com o motivo, e os campos do relatório que o modelo não tem.
- `conversao.zip`: as páginas e a definição do modelo, para conferir uma correção do conversor sem novo login. Não tem os dados das tabelas.
- `parcial.json`: o que já foi lido, para continuar depois de uma parada. **Leva os números dentro dele** e se esvazia quando a execução termina.
- `1` a `5`, em `.sql`: visões, metric views, verificações, linhagem no Unity Catalog e consultas.
- `genie-espaco.json` e `genie-selo.json`: a Genie, só com perguntas que já bateram, e o selo para o aplicativo.

Para saber o que falta em cada relatório, sem abrir os arquivos: `npm run powerbi:conferir`, na pasta `app`. Precisa só do Node e não mostra nomes nem valores. O passo a passo até a entrega está em [ROTEIRO-COPILOT-ENTREGA.md](../docs/ROTEIRO-COPILOT-ENTREGA.md).

## Como ele compara
O Power BI é a referência. O SQL roda direto nas tabelas de origem, sem criar nada. A metric view e a Genie entram quando as visões existem. Falta de permissão, limite e resposta incompleta saem como **não conferido**, nunca como igual.

- **Datas:** um modelo importado mostra os dados da última atualização, e o Databricks mostra os de agora. Rode logo depois de uma atualização.
- **Acesso por linha:** os números são comparados sem as regras de acesso, como quem edita o modelo os vê. Teste as regras com uma pessoa de cada papel.
- **Origem fora do Databricks:** tabela que vem de outro lugar, ou com etapa do Power Query sem tradução, fica como não convertida.

## Cuidados
- `entrada`, `resultados` e `escolhas.json` (as suas respostas, sem senha) estão no `.gitignore`. Mesmo assim, não os envie para o Git nem os force com `git add -f`.
- O Copilot do VS Code pode enviar o conteúdo de arquivos abertos. Não abra `resultados` nem `entrada` nele, a menos que a empresa permita.

## O que já foi provado
O caminho completo, com todas as telas, roda com um relatório fictício e serviços simulados. Na comparação da tela, nove erros plantados de propósito são achados no visual certo: valor, cor, tabela, formato, posição, filtro, exportação, consulta e réplica. Nesse teste o "original" é desenhado pelo próprio kit, então ele prova que o kit acha diferenças, e não que o HTML fica igual ao Power BI.

O projeto React foi compilado e mostra, em todas as páginas do relatório fictício, o mesmo texto, a mesma estrutura e as mesmas posições e cores que o HTML.

O catálogo foi gerado com o relatório fictício, e os totais de cada mês bateram com os do Power BI simulado.

A continuação depois de uma parada também foi testada assim: a segunda execução não repete nenhuma consulta ao Power BI. O cancelamento de uma consulta com mais de 10 minutos foi testado só com o serviço simulado.

Ainda falta rodar com Power BI, Fabric, Databricks e Genie de verdade e com o script assinado por uma empresa.

## Para quem mantém o kit
Com Node 22 e `npm ci` já feito em `app`, na raiz do repositório:

- `node kit-databricks/fonte/montar.mjs`: empacota as regras do projeto e a versão em HTML em `painel` e sela o kit. Rode depois de mudar `app/server`, `homologar.ps1`, qualquer arquivo de `fonte` (menos `fonte/teste`) ou de `painel`.
- `node kit-databricks/fonte/teste/testar.mjs`: roda as situações de teste em uma cópia do kit, clicando nas telas como uma pessoa. Aceita nomes de situações ou uma parte delas, como `1/4`.
- `fonte/teste/projeto-react.mjs`: compila o projeto React entregue pelo kit e confere, página por página, se ele mostra o mesmo que o HTML. Vale também para o catálogo.
- `fonte/teste/funcoes.ps1`: confere partes do `homologar.ps1` que as situações não exercitam. Rode no Windows PowerShell.
- `fonte/teste/spark.py`: só é preciso para regravar as respostas do Databricks simulado, quando uma consulta muda.
