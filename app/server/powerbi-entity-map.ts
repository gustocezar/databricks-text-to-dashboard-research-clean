import type { PowerBIReportSpec, PowerBITable } from '../shared/powerbi'
import { parseDax, walkDax } from './dax-expression'
import { mName, mText, qualified, splitTop, sqlObjects, sqlText, stripComments, traceDatabricksLineage } from './databricks-lineage'
import type { TableResult } from './databricks-plan'
import { usedFields, type PowerBISource } from './powerbi-homologation'

/**
 * Modelo de entidades do Power BI ligado ao Unity Catalog. Aqui basta saber de onde cada tabela vem, então a leitura do
 * Power Query é mais tolerante do que a da conversão: uma etapa sem tradução não esconde a origem. Não serve para gerar SQL.
 */
export type EntityLink = 'direct' | 'partial' | 'derived' | 'none' | 'unknown'
export interface PhysicalColumn { object: string; column: string; /** Falso quando veio só dos nomes, sem todas as etapas traduzidas. */ certain: boolean; found?: boolean }
export interface MapEntity {
  name: string
  link: EntityLink
  objects: string[]
  /** Outras origens: SQL Server, Excel, dados digitados. */
  others: string[]
  /** Tabelas do modelo de que uma tabela calculada depende. */
  uses: string[]
  notes: string[]
  mode: string
  columns: number
  measures: number
  measuresRead: string[]
  pages: string[]
  hidden: boolean
  /** Calendário que o Power BI cria sozinho; fica fora do desenho e da contagem. */
  automatic: boolean
}
export interface MapRelationship {
  from: { table: string; column: string; physical: PhysicalColumn | null }
  to: { table: string; column: string; physical: PhysicalColumn | null }
  cardinality: [string, string]
  both: boolean
  active: boolean
  /** Se a mesma ligação existe como chave estrangeira no Unity Catalog. */
  declared: 'yes' | 'no' | 'not-checked' | 'not-applicable'
}
export interface MapObject { name: string; status: 'found' | 'missing' | 'not-checked'; reason?: string; type?: string; columns?: { name: string; type: string }[]; primaryKey?: string[]; upstream?: string[]; tables: string[] }
export interface ForeignKey { from: string; to: string; columns: [string, string][] }
export interface EntityMap {
  kind: 'PowerBIEntityMap'
  version: 1
  report: string
  /** O arquivo só cita os campos; as tabelas estão em um modelo publicado. */
  modelMissing: boolean
  entities: MapEntity[]
  relationships: MapRelationship[]
  objects: MapObject[]
  /** Chaves entre tabelas usadas aqui que o Power BI não relaciona. */
  onlyInUnity: ForeignKey[]
  unity?: { engine: string; warnings: string[] }
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const unique = (items: Iterable<string>) => [...new Set(items)]

/** Conectores: `outside` tem origem conhecida e fora do Unity Catalog; nos demais, a origem continua em outro lugar. */
const CONNECTORS: [RegExp, string, 'outside' | 'beyond'][] = [
  [/\bSql\.Databases?\b/i, 'SQL Server', 'outside'], [/\bOracle\.Database\b/i, 'Oracle', 'outside'], [/\bPostgreSQL\.Database\b/i, 'PostgreSQL', 'outside'], [/\bMySQL\.Database\b/i, 'MySQL', 'outside'],
  [/\bSnowflake\.Databases\b/i, 'Snowflake', 'outside'], [/\bAmazonRedshift\.Database\b/i, 'Amazon Redshift', 'outside'], [/\bGoogleBigQuery\.Database\b/i, 'Google BigQuery', 'outside'], [/\bTeradata\.Database\b/i, 'Teradata', 'outside'],
  [/\bDB2\.Database\b/i, 'DB2', 'outside'], [/\bSap(?:Hana|BusinessWarehouse)\.\w+/i, 'SAP', 'outside'], [/\bSharePoint\.\w+/i, 'SharePoint', 'outside'], [/\bExcel\.(?:Workbook|CurrentWorkbook)\b/i, 'arquivo Excel', 'outside'],
  [/\bCsv\.Document\b/i, 'arquivo CSV', 'outside'], [/\bFolder\.(?:Files|Contents)\b/i, 'pasta de arquivos', 'outside'], [/\bWeb\.\w+/i, 'endereço da web', 'outside'], [/\bOData\.Feed\b/i, 'OData', 'outside'], [/\bSalesforce\.\w+/i, 'Salesforce', 'outside'],
  [/\b(?:PowerPlatform|PowerBI)\.Dataflows\b/i, 'um fluxo de dados (dataflow)', 'beyond'], [/\bAnalysisServices\.Databases?\b/i, 'outro modelo semântico', 'beyond'],
  [/\b(?:Lakehouse\.Contents|Fabric\.\w+)/i, 'o Fabric', 'beyond'], [/\bAzureStorage\.\w+/i, 'o Azure Storage ou o OneLake', 'beyond'], [/\b(?:Odbc|OleDb)\.\w+/i, 'uma conexão ODBC ou OLE DB', 'beyond'],
]
const DATABRICKS = /\bDatabricks\w*\.(?:Catalogs|Contents|Query)\b/i
const STRING = '"(?:[^"]|"")*"'
const TYPED = 'dados digitados no Power BI'
const HIVE = 'Hive metastore do Databricks, fora do Unity Catalog'

interface Origin { objects: Set<string>; others: Set<string>; unknown: Set<string> }
interface Step { path: string[]; kind?: 'databricks' | 'other' }
const emptyOrigin = (): Origin => ({ objects: new Set(), others: new Set(), unknown: new Set() })
const join = (into: Origin, from: Origin) => { for (const key of ['objects', 'others', 'unknown'] as const) for (const item of from[key]) into[key].add(item) }

/** Segue o Power Query a partir do resultado, inclusive por parâmetros e por outras consultas do modelo. */
class PowerQueryReader {
  private readonly queries: Map<string, string>
  private readonly literals = new Map<string, string>()
  private readonly done = new Map<string, { origin: Origin; step: Step }>()
  constructor(model: PowerBIReportSpec['model']) {
    this.queries = new Map([
      ...model.tables.flatMap((table) => { const text = table.partitions.find((item) => item.sourceType === 'm' && item.expression)?.expression ?? table.refreshExpression; return text ? [[table.name, text] as const] : [] }),
      ...(model.expressions ?? []).map((item) => [item.name, item.expression] as const),
    ])
    for (const { name, expression } of model.expressions ?? []) {
      const value = new RegExp(`^\\s*(${STRING})\\s*(?:meta\\b[\\s\\S]*)?$`).exec(stripComments(expression))
      if (value) this.literals.set(name, value[1]!)
    }
  }

