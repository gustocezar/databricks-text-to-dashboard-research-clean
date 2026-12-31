import type { PowerBIReportSpec, PowerBITable } from '../shared/powerbi'
import { type DaxNode, DaxSyntaxError, parseDax, walkDax } from './dax-expression'
import { type MKind, MUntranslated, TODAY, TODAY_NOTE, translateM } from './power-query-expression'

/** Fonte de uma tabela do modelo, já descrita como consulta do Databricks. */
export interface DatabricksTableSource {
  table: string
  status: 'mapped' | 'power-bi-only' | 'unresolved'
  /** catálogo.esquema.tabela; mais de um quando a origem é uma consulta SQL própria. */
  objects: string[]
  mode: string
  /** Coluna do modelo → expressão SQL sobre a origem. */
  columns: Record<string, { sql: string; source: string | null }>
  from?: string
  where: string[]
  notes: string[]
  reason?: string
}

export const sqlName = (value: string) => `\`${value.replaceAll('`', '``')}\``
export const sqlText = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
export const qualified = (value: string) => value.split('.').map(sqlName).join('.')

class Unresolved extends Error {}

/** Separa por vírgula só no primeiro nível, respeitando textos, comentários, listas e chamadas. */
export function splitTop(source: string, separator = ','): string[] {
  const parts: string[] = []
  let depth = 0, start = 0
  const token = /#?"(?:[^"]|"")*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|[()[\]{}]|,|\blet\b|\bin\b/g
  for (const match of source.matchAll(token)) {
    const value = match[0]
    if ('([{'.includes(value) || value === 'let') depth += 1
    else if (')]}'.includes(value) || (value === 'in' && depth > 0)) depth -= 1
    else if (value === separator && depth === 0) { parts.push(source.slice(start, match.index)); start = match.index! + value.length }
  }
  parts.push(source.slice(start))
  return parts.map((part) => part.trim()).filter(Boolean)
}

