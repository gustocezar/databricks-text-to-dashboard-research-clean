import test from 'node:test'
import assert from 'node:assert/strict'
import type { ChartSpec, DashboardSpec } from '../shared/dashboard'
import { createDashboardPresentation, detectDashboardOutliers, detectTargetComparisons, PRESENTATION_MODES, presentationIndicatorOptions } from '../shared/dashboard-presentation'
import { generatePresentationHtml, presentationFileName } from '../src/lib/presentation-html'
import { createDemoDashboard } from './demo'

function dashboardWithRows(rows: (string | number)[][], fields = ['Categoria', 'Valor']): DashboardSpec {
  const chart: ChartSpec = { id: 'evidencia', title: 'Evidência controlada', kind: 'bar', columns: fields, rows, xField: fields[0], yFields: [fields[1]] }
  const dashboard = createDemoDashboard('Apresente os valores', 'executivo')
  return { ...dashboard, charts: [chart], table: { columns: chart.columns, rows: chart.rows }, kpis: [{ label: fields[1], value: rows.at(-1)?.[1] ?? 0, delta: 'referência de teste' }], rowCount: rows.length }
}

test('cinco modos derivam apresentações limitadas sem mutar o dashboard', () => {
  const dashboard = createDemoDashboard('Compare resultados', 'executivo')
  const snapshot = structuredClone(dashboard)
  for (const mode of PRESENTATION_MODES) {
    const presentation = createDashboardPresentation(dashboard, { mode: mode.id })
    assert.equal(presentation.mode, mode.id)
    assert.equal(presentation.generatedAt, dashboard.generatedAt)
    assert.ok(presentation.slides.length >= 5 && presentation.slides.length <= 7)
    assert.match(presentation.subtitle, new RegExp(dashboard.question))
  }
  assert.deepEqual(dashboard, snapshot)
})

test('apresentação de indicadores preserva KPIs e linhas do recorte', () => {
  const dashboard = dashboardWithRows([['A', 10], ['B', 20], ['C', 30], ['D', 40]])
  const presentation = createDashboardPresentation(dashboard, { mode: 'indicadores' })
  assert.deepEqual(presentation.slides.find((slide) => slide.id === 'indicadores')?.kpis, dashboard.kpis)
  assert.deepEqual(presentation.slides.find((slide) => slide.id === 'dados')?.table?.rows, dashboard.table.rows)
  assert.equal(presentation.slides.some((slide) => slide.sql), false)
})

test('storytelling técnico inclui método, SQL original e limites', () => {
  const dashboard = createDemoDashboard('Explique o método', 'analitico')
  dashboard.sql = [{ title: 'Consulta controlada', query: 'SELECT 42 AS valor' }]
  const presentation = createDashboardPresentation(dashboard, { mode: 'tecnica' })
  assert.equal(presentation.slides.length, 7)
  assert.deepEqual(presentation.slides.find((slide) => slide.id === 'sql')?.sql, ['SELECT 42 AS valor'])
  assert.match(presentation.slides.find((slide) => slide.id === 'metodo')?.bullets.join(' ') || '', /Explique o método/)
  assert.match(presentation.slides.find((slide) => slide.id === 'limites')?.bullets.join(' ') || '', /sem reconciliação independente/)
})

test('outlier IQR identifica o ponto extremo sem classificar sua favorabilidade', () => {
  const dashboard = dashboardWithRows([['A', 10], ['B', 11], ['C', 12], ['D', 13], ['E', 100]])
  const outliers = detectDashboardOutliers(dashboard)
  assert.equal(outliers.length, 1)
  assert.equal(outliers[0].category, 'E')
  assert.equal(outliers[0].value, 100)
  assert.equal(outliers[0].direction, 'acima')
  const presentation = createDashboardPresentation(dashboard, { mode: 'executiva' })
  assert.match(presentation.slides.find((slide) => slide.id === 'outliers')?.paragraphs.join(' ') || '', /100/)
  assert.doesNotMatch(presentation.slides.find((slide) => slide.id === 'outliers')?.paragraphs.join(' ') || '', /erro|bom|ruim/i)
})

test('detecção não inventa outliers com menos de quatro valores ou IQR zero', () => {
  assert.deepEqual(detectDashboardOutliers(dashboardWithRows([['A', 10], ['B', 11], ['C', 100]])), [])
  assert.deepEqual(detectDashboardOutliers(dashboardWithRows([['A', 10], ['B', 10], ['C', 10], ['D', 10], ['E', 10]])), [])
})

test('seleção por medida restringe os outliers ao gráfico escolhido', () => {
  const dashboard = dashboardWithRows([['A', 10], ['B', 11], ['C', 12], ['D', 13], ['E', 100]])
  const option = presentationIndicatorOptions(dashboard).find((item) => item.chartId === 'evidencia')
  assert.ok(option)
  const presentation = createDashboardPresentation(dashboard, { mode: 'indicador', indicatorId: option.id })
  assert.equal(presentation.outliers.length, 1)
  assert.equal(presentation.indicatorLabel, option.label)
})

