import { isIdentifierName, isTimePartName } from '../shared/cell-format'
import type { Cell, ChartSpec, DashboardQuerySpec, DashboardSpec, ModelId } from '../shared/dashboard'
import { extractSqlSources } from '../shared/genie-trace'
import { config } from './config'
import { sealAnswer, sealCutResult, sealQuery } from './genie-certification'
import { additiveColumns } from './sql-additive'

interface GenieAttachment {
  attachment_id?: string
  text?: { content?: string; purpose?: string }
  query?: { id?: string; title?: string; query?: string; description?: string }
  suggested_questions?: { questions?: string[] }
}

interface GenieMessage {
  id?: string
  message_id?: string
  conversation_id: string
  status?: string
  content?: string
  error?: { error?: string; message?: string } | string
  attachments?: GenieAttachment[]
}

interface ResultColumn { name: string; type_name?: string; type_text?: string }
interface QueryResult {
  statement_response?: {
    status?: { state?: string; error?: { message?: string } }
    manifest?: { schema?: { columns?: ResultColumn[] }; truncated?: boolean; total_row_count?: number }
    result?: { data_array?: Cell[][]; external_links?: unknown[]; next_chunk_index?: number }
  }
}

export class GenieError extends Error {
  status: number
  code: string

  constructor(message: string, status = 502, code = 'GENIE_ERROR') {
    super(message)
    this.status = status
    this.code = code
  }
}

const numericTypes = new Set(['BYTE', 'SHORT', 'INT', 'LONG', 'FLOAT', 'DOUBLE', 'DECIMAL'])
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const normalizedName = (name: string) => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
const isNumericColumn = (column: ResultColumn) => numericTypes.has(column.type_name || '')
const isIdentifier = (column: ResultColumn) => isIdentifierName(column.name)
const isTimePart = (column: ResultColumn) => isTimePartName(column.name)
const isRankingColumn = (column: ResultColumn) => /(^|_)(rank|ranking|rnk|row_number|ordem|position|posicao)($|_)/.test(normalizedName(column.name))
const isMeasure = (column: ResultColumn) => isNumericColumn(column) && !isIdentifier(column) && !isTimePart(column) && !isRankingColumn(column)
/** Segunda barreira: a conta pode ser uma soma e ainda assim não valer entre linhas, como um saldo por mês. Quem decide primeiro é `additiveColumns`. */
const hasAdditiveName = (column: ResultColumn) => !/(^|_)(avg|average|mean|media|rate|taxa|percent|pct|percentual|ratio|margem|margin|rank|ranking|score|share|min|max|median|mediana|preco|price|unitario|cumulative|acumulado|running|saldo|estoque|balance|inventory)($|_)/.test(normalizedName(column.name))
const timeRole = (column: ResultColumn) => {
  const name = normalizedName(column.name)
  if (/(ano|year)($|_)/.test(name) || /fiscalyear$/.test(name)) return 1
  if (/(trimestre|quarter)($|_)/.test(name) || /fiscalquarter$/.test(name)) return 2
  if (/(mes|month)($|_)/.test(name) || /fiscalmonth$/.test(name)) return 3
  if (/(semana|week)($|_)/.test(name) || /fiscalweek$/.test(name)) return 4
  return 5
}

function compareTemporalCells(left: Cell, right: Cell) {
  if (left === null) return 1
  if (right === null) return -1
  const numericLeft = typeof left === 'number' ? left : Number(left)
  const numericRight = typeof right === 'number' ? right : Number(right)
  if (Number.isFinite(numericLeft) && Number.isFinite(numericRight)) return numericLeft - numericRight
  const leftText = String(left)
  const rightText = String(right)
  const quarterLeft = /q([1-4])/i.exec(leftText)
  const quarterRight = /q([1-4])/i.exec(rightText)
  if (quarterLeft && quarterRight) return Number(quarterLeft[1]) - Number(quarterRight[1])
  const dateLeft = Date.parse(leftText)
  const dateRight = Date.parse(rightText)
  if (Number.isFinite(dateLeft) && Number.isFinite(dateRight)) return dateLeft - dateRight
  return leftText.localeCompare(rightText, 'pt-BR', { numeric: true })
}

function temporalLabel(column: ResultColumn, value: Cell) {
  const text = String(value ?? '—')
  return timeRole(column) === 1 ? (/^\d{4}/.exec(text)?.[0] || text) : text
}

function uniqueField(columns: ResultColumn[], base: string) {
  let name = base
  let suffix = 2
  while (columns.some((column) => column.name === name)) name = `${base}_${suffix++}`
  return name
}

