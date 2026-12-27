# Projeto React do relatório

O mesmo painel de `relatorio-em-html.html`, em código aberto para continuar. Precisa do Node 22 ou mais novo.

- `npm ci` e depois `npm run dev`: abre o painel neste computador.
- `npm run build`: gera a pasta `dist`, para publicar em um servidor. Ela não abre com dois cliques e **leva os números dentro**.

## Onde mexer
- `src/visuais`: o desenho de cada tipo de visual.
- `src/App.jsx`: página, navegação e botões. `src/estilo.css`: aparência geral.
- `dados/relatorio.json`: páginas, posições, campos e filtros lidos do PBIX.
- `dados/numeros.json`: as respostas do Power BI, gravadas quando o kit rodou. O `.gitignore` deixa este arquivo fora do Git. Sem ele, o painel abre sem números.

Para atualizar os números, rode o kit de novo e troque os dois arquivos de `dados`.

## O que foi conferido
O kit compara com o Power BI a versão em HTML, que usa estes mesmos componentes e estes mesmos números. O resultado está em `comparacao-visual.html` e, quando a conversão roda junto, em `prova-por-visual.html`. Vale para o projeto como o kit entregou: depois de mudar o código ou os números, confira de novo.

## Limites
Os números são uma foto: o projeto não consulta o Power BI nem o Databricks, e uma combinação de filtros que não foi gravada aparece com aviso. Clicar em um gráfico não filtra os outros.
