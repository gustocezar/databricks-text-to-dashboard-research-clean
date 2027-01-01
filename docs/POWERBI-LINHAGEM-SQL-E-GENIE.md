# Do Power BI ao Databricks: linhagem, SQL, metric views e Genie

O Power BI é a referência. O SQL, a metric view e a Genie são comparados com ele, e nada é aprovado sem ter rodado.

## Usar

Dentro de `app/`:

```bash
npm run powerbi:mapa       -- --original relatorio.pbix --saida mapa
npm run powerbi:databricks -- --original relatorio.pbix --catalogo meu_catalogo --esquema power_bi --saida conversao
npm run powerbi:consultar  -- --plano conversao/plano.json --original relatorio.pbix --saida powerbi.json
npm run powerbi:comparar   -- --plano conversao/plano.json --powerbi powerbi.json --sql sql.json --metrica metrica.json --genie genie.json --saida resultado
```

- `--original` aceita PBIX, PBIT, ZIP ou a pasta de um PBIP. Um relatório ligado a modelo publicado não traz fórmulas nem origem: é preciso a definição do modelo (TMDL ou BIM).
- `powerbi:databricks` só grava arquivos. Quem revisa e executa no Databricks é uma pessoa.
- `powerbi:consultar` roda no Windows, com o relatório aberto no Power BI Desktop.
- Os arquivos de resultado têm `engine` (onde rodou) e `results`, com `id`, `columns`, `rows` e, para a Genie, `sql`. Nenhum comando busca esses resultados no Databricks; quem faz isso é o [kit do trabalho](../kit-databricks/LEIA-ME.md).
- `--grupos` recebe `{ "papeis": { "Papel no Power BI": "grupo_no_databricks" }, "acessoTotal": "grupo" }`.

## Mapa de tabelas e relacionamentos

`powerbi:mapa` responde quais tabelas compõem o Power BI, como se relacionam e quais vêm do Unity Catalog. Não converte nada e não exige catálogo nem esquema. Sai em `mapa.html` (desenho, caminho dos dados e listas) e `mapa.json`.

| Situação | Quando |
|---|---|
| Vem do Unity Catalog | Toda a origem é uma ou mais tabelas `catálogo.esquema.tabela` |
| Vem em parte | Junta o Unity Catalog com outra origem, como um Excel |
| Calculada com dados do Unity Catalog | Fórmula DAX sobre tabelas que vêm de lá |
| Fora do Unity Catalog | Outro banco, arquivo, dados digitados, fórmula sem tabela ou `hive_metastore` |
| Origem não identificada | Dataflow, outro modelo semântico, Direct Lake, ODBC, nome montado por função ou modelo que não está no arquivo |

- A leitura segue parâmetros de texto, consultas auxiliares, SQL dentro do Power BI e atualização incremental. Ela tolera etapas que a conversão recusa, porque só procura a origem. Por isso uma tabela pode aparecer aqui como vinda do Unity Catalog e, mesmo assim, não ser convertida para SQL.
- Coluna de origem marcada como **provável** veio só do nome, sem todas as etapas traduzidas.
- Para confirmar no Databricks, rode as consultas de `conferir-no-unity-catalog.sql` e repita o comando com `--unity resultado.json`: `{ "engine": "onde rodou", "results": [{ "id", "columns", "rows" }] }`, com o `id` escrito acima de cada consulta. O [kit do trabalho](../kit-databricks/LEIA-ME.md) faz isso sozinho.
- A conferência mostra se cada tabela e coluna de ligação existe, quais relacionamentos também são chave estrangeira declarada, quais chaves só existem no Unity Catalog e o que alimentou cada tabela nos últimos 90 dias. "Não apareceu" pode ser falta de permissão. Consulta recusada sai como não conferida.
- Testado com modelos fictícios e respostas simuladas do Unity Catalog. As consultas ainda não rodaram em um Databricks real.

## O que é gerado

