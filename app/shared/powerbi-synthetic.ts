import type { Cell, ChartKind, ChartSpec, DashboardSpec } from './dashboard'
import type { PowerBIColumn, PowerBIReportSpec, PowerBIVisual } from './powerbi'
import { powerBIColumnId, powerBIMeasureId, type PowerBIMigrationPlan } from './powerbi-migration'

export interface PowerBISyntheticTable {
  name: string
  columns: string[]
  rows: Cell[][]
  requestedRowCount: number
  materializedRowCount: number
}

export interface PowerBISyntheticIndicator {
  id: string
  name: string
  value: number | null
  status: 'calculated' | 'unsupported'
  reason: string
  evidence: 'synthetic'
}

export interface PowerBISyntheticDataset {
  kind: 'PowerBISyntheticDataset'
  version: 1
  baselineId: string
  seed: string
  profile: 'functional' | 'performance'
  tables: PowerBISyntheticTable[]
  indicators: PowerBISyntheticIndicator[]
  relationships: { id: string; status: 'verified' | 'pending'; detail: string }[]
  warnings: string[]
}

type Aggregation = 'sum' | 'average' | 'min' | 'max' | 'count' | 'distinctcount' | 'countrows'
interface MeasureInstruction { aggregation: Aggregation; table: string; column?: string }
interface MeasureDefinition { id: string; name: string; table: string; expression: string }

function hashString(value: string) {
  let hash = 2_166_136_261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16_777_619)
  }
  return hash >>> 0
}

function random01(key: string) {
  let value = hashString(key) + 0x6D2B79F5
  value = Math.imul(value ^ (value >>> 15), value | 1)
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
  return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
}

function rounded(value: number, digits = 2) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function dateSequence(start: string, end: string, ratio: number) {
  const startMs = Date.parse(`${start}T00:00:00.000Z`)
  const endMs = Date.parse(`${end}T00:00:00.000Z`)
  return new Date(startMs + Math.floor((endMs - startMs) * ratio)).toISOString().slice(0, 10)
}

function isNumericType(dataType: string) {
  return /(?:int|long|decimal|double|single|currency|number|numeric|real|float)/i.test(dataType)
}

function isDateType(dataType: string) {
  return /(?:date|time)/i.test(dataType)
}

function isBooleanType(dataType: string) {
  return /(?:bool)/i.test(dataType)
}

function isKeyName(name: string) {
  return /(?:^|_)(?:id|key|codigo|code|sk|pk|fk)(?:$|_)/i.test(name) || /(?:id|key|código|codigo)$/i.test(name)
}

function stringValues(columnName: string) {
  const name = columnName.toLocaleLowerCase('pt-BR')
  if (/regi|region/.test(name)) return ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul']
  if (/canal|channel/.test(name)) return ['Digital', 'Loja física', 'Parceiro', 'Venda direta']
  if (/status|situa/.test(name)) return ['Ativo', 'Pendente', 'Concluído', 'Em revisão']
  if (/categoria|category|segmento/.test(name)) return ['Essencial', 'Premium', 'Corporativo', 'Entrada']
  if (/produto|product/.test(name)) return ['Produto Alfa', 'Produto Beta', 'Produto Gama', 'Produto Delta', 'Produto Épsilon']
  if (/cliente|customer|empresa/.test(name)) return ['Cliente Aurora', 'Cliente Horizonte', 'Cliente Nexus', 'Cliente Prisma', 'Cliente Vetor']
  return [`${columnName} A`, `${columnName} B`, `${columnName} C`, `${columnName} D`, `${columnName} E`]
}