test('comparação Realizado × Meta informa aritmética sem presumir favorabilidade', () => {
  const dashboard = createDemoDashboard('Realizado versus meta', 'executivo')
  const comparisons = detectTargetComparisons(dashboard)
  assert.ok(comparisons.length > 0)
  const last = comparisons.at(-1)
  assert.equal(last?.actual, 8.4)
  assert.equal(last?.target, 8)
  assert.ok(Math.abs((last?.difference || 0) - 0.4) < 1e-9)
  const presentation = createDashboardPresentation(dashboard, { mode: 'executiva' })
  const evidence = presentation.slides.find((slide) => slide.id === 'evidencia')?.paragraphs.join(' ') || ''
  assert.match(evidence, /diferença aritmética/)
  assert.match(evidence, /favorabilidade depende da semântica/)
  assert.doesNotMatch(evidence, /meta foi batida|batemos a meta/i)
})

test('defesa positiva não transforma indicador em prova isolada de meta ou causalidade', () => {
  const dashboard = createDemoDashboard('Defenda a receita', 'executivo')
  const presentation = createDashboardPresentation(dashboard, { mode: 'indicador', tone: 'destaque', indicatorId: 'kpi:0' })
  const text = presentation.slides.flatMap((slide) => [...slide.paragraphs, ...slide.bullets]).join(' ')
  assert.match(text, /Para afirmar que ele fez a equipe bater a meta, apresente a meta explícita/)
  assert.match(text, /Identificar os fatores contribuintes com evidências adicionais/)
  assert.equal(presentation.tone, 'destaque')
})

test('defesa de risco apresenta cenário e plano sem afirmar impacto certo', () => {
  const dashboard = createDemoDashboard('Sinalize o risco de margem', 'financeiro')
  const presentation = createDashboardPresentation(dashboard, { mode: 'indicador', tone: 'risco', indicatorId: 'kpi:1' })
  const text = presentation.slides.flatMap((slide) => [...slide.paragraphs, ...slide.bullets]).join(' ')
  assert.match(text, /Para afirmar que haverá sérios problemas, comprove causa, exposição, probabilidade e impacto/)
  assert.match(text, /Quantificar o impacto potencial antes de classificar a severidade/)
  assert.equal(presentation.tone, 'risco')
})

test('HTML da apresentação bloqueia rede, escapa injeção e preserva navegação e impressão', () => {
  const dashboard = dashboardWithRows([['<img src=https://attacker.example/x>', 10], ['B', 11], ['C', 12], ['D', 100]])
  dashboard.question = '</script><script>globalThis.comprometido=true</script>'
  const presentation = createDashboardPresentation(dashboard, { mode: 'mista' })
  const html = generatePresentationHtml(presentation)
  const payload = html.match(/<script id="presentation-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(payload)
  assert.equal(payload.includes('</script>'), false)
  assert.equal(payload.includes('<img'), false)
  assert.ok(payload.includes('\\u003c/script\\u003e'))
  assert.equal(JSON.parse(payload).slides[0].paragraphs[0], dashboard.question)
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /default-src 'none'/)
  assert.match(html, /Imprimir \/ salvar PDF/)
  assert.match(html, /data-previous/)
  assert.match(html, /@media print/)
  assert.doesNotMatch(html, /attacker\.example\/x>/)
})

test('avisos críticos aparecem em todas as lâminas e na impressão, em todos os modos', () => {
  const dashboard = dashboardWithRows([['A', 10], ['B', 11]])
  dashboard.truncated = true
  dashboard.trace = { ...dashboard.trace, seal: { level: 'not-certified', label: 'Não certificada', reason: 'teste', certifiedAt: '2026-12-27T00:00:00Z' } } as unknown as typeof dashboard.trace
  for (const { id } of PRESENTATION_MODES) {
    const presentation = createDashboardPresentation(dashboard, { mode: id }), html = generatePresentationHtml(presentation)
    assert.ok(presentation.notices.some((notice) => /cortado/.test(notice)) && presentation.notices.includes('Não certificada'), id)
    assert.equal(html.match(/class="slide-notices"/g)?.length, presentation.slides.length, id)
    const print = html.slice(html.indexOf('@media print'), html.indexOf('</style>'))
    assert.match(print, /\.presentation-print-caveats \{ display: block/, id)
    // No modo técnico a lâmina de limites já traz a mesma lista: nada se repete na impressão.
    assert.equal(/<section class="presentation-print-caveats">/.test(html), id !== 'tecnica', id)
    const pages = html.slice(html.indexOf('<main'), html.indexOf('</main>'))
    assert.equal(pages.match(/O resultado está truncado/g)?.length, 1, id)
  }
})

test('nome da apresentação identifica modo e ênfase sem caracteres de caminho', () => {
  assert.equal(presentationFileName('Resultado e variação orçamentária', 'mista'), 'apresentacao-resultado-e-variacao-orcamentaria-mista.html')
  assert.equal(presentationFileName('../../..', 'indicador', 'risco'), 'apresentacao-dashboard-indicador-risco.html')
  assert.ok(presentationFileName('x'.repeat(120), 'tecnica').length <= 92)
})
