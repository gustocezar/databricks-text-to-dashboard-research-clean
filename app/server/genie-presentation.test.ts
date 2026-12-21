import test from 'node:test'
import assert from 'node:assert/strict'
import { config } from './config'
import { askGenie } from './genie'
import { optionFor } from '../src/charts/options'
import type { Cell, ModelId } from '../shared/dashboard'

config.databricksHost = 'https://workspace.example'
config.genieSpaceId = 'space-1'
config.genieTimeoutMs = 5_000

interface TestColumn { name: string; type_name?: string; type_text?: string }

async function generate(question: string, modelId: ModelId, columns: TestColumn[], rows: Cell[][]) {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.endsWith('/start-conversation')) {
      return new Response(JSON.stringify({
        conversation_id: 'conv-presentation', message_id: 'msg-presentation', status: 'COMPLETED',
        attachments: [{ attachment_id: 'att-presentation', query: { title: question, query: 'SELECT result FROM genie', description: question } }],
      }), { status: 200 })
    }
    if (url.endsWith('/query-result')) {
      return new Response(JSON.stringify({
        statement_response: {
          status: { state: 'SUCCEEDED' },
          manifest: { schema: { columns }, total_row_count: rows.length, truncated: false },
          result: { data_array: rows },
        },
      }), { status: 200 })
    }
    throw new Error(`URL inesperada: ${url}`)
  }
  try {
    return await askGenie(question, modelId, 'user-token')
  } finally {
    globalThis.fetch = originalFetch
  }
}

test('AF-01 e AF-04: IDs saem das medidas e ranking é ordenado pela receita', async () => {
  const dashboard = await generate('Quais são os cinco clientes com maior receita?', 'comercial', [
    { name: 'customerID', type_name: 'LONG' },
    { name: 'first_name', type_name: 'STRING' },
    { name: 'last_name', type_name: 'STRING' },
    { name: 'total_revenue', type_name: 'DOUBLE' },
  ], [
    [2000001, 'Ana', 'Silva', '100'],
    [2000002, 'Ana', 'Souza', '300'],
  ])

  assert.deepEqual(dashboard.table.rows.map((row) => row[0]), [2000002, 2000001])
  assert.deepEqual(dashboard.charts[0].yFields, ['total_revenue'])
  assert.equal(dashboard.charts[0].xField, 'first_name · last_name')
  assert.equal(dashboard.charts[0].rows[0].at(-1), 'Ana · Souza')
  assert.equal(dashboard.kpis.length, 1)
  assert.equal(dashboard.kpis[0].label, 'Soma de total revenue')
  assert.equal(dashboard.kpis[0].value, 400)
  assert.equal(JSON.stringify(dashboard.kpis).includes('customerID'), false)
})

test('AF-02: medida não aditiva identifica a primeira linha em vez de fingir um total', async () => {
  const dashboard = await generate('Margem por região', 'financeiro', [
    { name: 'region', type_name: 'STRING' },
    { name: 'margin', type_name: 'DOUBLE' },
  ], [['Sul', 0.2], ['Norte', 0.1]])

  assert.equal(dashboard.kpis[0].label, 'margin · primeira linha')
  assert.equal(dashboard.kpis[0].value, 0.2)
  assert.equal(dashboard.kpis[0].delta, 'Valor não agregado; consulte a tabela')
})