function syntheticValue(column: PowerBIColumn, table: string, rowIndex: number, seed: string, nullRate: number, edgeCases: boolean, uniqueKey: boolean, dateStart: string, dateEnd: string): Cell {
  const key = `${seed}|${table}|${column.name}|${rowIndex}`
  if (uniqueKey) {
    if (isNumericType(column.dataType)) return rowIndex
    return `${column.name}-${String(rowIndex).padStart(6, '0')}`
  }
  if (!isKeyName(column.name) && ((edgeCases && rowIndex === 2) || random01(`${key}|null`) < nullRate)) return null
  if (isBooleanType(column.dataType)) return random01(key) >= 0.5
  if (isDateType(column.dataType)) {
    if (edgeCases && rowIndex === 0) return dateStart
    if (edgeCases && rowIndex === 1) return dateEnd
    return dateSequence(dateStart, dateEnd, random01(key))
  }
  if (isNumericType(column.dataType)) {
    if (edgeCases && rowIndex === 0) return 0
    const ratio = random01(key)
    if (edgeCases && rowIndex === 1 && /valor|receita|despesa|custo|amount|value/i.test(column.name)) return -rounded(100 + ratio * 900)
    if (/percent|taxa|margem|rate|ratio|percentual/i.test(column.name)) return rounded(ratio, 4)
    if (/quantidade|quantity|qtd|count|ano|year|mes|month/i.test(column.name)) return Math.floor(1 + ratio * 500)
    return rounded(100 + ratio * 9_900)
  }
  const values = stringValues(column.name)
  return values[Math.floor(random01(key) * values.length)] || `${column.name} ${rowIndex + 1}`
}