function sortRowsForRanking(columns: ResultColumn[], rows: Cell[][], queryText: string) {
  if (!/\bmaior\b|\bmaiores\b|top\s*\d*|ranking|melhores?|highest|leading/i.test(queryText)) return rows
  const measure = columns.find(isMeasure)
  if (!measure) return rows
  const index = columns.indexOf(measure)
  return [...rows].sort((left, right) => {
    const a = left[index]
    const b = right[index]
    if (a === null) return 1
    if (b === null) return -1
    return Number(b) - Number(a)
  })
}

function chartFromResult(id: string, title: string, queryText: string, modelId: ModelId, columns: ResultColumn[], rows: Cell[][]): ChartSpec | null {
  if (!rows.length || !columns.length) return null
  const measures = columns.filter(isMeasure)
  if (!measures.length) return null
  const dimensions = columns.filter((column) => !isMeasure(column))
  const temporal = dimensions.filter(isTemporal).sort((a, b) => timeRole(a) - timeRole(b))
  const categorical = dimensions.filter((column) => !isTemporal(column) && !isIdentifier(column))
  const labelDimensions = categorical.length ? categorical : dimensions.filter((column) => !isTemporal(column))
  const chartColumns = [...columns]
  let chartRows = rows.map((row) => [...row])
  let note: string | undefined

  let categoryFieldCache: string | undefined
  let categoryFieldComputed = false
  const categoryField = () => {
    if (categoryFieldComputed) return categoryFieldCache
    categoryFieldComputed = true
    if (!labelDimensions.length) return undefined
    if (labelDimensions.length === 1) {
      categoryFieldCache = labelDimensions[0].name
      return categoryFieldCache
    }
    const name = uniqueField(chartColumns, labelDimensions.map((column) => column.name).join(' · '))
    const indexes = labelDimensions.map((column) => columns.indexOf(column))
    chartRows = chartRows.map((row) => [...row, indexes.map((index) => row[index]).filter((value) => value !== null && value !== '').join(' · ') || '—'])
    chartColumns.push({ name, type_name: 'STRING' })
    categoryFieldCache = name
    return name
  }

  if (temporal.length) {
    let periodField = temporal[0].name
    if (temporal.length > 1) {
      periodField = uniqueField(chartColumns, 'periodo')
      const displayTemporal = temporal.some((column) => timeRole(column) === 1) && temporal.some((column) => timeRole(column) === 2)
        ? [...temporal].sort((a, b) => timeRole(b) - timeRole(a))
        : temporal
      const indexes = displayTemporal.map((column) => columns.indexOf(column))
      chartRows = chartRows.map((row) => [...row, indexes.map((index, position) => temporalLabel(displayTemporal[position], row[index])).join('/')])
      chartColumns.push({ name: periodField, type_name: 'STRING' })
    }
    const timeIndexes = temporal.map((column) => columns.indexOf(column))
    chartRows.sort((left, right) => {
      for (const index of timeIndexes) {
        const comparison = compareTemporalCells(left[index], right[index])
        if (comparison) return comparison
      }
      return 0
    })
    const periodIndex = chartColumns.findIndex((column) => column.name === periodField)
    const periods = [...new Set(chartRows.map((row) => String(row[periodIndex] ?? '—')))]
    const seriesField = periods.length > 1 ? categoryField() : undefined
    const xField = periods.length > 1 ? periodField : categoryField() || periodField
    const kind: ChartSpec['kind'] = periods.length <= 1 ? (modelId === 'comercial' && categoryField() ? 'bar-horizontal' : 'bar') : modelId === 'operacional' ? 'area' : 'line'
    note = periods.length <= 1
      ? `Período único: ${periods[0] || '—'}. Barras comparam as categorias; não representam evolução temporal.`
      : seriesField ? `Período no eixo horizontal; cada série representa ${labelDimensions.map((column) => column.name).join(' · ')}.` : 'Período no eixo horizontal.'
    if (temporal.some((column) => normalizedName(column.name).includes('fiscal'))) {
      note += ' Rótulos fiscais são exibidos como recebidos; calendário fiscal e limites de ano exigem validação do responsável pelos dados.'
    }
    return { id, title, kind, columns: chartColumns.map((column) => column.name), rows: chartRows, xField, yFields: [measures[0].name], seriesField, note }
  }

  const x = categoryField()
  const yFields = measures.slice(0, 2).map((column) => column.name)
  if (!x && measures.length >= 2) {
    return { id, title, kind: 'scatter', columns: chartColumns.map((column) => column.name), rows: chartRows, xField: measures[0].name, yFields: [measures[1].name] }
  }
  if (!x) return null
  let kind: ChartSpec['kind'] = 'bar'
  if (/composi|distribui|participa|mix/i.test(queryText) && rows.length <= 8) kind = 'donut'
  else if ((modelId === 'comercial' || modelId === 'analitico') && measures.length >= 2 && rows.length >= 6) kind = 'scatter'
  else if (modelId === 'comercial') kind = 'bar-horizontal'
  if (kind === 'scatter') {
    return { id, title, kind, columns: chartColumns.map((column) => column.name), rows: chartRows, xField: measures[0].name, yFields: [measures[1].name] }
  }
  return { id, title, kind, columns: chartColumns.map((column) => column.name), rows: chartRows, xField: x, yFields, note }
}