test('AF-03: trimestre e ano formam o eixo e produto forma séries alinhadas', async () => {
  const dashboard = await generate('Receita trimestral por produto', 'executivo', [
    { name: 'fiscal_quarter', type_name: 'STRING' },
    { name: 'fiscal_year', type_name: 'DATE' },
    { name: 'product', type_name: 'STRING' },
    { name: 'total_revenue', type_name: 'DOUBLE' },
  ], [
    ['Q2', '2024-01-01', 'Produto A', 20],
    ['Q1', '2024-01-01', 'Produto A', 10],
    ['Q2', '2024-01-01', 'Produto B', 15],
    ['Q1', '2024-01-01', 'Produto B', 5],
  ])

  const chart = dashboard.charts[0]
  assert.equal(chart.kind, 'line')
  assert.equal(chart.xField, 'periodo')
  assert.equal(chart.seriesField, 'product')
  assert.deepEqual(chart.yFields, ['total_revenue'])
  assert.equal(dashboard.kpis[0].value, 50)

  const option = optionFor(chart)
  assert.deepEqual((option.xAxis as { data: string[] }).data, ['Q1/2024', 'Q2/2024'])
  const series = option.series as { name: string; data: (number | null)[] }[]
  assert.deepEqual(series.map((item) => item.name), ['Produto A', 'Produto B'])
  assert.deepEqual(series[0].data, [10, 20])
  assert.deepEqual(series[1].data, [5, 15])
})

test('AF-02 e AF-03: período único vira barras por produto e KPI soma o recorte', async () => {
  const dashboard = await generate('Qual é a receita total de vendas por trimestre para os produtos?', 'comercial', [
    { name: 'fiscal_quarter', type_name: 'STRING' },
    { name: 'fiscal_year', type_name: 'DATE' },
    { name: 'product', type_name: 'STRING' },
    { name: 'total_revenue', type_name: 'DOUBLE' },
  ], [
    ['Q2', '2024-01-01', 'Austin Almond Biscotti', 11148],
    ['Q2', '2024-01-01', 'Golden Gate Ginger', 11595],
    ['Q2', '2024-01-01', 'Orchard Oasis', 10758],
    ['Q2', '2024-01-01', 'Outback Oatmeal', 11199],
    ['Q2', '2024-01-01', 'Pearly Pies', 10785],
    ['Q2', '2024-01-01', 'Tokyo Tidbits', 10986],
  ])

  const chart = dashboard.charts[0]
  assert.equal(chart.kind, 'bar-horizontal')
  assert.equal(chart.xField, 'product')
  assert.equal(chart.seriesField, undefined)
  assert.match(chart.note || '', /Período único: Q2\/2024/)
  assert.equal(dashboard.kpis[0].value, 66471)
  assert.equal(dashboard.kpis[0].delta, 'Soma de 6 valores em 6 linhas retornadas')
})

test('AF-01: resultado somente com identificadores não inventa KPI nem gráfico', async () => {
  const dashboard = await generate('Liste os identificadores', 'analitico', [
    { name: 'customerID', type_name: 'LONG' },
    { name: 'franchise_id', type_name: 'LONG' },
  ], [[1, 10], [2, 20]])

  assert.equal(dashboard.kpis.length, 0)
  assert.equal(dashboard.charts.length, 0)
  assert.equal(dashboard.table.rows.length, 2)
})


test('AF-06: rótulos fiscais são preservados sem inventar virada de ano e ficam pendentes de domínio', async () => {
  const dashboard = await generate('Receita no quarto trimestre fiscal', 'financeiro', [
    { name: 'fiscal_quarter', type_name: 'STRING' },
    { name: 'fiscal_year', type_name: 'DATE' },
    { name: 'revenue', type_name: 'DOUBLE' },
  ], [
    ['Q4', '2024-01-01', 10],
    ['Q4', '2024-11-01', 20],
    ['Q4', '2024-12-01', 30],
  ])

  const chart = dashboard.charts[0]
  const periodIndex = chart.columns.indexOf('periodo')
  assert.ok(periodIndex >= 0)
  assert.deepEqual(chart.rows.map((row) => row[periodIndex]), ['Q4/2024', 'Q4/2024', 'Q4/2024'])
  assert.equal(JSON.stringify(chart.rows).includes('Q4/2025'), false)
  assert.match(chart.note || '', /calendário fiscal e limites de ano exigem validação do responsável pelos dados/)
  assert.equal(dashboard.kpis[0]?.value, 60)
})
