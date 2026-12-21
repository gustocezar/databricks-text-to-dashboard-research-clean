import type { Cell, ChartKind, ChartSpec, DashboardSpec, ModelId } from './dashboard'

const normalize = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')

function isNumericColumn(chart: ChartSpec, field: string) {
  const index = chart.columns.indexOf(field)
  if (index < 0) return false
  const values = chart.rows.map((row) => row[index]).filter((value): value is Cell => value !== null && value !== '')
  return values.length > 0 && values.every((value) => typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))))
}

function isTemporalChart(chart: ChartSpec) {
  if (chart.kind === 'line' || chart.kind === 'area') return true
  const field = normalize(chart.xField || chart.columns[0] || '')
  return /(^|_)(data|date|dia|day|mes|month|ano|year|periodo|period|trimestre|quarter|semana|week)($|_)/.test(field)
    || /fiscal(year|quarter|month|week|day)$/.test(field)
    || /per[ií]odo no eixo horizontal/i.test(chart.note || '')
}

function numericValues(chart: ChartSpec, field: string) {
  const index = chart.columns.indexOf(field)
  return chart.rows.map((row) => Number(row[index])).filter(Number.isFinite)
}

function supportsHeatmap(chart: ChartSpec) {
  return chart.columns.length >= 3
    && !isNumericColumn(chart, chart.columns[0])
    && !isNumericColumn(chart, chart.columns[1])
    && isNumericColumn(chart, chart.columns[2])
}

function cloneChart(chart: ChartSpec): ChartSpec {
  return { ...chart, columns: [...chart.columns], rows: chart.rows.map((row) => [...row]), yFields: [...chart.yFields] }
}

function chartVariant(chart: ChartSpec, modelId: ModelId, question: string): ChartSpec {
  const variant = cloneChart(chart)
  const measures = chart.yFields.filter((field) => isNumericColumn(chart, field))
  if (!measures.length) return variant

  // Estes formatos dependem de uma estrutura semântica específica já validada na origem.
  if (chart.kind === 'boxplot' || chart.kind === 'waterfall') return variant

  const category = chart.xField && !isNumericColumn(chart, chart.xField)
    ? chart.xField
    : chart.columns.find((field) => field !== chart.seriesField && !isNumericColumn(chart, field))
  const temporal = isTemporalChart(chart)
  const composition = chart.kind === 'donut' || /composi|distribui|participa|mix/i.test(`${question} ${chart.title}`)
  const firstValues = numericValues(chart, measures[0])
  const nonNegative = firstValues.every((value) => value >= 0)
  const percentageScale = measures.every((measure) => numericValues(chart, measure).every((value) => value >= 0 && value <= 100))
  const percentageMeaning = /%|\b(percentual|percent|porcentagem|sla|taxa|score|indice|conformidade|cobertura|retencao|conversao|disponibilidade|qualidade|atingimento|adesao)\b/i
    .test(normalize([chart.title, ...measures].join(' ')))

  const categorical = (kind: ChartKind): ChartSpec => ({
    ...variant, kind, xField: category || chart.xField, yFields: measures, seriesField: chart.seriesField,
    note: kind === 'scatter' || kind === 'treemap' || kind === 'heatmap' || kind === 'gauge' ? undefined : chart.note,
  })
  const scatter = (): ChartSpec | undefined => {
    if (measures.length < 2 || chart.rows.length < 6) return undefined
    return {
      ...variant, kind: 'scatter', xField: measures[0], yFields: [measures[1]], seriesField: undefined,
      note: `Dispersão entre ${measures[0]} e ${measures[1]}; os valores da consulta não foram alterados.`,
    }
  }
  const heatmap = (): ChartSpec | undefined => supportsHeatmap(chart)
    ? { ...variant, kind: 'heatmap', xField: chart.columns[0], yFields: [chart.columns[2]], seriesField: undefined, note: undefined }
    : undefined

  if (modelId === 'comercial') {
    return scatter() || categorical(chart.kind === 'funnel' ? 'funnel' : 'bar-horizontal')
  }
  if (modelId === 'operacional') {
    if (chart.rows.length === 1 && measures.length === 1 && percentageMeaning && percentageScale) {
      return { ...categorical('gauge'), note: 'Gauge em escala de 0 a 100, usando o valor retornado pela consulta.' }
    }
    return heatmap() || categorical(temporal ? 'area' : 'bar')
  }
  if (modelId === 'analitico') {
    if (chart.kind === 'heatmap') return categorical('heatmap')
    const distribution = scatter()
    if (distribution) return distribution
    const matrix = heatmap()
    if (matrix) return matrix
    return categorical(category && nonNegative ? 'treemap' : 'bar')
  }
  if (modelId === 'financeiro') {
    if (composition && category && nonNegative && chart.rows.length <= 8) return categorical('donut')
    return categorical(temporal ? 'line' : 'bar')
  }
  if (modelId === 'governanca') {
    if (chart.kind === 'bar-line' || chart.kind === 'radar') return categorical(chart.kind)
    if (category && chart.rows.length >= 3 && percentageMeaning && percentageScale) return categorical('radar')
    return categorical(measures.length > 1 ? 'bar-line' : 'bar')
  }
  return (!category ? scatter() : undefined) || categorical(temporal ? 'line' : composition && nonNegative ? 'donut' : 'bar')
}

/**
 * Cria uma apresentação alternativa sem consultar a fonte nem alterar o resultado canônico.
 * Campos e linhas dos gráficos são preservados; apenas a representação compatível muda.
 */
export function createDashboardVariant(dashboard: DashboardSpec, modelId: ModelId): DashboardSpec {
  if (dashboard.modelId === modelId) return dashboard
  return {
    ...dashboard,
    modelId,
    kpis: dashboard.kpis.map((kpi) => ({ ...kpi })),
    charts: dashboard.charts.map((chart) => chartVariant(chart, modelId, dashboard.question)),
    table: { columns: [...dashboard.table.columns], rows: dashboard.table.rows.map((row) => [...row]) },
    sql: dashboard.sql.map((item) => ({ ...item })),
    suggestedQuestions: [...dashboard.suggestedQuestions],
  }
}