function isTemporal(column: ResultColumn) {
  return isTimePart(column) || /DATE|TIMESTAMP/i.test(column.type_name || column.type_text || '')
}

async function genieRequest<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${config.databricksHost}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(config.genieRequestTimeoutMs),
    })
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new GenieError('O Databricks excedeu o tempo limite da requisição. Tente novamente.', 504, 'GENIE_TIMEOUT')
    }
    throw error
  }
  const body = await response.json().catch(() => ({})) as { message?: string; error?: string }
  if (!response.ok) {
    const detail = body.message || body.error || `HTTP ${response.status}`
    const status = response.status === 401 ? 401 : response.status === 403 ? 403 : response.status === 429 ? 429 : 502
    throw new GenieError(`Databricks: ${detail}`, status, response.status === 429 ? 'RATE_LIMITED' : 'DATABRICKS_REQUEST_FAILED')
  }
  return body as T
}

function messageError(message: GenieMessage) {
  if (typeof message.error === 'string') return message.error
  return message.error?.error || message.error?.message || message.content || 'O Genie não concluiu a resposta.'
}

function normalizeRows(columns: ResultColumn[], rows: Cell[][]) {
  return rows.map((row) => row.map((value, index) => {
    if (value === null || !isNumericColumn(columns[index])) return value
    const number = Number(value)
    return Number.isFinite(number) ? number : value
  }))
}