  /** Troca parâmetros de texto pelo valor e junta textos ligados por `&`. */
  private fill(text: string, literals: Map<string, string>): string {
    const filled = text.replace(new RegExp(`(?<!#)${STRING}|#${STRING}|[\\p{L}_][\\p{L}\\p{N}_.]*`, 'gu'), (item, offset: number) => {
      if (item.startsWith('"')) return item
      const value = literals.get(mName(item)), after = text.slice(offset + item.length)
      const field = /\[\s*$/.test(text.slice(0, offset)) && /^\s*\]/.test(after)
      return value === undefined || field || /^\s*=/.test(after) ? item : value
    })
    return filled.replace(new RegExp(`#?${STRING}(?:\\s*&\\s*${STRING})*`, 'g'), (item) => item.startsWith('#') ? item : `"${[...item.matchAll(new RegExp(STRING, 'g'))].map((part) => part[0].slice(1, -1)).join('')}"`)
  }

  query(name: string): { origin: Origin; step: Step } {
    const known = this.done.get(name)
    if (known) return known
    const result = { origin: emptyOrigin(), step: { path: [] } as Step }
    // Gravado antes de ler: uma consulta que cita a si mesma não entra em laço.
    this.done.set(name, result)
    const read = this.read(this.queries.get(name)!)
    join(result.origin, read.origin)
    Object.assign(result.step, read.step)
    return result
  }

