# Projeto React do catálogo de relatórios

O mesmo catálogo de `catalogo-de-relatorios.html`, em código aberto para continuar. Precisa do Node 22 ou mais novo.

- `npm ci` e depois `npm run dev`: abre o catálogo neste computador.
- `npm run build`: gera a pasta `dist`, para publicar em um servidor. Ela não abre com dois cliques e **leva os números dentro**.

## Onde mexer
- `src/modelos/index.js`: a lista dos modelos. Para retirar um, apague a linha dele. Para acrescentar, escreva um componente e uma linha nova.
- `src/motor.js`: os cálculos, iguais para todos os modelos, e a sugestão por texto, que usa regras e não IA.
- `src/estilo.css`: a aparência. As cores de cada modelo estão na lista dos modelos.
- `dados/catalogo.json`: os totais por mês, produto, região e canal, lidos quando o kit rodou. O `.gitignore` deixa este arquivo fora do Git.

Para atualizar os números, rode o kit de novo e troque `dados/catalogo.json`. Os filtros e a simulação recalculam na hora com esses totais, sem consultar o Power BI.

Bibliotecas: React (MIT), ECharts (Apache 2.0) e fonte Geist (OFL 1.1).
