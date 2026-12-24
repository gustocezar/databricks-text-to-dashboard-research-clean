import type { PowerBIField, PowerBIFilter, PowerBIPage, PowerBIReportSpec, PowerBIVisual } from '../shared/powerbi'
import { asArray, asRecord, embeddedText, number, parseEmbeddedJson, parsePowerBIJson, text, uniqueStrings } from './powerbi-ast'
import { filterContainers, readFilter, slicerSelection } from './powerbi-filters'

export interface PowerBIReportResult {
  report: PowerBIReportSpec['report']
  format: PowerBIReportSpec['source']['reportFormat']
  filterContext: PowerBIFilter[]
  warnings: string[]
}

interface ArchiveTextPart {
  path: string
  bytes: Uint8Array
}

const visualKindMappings: [RegExp, string][] = [
  [/^(?:card|cardVisual|multiRowCard|kpi)$/i, 'kpi'],
  [/^(?:textbox)$/i, 'text'],
  [/^(?:slicer|advancedSlicer|dropdownSlicer|advancedSlicerVisual|listSlicer|textSlicer)$/i, 'filter'],
  [/^(?:tableEx|table|matrix|pivotTable)$/i, 'table'],
  [/^(?:donutChart|pieChart)$/i, 'pie'],
  [/^(?:lineChart|lineClusteredChart|areaChart|stackedAreaChart|lineStackedColumnComboChart|lineClusteredColumnComboChart)$/i, 'line'],
  [/^(?:clusteredBarChart|barChart|stackedBarChart|hundredPercentStackedBarChart|clusteredColumnChart|columnChart|stackedColumnChart|hundredPercentStackedColumnChart|ribbonChart)$/i, 'bar'],
  [/^(?:scatterChart|bubbleChart)$/i, 'scatter'],
  [/^(?:funnelChart)$/i, 'funnel'],
  [/^(?:gauge|radialGauge)$/i, 'gauge'],
  [/^(?:treemap)$/i, 'treemap'],
  [/^(?:waterfallChart)$/i, 'waterfall'],
]

export function mapPowerBIVisualKind(type: string): string | undefined {
  return visualKindMappings.find(([pattern]) => pattern.test(type))?.[1]
}

type FilterLocation = { page?: string; visual?: string }

/** Filtros ativos de um relatório, página ou visual, legíveis e com o contexto estruturado. */
function readFilters(owner: Record<string, unknown>, scope: 'report' | 'page' | 'visual', location: FilterLocation, context: PowerBIFilter[]): string[] {
  return filterContainers(owner).flatMap((container) => {
    if (typeof container === 'string') return container.trim() ? [container] : []
    if (!('filter' in asRecord(container)) && !('field' in asRecord(container))) return Object.keys(asRecord(container)).length ? [JSON.stringify(container)] : []
    const filter = readFilter(container, scope, location)
    if (filter) context.push(filter)
    return filter ? [filter.description] : []
  })
}

/** A seleção salva em uma segmentação filtra a página inteira; por isso entra no contexto e nos filtros do visual. */
function readSlicer(type: string, visual: Record<string, unknown>, location: FilterLocation, context: PowerBIFilter[]): string[] {
  if (mapPowerBIVisualKind(type) !== 'filter') return []
  const filter = readFilter(slicerSelection(visual), 'slicer', location)
  if (filter) context.push(filter)
  return filter ? [filter.description] : []
}