| Arquivo | Conteúdo |
|---|---|
| `1-visoes-base.sql` | Uma visão por tabela de fatos, com dimensões, filtros do Power Query, colunas calculadas e regra de acesso por linha |
| `2-metric-views.sql` | Medidas convertidas, em YAML 1.1 |
| `3-verificacoes-dos-dados.sql` | Chaves repetidas e textos que só mudam em maiúsculas ou espaços; cada consulta precisa dar 0 |
| `4-linhagem-no-unity-catalog.sql` | Consultas que confirmam, no Unity Catalog, as tabelas e colunas lidas no arquivo |
| `5-consultas-de-conferencia.sql` | A mesma consulta de cada visual, em SQL |
| `genie-selo.json` | O que o aplicativo precisa para dar o selo; sai do `powerbi:comparar` |
| `genie-espaco.json` | Corpo para criar o espaço da Genie; sai do `powerbi:comparar` e só leva consultas que passaram |

Cada visual vira uma consulta. O Total de uma tabela e os totais, subtotais e níveis fechados de uma matriz viram consultas próprias, conferidas só em SQL.

## Situação de cada medida

- **Convertida:** entra na metric view.
- **Só em SQL:** o resultado é igual em uma consulta pronta, mas mudaria em uma metric view, onde a pessoa filtra à vontade. Entram aqui acumulado no ano, trimestre ou mês, ano anterior (`SAMEPERIODLASTYEAR`), outros períodos (`DATEADD`, `PARALLELPERIOD`, `PREVIOUSMONTH` e parecidas, `DATESINPERIOD`), `ALLEXCEPT`, `TREATAS` com os valores de outra tabela, `SUMX` e `AVERAGEX` sobre uma lista, `FORMAT` de números, % do total, posição com `RANKX`, `ISINSCOPE`, `USERELATIONSHIP`, `ALLSELECTED`, `SELECTEDVALUE`, `HASONEVALUE` e divisão com `/`. Outro exemplo: `CALCULATE([Receita], Vendas[Porte] = "Grande")` troca o filtro da tela, e na metric view os dois filtros se somariam.
- **Não convertida:** ano fiscal, `ALLCROSSFILTERED`, `FORMAT` de datas e qualquer função ou etapa do Power Query fora da lista. O motivo aparece no relatório.

### O que foi comparado com o Power BI

Em 31/12/2026, 4.057 consultas foram feitas no Power BI Desktop, com a Loja Fictícia, e repetidas em Spark local com o SQL convertido: **4.053 deram os mesmos valores, nenhuma deu diferente e 4 foram recusadas**, com o motivo. Elas cobrem as medidas desta página, os filtros da tela, os subtotais e as datas de fim de mês. Os dados são fictícios: no relatório de verdade, vale a comparação feita pelo kit.

### Traduções ainda sem prova

O relatório marca a medida que passa por uma destas formas. Aceite só onde a comparação der igual:

- relacionamento muitos-para-muitos ou nos dois sentidos perto da medida;
- `FILTER` sobre a tabela inteira.

### Como cada forma é resolvida

- **`ISINSCOPE`** é resolvido em cada consulta, pelo nível que ela mostra.
- **`USERELATIONSHIP`** lê uma visão própria, ligada pelo outro relacionamento (`base_vendas__por_data_entrega`, por exemplo). Se houver regra de acesso em uma tabela que muda de ligação, a visão é recusada.
- **Divisão com `/`** para com erro quando o divisor é zero, porque o Power BI mostraria infinito.
- **Relacionamento muitos-para-muitos ou nos dois sentidos** só bloqueia a consulta que passa por ele, ou o modelo em que ele cria um segundo caminho até a tabela de fatos.

