import { detectFileType, parseTmdl } from '@pbip-tools/tmdl-parser'
import type { PowerBIMeasure, PowerBIPartition, PowerBIReportSpec, PowerBIRelationship, PowerBIRole, PowerBISourceTable, PowerBITable } from '../shared/powerbi'
import { asArray, asRecord, boolean, expressionText, text, uniqueStrings } from './powerbi-ast'

export interface PowerBIModelResult {
  model: PowerBIReportSpec['model']
  readable: boolean
  warnings: string[]
}

function parseColumns(value: unknown): PowerBITable['columns'] {
  return asArray(value).map((item) => {
    const column = asRecord(item)
    return {
      name: text(column.name, 'Coluna sem nome'),
      dataType: text(column.dataType, 'não informado'),
      sourceColumn: text(column.sourceColumn) || undefined,
      ...(text(column.sortByColumn) ? { sortByColumn: text(column.sortByColumn) } : {}),
      expression: expressionText(column.expression) || undefined,
      formatString: text(column.formatString) || undefined,
      isHidden: boolean(column.isHidden),
    }
  }).filter((column) => column.name)
}

function parseMeasures(value: unknown): PowerBIMeasure[] {
  return asArray(value).map((item) => {
    const measure = asRecord(item)
    return {
      name: text(measure.name, 'Medida sem nome'),
      expression: expressionText(measure.expression),
      formatString: text(measure.formatString) || undefined,
      displayFolder: text(measure.displayFolder) || undefined,
    }
  }).filter((measure) => measure.name)
}