export function parseSupportedPowerBIMeasure(expression: string): MeasureInstruction | null {
  const columnMatch = expression.match(/^\s*(SUM|AVERAGE|MIN|MAX|COUNT|DISTINCTCOUNT)\s*\(\s*(?:'([^']+)'|([A-Za-z_][\w ]*?))\s*\[([^\]]+)\]\s*\)\s*$/i)
  if (columnMatch) return {
    aggregation: columnMatch[1]!.toLocaleLowerCase() as Aggregation,
    table: (columnMatch[2] || columnMatch[3] || '').trim(),
    column: columnMatch[4]!.trim(),
  }
  const rowsMatch = expression.match(/^\s*COUNTROWS\s*\(\s*(?:'([^']+)'|([A-Za-z_][\w ]*?))\s*\)\s*$/i)
  if (rowsMatch) return { aggregation: 'countrows', table: (rowsMatch[1] || rowsMatch[2] || '').trim() }
  return null
}

function aggregateValues(aggregation: Aggregation, values: Cell[], rowCount: number): number | null {
  if (aggregation === 'countrows') return rowCount
  if (aggregation === 'distinctcount') return new Set(values.filter((value) => value !== null).map((value) => String(value))).size
  if (aggregation === 'count') return values.filter((value) => value !== null).length
  const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  if (!numbers.length) return aggregation === 'sum' ? 0 : null
  if (aggregation === 'sum') return numbers.reduce((total, value) => total + value, 0)
  if (aggregation === 'average') return numbers.reduce((total, value) => total + value, 0) / numbers.length
  if (aggregation === 'min') return Math.min(...numbers)
  if (aggregation === 'max') return Math.max(...numbers)
  return null
}

function evaluateInstruction(instruction: MeasureInstruction, dataset: PowerBISyntheticDataset, group?: { table: string; column: string; value: Cell }): number | null {
  const table = dataset.tables.find((item) => item.name.toLocaleLowerCase('pt-BR') === instruction.table.toLocaleLowerCase('pt-BR'))
  if (!table) return null
  const groupIndex = group && group.table.toLocaleLowerCase('pt-BR') === table.name.toLocaleLowerCase('pt-BR') ? table.columns.indexOf(group.column) : -1
  const rows = group && groupIndex >= 0 ? table.rows.filter((row) => row[groupIndex] === group.value) : table.rows
  if (instruction.aggregation === 'countrows') return rows.length
  const columnIndex = table.columns.indexOf(instruction.column || '')
  if (columnIndex < 0) return null
  return aggregateValues(instruction.aggregation, rows.map((row) => row[columnIndex] ?? null), rows.length)
}

function measureDefinitions(spec: PowerBIReportSpec, plan: PowerBIMigrationPlan): MeasureDefinition[] {
  return [
    ...spec.model.tables.flatMap((table) => table.measures.map((measure) => ({ id: powerBIMeasureId(table.name, measure.name), name: measure.name, table: table.name, expression: measure.expression }))),
    ...plan.enhancements.filter((item) => item.kind === 'measure').map((item) => ({ id: item.id, name: item.name, table: item.table, expression: item.expression })),
  ]
}

export function generatePowerBISyntheticDataset(spec: PowerBIReportSpec, plan: PowerBIMigrationPlan): PowerBISyntheticDataset {
  if (!plan.synthetic.enabled) throw new Error('Ative a geração sintética para criar a amostra local.')
  const contract = plan.synthetic
  const localRows = Math.max(1, Math.min(200, contract.localSampleRowsPerTable, contract.rowsPerTable))
  const selectedRelationships = spec.model.relationships.filter((relationship) => plan.selection.relationships.includes(relationship.name))
  const primaryKeys = new Set(selectedRelationships.map((relationship) => powerBIColumnId(relationship.toTable, relationship.toColumn)))
  const tables: PowerBISyntheticTable[] = plan.selection.tables.map((tableName) => {
    const modelTable = spec.model.tables.find((table) => table.name === tableName)!
    const selectedColumns = modelTable.columns.filter((column) => plan.selection.columns.includes(powerBIColumnId(tableName, column.name)))
    const columns = [
      ...selectedColumns,
      ...plan.enhancements.filter((item) => item.kind === 'calculated-column' && item.table === tableName).map((item): PowerBIColumn => ({ name: item.name, dataType: 'double', expression: item.expression, isHidden: false })),
    ]
    const rows = Array.from({ length: localRows }, (_, rowIndex) => columns.map((column) => syntheticValue(
      column,
      tableName,
      rowIndex,
      contract.seed,
      contract.nullRate,
      contract.includeEdgeCases,
      primaryKeys.has(powerBIColumnId(tableName, column.name)),
      contract.dateStart,
      contract.dateEnd,
    )))
    return { name: tableName, columns: columns.map((column) => column.name), rows, requestedRowCount: contract.rowsPerTable, materializedRowCount: localRows }
  })
  const dataset: PowerBISyntheticDataset = {
    kind: 'PowerBISyntheticDataset', version: 1, baselineId: plan.baselineId, seed: contract.seed, profile: contract.profile,
    tables, indicators: [], relationships: [], warnings: [
      'Todos os números desta massa são sintéticos e não podem homologar o Power BI original.',
      'A amostra local é limitada a 200 linhas por tabela; o plano dbldatagen conserva o volume solicitado separadamente.',
      'A seed é reproduzível dentro de cada motor; a amostra TypeScript e o Spark não produzem necessariamente os mesmos valores.',
    ],
  }

  for (const relationship of selectedRelationships) {
    const source = tables.find((table) => table.name === relationship.fromTable)
    const target = tables.find((table) => table.name === relationship.toTable)
    const sourceIndex = source?.columns.indexOf(relationship.fromColumn) ?? -1
    const targetIndex = target?.columns.indexOf(relationship.toColumn) ?? -1
    if (!source || !target || sourceIndex < 0 || targetIndex < 0) {
      dataset.relationships.push({ id: relationship.name, status: 'pending', detail: 'Colunas de relacionamento ausentes na amostra; revise a seleção.' })
      continue
    }
    if (source.name === target.name) {
      const keys = target.rows.map((row) => row[targetIndex] ?? null)
      source.rows.forEach((row, index) => { row[sourceIndex] = keys[(index + 1) % keys.length] ?? null })
    } else {
      const keys = target.rows.map((row) => row[targetIndex] ?? null).filter((value) => value !== null)
      source.rows.forEach((row, index) => { row[sourceIndex] = keys.length ? keys[Math.floor(random01(`${contract.seed}|${relationship.name}|${index}`) * keys.length)] ?? null : null })
    }
    const targetValues = new Set(target.rows.map((row) => String(row[targetIndex])))
    const orphans = source.rows.filter((row) => row[sourceIndex] !== null && !targetValues.has(String(row[sourceIndex]))).length
    dataset.relationships.push({ id: relationship.name, status: orphans === 0 ? 'verified' : 'pending', detail: orphans === 0 ? 'Integridade referencial verificada na amostra; zero registros órfãos.' : `${orphans} registro(s) órfão(s); revise o gerador.` })
  }

  const measures = measureDefinitions(spec, plan).filter((measure) => plan.selection.measures.includes(measure.id))
  dataset.indicators = measures.map((measure) => {
    const instruction = parseSupportedPowerBIMeasure(measure.expression)
    if (!instruction) return { id: measure.id, name: measure.name, value: null, status: 'unsupported', reason: 'DAX preservado, mas esta expressão não pertence ao subconjunto SUM, AVERAGE, MIN, MAX, COUNT, DISTINCTCOUNT ou COUNTROWS sem filtros.', evidence: 'synthetic' }
    const value = evaluateInstruction(instruction, dataset)
    if (value === null) return { id: measure.id, name: measure.name, value: null, status: 'unsupported', reason: 'A tabela ou coluna necessária não está na amostra selecionada.', evidence: 'synthetic' }
    return { id: measure.id, name: measure.name, value: rounded(value, 4), status: 'calculated', reason: 'Calculado somente sobre a amostra sintética, sem filtros DAX.', evidence: 'synthetic' }
  })
  if (dataset.indicators.some((indicator) => indicator.status === 'unsupported')) dataset.warnings.push('Há medidas não avaliadas. Suas expressões foram preservadas; nenhum valor foi inventado para substituir DAX não suportado.')
  if (plan.enhancements.some((item) => item.kind === 'calculated-column')) dataset.warnings.push('Colunas calculadas novas recebem valores sintéticos de tipo numérico para visualização; a expressão DAX não foi executada.')
  return dataset
}

function normalizedFieldName(name: string) {
  const match = name.trim().match(/(?:\(|^)(?:'[^']+'|[\w ]+)\.([\w ]+)\)?$/)
  return (match?.[1] || name).trim().toLocaleLowerCase('pt-BR')
}

function chartKind(visual: PowerBIVisual): ChartKind {
  if (visual.mappedKind === 'pie') return 'donut'
  if (visual.mappedKind === 'line') return 'line'
  if (visual.mappedKind === 'funnel') return 'funnel'
  if (visual.mappedKind === 'treemap') return 'treemap'
  if (visual.mappedKind === 'waterfall') return 'waterfall'
  return visual.type.toLocaleLowerCase().includes('bar') ? 'bar-horizontal' : 'bar'
}

function chartsForVisuals(spec: PowerBIReportSpec, plan: PowerBIMigrationPlan, dataset: PowerBISyntheticDataset): { charts: ChartSpec[]; skipped: string[] } {
  const charts: ChartSpec[] = []
  const skipped: string[] = []
  const measures = measureDefinitions(spec, plan)
  const visuals = spec.report.pages.flatMap((page) => page.visuals.map((visual) => ({ page, visual }))).filter(({ page, visual }) => plan.selection.visuals.includes(`${page.id}/${visual.id}`))
  for (const { page, visual } of visuals) {
    if (charts.length >= 3) break
    if (['kpi', 'filter', 'text', 'table'].includes(visual.mappedKind || '')) continue
    const dimensionFields = visual.fields.filter((field) => {
      const name = normalizedFieldName(field.name)
      return dataset.tables.some((table) => table.columns.some((column, index) => column.toLocaleLowerCase('pt-BR') === name && table.rows.some((row) => typeof row[index] === 'string' || typeof row[index] === 'boolean')))
    })
    const dimension = dimensionFields[0]
    const dimensionTable = dimension ? dataset.tables.find((table) => table.columns.some((column) => column.toLocaleLowerCase('pt-BR') === normalizedFieldName(dimension.name))) : undefined
    const dimensionColumn = dimensionTable?.columns.find((column) => column.toLocaleLowerCase('pt-BR') === normalizedFieldName(dimension?.name || ''))
    const measureField = visual.fields.find((field) => measures.some((measure) => measure.name.toLocaleLowerCase('pt-BR') === normalizedFieldName(field.name) && plan.selection.measures.includes(measure.id)))
    const measure = measures.find((item) => item.name.toLocaleLowerCase('pt-BR') === normalizedFieldName(measureField?.name || '') && plan.selection.measures.includes(item.id))
    const instruction = measure ? parseSupportedPowerBIMeasure(measure.expression) : null
    let numericColumn: { table: PowerBISyntheticTable; name: string } | undefined
    if (!measure) {
      for (const field of visual.fields) {
        const name = normalizedFieldName(field.name)
        const table = dataset.tables.find((candidate) => candidate.columns.some((column, index) => column.toLocaleLowerCase('pt-BR') === name && candidate.rows.some((row) => typeof row[index] === 'number')))
        const column = table?.columns.find((candidate) => candidate.toLocaleLowerCase('pt-BR') === name)
        if (table && column) { numericColumn = { table, name: column }; break }
      }
    }
    const valueLabel = measure?.name || numericColumn?.name
    if (!valueLabel) { skipped.push(`${page.name}/${visual.title || visual.type}: medida ou coluna numérica não resolvida`); continue }
    if (instruction && !dimensionTable) {
      const value = evaluateInstruction(instruction, dataset)
      if (value === null) { skipped.push(`${page.name}/${visual.title || visual.type}: DAX não avaliado na amostra`); continue }
      charts.push({ id: `synthetic-${page.id}-${visual.id}`, title: `${visual.title || visual.type} · sintético`, kind: 'bar', columns: ['Indicador', valueLabel], rows: [[valueLabel, rounded(value)]], xField: 'Indicador', yFields: [valueLabel], note: 'Valor global da amostra, sem filtros DAX.' })
      continue
    }
    if (!dimensionTable || !dimensionColumn) { skipped.push(`${page.name}/${visual.title || visual.type}: dimensão categórica não resolvida`); continue }
    if (instruction && instruction.table.toLocaleLowerCase('pt-BR') !== dimensionTable.name.toLocaleLowerCase('pt-BR')) { skipped.push(`${page.name}/${visual.title || visual.type}: agregação entre tabelas exige adaptador semântico`); continue }
    if (!instruction && numericColumn && numericColumn.table.name !== dimensionTable.name) { skipped.push(`${page.name}/${visual.title || visual.type}: coluna e dimensão em tabelas diferentes`); continue }
    const dimensionIndex = dimensionTable.columns.indexOf(dimensionColumn)
    const categories = [...new Set(dimensionTable.rows.map((row) => row[dimensionIndex] ?? null))].slice(0, 12)
    const rows: Cell[][] = categories.map((category) => {
      const groupRows = dimensionTable.rows.filter((row) => (row[dimensionIndex] ?? null) === category)
      let value: number | null
      if (instruction) value = evaluateInstruction(instruction, dataset, { table: dimensionTable.name, column: dimensionColumn, value: category })
      else if (numericColumn) {
        const numericIndex = dimensionTable.columns.indexOf(numericColumn.name)
        value = aggregateValues('sum', groupRows.map((row) => row[numericIndex] ?? null), groupRows.length)
      } else value = groupRows.length
      return [category, value === null ? null : rounded(value)]
    })
    charts.push({
      id: `synthetic-${page.id}-${visual.id}`, title: `${visual.title || visual.type} · sintético`, kind: chartKind(visual),
      columns: [dimensionColumn, valueLabel], rows, xField: dimensionColumn, yFields: [valueLabel],
      note: measure ? 'Agregação DAX simples sobre dados sintéticos; filtros e interações não avaliados.' : numericColumn ? 'Soma sintética da coluna; medida implícita não equivale ao DAX original.' : 'Contagem sintética de registros por categoria.',
    })
  }
  return { charts, skipped }
}

function fallbackCharts(dataset: PowerBISyntheticDataset): ChartSpec[] {
  for (const table of dataset.tables) {
    const dimensionIndex = table.columns.findIndex((_, index) => table.rows.some((row) => typeof row[index] === 'string'))
    if (dimensionIndex < 0) continue
    const numericIndex = table.columns.findIndex((_, index) => table.rows.some((row) => typeof row[index] === 'number'))
    const dimension = table.columns[dimensionIndex]!
    const measure = numericIndex >= 0 ? table.columns[numericIndex]! : 'Contagem de registros'
    const categories = [...new Set(table.rows.map((row) => row[dimensionIndex] ?? null))].slice(0, 12)
    const rows: Cell[][] = categories.map((category) => {
      const group = table.rows.filter((row) => (row[dimensionIndex] ?? null) === category)
      const value = numericIndex >= 0 ? aggregateValues('sum', group.map((row) => row[numericIndex] ?? null), group.length) : group.length
      return [category, value === null ? null : rounded(value)]
    })
    return [{ id: `synthetic-${table.name}-overview`, title: `${table.name} por ${dimension} · sintético`, kind: 'bar', columns: [dimension, measure], rows, xField: dimension, yFields: [measure], note: 'Modelo visual de exploração; não representa um visual do Power BI original.' }]
  }
  return []
}

export function buildPowerBISyntheticDashboard(spec: PowerBIReportSpec, plan: PowerBIMigrationPlan, dataset: PowerBISyntheticDataset): DashboardSpec {
  const chartResult = chartsForVisuals(spec, plan, dataset)
  const charts = chartResult.charts.length ? chartResult.charts : fallbackCharts(dataset)
  const indicatorMap = new Map(dataset.indicators.map((indicator) => [indicator.id, indicator]))
  const selectedIndicators = spec.assessment.indicators.filter((indicator) => plan.selection.measures.includes(indicator.id) || indicator.visuals.some((visual) => plan.selection.visuals.includes(visual)))
  const kpis = selectedIndicators.slice(0, 4).map((indicator) => {
    const synthetic = indicatorMap.get(indicator.id)
    return {
      label: indicator.name,
      value: synthetic?.status === 'calculated' && synthetic.value !== null ? synthetic.value : 'Não avaliado',
      delta: synthetic?.status === 'calculated' ? 'Sintético · subconjunto DAX' : 'DAX preservado · revisão necessária',
    }
  })
  const additionalKpis = plan.enhancements.filter((item) => item.kind === 'measure').slice(0, Math.max(0, 4 - kpis.length)).map((enhancement) => {
    const synthetic = indicatorMap.get(enhancement.id)
    return { label: `${enhancement.name} · novo`, value: synthetic?.status === 'calculated' && synthetic.value !== null ? synthetic.value : 'Não avaliado', delta: synthetic?.status === 'calculated' ? 'Novo indicador · massa sintética' : 'Nova expressão · revisão necessária' }
  })
  const table = dataset.tables.find((item) => item.columns.length) || dataset.tables[0]
  const warnings = [...dataset.warnings, ...chartResult.skipped.map((item) => `Visual não avaliado: ${item}.`)]
  return {
    kind: 'DashboardSpec', version: 1,
    title: `${spec.title} · prévia sintética`,
    question: `Migração ${plan.strategy} · ${plan.delivery} · seed ${plan.synthetic.seed}`,
    modelId: plan.layoutModelId,
    source: 'synthetic',
    generatedAt: plan.createdAt,
    narrative: `Prévia funcional gerada sem consultar as fontes do Power BI. ${dataset.tables.length} tabela(s) e ${dataset.tables.reduce((total, item) => total + item.materializedRowCount, 0)} linha(s) sintéticas foram materializadas localmente. Valores não avaliados permanecem identificados. ${warnings.join(' ')}`,
    kpis: [...kpis, ...additionalKpis],
    charts,
    table: { columns: table?.columns || [], rows: table?.rows.slice(0, 100) || [] },
    sql: [], suggestedQuestions: [],
    rowCount: table?.materializedRowCount || 0,
    truncated: Boolean(table && table.requestedRowCount > table.materializedRowCount),
  }
}

function pythonString(value: string) {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n')}'`
}

function pythonList(values: string[]) {
  return `[${values.map(pythonString).join(', ')}]`
}

function sparkSqlString(value: string) {
  return `'${value.replace(/'/g, "''").replace(/[\r\n\u2028\u2029]/g, ' ')}'`
}

function pythonComment(value: string) {
  return value.replace(/[\r\n\u2028\u2029]/g, ' ')
}

function sparkType(dataType: string) {
  if (isBooleanType(dataType)) return 'BooleanType()'
  if (/timestamp|datetime/i.test(dataType)) return 'TimestampType()'
  if (/date/i.test(dataType)) return 'DateType()'
  if (isNumericType(dataType)) return /int|long|integer|byte/i.test(dataType) ? 'LongType()' : 'DoubleType()'
  return 'StringType()'
}

export function generatePowerBIDbldatagenScript(spec: PowerBIReportSpec, plan: PowerBIMigrationPlan): string {
  const contract = plan.synthetic
  const seed = hashString(contract.seed)
  const selectedRelationships = spec.model.relationships.filter((relationship) => plan.selection.relationships.includes(relationship.name))
  const primaryKeys = new Set(selectedRelationships.map((relationship) => powerBIColumnId(relationship.toTable, relationship.toColumn)))
  const foreignKeys = new Map(selectedRelationships.map((relationship) => [powerBIColumnId(relationship.fromTable, relationship.fromColumn), relationship]))
  const variableName = (table: string) => `df_${hashString(table).toString(16)}`
  const lines = [
    '# Power BI -> gêmeo sintético | gerado pela Fábrica Agêntica',
    '# DADOS 100% SINTÉTICOS: não usar para reconciliar valores de produção.',
    '# Instalação em notebook Databricks, após revisar a versão: %pip install dbldatagen',
    '# Nenhuma tabela é gravada enquanto WRITE_TO_UC = False.',
    '# A seed é reproduzível dentro deste motor Spark; não promete os mesmos valores da amostra TypeScript.',
    'import re',
    'import dbldatagen as dg',
    'from pyspark.sql.functions import col',
    'from pyspark.sql.types import BooleanType, DateType, DoubleType, LongType, StringType, TimestampType',
    '',
    `ROWS_PER_TABLE = ${contract.rowsPerTable}`,
    `SEED = ${seed}`,
    'WRITE_TO_UC = False',
    `CATALOG = ${pythonString(contract.destination.catalog)}`,
    `SCHEMA = ${pythonString(contract.destination.schema)}`,
    `NULL_RATE = ${contract.nullRate}`,
    '',
    '# O objeto spark é fornecido pelo Databricks Runtime (13.3 LTS ou superior).',
    '# Revise volume, partições, isolamento e custos antes de aumentar a massa.',
    'DATAFRAMES = {}',
    '',
  ]
  for (const tableName of plan.selection.tables) {
    const modelTable = spec.model.tables.find((table) => table.name === tableName)
    if (!modelTable) continue
    const columns = modelTable.columns.filter((column) => plan.selection.columns.includes(powerBIColumnId(tableName, column.name)))
    const specVar = `spec_${hashString(tableName).toString(16)}`
    const dfVar = variableName(tableName)
    const hasSourceId = columns.some((column) => column.name.toLocaleLowerCase('pt-BR') === 'id')
    const sourceRowId = hasSourceId ? '_dtd_source_row_id' : 'id'
    const selfRowExpression = `(${sourceRowId} + 1) % ${contract.rowsPerTable}`
    const foreignRowExpression = `${sourceRowId} % ${contract.rowsPerTable}`
    lines.push(`# Tabela: ${pythonComment(tableName)} | ${contract.rowsPerTable} linhas sintéticas`)
    lines.push(`${specVar} = dg.DataGenerator(spark, name=${pythonString(`pbi_${plan.baselineId}_${tableName}`)}, rows=ROWS_PER_TABLE, partitions=4, seed=SEED).withIdOutput()`)
    if (hasSourceId) lines.push(`${specVar} = ${specVar}.withColumn('${sourceRowId}', col('id'))`)
    for (const column of columns) {
      const id = powerBIColumnId(tableName, column.name)
      const foreign = foreignKeys.get(id)
      const primary = primaryKeys.has(id)
      const args = [pythonString(column.name), sparkType(column.dataType)]
      if (foreign) {
        const rowExpression = foreign.fromTable === foreign.toTable ? selfRowExpression : foreignRowExpression
        if (isNumericType(column.dataType)) args.push(`expr=${pythonString(rowExpression)}`)
        else args.push(`expr=${pythonString(`concat(${sparkSqlString(`${foreign.toColumn}-`)}, lpad(cast(${rowExpression} as string), 6, '0'))`)}`)
      } else if (primary) {
        if (isNumericType(column.dataType)) args.push(`expr=${pythonString(sourceRowId)}`)
        else args.push(`expr=${pythonString(`concat(${sparkSqlString(`${column.name}-`)}, lpad(cast(${sourceRowId} as string), 6, '0'))`)}`)
      } else if (isBooleanType(column.dataType)) args.push('values=[True, False]', 'random=True')
      else if (/timestamp|datetime/i.test(column.dataType)) args.push(`expr=${pythonString(`to_timestamp(date_add(to_date(${sparkSqlString(contract.dateStart)}), cast(rand() * datediff(to_date(${sparkSqlString(contract.dateEnd)}), to_date(${sparkSqlString(contract.dateStart)})) as int)))`)}`)
      else if (/date/i.test(column.dataType)) args.push(`expr=${pythonString(`date_add(to_date(${sparkSqlString(contract.dateStart)}), cast(rand() * datediff(to_date(${sparkSqlString(contract.dateEnd)}), to_date(${sparkSqlString(contract.dateStart)})) as int))`)}`)
      else if (isNumericType(column.dataType)) args.push('minValue=0', 'maxValue=10000', 'random=True')
      else args.push(`values=${pythonList(stringValues(column.name))}`, 'random=True')
      if (!primary && !foreign && !isKeyName(column.name) && contract.nullRate > 0) args.push('percentNulls=NULL_RATE')
      lines.push(`${specVar} = ${specVar}.withColumn(${args.join(', ')})`)
    }
    for (const enhancement of plan.enhancements.filter((item) => item.kind === 'calculated-column' && item.table === tableName)) {
      lines.push(`# Nova coluna ${pythonComment(enhancement.name)}: DAX preservado, não executado: ${pythonComment(enhancement.expression)}`)
      lines.push(`${specVar} = ${specVar}.withColumn(${pythonString(enhancement.name)}, DoubleType(), minValue=0, maxValue=10000, random=True)`)
    }
    lines.push(`${dfVar} = ${specVar}.build()${hasSourceId ? `.drop('${sourceRowId}')` : ''}`)
    lines.push(`DATAFRAMES[${pythonString(tableName)}] = ${dfVar}`)
    lines.push('')
  }
  for (const enhancement of plan.enhancements.filter((item) => item.kind === 'measure')) lines.push(`# Nova medida ${pythonComment(enhancement.id)}: ${pythonComment(enhancement.expression)}`)
  lines.push('# Exemplo de inspeção sem gravação: display(DATAFRAMES[<nome_da_tabela>])')
  lines.push('if WRITE_TO_UC:')
  lines.push('    # Ação explícita do operador: revisar isolamento e permissões antes de habilitar.')
  lines.push('    spark.sql(f"CREATE SCHEMA IF NOT EXISTS `{CATALOG}`.`{SCHEMA}`")')
  lines.push('    for table_name, dataframe in DATAFRAMES.items():')
  lines.push('        safe_name = "pbi_synthetic_" + re.sub(r"[^a-z0-9_]+", "_", table_name.lower()).strip("_")')
  lines.push('        dataframe.write.format("delta").mode("overwrite").saveAsTable(f"`{CATALOG}`.`{SCHEMA}`.`{safe_name}`")')
  lines.push('')
  return lines.join('\n')
}