- **`ALLSELECTED`** deixa de separar pela coluna que o visual mostra e mantém os filtros da tela. Vale em `CALCULATE` e em `RANKX(ALLSELECTED(coluna), …)`. É recusado depois de outra troca de filtros; com outra coluna da mesma tabela no visual, os filtros dela continuam valendo.
- **`SELECTEDVALUE` e `HASONEVALUE`** usam o valor da própria linha, quando o visual mostra a coluna (e aí o visual lista todos os itens, mesmo sem registros), ou contam os valores que os filtros da tela deixaram. A tabela pode ser solta, como as de parâmetro. A consulta para com erro quando sobra um valor só e um código sem par na tabela de fatos poderia mudar a resposta. O valor escolhido também pode servir de filtro em um `CALCULATE`. É recusado quando o visual separa por outra coluna ligada à coluna lida.
- **`SUMX` e `AVERAGEX` sobre uma lista** calculam a medida para cada item antes de juntar.
- **`FORMAT`** aceita números, em modelos em português ou inglês, nos formatos com milhar, casas decimais e percentual. Junção de textos com `&` também é aceita.

### Filtros que dependem de um resultado

O filtro **N maiores** e o filtro **pelo valor de uma medida**, quando ficam no próprio visual, viram uma lista de itens calculada antes, que filtra o visual e o Total dele. É a forma que o Power BI usa nas consultas dele. A ordem foi lida nas consultas que o Power BI Desktop escreve: primeiro os filtros de coluna, depois os N maiores e por último o filtro de medida.

- Os N maiores respeitam os filtros do relatório, da página e das segmentações. Empate na última posição traz todos os empatados.
- Com número aproximado, a consulta para com erro se houver empate na última posição ou valor em cima do limite, porque o Power BI poderia escolher outros itens.
- Em cartão, e em qualquer visual que só mostra medidas, o Power BI ignora o filtro de medida. A comparação faz o mesmo.
- Em matriz, com uma ou mais colunas abertas, o filtro de medida vale no total de cada linha.
- Ficam pendentes, com o motivo: dois filtros do mesmo tipo no visual e esses filtros fora do visual.

### Medidas que mudam os filtros da tela

- **Acumulado, ano anterior e outros períodos** exigem que a coluna de data seja a do relacionamento com o calendário.
- **`DATEADD` e `SAMEPERIODLASTYEAR`** levam cada dia ao mesmo dia do outro mês ou ano, inclusive com 29 de fevereiro. O Power BI só vai até o fim do mês quando os dois últimos dias do mês estão no recorte, e o SQL repete essa regra.
- **% do total e `ALLEXCEPT`:** filtros da tela sobre colunas da mesma tabela agem juntos. Quando a medida ignora só uma delas, a outra continua restrita às combinações que a tela deixou, como no Power BI. O mesmo vale para a lista calculada (N maiores ou filtro de medida); só é recusada a lista que junta outras tabelas.
- **Posição** compara cada item com os outros da mesma linha do visual, e só para medida exata: com número aproximado, empates poderiam mudar.

### Arredondamento

No Power BI, decimal fixo (moeda) dividido por inteiro ou por número aproximado continua fixo, com quatro casas. O SQL repete esse arredondamento. Conta que mistura decimal fixo e aproximado, e média de decimal fixo, não são convertidas.

### Calendário e colunas do Power Query

`Table.AddColumn` é traduzida quando usa ano, mês, dia, trimestre, início do mês, texto com zeros à esquerda, `if`, comparações, soma, subtração e multiplicação de inteiros e junção de textos. Nome de mês só é aceito quando vem de uma lista escrita no próprio Power Query; as formas que dependem do idioma são recusadas. Filtro ou coluna com a data de hoje é aceito com um aviso: o Power BI guarda o dia da última atualização, e o Databricks usa o dia da consulta. Calendário criado do zero é refeito no Databricks quando usa `List.Dates` de um em um dia, ou `CALENDAR` com datas escritas. Calendário com limites tirados de outra tabela continua sem tradução.

### Data relativa