export const mText = (value: string) => value.replace(/^"|"$/g, '').replaceAll('""', '"')
export const mName = (value: string) => value.trim().replace(/^#"([\s\S]*)"$/, (_all, name: string) => name.replaceAll('""', '"'))
export const stripComments = (value: string) => value.replace(/("(?:[^"]|"")*")|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (_all, text?: string) => text ?? ' ')

const CASTS: Record<string, { sql: (value: string) => string; note?: string }> = {
  'type date': { sql: (value) => `CAST(${value} AS DATE)` },
  'type datetime': { sql: (value) => `CAST(${value} AS TIMESTAMP)`, note: 'data e hora podem mudar com o fuso da sessão' },
  'type number': { sql: (value) => `CAST(${value} AS DOUBLE)` },
  'int64.type': { sql: (value) => `CAST(BROUND(${value}) AS BIGINT)` },
  'currency.type': { sql: (value) => `CAST(${value} AS DECIMAL(19,4))` },
  'type text': { sql: (value) => `CAST(${value} AS STRING)`, note: 'o texto de números e datas pode ter outro formato' },
  'type logical': { sql: (value) => `CAST(${value} AS BOOLEAN)` },
}

/** `kind` só existe em coluna calculada no Power Query sem tipo declarado. */
interface ColumnSql { sql: string; source: string | null; kind?: MKind }
type Columns = Map<string, ColumnSql>
interface Relation { objects: string[]; from?: string; path: string[]; columns: Columns | null; where: string[]; notes: string[]; /** Colunas de um SELECT simples, ligadas à origem. */ traced?: Columns }

/** `each [Coluna] = "x" and [Outra] <> null`; qualquer outra forma fica sem tradução. */
function rowFilter(expression: string, column: (name: string) => string, note: (text: string) => void): string {
  const body = expression.replace(/^each\s+/, '').trim()
  const either = body.split(/\s+or\s+/), every = body.split(/\s+and\s+/)
  if (either.length > 1 && every.length > 1) throw new Unresolved('filtro de linhas com "and" e "or" juntos')
  const parts = (either.length > 1 ? either : every).map((part) => {
    const match = /^\(?\s*\[([^\]]+)\]\s*(=|<>|>=|<=|>|<)\s*("(?:[^"]|"")*"|-?\d+(?:\.\d+)?|null|true|false|#date\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|(?:Date\.From|DateTime\.Date)\(\s*DateTime\.(?:Fixed)?LocalNow\(\s*\)\s*\))\s*\)?$/.exec(part.trim())
    if (!match) throw new Unresolved(`filtro de linhas não traduzido: ${part.trim().slice(0, 80)}`)
    const [, name, operator, raw] = match as unknown as [string, string, string, string]
    const date = /^#date\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(raw)
    const today = TODAY.test(raw)
    if (today) note(TODAY_NOTE)
    const value = today ? 'CURRENT_DATE()' : raw.startsWith('"') ? sqlText(mText(raw)) : date ? `DATE'${date[1]!.padStart(4, '0')}-${date[2]!.padStart(2, '0')}-${date[3]!.padStart(2, '0')}'` : raw.toUpperCase()
    const left = column(name.replace(/^#"|"$/g, ''))
    // No Power Query, null é um valor: `<> "x"` mantém as linhas vazias.
    if (operator === '=') return `${left} <=> ${value}`
    if (operator === '<>') return `NOT (${left} <=> ${value})`
    if (value === 'NULL') throw new Unresolved('comparação de ordem com null')
    return `${left} ${operator} ${value}`
  })
  return parts.length > 1 ? `(${parts.join(either.length > 1 ? ' OR ' : ' AND ')})` : parts[0]!
}

const IDENT = '(?:`(?:[^`]|``)+`|[A-Za-z_]\\w*)'
const cleanIdent = (value: string) => value.startsWith('`') ? value.slice(1, -1).replaceAll('``', '`') : value

/** Tabelas citadas em FROM e JOIN, sem as consultas nomeadas em WITH. */
export function sqlObjects(text: string, defaultCatalog?: string): { clean: string; objects: string[] } {
  const clean = text.replace(/'(?:''|[^'])*'/g, "''").replace(/--[^\r\n]*|\/\*[\s\S]*?\*\//g, ' ')
  const complete = (name: string) => { const parts = [...name.matchAll(new RegExp(IDENT, 'g'))].map((match) => cleanIdent(match[0])); return parts.length === 2 && defaultCatalog ? [defaultCatalog, ...parts].join('.') : parts.join('.') }
  const ctes = new Set([...clean.matchAll(new RegExp(`(?:\\bwith|,)\\s*(${IDENT})\\s+as\\s*\\(`, 'gi'))].map((match) => cleanIdent(match[1]!).toLowerCase()))
  const objects = [...new Set([...clean.matchAll(new RegExp(`\\b(?:from|join)\\s+(${IDENT}(?:\\s*\\.\\s*${IDENT}){0,2})`, 'gi'))].map((match) => complete(match[1]!)).filter((name) => !ctes.has(name.toLowerCase())))]
  return { clean, objects }
}

/** Consulta SQL escrita dentro do Power BI: usada como está; as colunas só são ligadas à origem em SELECT simples de uma tabela. */
function nativeQuery(sql: string, defaultCatalog?: string): Relation {
  const text = sql.trim().replace(/;\s*$/, '')
  if (!/^(?:select|with)\b/i.test(text) || /;/.test(text.replace(/'(?:[^']|'')*'/g, ''))) throw new Unresolved('a consulta SQL da origem não é um único SELECT')
  const { clean, objects } = sqlObjects(text, defaultCatalog)
  if (!objects.length || objects.some((name) => name.split('.').length !== 3)) throw new Unresolved('a consulta SQL da origem não informa catálogo, esquema e tabela')
  const simple = new RegExp(`^select\\s+([\\s\\S]+?)\\s+from\\s+${IDENT}(?:\\s*\\.\\s*${IDENT}){1,2}(?:\\s+where\\s[\\s\\S]*)?$`, 'i').exec(clean)
  const columns: Columns = new Map()
  let traced = Boolean(simple)
  for (const item of simple ? simple[1]!.split(',') : []) {
    const match = new RegExp(`^\\s*(${IDENT})(?:\\s+(?:as\\s+)?(${IDENT}))?\\s*$`, 'i').exec(item)
    if (!match) { traced = false; continue }
    const name = cleanIdent(match[2] || match[1]!)
    columns.set(name, { sql: sqlName(name), source: `${objects[0]}.${cleanIdent(match[1]!)}` })
  }
  return { objects, from: `(\n${text}\n)`, path: [], columns: null, where: [], notes: ['a origem é uma consulta SQL escrita dentro do Power BI', ...(traced ? [] : ['a consulta tem cálculos ou junções; a coluna física precisa ser conferida'])], ...(columns.size ? { traced: columns } : {}) } as Relation & { traced?: Columns }
}

function readM(expression: string): Relation {
  const source = stripComments(expression).trim()
  const body = /^let\b([\s\S]*)\bin\b([\s\S]*)$/.exec(source)
  const steps = new Map<string, Relation>()
  const lists = (value: string) => [...value.matchAll(/\{\s*("(?:[^"]|"")*")\s*,\s*("(?:[^"]|"")*"|[^{}"]+?)\s*\}/g)].map((match) => [mText(match[1]!), match[2]!.trim()] as const)
  const evaluate = (raw: string): Relation => {
    const text = raw.trim()
    const known = steps.get(mName(text))
    if (known) return known
    // Passos de navegação: origem{[Name="x",Kind="Table"]}[Data], um por linha ou encadeados.
    const navigation = /^([\s\S]*?)\{\s*\[([^\]]*)\]\s*\}\s*\[Data\]$/.exec(text)
    if (navigation && /Name\s*=/.test(navigation[2]!)) {
      const base = evaluate(navigation[1]!)
      const name = /Name\s*=\s*("(?:[^"]|"")*")/.exec(navigation[2]!)?.[1]
      if (!name) throw new Unresolved('o nome da tabela vem de um parâmetro')
      const path = [...base.path, mText(name)]
      if (path.length > 3) throw new Unresolved('caminho da origem com mais de três níveis')
      return { ...base, path, ...(path.length === 3 ? { objects: [path.join('.')], from: path.map(sqlName).join('.') } : {}) }
    }
    if (/^(?:#table|Table\.From\w+)\s*\(/.test(text)) throw new Unresolved('os dados estão digitados no Power BI')
    const call = /^([A-Za-z][\w.]*)\s*\(([\s\S]*)\)$/.exec(text)
    if (!call) throw new Unresolved(`etapa não reconhecida: ${text.slice(0, 60)}`)
    const [, name, inner] = call as unknown as [string, string, string]
    if (/^Databricks\w*\.(?:Catalogs|Contents)$/i.test(name)) return { objects: [], path: [], columns: null, where: [], notes: [] }
    const args = splitTop(inner)
    if (name === 'Value.NativeQuery') {
      const base = evaluate(args[0]!)
      if (!/^"(?:[^"]|"")*"$/.test(args[1] || '')) throw new Unresolved('a consulta SQL da origem é montada por parâmetros')
      if (args[2] && args[2] !== 'null') throw new Unresolved('a consulta SQL da origem usa parâmetros')
      return nativeQuery(mText(args[1]!).replace(/#\((lf|cr|tab|cr,lf)\)/g, ' '), base.path[0])
    }
    if (!/^Table\./.test(name)) throw new Unresolved(`etapa não reconhecida: ${name}`)
    const base = evaluate(args[0]!)
    const next: Relation = { ...base, columns: new Map(base.columns), where: [...base.where], notes: [...base.notes] }
    const current = (column: string) => next.columns!.get(column) ?? physical(base, column)
    if (name === 'Table.RenameColumns') {
      const pairs = lists(args[1] || '')
      if (!pairs.length) throw new Unresolved('renomeação de colunas montada por fórmula')
      const values = pairs.map(([from, to]) => [mText(to), current(from)] as const)
      for (const [to, value] of values) next.columns!.set(to, value)
    } else if (name === 'Table.TransformColumnTypes') {
      const pairs = lists(args[1] || '')
      if (!pairs.length) throw new Unresolved('troca de tipos montada por fórmula')
      // Com cultura, o texto "1.234,56" ou "25/12/2026" segue a regra do país; CAST leria outro valor ou daria erro.
      const local = args[2] && args[2] !== 'null' ? pairs.find(([, type]) => !/^type (?:text|logical)$/i.test(type)) : undefined
      if (local) throw new Unresolved(`troca de tipo com formato de país (${args[2]!.slice(0, 40)}) em ${local[0]}`)
      for (const [column, type] of pairs) {
        const cast = CASTS[type.toLowerCase()]
        if (!cast) throw new Unresolved(`tipo não traduzido: ${type}`)
        const value = current(column)
        next.columns!.set(column, { ...value, sql: cast.sql(value.sql) })
        if (cast.note) next.notes.push(`${column}: ${cast.note}`)
      }
    } else if (name === 'Table.SelectRows') next.where.push(rowFilter(args.slice(1).join(', '), (column) => current(column).sql, (text) => { next.notes.push(text) }))
    else if (name === 'Table.AddColumn') addColumn(next, args, current)
    else if (!['Table.SelectColumns', 'Table.RemoveColumns', 'Table.ReorderColumns', 'Table.Buffer'].includes(name)) throw new Unresolved(`etapa do Power Query não traduzida: ${name}`)
    return next
  }
  if (!body) return evaluate(source)
  for (const step of splitTop(body[1]!)) {
    const match = /^(#"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_.]*)\s*=\s*([\s\S]+)$/u.exec(step)
    if (!match) throw new Unresolved('etapa do Power Query não reconhecida')
    steps.set(mName(match[1]!), evaluate(match[2]!))
  }
  const result = steps.get(mName(body[2]!))
  if (!result) throw new Unresolved('o resultado final do Power Query não foi identificado')
  return result
}

/** Coluna nova do Power Query. O tipo declarado na etapa vale; sem ele, decide o tipo da coluna no modelo. */
function addColumn(relation: Relation, args: string[], current: (column: string) => { sql: string; source: string | null }) {
  const [, name, each, type] = args
  if (!/^"(?:[^"]|"")*"$/.test(name || '') || !/^each\s/.test(each || '') || args.length > 4) throw new Unresolved('etapa do Power Query não traduzida: Table.AddColumn')
  let value: ReturnType<typeof translateM>
  try { value = translateM(each!, (column) => current(column).sql, sqlText) } catch (error) { if (error instanceof MUntranslated) throw new Unresolved(`coluna ${mText(name!)} do Power Query: ${error.message}`); throw error }
  if (!value.columns.length && !value.today) throw new Unresolved(`coluna ${mText(name!)} do Power Query não usa nenhuma coluna`)
  const cast = type && type !== 'null' ? CASTS[type.toLowerCase()] : undefined
  if (type && type !== 'null' && !cast) throw new Unresolved(`tipo não traduzido: ${type}`)
  // O tipo escrito em Table.AddColumn só declara; não converte. Valor de outro tipo daria erro no Power BI.
  const declared: Record<string, MKind[]> = { 'int64.type': ['int'], 'type number': ['int'], 'currency.type': ['int'], 'type text': ['text'], 'type date': ['date'], 'type datetime': ['date'], 'type logical': ['boolean'] }
  if (cast && value.kind !== 'any' && !declared[type!.toLowerCase()]!.includes(value.kind)) throw new Unresolved(`coluna ${mText(name!)} do Power Query tem um tipo diferente do cálculo`)
  if (value.today) relation.notes.push(`${mText(name!)}: ${TODAY_NOTE}`)
  relation.columns!.set(mText(name!), { sql: cast ? cast.sql(value.sql) : value.sql, source: value.columns.length === 1 ? current(value.columns[0]!).source : null, ...(cast ? {} : { kind: value.kind }) })
}

/** Sem tipo declarado, o modelo converte ao carregar. Só as conversões que não mudam o valor são aceitas. */
function loaded(sql: string, kind: MKind, dataType: string, column: string): string {
  const accepted: Record<string, Record<string, string>> = { int: { int64: 'BIGINT', double: 'DOUBLE', decimal: 'DECIMAL(19,4)', string: 'STRING' }, text: { string: 'STRING' }, date: { dateTime: 'TIMESTAMP' }, boolean: { boolean: 'BOOLEAN' } }
  const type = accepted[kind]?.[dataType]
  if (!type) throw new Unresolved(`coluna ${column} do Power Query sem tipo que combine com o do modelo`)
  return `CAST(${sql} AS ${type})`
}

function physical(relation: Relation, column: string): { sql: string; source: string | null } {
  return relation.traced?.get(column) ?? { sql: sqlName(column), source: relation.traced || relation.from?.startsWith('(') ? null : `${relation.objects[0]}.${column}` }
}

/** DATATABLE vira uma lista de valores; é a única tabela calculada traduzida. */
function calculatedTable(expression: string): { from: string; names: string[] } {
  const node = parseDax(expression)
  if (node.kind !== 'call' || node.name !== 'DATATABLE') throw new Unresolved('tabela calculada por fórmula DAX')
  const pairs = node.args.slice(0, -1), data = node.args.at(-1)
  const types: Record<string, string> = { STRING: 'STRING', DOUBLE: 'DOUBLE', INTEGER: 'BIGINT', CURRENCY: 'DECIMAL(19,4)', BOOLEAN: 'BOOLEAN' }
  const names: string[] = [], casts: string[] = []
  for (let index = 0; index < pairs.length; index += 2) {
    const name = pairs[index]!, type = pairs[index + 1]!
    if (name.kind !== 'string' || type.kind !== 'table' || !types[type.name.toUpperCase()]) throw new Unresolved('tabela digitada com tipo não traduzido')
    names.push(name.value); casts.push(types[type.name.toUpperCase()]!)
  }
  if (data?.kind !== 'list' || !data.rows.length) throw new Unresolved('tabela digitada sem linhas legíveis')
  const literal = (value: DaxNode): string => {
    if (value.kind === 'string') return sqlText(value.value)
    if (value.kind === 'number') return value.value
    if (value.kind === 'unary' && value.operator === '-' && value.value.kind === 'number') return `-${value.value.value}`
    if (value.kind === 'call' && value.name === 'BLANK') return 'NULL'
    throw new Unresolved('tabela digitada com valor calculado')
  }
  const rows = data.rows.map((item) => { const row = item.length === 1 && item[0]!.kind === 'list' ? item[0]!.rows.flat() : item; if (row.length !== names.length) throw new Unresolved('tabela digitada com linha incompleta'); return `(${row.map(literal).join(', ')})` })
  return { names, from: `(SELECT ${names.map((name, index) => `CAST(c${index + 1} AS ${casts[index]}) AS ${sqlName(name)}`).join(', ')} FROM VALUES ${rows.join(', ')} AS t(${names.map((_name, index) => `c${index + 1}`).join(', ')}))` }
}

function traceTable(table: PowerBITable): DatabricksTableSource {
  const base = { table: table.name, objects: [], columns: {}, where: [], notes: [], mode: table.partitions[0]?.mode || 'não informado' }
  const fail = (reason: string): DatabricksTableSource => ({ ...base, status: 'unresolved', reason })
  if (!table.partitions.length) return fail('o arquivo não traz a origem desta tabela')
  if (table.partitions.length > 1) return fail('a tabela tem mais de uma partição')
  const partition = table.partitions[0]!
  const expression = partition.expression || ''
  try {
    if (partition.sourceType === 'calculated' || /^\s*DATATABLE\s*\(/i.test(expression)) {
      const { from, names } = calculatedTable(expression)
      const columns = Object.fromEntries(table.columns.filter((column) => !column.expression).map((column) => {
        const name = (column.sourceColumn || column.name).replace(/^\[|\]$/g, '')
        if (!names.includes(name)) throw new Unresolved(`coluna ${column.name} não encontrada na tabela digitada`)
        return [column.name, { sql: sqlName(name), source: null }]
      }))
      return { ...base, status: 'power-bi-only', from, columns, notes: ['os valores foram digitados no Power BI e não existem no Databricks'] }
    }
    const relation = readM(expression)
    if (!relation.from) return fail('a origem não chega a uma tabela do Databricks')
    const columns = Object.fromEntries(table.columns.filter((column) => !column.expression).map((column) => {
      const name = column.sourceColumn || column.name
      const { sql, source, kind }: ColumnSql = relation.columns?.get(name) ?? physical(relation, name)
      const value = { sql: kind ? loaded(sql, kind, column.dataType, column.name) : sql, source }
      // O Power BI guarda "número decimal fixo" com quatro casas, seja qual for o tipo da origem.
      return [column.name, column.dataType === 'decimal' && !/^CAST\(.*DECIMAL\(19,4\)\)$/.test(value.sql) ? { ...value, sql: `CAST(${value.sql} AS DECIMAL(19,4))` } : value]
    }))
    return { ...base, status: 'mapped', objects: relation.objects, from: relation.from, columns, where: relation.where, notes: relation.notes }
  } catch (error) {
    if (error instanceof Unresolved || error instanceof DaxSyntaxError) return fail(error.message)
    throw error
  }
}

export interface FieldLineage { columns: string[]; measures: string[]; sources: string[]; complete: boolean }

export interface DatabricksLineage {
  tables: DatabricksTableSource[]
  /** Tabela[Medida ou coluna] → tudo de que ela depende, até a coluna física. */
  field(table: string, name: string): FieldLineage
}

export function traceDatabricksLineage(model: PowerBIReportSpec['model']): DatabricksLineage {
  const tables = model.tables.map(traceTable)
  const byName = new Map(model.tables.map((table) => [table.name.toLowerCase(), table]))
  const sources = new Map(tables.map((table) => [table.table.toLowerCase(), table]))
  const measures = new Map(model.tables.flatMap((table) => table.measures.map((measure) => [measure.name.toLowerCase(), { table, measure }] as const)))
  const field = (tableName: string, name: string): FieldLineage => {
    const columns = new Set<string>(), used = new Set<string>(), physicalColumns = new Set<string>()
    let complete = true
    const expression = (text: string, home: PowerBITable, inColumn: boolean) => {
      let node: DaxNode
      try { node = parseDax(text) } catch { complete = false; return }
      const variables = new Set<string>()
      walkDax(node, (item) => { if (item.kind === 'block') for (const variable of item.variables) variables.add(variable.name.toLowerCase()) })
      walkDax(node, (item) => {
        if (item.kind === 'column') { if (measures.has(item.name.toLowerCase()) && !byName.get(item.table.toLowerCase())?.columns.some((column) => column.name.toLowerCase() === item.name.toLowerCase())) measure(item.name); else column(item.table, item.name) }
        else if (item.kind === 'reference') { if (!inColumn && measures.has(item.name.toLowerCase())) measure(item.name); else column(home.name, item.name) }
        else if (item.kind === 'table' && !variables.has(item.name.toLowerCase())) {
          const source = sources.get(item.name.toLowerCase())
          if (source?.objects.length) for (const object of source.objects) physicalColumns.add(`${object}.*`)
          else if (source && source.status !== 'power-bi-only') complete = false
        }
      })
    }
    const measure = (measureName: string) => {
      const found = measures.get(measureName.toLowerCase())
      if (!found || used.has(found.measure.name)) return
      used.add(found.measure.name)
      expression(found.measure.expression, found.table, false)
    }
    const column = (owner: string, columnName: string) => {
      const table = byName.get(owner.toLowerCase())
      const found = table?.columns.find((item) => item.name.toLowerCase() === columnName.toLowerCase())
      if (!table || !found) { complete = false; return }
      const label = `${table.name}[${found.name}]`
      if (columns.has(label)) return
      columns.add(label)
      if (found.expression) { expression(found.expression, table, true); return }
      const source = sources.get(table.name.toLowerCase())!
      const target = source.columns[found.name]
      if (source.status === 'power-bi-only') physicalColumns.add(`${label} (só no Power BI)`)
      else if (target?.source) physicalColumns.add(target.source)
      else complete = false
    }
    const isMeasure = byName.get(tableName.toLowerCase())?.measures.some((item) => item.name.toLowerCase() === name.toLowerCase())
    if (isMeasure) measure(name); else column(tableName, name)
    used.delete(name)
    return { columns: [...columns].sort(), measures: [...used].sort(), sources: [...physicalColumns].sort(), complete }
  }
  return { tables, field }
}