export async function askGenie(question: string, modelId: ModelId, token: string, conversationId?: string): Promise<DashboardSpec> {
  if (!config.genieSpaceId) throw new GenieError('DATABRICKS_GENIE_SPACE_ID não configurado.', 503, 'CONFIGURATION_MISSING')
  const base = `/api/2.0/genie/spaces/${encodeURIComponent(config.genieSpaceId)}`
  const startPath = conversationId ? `${base}/conversations/${encodeURIComponent(conversationId)}/messages` : `${base}/start-conversation`
  const started = await genieRequest<GenieMessage>(startPath, token, {
    method: 'POST',
    body: JSON.stringify({ content: question, enable_visualization: false }),
  })
  const resolvedConversationId = started.conversation_id || conversationId
  const messageId = started.message_id || started.id
  if (!resolvedConversationId || !messageId) throw new GenieError('Genie não retornou os identificadores da conversa.')

  let message = started
  const deadline = Date.now() + config.genieTimeoutMs
  while (!['COMPLETED', 'FAILED', 'CANCELLED', 'QUERY_RESULT_EXPIRED'].includes(message.status || '')) {
    if (Date.now() >= deadline) throw new GenieError('O Genie excedeu o tempo limite. Tente novamente.', 504, 'GENIE_TIMEOUT')
    await wait(1_500)
    message = await genieRequest<GenieMessage>(`${base}/conversations/${encodeURIComponent(resolvedConversationId)}/messages/${encodeURIComponent(messageId)}`, token)
  }
  if (message.status !== 'COMPLETED') throw new GenieError(messageError(message), 502, 'GENIE_INCOMPLETE')

  const attachments = message.attachments || []
  const queryAttachments = attachments.filter((attachment) => attachment.query).slice(0, 3)
  const tableResults: { query?: string; columns: ResultColumn[]; rows: Cell[][]; truncated: boolean; totalRows: number }[] = []
  const charts: ChartSpec[] = []
  const sql: DashboardQuerySpec[] = []
  let externalLinksOnly = false

  for (const [index, attachment] of queryAttachments.entries()) {
    const attachmentId = attachment.attachment_id || attachment.query?.id
    const title = attachment.query?.title || `Consulta ${index + 1}`
    if (attachment.query?.query) sql.push({
      title,
      query: attachment.query.query,
      description: attachment.query.description || undefined,
      sources: extractSqlSources(attachment.query.query),
      ...(config.genieCertification ? { seal: sealQuery(config.genieCertification, attachment.query.query) } : {}),
    })
    if (!attachmentId) continue
    const path = `${base}/conversations/${encodeURIComponent(resolvedConversationId)}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}/query-result`
    const result = await genieRequest<QueryResult>(path, token)
    const statement = result.statement_response
    if (statement?.status?.state && statement.status.state !== 'SUCCEEDED') {
      throw new GenieError(statement.status.error?.message || 'A consulta SQL não foi concluída.')
    }
    const columns = statement?.manifest?.schema?.columns || []
    const rawRows = statement?.result?.data_array || []
    if (!rawRows.length && statement?.result?.external_links?.length) externalLinksOnly = true
    // Um resultado grande chega em partes ou por links. Só a primeira parte é lida; sem este aviso, ela pareceria o total.
    const partial = Boolean(statement?.result?.external_links?.length) || typeof statement?.result?.next_chunk_index === 'number' || (statement?.manifest?.total_row_count ?? 0) > rawRows.length
    const truncated = Boolean(statement?.manifest?.truncated) || partial || rawRows.length > config.maxResultRows
    const asked = attachment.query?.query ? sql.at(-1) : undefined
    if (truncated && asked?.seal) asked.seal = sealCutResult(asked.seal)
    const normalizedRows = normalizeRows(columns, rawRows)
    const rows = sortRowsForRanking(columns, normalizedRows, `${question} ${title} ${attachment.query?.description || ''}`).slice(0, config.maxResultRows)
    tableResults.push({ query: attachment.query?.query, columns, rows, truncated, totalRows: statement?.manifest?.total_row_count || rawRows.length })
    const chart = chartFromResult(`query-${index + 1}`, title, `${question} ${title} ${attachment.query?.description || ''}`, modelId, columns, rows)
    if (chart) charts.push(chart)
  }

  const first = tableResults[0]
  const measureColumns = (first?.columns || []).filter(isMeasure)
  const additive = additiveColumns(first?.query, (first?.columns || []).map((column) => column.name), config.genieCertification?.additive)
  const kpis = measureColumns.slice(0, 4).map((column) => {
    const index = first!.columns.indexOf(column)
    const label = column.name.replaceAll('_', ' ')
    const firstValue = first!.rows[0]?.[index]
    const values = first!.rows.map((row) => row[index]).filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
    if (!first!.rows.length) return { label, value: '—', delta: first!.truncated ? 'As linhas não foram incorporadas' : 'Nenhuma linha retornada' }
    if (first!.rows.length === 1 && !first!.truncated) return { label, value: typeof firstValue === 'number' ? firstValue : String(firstValue ?? '—'), delta: '1 linha retornada' }
    if (additive[index] && hasAdditiveName(column) && values.length) {
      return {
        label: `Soma de ${label}`,
        value: values.reduce((total, value) => total + value, 0),
        delta: first!.truncated ? `Soma de ${values.length} valores incorporados; resultado truncado` : `Soma de ${values.length} valores em ${first!.rows.length} linhas retornadas`,
      }
    }
    return {
      label: `${label} · primeira linha`,
      value: typeof firstValue === 'number' ? firstValue : String(firstValue ?? '—'),
      delta: 'Valor não agregado; consulte a tabela',
    }
  })
  const narrativeParts = attachments.map((attachment) => attachment.text?.content).filter((content): content is string => Boolean(content))
  const suggestedQuestions = [...new Set(attachments.flatMap((attachment) => attachment.suggested_questions?.questions || []))].slice(0, 4)
  if (externalLinksOnly) narrativeParts.push('O resultado está disponível somente por links externos do Databricks e não foi incorporado a esta visualização.')

  return {
    kind: 'DashboardSpec', version: 1,
    title: queryAttachments[0]?.query?.title || 'Análise personalizada',
    question, modelId, source: 'genie', generatedAt: new Date().toISOString(),
    narrative: narrativeParts.join('\n\n') || 'Resultado retornado pelo Genie com as permissões do usuário conectado.',
    kpis, charts,
    table: { columns: first?.columns.map((column) => column.name) || [], rows: first?.rows || [] },
    sql, suggestedQuestions, conversationId: resolvedConversationId,
    trace: {
      conversationId: resolvedConversationId,
      messageId,
      responseKind: queryAttachments.length ? 'query' : narrativeParts.length ? 'text-only' : 'empty',
      attachmentCount: attachments.length,
      queryAttachmentCount: attachments.filter((attachment) => attachment.query).length,
      processedQueryCount: queryAttachments.length,
      textAttachmentCount: narrativeParts.length,
      externalLinksOnly,
      ...(config.genieCertification ? { seal: sealAnswer(config.genieCertification, sql, sql.length === attachments.filter((attachment) => attachment.query).length) } : {}),
    },
    rowCount: first?.totalRows || 0,
    truncated: tableResults.some((result) => result.truncated),
  }
}
