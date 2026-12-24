// Cenário sintético P2: dados novos e um exemplo de cada visual suportado.
export const expansionOperations = [
  {
    op: 'add-table', name: 'Faixas de Valor', description: 'Faixas fictícias para o cenário controlado P2.',
    columns: [{ name: 'Faixa', type: 'text' }, { name: 'Ordem', type: 'integer' }, { name: 'Meta', type: 'decimal', formatString: '#,0.00' }],
    rows: [['Baixa', 1, 15], ['Alta', 2, 40.5]],
  },
  { op: 'add-column', table: 'Sales', name: 'Faixa', type: 'text', expression: 'IF(Sales[Amount] < 20, "Baixa", "Alta")' },
  { op: 'add-relationship', name: 'SalesFaixas', from: 'Sales[Faixa]', to: 'Faixas de Valor[Faixa]' },
  { op: 'add-measure', table: 'Sales', name: 'Total Sales', expression: 'SUM(Sales[Amount])', formatString: '#,0.00' },
  { op: 'add-measure', table: 'Faixas de Valor', name: 'Meta Total', expression: "SUM('Faixas de Valor'[Meta])", formatString: '#,0.00' },
  { op: 'add-card', page: 'Overview', name: 'totalSalesCard', measure: 'Sales[Total Sales]', position: { x: 420, y: 24, width: 280, height: 120 }, title: 'Total Sales' },
  {
    op: 'add-visual', page: 'Overview', name: 'faixaSlicer', title: 'Faixa', position: { x: 720, y: 24, width: 260, height: 120 },
    visual: { type: 'slicer', field: 'Faixas de Valor[Faixa]' },
  },
  {
    op: 'add-visual', page: 'Overview', name: 'vendasColunas', title: 'Vendas e meta por faixa', position: { x: 24, y: 164, width: 400, height: 260 },
    visual: { type: 'column', category: 'Faixas de Valor[Faixa]', values: ['Sales[Total Sales]', 'Faixas de Valor[Meta Total]'] },
  },
  {
    op: 'add-visual', page: 'Overview', name: 'vendasBarras', title: 'Vendas por faixa', position: { x: 440, y: 164, width: 400, height: 260 },
    visual: { type: 'bar', category: 'Faixas de Valor[Faixa]', values: ['Sales[Total Sales]'] },
  },
  {
    op: 'add-visual', page: 'Overview', name: 'vendasLinhas', title: 'Vendas por ordem', position: { x: 856, y: 164, width: 400, height: 260 },
    visual: { type: 'line', category: 'Faixas de Valor[Ordem]', values: ['Sales[Total Sales]'] },
  },
  {
    op: 'add-visual', page: 'Overview', name: 'faixasTabela', title: 'Tabela', position: { x: 24, y: 440, width: 600, height: 260 },
    visual: { type: 'table', fields: ['Faixas de Valor[Faixa]', 'Faixas de Valor[Meta]', 'Sales[Total Sales]'] },
  },
  {
    op: 'add-visual', page: 'Overview', name: 'faixasMatriz', title: 'Matriz', position: { x: 640, y: 440, width: 616, height: 260 },
    visual: { type: 'matrix', rows: ['Faixas de Valor[Faixa]'], columns: ['Faixas de Valor[Ordem]'], values: ['Sales[Total Sales]'] },
  },
]