function connectorFromExpression(expression: string): string {
  const connectors: [RegExp, string][] = [
    [/Databricks(?:MultiCloud)?\s*\./i, 'Databricks'],
    [/Sql\.(?:Database|Databases)\s*\(/i, 'SQL Server'],
    [/Snowflake\.Database\s*\(/i, 'Snowflake'],
    [/AmazonRedshift\.Database\s*\(/i, 'Amazon Redshift'],
    [/GoogleBigQuery\.Database\s*\(/i, 'Google BigQuery'],
    [/Oracle\.Database\s*\(/i, 'Oracle'],
    [/PostgreSQL\.Database\s*\(/i, 'PostgreSQL'],
    [/MySQL\.Database\s*\(/i, 'MySQL'],
    [/(?:Csv|Excel|Json|Xml)\.(?:Document|Workbook)\s*\(/i, 'Arquivo'],
    [/Web\.(?:Contents|Page)\s*\(/i, 'Web/API'],
    [/OData\.Feed\s*\(/i, 'OData'],
  ]
  return connectors.find(([pattern]) => pattern.test(expression))?.[1] || 'Fonte não identificada'
}

export function sourcesFromExpression(expression: string): PowerBISourceTable[] {
  if (!expression.trim()) return []
  const connector = connectorFromExpression(expression)
  const sources: PowerBISourceTable[] = []
  const pathPattern = /\[\s*Name\s*=\s*"((?:[^"]|"")*)"\s*,\s*Kind\s*=\s*"(Database|Schema|Table)"/gi
  let current: PowerBISourceTable = { connector }
  let foundPath = false
  for (const match of expression.matchAll(pathPattern)) {
    foundPath = true
    const name = (match[1] || '').replace(/""/g, '"')
    const kind = match[2]?.toLowerCase()
    if (kind === 'database') {
      if (current.table || current.schema) sources.push(current)
      current = { connector, catalog: name || undefined }
    } else if (kind === 'schema') {
      current.schema = name || undefined
    } else if (kind === 'table') {
      sources.push({ ...current, table: name || undefined })
      current = { connector, catalog: current.catalog, schema: current.schema }
    }
  }
  if (!foundPath) {
    const sqlTables = uniqueStrings([...expression.matchAll(/\b(?:from|join)\s+((?:`[^`]+`|\[[^\]]+\]|[\w-]+)(?:\.(?:`[^`]+`|\[[^\]]+\]|[\w-]+)){1,2})/gi)]
      .map((match) => (match[1] || '').replace(/[`[\]]/g, '')), 20)
    for (const qualifiedName of sqlTables) {
      const parts = qualifiedName.split('.')
      sources.push(parts.length === 3
        ? { connector, catalog: parts[0], schema: parts[1], table: parts[2] }
        : { connector, schema: parts[0], table: parts[1] })
    }
  }
  if (!sources.length) sources.push({ connector })
  return sources.filter((source, index, all) => all.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(source)) === index)
}

function parsePartitions(value: unknown): PowerBIPartition[] {
  return asArray(value).map((item) => {
    const partition = asRecord(item)
    const source = asRecord(partition.source)
    const sourceType = text(source.type, text(partition.type, 'unknown'))
    const expression = expressionText(source.expression || partition.expression || partition.source)
    return {
      name: text(partition.name, 'Partição'),
      mode: text(partition.mode, 'não informado'),
      sourceType,
      expression: expression || undefined,
    }
  })
}

function parseTable(value: unknown): PowerBITable {
  const table = asRecord(value)
  const partitions = parsePartitions(table.partitions)
  const sources = partitions.flatMap((partition) => sourcesFromExpression(partition.expression || ''))
  return {
    name: text(table.name, 'Tabela sem nome'),
    isHidden: boolean(table.isHidden),
    columns: parseColumns(table.columns),
    measures: parseMeasures(table.measures),
    partitions,
    sources: sources.filter((source, index, all) => all.findIndex((candidate) => JSON.stringify(candidate) === JSON.stringify(source)) === index),
  }
}

function parseRelationships(value: unknown): PowerBIRelationship[] {
  return asArray(value).map((item, index) => {
    const relationship = asRecord(item)
    return {
      name: text(relationship.name, `Relacionamento ${index + 1}`),
      fromTable: text(relationship.fromTable),
      fromColumn: text(relationship.fromColumn),
      toTable: text(relationship.toTable),
      toColumn: text(relationship.toColumn),
      fromCardinality: text(relationship.fromCardinality) || undefined,
      toCardinality: text(relationship.toCardinality) || undefined,
      crossFilteringBehavior: text(relationship.crossFilteringBehavior, 'não informado'),
      ...(/^(?:|oneDirection)$/i.test(text(relationship.securityFilteringBehavior)) ? {} : { securityFilteringBehavior: text(relationship.securityFilteringBehavior) }),
      isActive: boolean(relationship.isActive, true),
    }
  }).filter((relationship) => relationship.fromTable && relationship.toTable)
}

const isNone = (value: unknown) => /^none$/i.test(text(value))

function parseRoles(value: unknown): PowerBIRole[] {
  return asArray(value).map((item) => {
    const role = asRecord(item)
    return {
      name: text(role.name, 'Papel sem nome'),
      permissions: asArray(role.tablePermissions).map((permission) => {
        const rule = asRecord(permission)
        const blocked = [...(isNone(rule.metadataPermission) ? ['*'] : []), ...asArray(rule.columnPermissions).map(asRecord).filter((column) => isNone(column.metadataPermission)).map((column) => text(column.name))]
        return {
          // TMSL (PBIX, PBIT e model.bim) traz a tabela em `name`; sem ela a regra de acesso sumiria em silêncio.
          table: text(rule.name || rule.tableName || rule.table),
          filterExpression: expressionText(rule.filterExpression),
          ...(blocked.length ? { blocked } : {}),
        }
      }).filter((permission) => permission.table),
      // Sem o campo, vale o que o Power BI Desktop grava: leitura.
      ...(/^(?:none|refresh)$/i.test(text(role.modelPermission)) ? { noRead: true as const } : {}),
      memberCount: Array.isArray(role.members) ? role.members.length : undefined,
    }
  })
}

export function parseDataModelSchema(value: unknown): PowerBIModelResult {
  const root = asRecord(value)
  const model = asRecord(root.model || root)
  const tables = asArray(model.tables).map(parseTable)
  const relationships = parseRelationships(model.relationships)
  const roles = parseRoles(model.roles)
  return {
    model: {
      name: text(model.name || root.name) || undefined,
      culture: text(model.culture) || undefined,
      tables,
      relationships,
      roles,
    },
    readable: tables.length > 0 || Boolean(model.name || model.culture),
    warnings: [],
  }
}

const unquoteTmdl = (value: string) => /^'(?:[^']|'')*'$/.test(value) ? value.slice(1, -1).replaceAll("''", "'") : value

// O parser externo devolve a coluna calculada com nome e expressão juntos: `Faixa = IF(...)`.
function splitCalculatedColumns(table: PowerBITable): PowerBITable {
  return {
    ...table,
    columns: table.columns.map((column) => {
      if (column.sourceColumn || column.expression) return column
      const match = column.name.match(/^('(?:[^']|'')*'|[^=']+?)\s*=\s*([\s\S]*)$/)
      return match ? { ...column, name: unquoteTmdl(match[1]!), expression: match[2]!.trim() || undefined } : column
    }),
  }
}

function unquoteRelationship(relationship: PowerBIRelationship): PowerBIRelationship {
  return {
    ...relationship,
    name: unquoteTmdl(relationship.name),
    fromTable: unquoteTmdl(relationship.fromTable),
    fromColumn: unquoteTmdl(relationship.fromColumn),
    toTable: unquoteTmdl(relationship.toTable),
    toColumn: unquoteTmdl(relationship.toColumn),
  }
}

// O parser externo descarta a origem escrita na mesma linha, como `source = DATATABLE(...)`.
const expandInlineSource = (content: string) => content.replace(/^([ \t]+)source[ \t]*=[ \t]*(\S[^\r\n]*)$/gm, '$1source =\n$1\t\t$2')

/** O leitor de TMDL descarta a segurança por objeto. Sem ela, um papel bloqueado pareceria ter acesso total. */
function tmdlRole(content: string, node: unknown): unknown {
  const role = asRecord(node)
  const permissions = asArray(role.tablePermissions).map((item) => ({ ...asRecord(item) }))
  let index = -1
  let columns: { name: string; metadataPermission: string }[] = []
  for (const line of content.split(/\r?\n/)) {
    if (/^\s+tablePermission\s/.test(line)) { index += 1; columns = []; if (permissions[index]) permissions[index]!.columnPermissions = columns; continue }
    const column = /^\s+columnPermission\s+('(?:[^']|'')*'|[^\s=]+)\s*(?:=\s*(\w+))?\s*$/.exec(line)
    if (column) { columns.push({ name: column[1]!.replace(/^'|'$/g, '').replaceAll("''", "'"), metadataPermission: column[2] || '' }); continue }
    const value = /^\s+metadataPermission\s*[:=]\s*(\w+)\s*$/.exec(line)?.[1]
    if (!value || !permissions[index]) continue
    if (columns.length) columns.at(-1)!.metadataPermission = value
    else permissions[index]!.metadataPermission = value
  }
  if (index + 1 !== permissions.length) throw new Error('papel com permissões que não foram lidas por inteiro')
  return { ...role, tablePermissions: permissions }
}

export function parseTmdlFiles(files: { path: string; content: string }[]): PowerBIModelResult {
  const tables: PowerBITable[] = []
  const relationships: PowerBIRelationship[] = []
  const roles: PowerBIRole[] = []
  const warnings: string[] = []
  let name = ''
  let culture = ''

  for (const file of files) {
    const segments = file.path.split('/')
    const baseName = segments.at(-1) || file.path
    const parent = segments.at(-2)
    const parserPath = parent === 'tables' || parent === 'roles' ? `${parent}/${baseName}` : baseName
    const fileType = detectFileType(parserPath)
    if (!fileType) continue
    try {
      // Somente leitura: os serializers deste pacote não são usados neste projeto.
      const result = parseTmdl(fileType === 'table' ? expandInlineSource(file.content) : file.content, fileType, file.path)
      if (result.warnings.length) warnings.push(`${file.path}: ${result.warnings.length} aviso(s) de leitura TMDL.`)
      if (result.type === 'table') tables.push(splitCalculatedColumns(parseTable(result.node)))
      if (result.type === 'relationship') relationships.push(...parseRelationships(result.nodes).map(unquoteRelationship))
      if (result.type === 'role') roles.push(...parseRoles([tmdlRole(file.content, result.node)]))
      if (result.type === 'database') name ||= text(asRecord(result.node).name)
      if (result.type === 'model') culture ||= text(asRecord(result.node).culture)
    } catch {
      warnings.push(`${file.path}: não foi possível interpretar esta parte do TMDL; revise o item manualmente.`)
    }
  }

  return {
    model: { name: name || undefined, culture: culture || undefined, tables, relationships, roles },
    readable: tables.length > 0 || Boolean(name || culture),
    warnings: uniqueStrings(warnings, 40),
  }
}

export function mergeModelResults(results: PowerBIModelResult[]): PowerBIModelResult {
  const tables = new Map<string, PowerBITable>()
  const relationships = new Map<string, PowerBIRelationship>()
  const roles = new Map<string, PowerBIRole>()
  let name = ''
  let culture = ''
  for (const result of results) {
    name ||= result.model.name || ''
    culture ||= result.model.culture || ''
    for (const table of result.model.tables) tables.set(table.name, table)
    for (const relationship of result.model.relationships) relationships.set(relationship.name, relationship)
    for (const role of result.model.roles) roles.set(role.name, role)
  }
  return {
    model: { name: name || undefined, culture: culture || undefined, tables: [...tables.values()], relationships: [...relationships.values()], roles: [...roles.values()] },
    readable: results.some((result) => result.readable),
    warnings: uniqueStrings(results.flatMap((result) => result.warnings), 50),
  }
}