Filtro como "últimos 30 dias" ou "este mês" é fixado no dia da leitura, com as mesmas datas dos dois lados. O relatório mostra o período usado. No kit, que compara com o relatório publicado, o dia é o de UTC, porque [o serviço do Power BI usa UTC](https://learn.microsoft.com/en-us/power-bi/visuals/desktop-slicer-filter-date-range). Nos comandos, que usam o Power BI Desktop, é o do computador. Semana do calendário é recusada, porque depende do dia em que a semana começa.

## Qual arquivo foi lido

O plano e o relatório mostram um código do relatório, um do modelo e um do plano, calculados pelo conteúdo. Eles mudam quando o conteúdo muda, e não com o nome ou a data do arquivo. `powerbi:comparar` recusa resultados gerados com outro plano.

Se o relatório usa campos que o modelo não tem, eles aparecem em uma lista, com a página e o visual. Costuma ser relatório e modelo de versões diferentes. Nada é trocado por um nome parecido.

## Bloqueios

Uma origem com etapa não traduzida bloqueia todas as medidas que dependem dela. Uma regra de acesso não traduzida bloqueia a visão inteira, para não expor linhas. O mesmo vale quando um papel não pôde ser lido por inteiro: o motivo mostra o arquivo.

Tabela ou coluna bloqueada para um papel (OLS) também bloqueia toda visão que a usa: a visão entrega todas as colunas e não sabe esconder uma delas. O motivo mostra o papel e o que ele não pode ver.

## Selo das respostas da Genie

O selo vem do SQL devolvido, não do texto da resposta.

1. **Homologado com o Power BI:** é uma das consultas já conferidas.
2. **Medidas homologadas, recorte novo:** usa só medidas conferidas, em outra combinação de campos ou filtros. Também vale para o exemplo ensinado à Genie com o filtro trocado.
3. **Fora do que foi homologado:** todo o resto, inclusive o que o leitor não reconhece.

Para mostrar o selo no aplicativo, aponte `GENIE_CERTIFICATION_FILE` para o `genie-selo.json`. Ele aparece no topo do resultado, em cada consulta e no HTML exportado; na apresentação, em cada lâmina, na tela e no PDF. Sem o arquivo, nenhum selo aparece; com um arquivo inválido, o servidor não sobe.

- Com várias consultas, a resposta recebe o selo da menos confiável. Só texto, SQL ausente ou mais de três consultas ficam fora do homologado.
- Se o resultado veio cortado, uma consulta homologada passa a "Medidas homologadas, resultado cortado".
- O selo vale para a consulta, não para o texto da Genie, e mostra a data da conferência. Se a medida ou os dados mudarem, compare de novo e troque o arquivo.

## Limites

- Provado só com a Loja Fictícia, em Spark local e, em 26/12/2026, em um Databricks real (Free Edition). No Databricks: 68 de 68 consultas SQL e 22 de 22 da metric view iguais ao Power BI, regra de acesso por região conferida, e YAML 1.1 aceito com `fields:` e com `dimensions:`.
- Genie real, 26/12/2026: 21 de 22 respostas com os números certos. Depois de corrigir a instrução sobre "sem nenhum filtro", 24 de 24, sendo duas repetições; o total geral passou a ser exemplo ensinado. A Genie pode variar: confira o selo e o filtro usado em cada resposta.
- Não testados: dados e permissões de uma empresa, volumes grandes e a leitura do modelo no Fabric.
- Primeiro e último valor de um texto (`MIN` e `MAX`) são convertidos na ordem alfabética sem diferenciar maiúsculas. Falta comparar com o Power BI: aceite só onde a comparação der igual.
- Tabela em modo Import mostra os dados da última atualização. Compare logo após atualizar, ou com a versão da tabela naquele horário.
- Os membros dos papéis não são lidos. Confira antes de dar acesso.
- Consulta sem nenhuma linha dos dois lados fica como não conferida e não entra no selo da Genie.
- Troca de tipo com formato de país (`"pt-BR"`, por exemplo) bloqueia a origem. Sem o formato escrito na etapa, texto que vira número ou data segue a cultura do arquivo no Power BI e a do Databricks no SQL: confira esses campos.
- Relacionamento, comparação e contagem de textos ignoram maiúsculas e espaços no fim, como no Power BI.
- A visão base substitui as tabelas para o usuário final: não conceda acesso direto às tabelas de origem se houver regra por linha.