  read(expression: string): { origin: Origin; step: Step } {
    const origin = emptyOrigin()
    const source = stripComments(expression).trim().replace(/^\([^()]*\)\s*(?:as\s+[\w\s]+?)?=>\s*/, '')
    const literals = new Map(this.literals), steps = new Map<string, string>(), visited = new Map<string, Step>()
    const body = /^let\b([\s\S]*)\bin\b([\s\S]*)$/.exec(source)
    for (const item of body ? splitTop(body[1]!) : []) {
      const match = /^(#"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_.]*)\s*=\s*([\s\S]+)$/u.exec(item)
      if (!match) continue
      const name = mName(match[1]!), text = this.fill(match[2]!, literals)
      steps.set(name, text)
      if (new RegExp(`^${STRING}$`).test(text)) literals.set(name, text); else literals.delete(name)
    }
    let dynamic = false, databricks = false
    const step = (name: string): Step | undefined => {
      const known = visited.get(name)
      if (known) return known
      if (steps.has(name)) { visited.set(name, { path: [] }); const value = evaluate(steps.get(name)!); visited.set(name, value); return value }
      if (!this.queries.has(name) || this.literals.has(name)) return undefined
      const other = this.query(name)
      join(origin, other.origin)
      visited.set(name, other.step)
      return other.step
    }
    const evaluate = (text: string): Step => {
      const bare = text.replace(new RegExp(`(?<!#)${STRING}`, 'g'), '""')
      const result: Step = { path: [] }
      if (DATABRICKS.test(bare)) { result.kind = 'databricks'; databricks = true }
      for (const [pattern, label, where] of CONNECTORS) if (pattern.test(bare)) { result.kind ??= 'other'; if (where === 'outside') origin.others.add(label); else origin.unknown.add(`a tabela vem de ${label}; a origem continua lá`) }
      if (/#table\s*\(|\bBinary\.FromText\s*\(/.test(bare)) origin.others.add(TYPED)
      // Nome de campo, como [Data] ou [Name = …], não é etapa nem consulta.
      const names = bare.replace(/\[\s*(?:#"[^"]*"|[^[\]=,]+)\s*\]/g, ' ').matchAll(/(?:#"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_.]*)(?![\p{L}\p{N}_.]|\s*=)/gu)
      const bases = [...names].map((match) => step(mName(match[0]))).filter((item): item is Step => Boolean(item))
      result.kind ??= bases.find((item) => item.kind === 'databricks')?.kind ?? bases.find((item) => item.kind)?.kind
      const own = step(mName(text.trim()))
      if (own) return own

      let catalog = bases.find((item) => item.kind === 'databricks' && item.path.length)?.path[0]
      const chain = /(#"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_.]*|\))?\s*((?:\{\s*\[[^[\]]*\]\s*\}\??\s*(?:\[\s*Data\s*\]\??)?\s*)+)/gu
      for (const match of text.matchAll(chain)) {
        const base = match[1] && match[1] !== ')' ? step(mName(match[1])) : undefined
        const parts = [...match[2]!.matchAll(/\{\s*\[([^[\]]*)\]/g)].flatMap(([, record]) => {
          const value = (key: string) => new RegExp(`\\b${key}\\s*=\\s*(${STRING})`).exec(record!)?.[1]
          if (/\b(?:Name|Item)\s*=\s*[^"\s]/.test(record!)) dynamic = true
          return [value('Schema'), value('Name') ?? value('Item')].filter((item) => item !== undefined).map((item) => mText(item!))
        })
        const path = [...(base?.path ?? []), ...parts], kind = base?.kind ?? result.kind
        if (kind === 'databricks') { catalog ??= path[0]; if (path.length === 3) origin.objects.add(path.join('.')) }
        // A navegação é a etapa inteira: a próxima etapa continua deste ponto.
        if (match.index + match[0].length === text.length && (base ? match.index === 0 : match[1] === ')')) result.path = path
      }
      if (result.kind === 'databricks') for (const [literal] of text.matchAll(new RegExp(`(?<!#)${STRING}`, 'g'))) {
        const sql = mText(literal).replace(/#\((?:lf|cr|tab|cr,lf)\)/g, '\n')
        if (!/^\s*(?:--[^\n]*\n\s*)*(?:select|with)\b/i.test(sql)) continue
        const { objects } = sqlObjects(sql, catalog)
        for (const name of objects) if (name.split('.').length === 3) origin.objects.add(name); else origin.unknown.add(`a consulta SQL cita ${name} sem dizer o catálogo`)
        if (!objects.length) origin.unknown.add('a consulta SQL é montada por partes e não mostra a tabela')
      }
      return result
    }
    const step0 = evaluate(this.fill(body ? body[2]!.trim() : source, literals))
    for (const name of [...origin.objects]) if (/^hive_metastore\./i.test(name)) { origin.objects.delete(name); origin.others.add(HIVE) }
    if (databricks && !origin.objects.size && !origin.unknown.size && !origin.others.has(HIVE)) origin.unknown.add(dynamic ? 'a tabela é do Databricks, mas o nome dela é montado por um parâmetro ou uma função' : 'a tabela é do Databricks, mas o caminho até ela não foi reconhecido')
    if (dynamic && databricks && origin.objects.size) origin.unknown.add('parte dos nomes de tabela é montada por um parâmetro ou uma função')
    return { origin, step: step0 }
  }
}

/** Nome de origem da coluna, desfazendo as renomeações. Só dá uma pista: a etapa inteira não foi traduzida. */
function likelyColumn(table: PowerBITable, name: string): string | null {
  const text = table.partitions.map((item) => stripComments(item.expression ?? '')).join('\n') || table.refreshExpression || ''
  let current = name
  for (const step of [...text.matchAll(/Table\.RenameColumns\s*\(([\s\S]*?\}\s*\})/g)].reverse()) {
    const pair = [...step[1]!.matchAll(new RegExp(`\\{\\s*(${STRING})\\s*,\\s*(${STRING})\\s*\\}`, 'g'))].find((item) => mText(item[2]!) === current)
    if (pair) current = mText(pair[1]!)
  }
  return [...text.matchAll(new RegExp(`Table\\.(?:AddColumn|DuplicateColumn|AddIndexColumn)\\s*\\([^"]*?(?:#${STRING}[^"]*?)?(${STRING})`, 'g'))].some((item) => mText(item[1]!) === current) ? null : current
}

const AUTOMATIC = /^(?:LocalDateTable|DateTableTemplate)_[0-9a-f-]{36}$/i

export function buildEntityMap({ spec, parts }: PowerBISource, report = spec.title): EntityMap {
  const { model } = spec, reader = new PowerQueryReader(model), lineage = traceDatabricksLineage(model)
  const byName = new Map(model.tables.map((table) => [table.name.toLowerCase(), table]))
  const measures = new Map(model.tables.flatMap((table) => table.measures.map((measure) => [measure.name.toLowerCase(), { table, expression: measure.expression }] as const)))

  /** Tabelas do modelo lidas por uma fórmula, seguindo as medidas que ela usa. */
  const daxTables = (expression: string, seen = new Set<string>()): string[] => {
    const found = new Set<string>()
    const measure = (name: string) => { const item = measures.get(name.toLowerCase()); if (item && !seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); for (const table of daxTables(item.expression, seen)) found.add(table) } }
    const table = (name: string) => { const item = byName.get(name.toLowerCase()); if (item) found.add(item.name) }
    try {
      walkDax(parseDax(expression), (node) => {
        if (node.kind === 'table') table(node.name)
        else if (node.kind === 'reference') measure(node.name)
        else if (node.kind === 'column') { if (byName.get(node.table.toLowerCase())?.columns.some((column) => same(column.name, node.name))) table(node.table); else measure(node.name) }
      })
    } catch {
      // Fórmula que o leitor não entende: ainda dá para reconhecer 'Tabela' e Tabela[Coluna].
      for (const match of expression.replace(/"(?:[^"]|"")*"/g, '""').matchAll(/'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_]*)(?=\s*\[)/gu)) table((match[1] ?? match[2]!).replaceAll("''", "'"))
      for (const match of expression.matchAll(/(?<![\p{L}\p{N}_'])\[([^\]]+)\]/gu)) measure(match[1]!)
    }
    return [...found]
  }

  const entities = new Map<string, MapEntity>()
  const describe = (table: PowerBITable): MapEntity => {
    const known = entities.get(table.name)
    if (known) return known
    const entity: MapEntity = {
      name: table.name, link: 'unknown', objects: [], others: [], uses: [], notes: [], mode: unique(table.partitions.map((item) => item.mode)).join(', '), columns: table.columns.length, measures: table.measures.length,
      measuresRead: unique(table.measures.flatMap((item) => daxTables(item.expression))), pages: [], hidden: table.isHidden, automatic: AUTOMATIC.test(table.name),
    }
    entities.set(table.name, entity)
    const origin = emptyOrigin(), formulas: string[] = []
    let made = ''
    for (const partition of table.partitions) {
      const expression = partition.expression ?? ''
      if (partition.sourceType === 'calculated') formulas.push(expression)
      else if (partition.sourceType === 'calculationGroup') made = 'grupo de cálculo'
      else if (partition.sourceType === 'entity') origin.unknown.add('a tabela lê o Fabric direto (Direct Lake); o arquivo não diz se ela é espelho do Unity Catalog')
      else if (expression) join(origin, reader.read(expression).origin)
    }
    if (table.refreshExpression) join(origin, reader.read(table.refreshExpression).origin)
    entity.objects = [...origin.objects]; entity.others = [...origin.others]; entity.notes = [...origin.unknown]
    if (formulas.length) {
      entity.uses = unique(formulas.flatMap((item) => daxTables(item))).filter((name) => name !== table.name)
      const parents = entity.uses.map((name) => describe(byName.get(name.toLowerCase())!))
      const linked = parents.filter((item) => ['direct', 'partial', 'derived'].includes(item.link))
      entity.link = linked.length ? 'derived' : parents.some((item) => item.link === 'unknown') ? 'unknown' : 'none'
      entity.others.push(/^\s*(?:DATATABLE\s*\(|\{)/i.test(formulas[0]!) ? TYPED : entity.uses.length ? 'calculada com outras tabelas do modelo' : 'criada por uma fórmula no Power BI')
    } else if (entity.objects.length) {
      entity.link = entity.others.length || entity.notes.length ? 'partial' : 'direct'
      if (table.partitions.length && !table.refreshExpression && lineage.tables.find((item) => item.table === table.name)?.status !== 'mapped') entity.notes.push('há etapas do Power Query que mudam os dados depois da leitura')
    } else if (entity.notes.length) entity.link = 'unknown'
    else if (entity.others.length || made) { entity.link = 'none'; if (made) entity.others.push(made) }
    else if (table.partitions.some((item) => item.expression)) { entity.link = 'none'; entity.others.push('criada dentro do Power Query, sem fonte externa') }
    else entity.notes.push('o arquivo não traz a origem desta tabela')
    if (table.measures.length && table.columns.every((column) => column.isHidden || table.columns.length === 1) && entity.link === 'none') entity.notes.push('serve só para guardar medidas')
    return entity
  }
  model.tables.forEach(describe)

  // Sem o modelo, os visuais ainda dizem quais tabelas o relatório usa.
  const modelMissing = !model.tables.length
  const pages = new Map(spec.report.pages.map((page) => [page.id, page.name]))
  for (const field of usedFields(parts)) {
    const page = pages.get(field.page) ?? field.page
    const measure = measures.get(field.name.toLowerCase())
    if (modelMissing && !entities.has(field.table)) entities.set(field.table, { name: field.table, link: 'unknown', objects: [], others: [], uses: [], notes: ['o arquivo só cita a tabela; a origem está no modelo publicado'], mode: '', columns: 0, measures: 0, measuresRead: [], pages: [], hidden: false, automatic: false })
    for (const name of [field.table, ...(measure ? daxTables(measure.expression) : [])]) { const entity = [...entities.values()].find((item) => same(item.name, name)); if (entity && !entity.pages.includes(page)) entity.pages.push(page) }
  }

  const physical = (tableName: string, columnName: string): PhysicalColumn | null => {
    const table = byName.get(tableName.toLowerCase()), column = table?.columns.find((item) => same(item.name, columnName)), entity = table && entities.get(table.name)
    if (!table || !column || column.expression || !entity?.objects.length) return null
    const source = lineage.tables.find((item) => item.table === table.name)?.columns[column.name]?.source
    const object = source && entity.objects.find((name) => source.startsWith(`${name}.`))
    if (object) return { object, column: source.slice(object.length + 1), certain: true }
    const likely = entity.link === 'direct' && entity.objects.length === 1 ? likelyColumn(table, column.sourceColumn || column.name) : null
    return likely ? { object: entity.objects[0]!, column: likely, certain: false } : null
  }
  const relationships = model.relationships.map((item): MapRelationship => {
    const from = physical(item.fromTable, item.fromColumn), to = physical(item.toTable, item.toColumn)
    return {
      from: { table: item.fromTable, column: item.fromColumn, physical: from }, to: { table: item.toTable, column: item.toColumn, physical: to },
      cardinality: [/^one$/i.test(item.fromCardinality ?? '') ? '1' : '*', /^many$/i.test(item.toCardinality ?? '') ? '*' : '1'],
      both: /^bothDirections$/i.test(item.crossFilteringBehavior), active: item.isActive, declared: from && to ? 'not-checked' : 'not-applicable',
    }
  })
  const list = [...entities.values()], objects = new Map<string, MapObject>()
  for (const entity of list) for (const name of entity.objects) {
    const object = objects.get(name.toLowerCase()) ?? { name, status: 'not-checked', tables: [] }
    objects.set(name.toLowerCase(), object)
    object.tables.push(entity.name)
  }
  return { kind: 'PowerBIEntityMap', version: 1, report, modelMissing, entities: list, relationships, objects: [...objects.values()].sort((a, b) => a.name.localeCompare(b.name)), onlyInUnity: [] }
}

/** Consultas só de leitura, uma por catálogo: sem acesso a um deles, os outros ainda são conferidos. */
export function unityQueries(map: EntityMap): { id: string; title: string; sql: string }[] {
  const catalogs = new Map<string, [string, string][]>()
  for (const { name } of map.objects) { const [catalog, schema, table] = name.split('.') as [string, string, string]; const key = catalog.toLowerCase(); catalogs.set(key, [...(catalogs.get(key) ?? []), [schema.toLowerCase(), table.toLowerCase()]]) }
  const queries = [...catalogs].flatMap(([catalog, tables]) => {
    const schema = `${qualified(catalog)}.information_schema`
    const only = (alias: string) => `(${tables.map(([owner, table]) => `(lower(${alias}.table_schema) = ${sqlText(owner)} AND lower(${alias}.table_name) = ${sqlText(table)})`).join('\n  OR ')})`
    return [
      { id: `tables/${catalog}`, title: `Tabelas em ${catalog}`, sql: `SELECT t.table_catalog, t.table_schema, t.table_name, t.table_type\nFROM ${schema}.tables t\nWHERE ${only('t')}` },
      { id: `columns/${catalog}`, title: `Colunas em ${catalog}`, sql: `SELECT c.table_catalog, c.table_schema, c.table_name, c.column_name, c.full_data_type\nFROM ${schema}.columns c\nWHERE ${only('c')}\nORDER BY c.table_schema, c.table_name, c.ordinal_position` },
      { id: `keys/${catalog}`, title: `Chaves declaradas em ${catalog}`, sql: `SELECT k.table_catalog, k.table_schema, k.table_name, k.constraint_name, c.constraint_type, k.column_name, p.table_catalog AS parent_catalog, p.table_schema AS parent_schema, p.table_name AS parent_table, p.column_name AS parent_column
FROM ${schema}.key_column_usage k
JOIN ${schema}.table_constraints c ON c.constraint_catalog = k.constraint_catalog AND c.constraint_schema = k.constraint_schema AND c.constraint_name = k.constraint_name
LEFT JOIN ${schema}.referential_constraints r ON r.constraint_catalog = k.constraint_catalog AND r.constraint_schema = k.constraint_schema AND r.constraint_name = k.constraint_name
LEFT JOIN ${schema}.key_column_usage p ON p.constraint_catalog = r.unique_constraint_catalog AND p.constraint_schema = r.unique_constraint_schema AND p.constraint_name = r.unique_constraint_name AND p.ordinal_position = k.position_in_unique_constraint
WHERE ${only('k')}
ORDER BY k.constraint_name, k.ordinal_position` },
    ]
  })
  return queries.length ? [...queries, { id: 'upstream', title: 'De onde as tabelas do Unity Catalog recebem dados', sql: `SELECT DISTINCT source_table_full_name, target_table_full_name\nFROM system.access.table_lineage\nWHERE source_table_full_name IS NOT NULL\n  AND lower(target_table_full_name) IN (${map.objects.map(({ name }) => sqlText(name.toLowerCase())).join(', ')})\n  AND event_date >= current_date() - INTERVAL 90 DAYS` }] : []
}

/** Junta ao mapa o que o Unity Catalog respondeu. O que não respondeu continua "não conferido". */
export function applyUnityCatalog(map: EntityMap, run: { engine: string; results: TableResult[] }): EntityMap {
  const warnings: string[] = []
  /** Linhas por nome de coluna; `null` quando a consulta falhou, veio cortada ou trouxe outras colunas. */
  const rowsOf = (id: string, needed: string[]) => {
    const query = unityQueries(map).find((item) => item.id === id), result = run.results.find((item) => item.id === id)
    if (!query) return null
    const names = Array.isArray(result?.columns) ? result.columns.map((name) => name.toLowerCase()) : []
    const reason = !result ? 'não foi executada' : result.error || (result.truncated ? 'o resultado veio cortado' : needed.every((name) => names.includes(name)) ? '' : 'a resposta tem colunas inesperadas')
    if (reason) { warnings.push(`${query.title}: ${reason}`); return null }
    return result!.rows.map((row) => Object.fromEntries(names.map((name, index) => [name, row[index] === null || row[index] === undefined ? '' : String(row[index])])) as Record<string, string>)
  }
  const place = ['table_catalog', 'table_schema', 'table_name'], full = (row: Record<string, string>, prefix = 'table') => [row[`${prefix}_catalog`], row[`${prefix}_schema`], row[prefix === 'table' ? 'table_name' : `${prefix}_table`]].join('.')
  const catalogOf = (name: string) => name.split('.')[0]!.toLowerCase()
  const catalogs = unique(map.objects.map(({ name }) => catalogOf(name)))
  const read = (kind: string, needed: string[]) => new Map(catalogs.map((catalog) => [catalog, rowsOf(`${kind}/${catalog}`, needed)]))
  const tables = read('tables', [...place, 'table_type']), columns = read('columns', [...place, 'column_name', 'full_data_type']), keys = read('keys', [...place, 'constraint_name', 'constraint_type', 'column_name', 'parent_catalog', 'parent_schema', 'parent_table', 'parent_column'])
  const upstream = map.objects.length ? rowsOf('upstream', ['source_table_full_name', 'target_table_full_name']) : null

  const objects = map.objects.map((object): MapObject => {
    const catalog = catalogOf(object.name), listed = tables.get(catalog), row = listed?.find((item) => same(full(item), object.name))
    if (!listed) return { ...object, status: 'not-checked', reason: 'a consulta a este catálogo não funcionou' }
    if (!row) return { ...object, status: 'missing', reason: 'não apareceu no catálogo: ou não existe com esse nome, ou esta conta não pode vê-la' }
    const own = keys.get(catalog)?.filter((item) => same(full(item), object.name) && item.constraint_type === 'PRIMARY KEY')
    return {
      ...object, status: 'found', type: row.table_type, columns: columns.get(catalog)?.filter((item) => same(full(item), object.name)).map((item) => ({ name: item.column_name!, type: item.full_data_type! })),
      ...(own ? { primaryKey: own.map((item) => item.column_name!) } : {}),
      ...(upstream ? { upstream: unique(upstream.filter((item) => same(item.target_table_full_name!, object.name) && !same(item.source_table_full_name!, object.name)).map((item) => item.source_table_full_name!)).sort() } : {}),
    }
  })
  const foreign = new Map<string, ForeignKey>()
  for (const rows of keys.values()) for (const row of rows ?? []) {
    if (row.constraint_type !== 'FOREIGN KEY' || !row.parent_table) continue
    const id = `${full(row)}/${row.constraint_name}`, key = foreign.get(id) ?? { from: full(row), to: full(row, 'parent'), columns: [] }
    key.columns.push([row.column_name!, row.parent_column!])
    foreign.set(id, key)
  }
  const matches = (key: ForeignKey, a: PhysicalColumn, b: PhysicalColumn) => same(key.from, a.object) && same(key.to, b.object) && key.columns.some(([from, to]) => same(from, a.column) && same(to, b.column))
  const links = (key: ForeignKey, { from, to }: MapRelationship) => Boolean(from.physical && to.physical && (matches(key, from.physical, to.physical) || matches(key, to.physical, from.physical)))
  const seen = (column: PhysicalColumn | null): PhysicalColumn | null => { const known = column && objects.find((item) => same(item.name, column.object))?.columns; return column && known?.length ? { ...column, found: known.some((item) => same(item.name, column.column)) } : column }
  const all = [...foreign.values()]
  const relationships = map.relationships.map((item): MapRelationship => {
    const from = { ...item.from, physical: seen(item.from.physical) }, to = { ...item.to, physical: seen(item.to.physical) }
    if (!from.physical || !to.physical) return { ...item, from, to }
    const listed = [from, to].every((side) => objects.find((object) => same(object.name, side.physical!.object))?.status === 'found')
    const checked = listed && keys.get(catalogOf(from.physical.object)) && keys.get(catalogOf(to.physical.object))
    return { ...item, from, to, declared: all.some((key) => links(key, item)) ? 'yes' : checked ? 'no' : 'not-checked' }
  })
  const used = (name: string) => objects.some((item) => same(item.name, name))
  return { ...map, objects, relationships, onlyInUnity: all.filter((key) => used(key.from) && used(key.to) && !map.relationships.some((item) => links(key, item))), unity: { engine: run.engine, warnings } }
}

export function summarizeEntityMap(map: EntityMap) {
  const visible = map.entities.filter((item) => !item.automatic), count = (link: EntityLink) => visible.filter((item) => item.link === link).length
  return { tables: visible.length, automatic: map.entities.length - visible.length, direct: count('direct'), partial: count('partial'), derived: count('derived'), none: count('none'), unknown: count('unknown'), relationships: map.relationships.length, objects: map.objects.length, found: map.objects.filter((item) => item.status === 'found').length, missing: map.objects.filter((item) => item.status === 'missing').length }
}
