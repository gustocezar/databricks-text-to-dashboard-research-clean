import test from 'node:test'
import assert from 'node:assert/strict'
import { MODEL_IDS, type ChartSpec, type DashboardSpec, type ModelId } from '../shared/dashboard'
import { createDashboardVariant } from '../shared/dashboard-variants'
import { optionFor } from '../src/charts/options'
import { createDemoDashboard } from './demo'

function dashboardWithChart(chart: ChartSpec, question = chart.title): DashboardSpec {
  const dashboard = createDemoDashboard(question, 'executivo')
  return {
    ...dashboard,
    title: chart.title,
    charts: [chart],
    table: { columns: chart.columns, rows: chart.rows },
    rowCount: chart.rows.length,
    conversationId: 'conversa-canônica',
  }
}

const canonicalFields = ['kind', 'version', 'title', 'question', 'source', 'generatedAt', 'narrative', 'kpis', 'table', 'sql', 'suggestedQuestions', 'conversationId', 'trace', 'rowCount', 'truncated'] as const

test('todos os seis modelos preservam o resultado canônico e não mutam a apresentação original', () => {
  const original = {
    ...createDemoDashboard('Compare o resultado consolidado', 'executivo'),
    conversationId: 'conversation-123',
    trace: {
      conversationId: 'conversation-123', messageId: 'message-123', responseKind: 'query' as const,
      attachmentCount: 1, queryAttachmentCount: 1, processedQueryCount: 1,
      textAttachmentCount: 0, externalLinksOnly: false,
    },
  }
  const snapshot = structuredClone(original)

  for (const modelId of MODEL_IDS) {
    const variant = createDashboardVariant(original, modelId)
    assert.equal(variant.modelId, modelId)
    for (const field of canonicalFields) assert.deepEqual(variant[field], original[field], `${modelId}: ${field}`)
    assert.equal(variant.charts.length, original.charts.length)
    variant.charts.forEach((chart, index) => {
      assert.deepEqual(chart.columns, original.charts[index].columns)
      assert.deepEqual(chart.rows, original.charts[index].rows)
      assert.ok(Object.keys(optionFor(chart)).length > 0)
    })
  }

  assert.deepEqual(original, snapshot)
  assert.strictEqual(createDashboardVariant(original, original.modelId), original)
})

test('top 5 de receita usa apenas apresentações categóricas compatíveis', () => {
  const dashboard = dashboardWithChart({
    id: 'top-5', title: 'Top 5 produtos por receita', kind: 'bar',
    columns: ['Produto', 'Receita'], rows: [['A', 55], ['B', 48], ['C', 40], ['D', 32], ['E', 20]],
    xField: 'Produto', yFields: ['Receita'],
  }, 'Quais são os cinco produtos com maior receita de vendas?')
  const expected: Record<ModelId, ChartSpec['kind']> = {
    executivo: 'bar', comercial: 'bar-horizontal', operacional: 'bar',
    analitico: 'treemap', financeiro: 'bar', governanca: 'bar',
  }

  for (const modelId of MODEL_IDS) {
    const chart = createDashboardVariant(dashboard, modelId).charts[0]
    assert.equal(chart.kind, expected[modelId])
    assert.notEqual(chart.kind, 'gauge')
    assert.notEqual(chart.kind, 'radar')
  }
})

test('dispersão exige duas medidas numéricas e pelo menos seis linhas', () => {
  const dashboard = dashboardWithChart({
    id: 'medidas', title: 'Receita e margem por produto', kind: 'bar',
    columns: ['Produto', 'Receita', 'Margem'],
    rows: [['A', 100, 20], ['B', 90, 25], ['C', 80, 18], ['D', 70, 30], ['E', 60, 22], ['F', 50, 28]],
    xField: 'Produto', yFields: ['Receita', 'Margem'],
  })
  const scatter = createDashboardVariant(dashboard, 'comercial').charts[0]
  assert.equal(scatter.kind, 'scatter')
  assert.equal(scatter.xField, 'Receita')
  assert.deepEqual(scatter.yFields, ['Margem'])

  const insufficient = { ...dashboard, charts: [{ ...dashboard.charts[0], rows: dashboard.charts[0].rows.slice(0, 5) }] }
  assert.equal(createDashboardVariant(insufficient, 'comercial').charts[0].kind, 'bar-horizontal')
})

test('gauge exige percentual semântico, uma linha e escala de zero a cem', () => {
  const sla = dashboardWithChart({
    id: 'sla', title: 'SLA atual', kind: 'bar', columns: ['Indicador', 'SLA'],
    rows: [['Dentro do SLA', 96.4]], xField: 'Indicador', yFields: ['SLA'],
  })
  assert.equal(createDashboardVariant(sla, 'operacional').charts[0].kind, 'gauge')

  const revenue = dashboardWithChart({
    id: 'receita', title: 'Receita consolidada', kind: 'bar', columns: ['Produto', 'Receita'],
    rows: [['A', 50]], xField: 'Produto', yFields: ['Receita'],
  })
  assert.equal(createDashboardVariant(revenue, 'operacional').charts[0].kind, 'bar')

  const outsideScale = structuredClone(sla)
  outsideScale.charts[0].rows[0][1] = 104
  assert.equal(createDashboardVariant(outsideScale, 'operacional').charts[0].kind, 'bar')
})

test('radar exige significado percentual e heatmap exige duas categorias e uma medida', () => {
  const quality = dashboardWithChart({
    id: 'qualidade', title: 'Qualidade por dimensão', kind: 'bar', columns: ['Dimensão', 'Cobertura'],
    rows: [['Completude', 92], ['Validade', 96], ['Consistência', 91]], xField: 'Dimensão', yFields: ['Cobertura'],
  })
  assert.equal(createDashboardVariant(quality, 'governanca').charts[0].kind, 'radar')

  const matrix = dashboardWithChart({
    id: 'matriz', title: 'Incidentes por dia e turno', kind: 'bar',
    columns: ['Dia', 'Turno', 'Incidentes'], rows: [['Seg', 'Manhã', 2], ['Seg', 'Tarde', 3], ['Ter', 'Manhã', 4]],
    xField: 'Dia', yFields: ['Incidentes'],
  })
  assert.equal(createDashboardVariant(matrix, 'operacional').charts[0].kind, 'heatmap')
  assert.equal(createDashboardVariant(matrix, 'analitico').charts[0].kind, 'heatmap')

  const incompatible = dashboardWithChart({
    id: 'sem-matriz', title: 'Realizado e previsto', kind: 'bar',
    columns: ['Produto', 'Realizado', 'Previsto'], rows: [['A', 10, 12], ['B', 20, 18]],
    xField: 'Produto', yFields: ['Realizado', 'Previsto'],
  })
  assert.notEqual(createDashboardVariant(incompatible, 'operacional').charts[0].kind, 'heatmap')
  assert.notEqual(createDashboardVariant(incompatible, 'analitico').charts[0].kind, 'heatmap')
})

test('boxplot e waterfall conservam sua estrutura semântica em todas as versões', () => {
  for (const [sourceModel, chartIndex] of [['analitico', 1], ['financeiro', 0]] as const) {
    const original = createDemoDashboard('Preserve o gráfico especializado', sourceModel)
    const kind = original.charts[chartIndex].kind
    for (const modelId of MODEL_IDS) {
      assert.equal(createDashboardVariant(original, modelId).charts[chartIndex].kind, kind)
    }
  }
})
