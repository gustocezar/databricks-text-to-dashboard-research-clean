import type { Cell, ChartSpec, DashboardSpec, KpiSpec } from './dashboard'
import { sealDescription } from './genie-trace'

export const PRESENTATION_MODES = [
  { id: 'indicadores', name: 'Números & indicadores', shortName: 'Indicadores', purpose: 'Fatos, valores e evidências em sequência direta.' },
  { id: 'tecnica', name: 'Storytelling técnico', shortName: 'Técnica', purpose: 'Pergunta, método, evidências, SQL e limites.' },
  { id: 'mista', name: 'Apresentação mista', shortName: 'Mista', purpose: 'Leitura de negócio com rastreabilidade técnica.' },
  { id: 'executiva', name: 'Diretoria / executiva', shortName: 'Executiva', purpose: 'Resultado, desvios e decisões para liderança.' },
  { id: 'indicador', name: 'Defesa de indicador', shortName: 'Indicador', purpose: 'Defender um avanço ou sinalizar um risco com evidências.' },
] as const

export type PresentationMode = (typeof PRESENTATION_MODES)[number]['id']
export type PresentationTone = 'destaque' | 'risco'

export interface IndicatorOption {
  id: string
  label: string
  kpi?: KpiSpec
  chartId?: string
  field?: string
}

export interface OutlierInsight {
  id: string
  chartId: string
  chartTitle: string
  field: string
  category: string
  value: number
  direction: 'acima' | 'abaixo'
  lowerFence: number
  upperFence: number
}

export interface TargetComparison {
  chartId: string
  category: string
  actualField: string
  targetField: string
  actual: number
  target: number
  difference: number
}

export interface PresentationSlide {
  id: string
  kicker: string
  title: string
  paragraphs: string[]
  bullets: string[]
  kpis: KpiSpec[]
  chart?: ChartSpec
  table?: { columns: string[]; rows: Cell[][] }
  sql?: string[]
  tone?: PresentationTone
}

export interface DashboardPresentation {
  kind: 'DashboardPresentation'
  version: 1
  title: string
  subtitle: string
  mode: PresentationMode
  tone: PresentationTone
  indicatorLabel?: string
  source: DashboardSpec['source']
  generatedAt: string
  slides: PresentationSlide[]
  outliers: OutlierInsight[]
  caveats: string[]
  /** Avisos curtos que acompanham cada lâmina, na tela e no papel. */
  notices: string[]
}

const normalize = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
const finite = (value: Cell): value is number => typeof value === 'number' && Number.isFinite(value)

export function formatPresentationValue(value: Cell): string {
  if (value === null || value === '') return '—'
  if (typeof value === 'number') return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value)
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  return String(value)
}

export function presentationIndicatorOptions(dashboard: DashboardSpec): IndicatorOption[] {
  const kpis = dashboard.kpis.map((kpi, index) => ({ id: `kpi:${index}`, label: kpi.label, kpi }))
  const measures = dashboard.charts.flatMap((chart) => chart.kind === 'boxplot' ? [] : chart.yFields.map((field) => ({
    id: `chart:${chart.id}:${field}`,
    label: `${field} · ${chart.title}`,
    chartId: chart.id,
    field,
  })))
  return [...kpis, ...measures].filter((option, index, options) => options.findIndex((candidate) => candidate.label === option.label) === index)
}

function quantile(sorted: number[], fraction: number) {
  const position = (sorted.length - 1) * fraction
  const lower = Math.floor(position)
  const remainder = position - lower
  return sorted[lower] + remainder * ((sorted[lower + 1] ?? sorted[lower]) - sorted[lower])
}