function fieldFromProjection(value: unknown): PowerBIField | null {
  const projection = asRecord(value)
  const queryRef = text(projection.queryRef)
  const nativeQueryRef = text(projection.nativeQueryRef)
  const displayName = text(projection.displayName)
  const reference = nativeQueryRef || queryRef
  const direct = reference.match(/^(?:'([^']+)'|([\w ]+))\.([\w ]+)$/)
  const nested = reference.match(/(?:\(|^)(?:'([^']+)'|([\w ]+))\.([\w ]+)\)?$/)
  const match = direct || nested
  const table = match?.[1] || match?.[2]
  const property = match?.[3]
  const name = displayName || property || reference
  if (!name) return null
  return { name, table: table?.trim() || undefined, role: text(projection.role) || undefined }
}

function pbirFields(visual: Record<string, unknown>): PowerBIField[] {
  const query = asRecord(visual.query)
  const queryState = asRecord(query.queryState)
  const fields: PowerBIField[] = []
  for (const [role, value] of Object.entries(queryState)) {
    for (const projection of asArray(asRecord(value).projections)) {
      const field = fieldFromProjection(projection)
      if (field) fields.push({ ...field, role: field.role || role })
    }
  }
  for (const projection of asArray(asRecord(visual.prototypeQuery).Select)) {
    const field = fieldFromProjection(projection)
    if (field) fields.push(field)
  }
  return uniqueFields(fields)
}

function uniqueFields(fields: PowerBIField[]): PowerBIField[] {
  return fields.filter((field, index) => fields.findIndex((candidate) => candidate.name === field.name && candidate.table === field.table && candidate.role === field.role) === index).slice(0, 80)
}

function literalText(value: unknown): string {
  if (typeof value === 'string') return value.replace(/^'(.*)'$/s, '$1')
  const record = asRecord(value)
  const literal = asRecord(asRecord(record.expr).Literal)
  return text(literal.Value).replace(/^'(.*)'$/s, '$1')
}

function pbirTitle(visual: Record<string, unknown>): string {
  const objects = asRecord(visual.visualContainerObjects)
  const title = asArray(objects.title)[0]
  return literalText(asRecord(asRecord(title).properties).text)
}

function pbirPosition(value: unknown): PowerBIVisual['position'] {
  const position = asRecord(value)
  return {
    x: number(position.x), y: number(position.y), z: number(position.z),
    width: Math.max(1, number(position.width, 120)), height: Math.max(1, number(position.height, 90)),
  }
}

function parsePbirVisual(bytes: Uint8Array, fallbackId: string, page: string, context: PowerBIFilter[]): PositionedVisual {
  const root = asRecord(parsePowerBIJson(bytes))
  const visual = asRecord(root.visual)
  const type = text(visual.visualType, 'unknown')
  const position = pbirPosition(root.position)
  const title = pbirTitle(visual)
  const id = text(root.name, fallbackId)
  const location = { page, visual: id }
  return {
    group: Boolean(root.visualGroup), parent: text(root.parentGroupName) || undefined,
    visual: {
      id, type, title: title || undefined, position, fields: pbirFields(visual),
      filters: [...readFilters(root.filterConfig || root.filters ? root : visual, 'visual', location, context), ...readSlicer(type, visual, location, context)], mappedKind: mapPowerBIVisualKind(type),
    },
  }
}

interface PositionedVisual { visual: PowerBIVisual; group: boolean; parent?: string }

/** Grupos não são visuais: somem da lista, e a posição dos filhos, relativa ao grupo, vira posição na página. */
function flattenGroups(items: PositionedVisual[]): PowerBIVisual[] {
  const groups = new Map(items.filter((item) => item.group).map((item) => [item.visual.id, item]))
  return items.filter((item) => !item.group).map(({ visual, parent }) => {
    const position = { ...visual.position }
    const visited = new Set<string>()
    for (let current = parent && groups.get(parent); current && !visited.has(current.visual.id); current = current.parent ? groups.get(current.parent) : undefined) {
      visited.add(current.visual.id)
      position.x += current.visual.position.x
      position.y += current.visual.position.y
    }
    return { ...visual, position }
  })
}

function legacySources(query: Record<string, unknown>): Map<string, string> {
  const sources = new Map<string, string>()
  for (const item of asArray(query.From)) {
    const source = asRecord(item)
    sources.set(text(source.Name), text(source.Entity) || text(asRecord(source.Entity).Name))
  }
  return sources
}

function sourceEntity(value: unknown, sources: Map<string, string>): string {
  const sourceRef = asRecord(value)
  if (text(sourceRef.Entity)) return text(sourceRef.Entity)
  return sources.get(text(sourceRef.Source)) || text(sourceRef.Source)
}

function legacySelectField(value: unknown, sources: Map<string, string>): PowerBIField | null {
  const select = asRecord(value)
  const expression = asRecord(select.Expression)
  const aggregation = asRecord(expression.Aggregation)
  const aggregationExpression = asRecord(aggregation.Expression)
  const column = asRecord(expression.Column || aggregationExpression.Column)
  const measure = asRecord(expression.Measure)
  const directProperty = text(select.Property)
  const property = text(column.Property || measure.Property, directProperty)
  const columnSource = asRecord(asRecord(column.Expression).SourceRef || column.SourceRef)
  const measureSource = asRecord(asRecord(measure.Expression).SourceRef || measure.SourceRef)
  const table = sourceEntity(Object.keys(columnSource).length ? columnSource : measureSource, sources)
  const name = text(select.Name, property)
  return name ? { name, table: table || undefined, role: text(select.Role) || undefined } : null
}

function legacyFields(config: Record<string, unknown>, queryValue: unknown): PowerBIField[] {
  const query = asRecord(parseEmbeddedJson(queryValue))
  const sources = legacySources(query)
  const fields = asArray(query.Select).map((select) => legacySelectField(select, sources)).filter((field): field is PowerBIField => Boolean(field))
  const singleVisual = asRecord(config.singleVisual)
  for (const projection of asArray(asRecord(singleVisual.prototypeQuery).Select)) {
    const field = legacySelectField(projection, sources)
    if (field) fields.push(field)
  }
  return uniqueFields(fields)
}

function legacyTitle(config: Record<string, unknown>): string {
  const singleVisual = asRecord(config.singleVisual)
  const objects = asRecord(singleVisual.vcObjects || config.vcObjects)
  const title = asArray(objects.title)[0]
  const properties = asRecord(asRecord(title).properties)
  return literalText(properties.text || properties.titleText)
}

function parseLegacyVisual(value: unknown, index: number, page: string, context: PowerBIFilter[]): PositionedVisual {
  const container = asRecord(value)
  const config = asRecord(parseEmbeddedJson(container.config))
  const singleVisual = asRecord(config.singleVisual)
  const type = text(singleVisual.visualType || config.visualType, 'unknown')
  const id = text(config.name) || text(container.id, `visual-${index + 1}`)
  const location = { page, visual: id }
  return {
    group: Boolean(config.singleVisualGroup), parent: text(config.parentGroupName) || undefined,
    visual: {
      id,
      type,
      title: legacyTitle(config) || undefined,
      position: pbirPosition(container),
      fields: legacyFields(config, container.query),
      filters: [...readFilters(container, 'visual', location, context), ...readSlicer(type, singleVisual, location, context)],
      mappedKind: mapPowerBIVisualKind(type),
    },
  }
}

function parseLegacyReport(parts: ArchiveTextPart[]): PowerBIReportResult | null {
  const layout = parts.find((part) => /(?:^|\/)Report\/Layout$/i.test(part.path) || /\.Report\/report\.json$/i.test(part.path))
  if (!layout) return null
  const context: PowerBIFilter[] = []
  try {
    const root = asRecord(parsePowerBIJson(layout.bytes))
    const pages = asArray(root.sections).map((value, pageIndex): PowerBIPage => {
      const page = asRecord(value)
      const id = text(page.name) || text(page.id, `page-${pageIndex + 1}`)
      return {
        id,
        name: text(page.displayName || page.name, `Página ${pageIndex + 1}`),
        ordinal: number(page.ordinal, pageIndex),
        width: Math.max(1, number(page.width, 1280)), height: Math.max(1, number(page.height, 720)),
        filters: readFilters(page, 'page', { page: id }, context),
        visuals: flattenGroups(asArray(page.visualContainers).map((item, index) => parseLegacyVisual(item, index, id, context))),
      }
    })
    return {
      report: { pages: pages.sort((a, b) => a.ordinal - b.ordinal), filters: readFilters(root, 'report', {}, context), theme: { colors: [] } },
      format: 'legacy', filterContext: context, warnings: [],
    }
  } catch {
    return { report: { pages: [], filters: [], theme: { colors: [] } }, format: 'legacy', filterContext: [], warnings: ['O layout legado do relatório foi encontrado, mas não pôde ser interpretado.'] }
  }
}

function parsePbirReport(parts: ArchiveTextPart[]): PowerBIReportResult | null {
  const pageParts = parts.filter((part) => /(?:^|\/)definition\/pages\/[^/]+\/page\.json$/i.test(part.path))
  if (!pageParts.length) return null
  const warnings: string[] = []
  const context: PowerBIFilter[] = []
  const visualsByPage = new Map<string, PositionedVisual[]>()
  const pagesById = new Map<string, PowerBIPage>()
  for (const part of pageParts) {
    try {
      const root = asRecord(parsePowerBIJson(part.bytes))
      const id = part.path.match(/definition\/pages\/([^/]+)\/page\.json$/i)?.[1] || text(root.name)
      pagesById.set(id, {
        id,
        name: text(root.displayName || root.name, id),
        ordinal: number(root.ordinal, pagesById.size),
        width: Math.max(1, number(root.width, 1280)), height: Math.max(1, number(root.height, 720)),
        filters: readFilters(root, 'page', { page: id }, context), visuals: [],
      })
    } catch {
      warnings.push(`${part.path}: página encontrada, mas seu JSON não pôde ser lido.`)
    }
  }

  for (const part of parts) {
    const match = part.path.match(/definition\/pages\/([^/]+)\/visuals\/([^/]+)\/visual\.json$/i)
    if (!match) continue
    const page = pagesById.get(match[1] || '')
    if (!page) continue
    try {
      visualsByPage.set(page.id, [...(visualsByPage.get(page.id) || []), parsePbirVisual(part.bytes, match[2] || 'visual', page.id, context)])
    } catch {
      warnings.push(`${part.path}: visual não pôde ser interpretado e exige revisão.`)
    }
  }

  for (const page of pagesById.values()) page.visuals = flattenGroups(visualsByPage.get(page.id) || [])

  const manifest = parts.find((part) => /(?:^|\/)definition\/pages\/pages\.json$/i.test(part.path))
  if (manifest) {
    try {
      const root = asRecord(parsePowerBIJson(manifest.bytes))
      const order = asArray(root.pageOrder || root.order).map((item) => text(item)).filter(Boolean)
      order.forEach((id, index) => {
        const page = pagesById.get(id)
        if (page) page.ordinal = index
      })
    } catch {
      warnings.push('A ordem das páginas PBIR não pôde ser confirmada.')
    }
  }

  const reportDefinition = parts.find((part) => /(?:^|\/)definition\/report\.json$/i.test(part.path))
  let reportFilters: string[] = []
  if (reportDefinition) {
    try { reportFilters = readFilters(asRecord(parsePowerBIJson(reportDefinition.bytes)), 'report', {}, context) } catch { warnings.push('Os filtros globais PBIR não puderam ser lidos.') }
  }
  return {
    report: { pages: [...pagesById.values()].sort((a, b) => a.ordinal - b.ordinal), filters: reportFilters, theme: { colors: [] } },
    format: 'pbir', filterContext: context, warnings,
  }
}

function readTheme(parts: ArchiveTextPart[]): PowerBIReportSpec['report']['theme'] {
  // O tema próprio fica em RegisteredResources e prevalece sobre o tema base.
  const own = (path: string) => /RegisteredResources/i.test(path) ? 0 : 1
  const candidates = parts.filter((part) => /\.json$/i.test(part.path) && /(?:theme|RegisteredResources|StaticResources)/i.test(part.path)).sort((a, b) => own(a.path) - own(b.path))
  for (const part of candidates) {
    try {
      const root = asRecord(parsePowerBIJson(part.bytes))
      const colors = uniqueStrings(asArray(root.dataColors).map((color) => text(color)).filter((color) => /^#[0-9a-f]{6}$/i.test(color)), 30)
      if (colors.length || text(root.name)) return { name: text(root.name) || undefined, colors }
    } catch {
      // Arquivos de recursos podem não ser temas; os demais candidatos ainda são avaliados.
    }
  }
  return { colors: [] }
}

export function parsePowerBIReport(parts: ArchiveTextPart[]): PowerBIReportResult {
  const pbir = parsePbirReport(parts)
  const legacy = parseLegacyReport(parts)
  const selected = pbir && legacy && legacy.report.pages.length > pbir.report.pages.length ? legacy : pbir || legacy
  if (!selected) return { report: { pages: [], filters: [], theme: { colors: [] } }, format: 'not-found', filterContext: [], warnings: ['Nenhuma definição de relatório PBIR ou legada foi encontrada.'] }
  selected.report.theme = readTheme(parts)
  if (pbir && legacy) selected.format = 'mixed'
  selected.warnings = uniqueStrings([...selected.warnings, ...(selected === pbir ? legacy?.warnings || [] : pbir?.warnings || [])])
  return selected
}

export function filterCount(spec: Pick<PowerBIReportSpec, 'report'>): number {
  return uniqueStrings([
    ...spec.report.filters,
    ...spec.report.pages.flatMap((page) => [...page.filters, ...page.visuals.flatMap((visual) => visual.filters)]),
  ], 10_000).length
}

export function readableFilters(value: string): string {
  return embeddedText(value).slice(0, 2_000)
}
