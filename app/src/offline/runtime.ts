import { echarts } from '../charts/echarts'
import { optionFor } from '../charts/options'
import type { ChartSpec, DashboardSpec } from '../../shared/dashboard'
import { formatCell } from '../../shared/cell-format'
import { emptyStateForDashboard, sealDescription } from '../../shared/genie-trace'
import { DEFAULT_BRAND, normalizeBrandConfig, type BrandConfig } from '../../shared/branding'
import { appendRestrictedMarkdown } from './markdown-dom'

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function chartCategoryIndex(chart: ChartSpec) {
  const index = chart.columns.indexOf(chart.xField || chart.columns[0])
  return index >= 0 ? index : 0
}

export function render(root: HTMLElement, dashboard: DashboardSpec, brand: BrandConfig = DEFAULT_BRAND) {
  const safeBrand = normalizeBrandConfig(brand)
  document.title = `${dashboard.title} · Dashboard offline`
  root.replaceChildren()
  const shell = element('div', 'offline-shell')

  const header = element('header', 'offline-header')
  const heading = element('div')
  if (safeBrand.logoDataUrl || safeBrand.organization) {
    const brandHeader = element('div', 'offline-brand')
    if (safeBrand.logoDataUrl) {
      const logo = element('img')
      logo.src = safeBrand.logoDataUrl
      logo.alt = safeBrand.organization ? `Logo ${safeBrand.organization}` : 'Logo da empresa'
      brandHeader.append(logo)
    }
    if (safeBrand.organization) brandHeader.append(element('span', undefined, safeBrand.organization))
    heading.append(brandHeader)
  }
  heading.append(
    element('span', `offline-badge ${dashboard.source}`, dashboard.source === 'genie' ? 'Dados Databricks · Genie' : 'Dados sintéticos · demonstração'),
    ...(dashboard.trace?.seal ? [element('span', `offline-seal ${dashboard.trace.seal.trust}`, dashboard.trace.seal.label)] : []),
    element('h1', undefined, dashboard.title),
    element('p', undefined, dashboard.question),
    ...(dashboard.trace?.seal ? [element('p', 'offline-seal-reason', sealDescription(dashboard.trace.seal))] : []),
  )
  const formattedDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(dashboard.generatedAt))
  header.append(heading, element('span', 'offline-date', `Gerado em ${formattedDate}`))
  shell.append(header)
  shell.append(element('p', 'offline-note', 'Snapshot offline. Os filtros alteram somente os dados já incorporados; nenhuma consulta ao Databricks é executada.'))
  if (dashboard.truncated) shell.append(element('p', 'offline-note', dashboard.source === 'synthetic' ? 'A prévia local usa uma amostra limitada; o plano dbldatagen conserva o volume solicitado separadamente.' : 'O resultado foi limitado pelo BFF antes da exportação; KPIs e gráficos representam somente as linhas incorporadas, não o total da fonte.'))

  if (safeBrand.guidelines) {
    const guidelines = element('section', 'offline-brand-rules')
    guidelines.append(element('h2', undefined, `Diretrizes da marca${safeBrand.organization ? ` · ${safeBrand.organization}` : ''}`), element('p', undefined, safeBrand.guidelines))
    shell.append(guidelines)
  }

  if (dashboard.kpis.length) {
    const kpis = element('section', 'offline-kpis')
    kpis.setAttribute('aria-label', 'Indicadores principais')
    dashboard.kpis.forEach((kpi) => {
      const card = element('article', 'offline-kpi')
      card.append(element('span', undefined, kpi.label), element('strong', undefined, formatCell(kpi.value)))
      if (kpi.delta) card.append(element('small', undefined, kpi.delta))
      kpis.append(card)
    })
    shell.append(kpis)
  }

  const pendingCharts: { spec: ChartSpec; container: HTMLElement; filter: HTMLSelectElement; empty: HTMLElement }[] = []
  if (dashboard.charts.length) {
    const charts = element('section', 'offline-charts')
    charts.setAttribute('aria-label', 'Gráficos do dashboard')
    dashboard.charts.forEach((chart) => {
      const card = element('article', 'offline-chart-card')
      const cardHeading = element('div', 'offline-card-heading')
      const title = element('div')
      title.append(element('h2', undefined, chart.title), element('span', undefined, chart.kind))
      cardHeading.append(title)
      const filterLabel = element('label', 'offline-filter')
      filterLabel.append(element('span', undefined, 'Filtrar categoria'))
      const filter = element('select')
      filter.setAttribute('aria-label', `Filtrar categoria em ${chart.title}`)
      const all = element('option', undefined, 'Todas as categorias')
      all.value = ''
      filter.append(all)
      const categoryIndex = chartCategoryIndex(chart)
      const categories = [...new Set(chart.rows.map((row) => String(row[categoryIndex] ?? '—')))]
      categories.forEach((category) => {
        const option = element('option', undefined, category)
        option.value = category
        filter.append(option)
      })
      filterLabel.append(filter)
      const container = element('div', 'offline-chart')
      container.setAttribute('role', 'img')
      container.setAttribute('aria-label', chart.title)
      const empty = element('p', 'offline-empty', 'Nenhuma linha neste recorte.')
      empty.hidden = true
      card.append(cardHeading, filterLabel, container, empty)
      if (chart.note) card.append(element('small', undefined, chart.note))
      charts.append(card)
      pendingCharts.push({ spec: chart, container, filter, empty })
    })
    shell.append(charts)
  } else {
    const emptyState = emptyStateForDashboard(dashboard)
    const empty = element('section', 'offline-empty-state')
    empty.append(element('h2', undefined, emptyState.title), element('p', undefined, emptyState.description))
    shell.append(empty)
  }

  const narrative = element('section', 'offline-narrative')
  const narrativeText = element('p')
  appendRestrictedMarkdown(narrativeText, dashboard.narrative)
  narrative.append(element('h2', undefined, 'Leitura do resultado'), narrativeText)
  shell.append(narrative)

  if (dashboard.table.columns.length) {
    const section = element('section', 'offline-table')
    const tableHeading = element('div', 'offline-table-heading')
    const titleGroup = element('div')
    titleGroup.append(element('h2', undefined, 'Dados do resultado'), element('span', 'offline-row-count', `${dashboard.rowCount} linha(s) no conjunto retornado`))
    const searchLabel = element('label', 'offline-search')
    searchLabel.append(element('span', undefined, 'Pesquisar na tabela'))
    const search = element('input')
    search.type = 'search'
    search.placeholder = 'Digite para filtrar todas as colunas'
    searchLabel.append(search)
    tableHeading.append(titleGroup, searchLabel)
    const scroll = element('div', 'offline-table-scroll')
    const table = element('table')
    const thead = element('thead')
    const headerRow = element('tr')
    dashboard.table.columns.forEach((column) => headerRow.append(element('th', undefined, column)))
    thead.append(headerRow)
    const tbody = element('tbody')
    table.append(thead, tbody)
    scroll.append(table)
    const visibleCount = element('p', 'offline-row-count')
    visibleCount.setAttribute('role', 'status')
    const updateTable = () => {
      const query = search.value.trim().toLocaleLowerCase('pt-BR')
      const rows = dashboard.table.rows.filter((row) => !query || row.some((cell) => String(cell ?? '').toLocaleLowerCase('pt-BR').includes(query)))
      tbody.replaceChildren()
      rows.forEach((row) => {
        const tableRow = element('tr')
        row.forEach((cell, cellIndex) => tableRow.append(element('td', undefined, formatCell(cell, dashboard.table.columns[cellIndex]))))
        tbody.append(tableRow)
      })
      visibleCount.textContent = `${rows.length} de ${dashboard.table.rows.length} linha(s) incorporadas`
    }
    search.addEventListener('input', updateTable)
    updateTable()
    section.append(tableHeading, scroll, visibleCount)
    shell.append(section)
  }

  if (dashboard.source === 'genie') {
    const traceCard = element('details', 'offline-traceability')
    const summary = element('summary')
    const summaryText = element('span')
    summaryText.append(
      element('strong', undefined, 'Fontes e rastreabilidade'),
      element('small', undefined, dashboard.sql.length ? `${dashboard.sql.length} consulta(s) SQL · referências e detalhes técnicos` : 'Nenhuma consulta SQL nesta resposta · ver detalhes'),
    )
    summary.append(summaryText)
    const body = element('div', 'offline-traceability-body')
    body.append(element('p', undefined, 'Veja o que o Genie retornou e de onde o SQL gerado referencia os dados. As referências são extraídas do SQL e não substituem a linhagem oficial do Unity Catalog.'))
    if (dashboard.trace) {
      const metadata = element('dl', 'offline-traceability-metadata')
      const entries = [
        ['Tipo de resposta', dashboard.trace.responseKind === 'query' ? 'Consulta de dados' : dashboard.trace.responseKind === 'text-only' ? 'Somente texto' : 'Vazia'],
        ['Anexos / consultas', `${dashboard.trace.attachmentCount} / ${dashboard.trace.queryAttachmentCount}`],
        ['Conversa', dashboard.trace.conversationId],
        ['Mensagem', dashboard.trace.messageId],
      ]
      entries.forEach(([label, value]) => {
        const item = element('div')
        item.append(element('dt', undefined, label), element('dd', undefined, value))
        metadata.append(item)
      })
      body.append(metadata)
    }
    if (!dashboard.sql.length) body.append(element('p', 'offline-traceability-empty', dashboard.trace?.responseKind === 'query' ? 'Houve um anexo de consulta, mas o SQL não foi disponibilizado nesta resposta.' : 'Nenhuma consulta SQL foi retornada. Esta resposta não trouxe dados de tabela ou view; detalhe a pergunta para continuar.'))
    dashboard.sql.forEach((item) => {
      const query = element('section', 'offline-traceability-query')
      query.append(element('h3', undefined, item.title))
      if (item.seal) query.append(element('span', `offline-seal ${item.seal.trust}`, item.seal.label), element('p', 'offline-seal-reason', sealDescription(item.seal)))
      if (item.description) {
        const description = element('div', 'offline-traceability-description')
        description.append(
          element('strong', undefined, 'Descrição original do Genie — não validada'),
          element('p', 'table-note', 'Este metadado pode divergir da pergunta, do SQL e dos dados; use-o somente para diagnóstico.'),
          element('p', undefined, item.description),
        )
        query.append(description)
      }
      query.append(element('h4', undefined, 'Referências detectadas no SQL'))
      if (item.sources?.length) {
        const sources = element('ul', 'offline-traceability-sources')
        item.sources.forEach((source) => {
          const entry = element('li')
          entry.append(element('code', undefined, source))
          sources.append(entry)
        })
        query.append(sources)
      } else query.append(element('p', undefined, 'Não foi possível identificar referências automaticamente. Confira o SQL completo.'))
      const sql = element('details', 'offline-traceability-sql')
      sql.append(element('summary', undefined, 'Ver SQL gerado'), element('pre', undefined, item.query))
      query.append(sql)
      body.append(query)
    })
    traceCard.append(summary, body)
    shell.append(traceCard)
  }

  if (dashboard.suggestedQuestions.length) {
    const questions = element('section', 'offline-questions')
    questions.append(element('h2', undefined, 'Perguntas sugeridas para uma nova análise no aplicativo'))
    const list = element('ul')
    dashboard.suggestedQuestions.forEach((question) => list.append(element('li', undefined, question)))
    questions.append(list)
    shell.append(questions)
  }

  shell.append(element('footer', 'offline-footer', 'Arquivo autocontido com dados e runtime incorporados. Não há atualização automática, autenticação ou revogação após o download. Compartilhe somente com destinatários autorizados.'))
  root.append(shell)

  pendingCharts.forEach(({ spec, container, filter, empty }) => {
    const instance = echarts.init(container, undefined, { renderer: 'canvas' })
    const update = () => {
      const categoryIndex = chartCategoryIndex(spec)
      const rows = filter.value ? spec.rows.filter((row) => String(row[categoryIndex] ?? '—') === filter.value) : spec.rows
      empty.hidden = rows.length > 0
      instance.setOption(optionFor({ ...spec, rows }, safeBrand), { notMerge: true })
      instance.resize()
    }
    filter.addEventListener('change', update)
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(container)
    update()
  })
}