/** Detecta somente desvios estatísticos; não atribui causa, favorabilidade ou impacto. */
export function detectDashboardOutliers(dashboard: DashboardSpec, indicatorId?: string): OutlierInsight[] {
  const selected = presentationIndicatorOptions(dashboard).find((option) => option.id === indicatorId)
  const outliers = dashboard.charts.flatMap((chart) => {
    if (['boxplot', 'waterfall', 'gauge'].includes(chart.kind)) return []
    if (selected?.chartId && selected.chartId !== chart.id) return []
    const field = selected?.chartId === chart.id && selected.field ? selected.field : chart.yFields[0]
    const valueIndex = chart.columns.indexOf(field)
    const categoryIndex = chart.columns.indexOf(chart.xField || chart.columns[0])
    if (valueIndex < 0) return []
    const observations = chart.rows.flatMap((row) => {
      const value = row[valueIndex]
      return finite(value) ? [{ value, category: String(row[categoryIndex] ?? '—') }] : []
    })
    if (observations.length < 4) return []
    const sorted = observations.map((item) => item.value).sort((a, b) => a - b)
    const q1 = quantile(sorted, 0.25)
    const q3 = quantile(sorted, 0.75)
    const iqr = q3 - q1
    if (iqr <= 0) return []
    const lowerFence = q1 - 1.5 * iqr
    const upperFence = q3 + 1.5 * iqr
    return observations.flatMap((item, index) => {
      if (item.value >= lowerFence && item.value <= upperFence) return []
      const direction: OutlierInsight['direction'] = item.value > upperFence ? 'acima' : 'abaixo'
      const distance = direction === 'acima' ? item.value - upperFence : lowerFence - item.value
      return [{ id: `${chart.id}-${index}`, chartId: chart.id, chartTitle: chart.title, field, category: item.category, value: item.value, direction, lowerFence, upperFence, distance }]
    })
  })
  return outliers.sort((a, b) => b.distance - a.distance).slice(0, 5).map((outlier) => ({
    id: outlier.id, chartId: outlier.chartId, chartTitle: outlier.chartTitle, field: outlier.field,
    category: outlier.category, value: outlier.value, direction: outlier.direction,
    lowerFence: outlier.lowerFence, upperFence: outlier.upperFence,
  }))
}

export function detectTargetComparisons(dashboard: DashboardSpec): TargetComparison[] {
  const targets = new Set(['meta', 'objetivo', 'target', 'previsto', 'orcado', 'orcamento'])
  const actuals = new Set(['realizado', 'atual', 'actual', 'resultado'])
  return dashboard.charts.flatMap((chart) => {
    const targetField = chart.yFields.find((field) => targets.has(normalize(field)))
    const actualField = chart.yFields.find((field) => actuals.has(normalize(field)))
    if (!targetField || !actualField) return []
    const targetIndex = chart.columns.indexOf(targetField)
    const actualIndex = chart.columns.indexOf(actualField)
    const categoryIndex = chart.columns.indexOf(chart.xField || chart.columns[0])
    return chart.rows.flatMap((row) => {
      const actual = row[actualIndex]
      const target = row[targetIndex]
      if (!finite(actual) || !finite(target)) return []
      return [{ chartId: chart.id, category: String(row[categoryIndex] ?? '—'), actualField, targetField, actual, target, difference: actual - target }]
    })
  })
}

function evidenceTable(chart?: ChartSpec) {
  if (!chart) return undefined
  const columns = [...new Set([chart.xField || chart.columns[0], ...chart.yFields].filter(Boolean))].slice(0, 5)
  return { columns, rows: chart.rows.slice(0, 8).map((row) => columns.map((column) => row[chart.columns.indexOf(column)])) }
}

function chartObservation(chart?: ChartSpec) {
  const field = chart?.yFields[0]
  const valueIndex = chart?.columns.indexOf(field || '') ?? -1
  if (!chart || !field || valueIndex < 0) return 'A evidência disponível deve ser lida na tabela e nos indicadores retornados.'
  const categoryIndex = chart.columns.indexOf(chart.xField || chart.columns[0])
  const rows = chart.rows.filter((row) => finite(row[valueIndex]))
  if (!rows.length) return `Não há valores numéricos suficientes para comparar ${field}.`
  const highest = rows.reduce((current, row) => Number(row[valueIndex]) > Number(current[valueIndex]) ? row : current)
  const lowest = rows.reduce((current, row) => Number(row[valueIndex]) < Number(current[valueIndex]) ? row : current)
  return `${field} varia de ${formatPresentationValue(lowest[valueIndex])} (${String(lowest[categoryIndex] ?? '—')}) a ${formatPresentationValue(highest[valueIndex])} (${String(highest[categoryIndex] ?? '—')}) neste recorte.`
}

function targetObservation(comparison?: TargetComparison) {
  if (!comparison) return 'Não foi encontrada uma dupla explícita Realizado × Meta; não se declara meta batida ou perdida.'
  return `${comparison.category}: ${comparison.actualField} ${formatPresentationValue(comparison.actual)} versus ${comparison.targetField} ${formatPresentationValue(comparison.target)}; diferença aritmética ${formatPresentationValue(comparison.difference)}. A favorabilidade depende da semântica do indicador.`
}

function outlierObservation(outliers: OutlierInsight[]) {
  if (!outliers.length) return 'Nenhum outlier foi detectado pelo critério IQR nos gráficos elegíveis. Isso não elimina riscos de negócio nem pontos fora de uma meta.'
  return outliers.map((item) => `${item.field} em ${item.category}: ${formatPresentationValue(item.value)}, ${item.direction} do intervalo IQR de ${item.chartTitle}.`).join(' ')
}

function slide(id: string, kicker: string, title: string, overrides: Partial<PresentationSlide> = {}): PresentationSlide {
  return { id, kicker, title, paragraphs: [], bullets: [], kpis: [], ...overrides }
}

function decisionBullets(outliers: OutlierInsight[], comparison?: TargetComparison) {
  return [
    comparison ? 'Confirmar com o responsável a semântica da meta e a favorabilidade da diferença apresentada.' : 'Informar meta, período e referência antes de afirmar atingimento ou desvio desfavorável.',
    outliers.length ? `Investigar ${outliers[0].field} em ${outliers[0].category}; validar causa, responsável e prazo antes de agir.` : 'Escolher um indicador para acompanhamento e definir o limiar que exigiria uma ação.',
    'Revisar o recorte e a reconciliação com a fonte antes de usar a apresentação para uma decisão crítica.',
  ]
}

export function createDashboardPresentation(
  dashboard: DashboardSpec,
  options: { mode?: PresentationMode; tone?: PresentationTone; indicatorId?: string } = {},
): DashboardPresentation {
  const mode = options.mode || 'executiva'
  const tone = options.tone || 'destaque'
  const modeInfo = PRESENTATION_MODES.find((item) => item.id === mode) || PRESENTATION_MODES[3]
  const indicatorOptions = presentationIndicatorOptions(dashboard)
  const indicator = indicatorOptions.find((option) => option.id === options.indicatorId) || indicatorOptions[0]
  const selectedChart = indicator?.chartId ? dashboard.charts.find((chart) => chart.id === indicator.chartId) : undefined
  const evidenceChart = selectedChart || dashboard.charts[0]
  const outliers = detectDashboardOutliers(dashboard, mode === 'indicador' ? indicator?.id : undefined)
  const comparison = detectTargetComparisons(dashboard).find((item) => !selectedChart || item.chartId === selectedChart.id) || detectTargetComparisons(dashboard)[0]
  const caveats = [
    ...(dashboard.trace?.seal ? [`${dashboard.trace.seal.label}. ${sealDescription(dashboard.trace.seal)}`] : []),
    'Outliers usam o critério 1,5 × IQR, com ao menos quatro valores; boxplot, waterfall e gauge ficam fora da detecção.',
    'Um outlier é um ponto para investigação, não evidência de erro, causa, meta ou impacto.',
    dashboard.truncated ? 'O resultado está truncado; a apresentação descreve somente o recorte recebido.' : 'A apresentação descreve somente o recorte retornado, sem reconciliação independente com a fonte.',
    dashboard.source === 'synthetic' ? 'Os dados são sintéticos e servem apenas para demonstração.' : 'Revise números, SQL e semântica antes de uma decisão crítica.',
  ]
  const notices = [
    ...(dashboard.source === 'synthetic' ? ['Dados sintéticos'] : []),
    ...(dashboard.truncated ? ['Resultado cortado: faltam linhas'] : []),
    ...(dashboard.trace?.seal ? [dashboard.trace.seal.label] : []),
  ]
  const kpis = dashboard.kpis.slice(0, 4)
  const table = evidenceTable(evidenceChart)
  const sql = dashboard.sql.map((item) => item.query)
  const cover = slide('capa', modeInfo.name, dashboard.title, {
    paragraphs: [dashboard.question, `${modeInfo.purpose} Gerado a partir do mesmo resultado, sem uma nova consulta.`],
  })
  const kpiSlide = slide('indicadores', 'PAINEL DE INDICADORES', 'Os números que sustentam a conversa', { kpis, paragraphs: [chartObservation(evidenceChart)] })
  const evidenceSlide = slide('evidencia', 'EVIDÊNCIA PRINCIPAL', evidenceChart?.title || 'Dados do resultado', {
    chart: evidenceChart, table, paragraphs: [chartObservation(evidenceChart), targetObservation(comparison)],
  })
  const outlierSlide = slide('outliers', 'PONTOS DE ATENÇÃO', outliers.length ? `${outliers.length} outlier(s) para investigar` : 'Outliers e sinais fora da meta não são equivalentes', {
    paragraphs: [outlierObservation(outliers)],
    bullets: ['Validar a qualidade do dado e o contexto do ponto.', 'Não classificar um desvio estatístico como bom ou ruim sem uma referência de negócio.'],
  })
  const dataSlide = slide('dados', 'RECORTE DA EVIDÊNCIA', 'Linhas apresentadas sem alterar os valores', {
    table: evidenceTable(evidenceChart) || { columns: dashboard.table.columns, rows: dashboard.table.rows.slice(0, 8) },
    bullets: [`${dashboard.rowCount} linha(s) no conjunto retornado.`, 'A apresentação pode exibir até oito linhas por evidência; o dashboard original permanece intacto.'],
  })
  const methodSlide = slide('metodo', 'MÉTODO E RASTREABILIDADE', 'Como este resultado foi obtido', {
    bullets: [`Pergunta: ${dashboard.question}`, `Origem: ${dashboard.source === 'genie' ? 'Databricks Genie' : 'demonstração sintética'}`, `Gerado em: ${dashboard.generatedAt}`, `Linhas retornadas: ${dashboard.rowCount}`],
    paragraphs: [dashboard.narrative],
  })
  const sqlSlide = slide('sql', 'EVIDÊNCIA TÉCNICA', 'SQL e verificações necessárias', {
    sql,
    paragraphs: [sql.length ? 'Confira agregações, filtros, períodos e permissões antes de defender a conclusão.' : 'Não há SQL associado a esta demonstração sintética.'],
  })
  const limitsSlide = slide('limites', 'LIMITES E PRÓXIMOS PASSOS', 'O que ainda precisa ser comprovado', { bullets: caveats })
  const decisionSlide = slide('decisoes', 'DECISÃO E ACOMPANHAMENTO', 'Três ações para sair da apresentação com responsáveis', { bullets: decisionBullets(outliers, comparison) })

  let slides: PresentationSlide[]
  if (mode === 'indicadores') slides = [cover, kpiSlide, evidenceSlide, outlierSlide, dataSlide]
  else if (mode === 'tecnica') slides = [cover, methodSlide, kpiSlide, evidenceSlide, outlierSlide, sqlSlide, limitsSlide]
  else if (mode === 'mista') slides = [cover, kpiSlide, evidenceSlide, outlierSlide, decisionSlide, sqlSlide]
  else if (mode === 'indicador') {
    const label = indicator?.label || 'Indicador selecionado'
    const value = indicator?.kpi ? formatPresentationValue(indicator.kpi.value) : undefined
    const delta = indicator?.kpi?.delta
    slides = [
      slide('capa', `DEFESA DE INDICADOR · ${tone === 'destaque' ? 'AVANÇO' : 'RISCO'}`, `${label}: ${tone === 'destaque' ? 'evidência de avanço' : 'risco a investigar'}`, {
        tone,
        paragraphs: [value ? `Valor apresentado: ${value}.${delta ? ` Variação informada: ${delta}.` : ''}` : `Indicador selecionado no gráfico: ${label}.`, 'A ênfase foi escolhida pelo usuário; os valores permanecem os mesmos do dashboard.'],
      }),
      slide('tese', 'TESE DA APRESENTAÇÃO', tone === 'destaque' ? 'Como defender o avanço sem superestimar sua causa' : 'Como sinalizar o risco sem transformar cenário em certeza', {
        tone,
        paragraphs: [tone === 'destaque'
          ? 'Use o indicador como evidência de contribuição. Para afirmar que ele fez a equipe bater a meta, apresente a meta explícita e as demais evidências necessárias.'
          : 'Use o indicador para abrir uma conversa preventiva. Para afirmar que haverá sérios problemas, comprove causa, exposição, probabilidade e impacto.'],
        bullets: [targetObservation(comparison), outlierObservation(outliers)],
      }),
      { ...evidenceSlide, title: `Evidências de ${label}` },
      outlierSlide,
      slide('plano', 'DEFESA E PLANO DE AÇÃO', tone === 'destaque' ? 'Sustentar o avanço e verificar sua permanência' : 'Conter o risco e acompanhar gatilhos', {
        tone,
        bullets: tone === 'destaque'
          ? ['Confirmar a referência e o período do avanço.', 'Identificar os fatores contribuintes com evidências adicionais.', 'Definir como o indicador será monitorado para sustentar o resultado.']
          : ['Definir limiar, responsável e prazo para a investigação.', 'Quantificar o impacto potencial antes de classificar a severidade.', 'Acompanhar o indicador e registrar a ação de contenção.'],
      }),
    ]
  } else slides = [cover, kpiSlide, evidenceSlide, outlierSlide, decisionSlide]

  return {
    kind: 'DashboardPresentation', version: 1,
    title: mode === 'indicador' && indicator ? `${indicator.label} · ${tone === 'destaque' ? 'avanço' : 'risco'}` : dashboard.title,
    subtitle: `${modeInfo.name} · ${dashboard.question}`,
    mode, tone, indicatorLabel: indicator?.label, source: dashboard.source, generatedAt: dashboard.generatedAt,
    slides, outliers, caveats, notices,
  }
}
