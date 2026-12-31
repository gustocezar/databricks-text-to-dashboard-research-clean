import type { PowerBIReportSpec, PowerBITable } from '../shared/powerbi'
import { type DaxNode, DaxSyntaxError, parseDax, walkDax } from './dax-expression'
import { type DatabricksLineage, sqlName, sqlText, qualified, traceDatabricksLineage } from './databricks-lineage'

/** Fórmula que não tem tradução comprovadamente igual. O motivo aparece no relatório; nada é aproximado. */
export class NotConverted extends Error {}

export interface DatabricksTarget {
  catalog: string
  schema: string
  /** Papel do Power BI → grupo do Databricks. */
  groups?: Record<string, string>
  /** Grupo sem restrição de linhas, usado quando o modelo tem papéis. */
  fullAccessGroup?: string
}

type SqlType = 'number' | 'string' | 'date' | 'boolean' | 'blank'
/** Número inteiro, decimal fixo (moeda, quatro casas) ou aproximado. Decide o arredondamento que o Power BI faz. */
type Precision = 'int' | 'fixed' | 'real'
interface Value { sql: string; type: SqlType; precision?: Precision }
type ColumnRef = { table: string; column: string }
/** `table`: veio de FILTER(Tabela, condição). Vale para a linha inteira, e só na própria tabela tem tradução garantida. */
interface Filter { columns: ColumnRef[]; node: DaxNode; keep: boolean; table?: string; /** Só entram os itens de uma lista calculada antes (N maiores ou valor de medida). */ chosen?: boolean }
/** Conjunto de datas que substitui a seleção do calendário. */
interface Period { date: ColumnRef; kind: 'YEAR' | 'QUARTER' | 'MONTH' | 'previous-year' }
/** O que o CALCULATE já fez com o contexto. `removed` são colunas em que o filtro da tela deixa de valer. */
interface Context { filters: Filter[]; removed: ColumnRef[]; period?: Period; via?: Relationship; /** ALLSELECTED: o visual deixa de separar por estas colunas, mas os filtros da tela sobre elas continuam. */ unkeyed?: ColumnRef[] }
type Relationship = PowerBIReportSpec['model']['relationships'][number]
/** VAR que guarda uma tabela. Só pode ser trazida para o lugar em que é usada se os filtros ali forem os mesmos. */
interface TableVariable { kind: 'table-variable'; node: DaxNode; context: Context }
type Variables = Map<string, Scalar | TableVariable>
interface Rank { column: ColumnRef; /** Lista só o que os filtros da tela deixam (ALLSELECTED). */ selected: boolean; scalar: Scalar; leaves: Leaf[] }
interface Leaf extends Context { base: string; aggregate: (filter: string) => string; row: DaxNode[]; rank?: Rank }
interface Block { base: string; select: string[]; keys: ColumnRef[]; body: (select: string[]) => string }
/** Resultado de uma medida: agregações (folhas) combinadas por uma conta. */
type Scalar =
  | { kind: 'leaf'; leaf: number; type: SqlType; precision?: Precision }
  | { kind: 'literal'; sql: string; type: SqlType; precision?: Precision }
  | { kind: 'op'; type: SqlType; precision?: Precision; parts: Scalar[]; sql: (parts: string[]) => string; blank: (parts: boolean[]) => boolean }

export interface ConvertedMeasure {
  table: string
  name: string
  id: string
  expression: string
  formatString?: string
  status: 'converted' | 'sql-only' | 'not-converted'
  reason?: string
  base?: string
  /** Expressão sobre a visão base; é a mesma que entra na metric view. */
  sql?: string
  /** Muda os filtros da tela durante o cálculo; por isso é conferida em uma consulta só dela. */
  changesContext?: boolean
  /** Formas traduzidas pela documentação, ainda sem comparação com um Power BI de verdade: valem só onde a conferência der igual. */
  unproven?: string[]
}

export interface ConvertedQuery { sql: string; metricView?: string; metricViewReason?: string; columns: string[] }

const same = (left: string, right: string) => left.toLowerCase() === right.toLowerCase()
/** Um-para-um e muitos-para-muitos não viram uma junção simples com a tabela de cadastro. */
const special = (item: Relationship) => /one/i.test(item.fromCardinality || 'many') || /many/i.test(item.toCardinality || 'one')
/** Um-para-um sempre filtra nos dois sentidos; nos outros, só quando o modelo diz. */
const filtersBothWays = (item: Relationship) => /both|automatic/i.test(item.crossFilteringBehavior) || /one/i.test(item.fromCardinality || 'many')
const changed = (context: Context) => Boolean(context.filters.length || context.removed.length || context.period || context.via || context.unkeyed?.length)
const key = (ref: ColumnRef) => `${ref.table}[${ref.column}]`.toLowerCase()
export const slug = (value: string) => value.replaceAll('%', ' pct ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'campo'

function uniqueSlugs<T>(items: T[], name: (item: T) => string): Map<T, string> {
  const used = new Set<string>(), result = new Map<T, string>()
  for (const item of items) {
    const base = slug(name(item))
    let candidate = base
    for (let index = 2; used.has(candidate); index += 1) candidate = `${base}_${index}`
    used.add(candidate); result.set(item, candidate)
  }
  return result
}

const AGGREGATES: Record<string, string> = { SUM: 'SUM', AVERAGE: 'AVG', MIN: 'MIN', MAX: 'MAX' }
const TO_DATE: Record<string, Period['kind']> = { TOTALYTD: 'YEAR', TOTALQTD: 'QUARTER', TOTALMTD: 'MONTH', DATESYTD: 'YEAR', DATESQTD: 'QUARTER', DATESMTD: 'MONTH' }
const ITERATORS: Record<string, string> = { SUMX: 'SUM', AVERAGEX: 'AVG', MINX: 'MIN', MAXX: 'MAX' }
const REASONS: [RegExp, string][] = [
  [/^(TOTAL[YQM]TD|DATES[YQM]TD|SAMEPERIODLASTYEAR|DATEADD|PARALLELPERIOD|PREVIOUS\w+|NEXT\w+|DATESINPERIOD|DATESBETWEEN|OPENING\w+|CLOSING\w+|FIRSTDATE|LASTDATE|LASTNONBLANK\w*|FIRSTNONBLANK\w*)$/, 'usa inteligência de tempo, que depende do período escolhido na tela'],
  [/^(ALL|ALLEXCEPT|ALLSELECTED|REMOVEFILTERS|ALLNOBLANKROW|ALLCROSSFILTERED)$/, 'ignora filtros da tela de uma forma ainda sem tradução comprovada'],
  [/^(RANKX|TOPN|RANK|ROWNUMBER|WINDOW|OFFSET|INDEX)$/, 'depende da posição em uma lista (classificação ou N maiores)'],
  [/^(USERELATIONSHIP|CROSSFILTER|TREATAS)$/, 'muda os relacionamentos durante o cálculo'],
  [/^(SELECTEDVALUE|HASONEVALUE|ISFILTERED|ISCROSSFILTERED|ISINSCOPE|VALUES|DISTINCT)$/, 'depende do que está selecionado na tela'],
  [/^(USERPRINCIPALNAME|USERNAME|CUSTOMDATA|NOW|TODAY|UTCNOW|UTCTODAY)$/, 'depende de quem consulta ou do momento da consulta'],
]
const unsupported = (name: string) => new NotConverted(`${REASONS.find(([pattern]) => pattern.test(name))?.[1] || 'usa uma função ainda sem tradução comprovada'} (${name})`)

const precisionOf = (literal: string): Precision => /^\d+$/.test(literal) ? 'int' : 'real'
const BLANK: Record<SqlType, string> = { number: '0', string: "''", date: "DATE'1899-12-30'", boolean: 'FALSE', blank: 'NULL' }

/** Tipo de uma soma ou escolha entre valores. O Power BI converte aproximado em moeda no meio da conta; isso não foi comprovado. */
function blend(...items: Pick<Value, 'type' | 'precision'>[]): Precision | undefined {
  const found = new Set(items.filter((item) => item.type === 'number').map((item) => item.precision ?? 'real'))
  if (found.has('fixed') && found.has('real')) throw new NotConverted('mistura número decimal fixo com número aproximado na mesma conta')
  return found.has('fixed') ? 'fixed' : found.has('real') ? 'real' : found.has('int') ? 'int' : undefined
}
/** Decimal fixo dividido por inteiro ou aproximado continua fixo no Power BI: o resultado é arredondado em quatro casas. */
function divide(left: Value, right: Value, divisor: string): { sql: string; precision: Precision } {
  const fixed = left.precision === 'fixed' && right.precision !== 'fixed'
  const sql = `CAST(${left.sql} AS DOUBLE) / ${divisor}`
  return fixed ? { sql: `CAST(${sql} AS DECIMAL(19,4))`, precision: 'fixed' } : { sql, precision: 'real' }
}

/** Em relacionamento, comparação e contagem, o Power BI não diferencia maiúsculas nem espaços no fim do texto; o Databricks diferencia. */
const sameText = (sql: string) => `LOWER(RTRIM(${sql}))`

/** Regras de vazio do DAX: em soma e comparação, BLANK vale zero, texto vazio ou 30/12/1899. */
function binary(operator: string, left: Value, right: Value): Value {
  if (operator === '&&' || operator === '||') return { sql: `(COALESCE(${left.sql}, FALSE) ${operator === '&&' ? 'AND' : 'OR'} COALESCE(${right.sql}, FALSE))`, type: 'boolean' }
  const type = left.type === 'blank' ? right.type : left.type
  if (right.type !== 'blank' && right.type !== type) throw new NotConverted('compara ou combina tipos diferentes')
  if (['+', '-', '*', '/', '^'].includes(operator)) {
    if (type !== 'number') throw new NotConverted('faz conta com um campo que não é número')
    const precision = blend(left, right)
    if (operator === '*') return { sql: `(${left.sql} * ${right.sql})`, type, precision: left.precision === 'fixed' && right.precision === 'fixed' ? 'real' : precision }
    if (operator === '/' || operator === '^') throw new NotConverted(`usa o operador ${operator}, que no DAX pode devolver infinito; DIVIDE tem tradução`)
    return { sql: `CASE WHEN ${left.sql} IS NULL AND ${right.sql} IS NULL THEN NULL ELSE COALESCE(${left.sql}, 0) ${operator} COALESCE(${right.sql}, 0) END`, type, precision }
  }
  if (operator === '&') throw new NotConverted('junta textos')
  if (operator === '==') throw new NotConverted('usa comparação estrita (==)')
  // O Power BI ignora esses espaços no texto gravado; com a fórmula os trazendo, a comparação nunca bateria aqui e `<>` liberaria tudo.
  if (type === 'string' && [left, right].some((item) => /^'(?:[^'\\]|\\.)*\s'$/.test(item.sql))) throw new NotConverted('compara com um texto que termina em espaço; tire o espaço da fórmula')
  const literal = (sql: string) => /^(?:-?\d[\d.]*|'(?:[^'\\]|\\.)+'|DATE'[^']+')$/.test(sql)
  const side = (item: { sql: string }) => {
    const value = literal(item.sql) ? item.sql : `COALESCE(${item.sql}, ${BLANK[type]})`
    // Mesma regra dos relacionamentos: sem isso, uma regra como [Região] <> "Sul" liberaria o texto gravado com espaço no fim.
    return type === 'string' ? literal(item.sql) ? item.sql.toLocaleLowerCase('pt-BR') : sameText(value) : value
  }
  return { sql: `${side(left)} ${operator} ${side(right)}`, type: 'boolean' }
}

/** IN não trata vazio como zero, texto vazio ou falso, ao contrário do sinal de igual. */
function inList(left: Value, right: Value): string {
  if (right.type === 'blank') return `(${left.sql} IS NULL)`
  const { sql } = binary('=', left, right)
  return right.sql === BLANK[right.type] || (right.type === 'number' && Number(right.sql) === 0) ? `(${left.sql} IS NOT NULL AND ${sql})` : sql
}

const constant = (node: DaxNode): boolean => node.kind === 'number' || node.kind === 'string' || (node.kind === 'unary' && node.operator === '-' && node.value.kind === 'number')
  || (node.kind === 'call' && ['TRUE', 'FALSE', 'BLANK', 'DATE'].includes(node.name) && node.args.every(constant))
const TABLE_FUNCTIONS = new Set(['FILTER', 'ALL', 'ALLNOBLANKROW', 'ALLSELECTED', 'ALLEXCEPT', 'VALUES', 'DISTINCT', 'CALCULATETABLE', 'SUMMARIZE', 'SUMMARIZECOLUMNS', 'ADDCOLUMNS', 'SELECTCOLUMNS', 'TOPN', 'TREATAS', 'UNION', 'INTERSECT', 'EXCEPT', 'CROSSJOIN', 'GENERATE', 'NATURALINNERJOIN', 'NATURALLEFTOUTERJOIN', 'DATATABLE', 'ROW', 'GROUPBY', 'WINDOW', 'OFFSET', 'INDEX', 'KEEPFILTERS', 'DATESYTD', 'DATESQTD', 'DATESMTD', 'DATESINPERIOD', 'DATESBETWEEN', 'SAMEPERIODLASTYEAR', 'DATEADD', 'PARALLELPERIOD'])

/** SWITCH é uma sequência de IF. Com valor vazio, zero ou falso, a comparação do SWITCH não foi comprovada. */
function switchToIf(args: DaxNode[]): DaxNode {
  const [subject, ...rest] = args
  if (!subject || rest.length < 2) throw new NotConverted('usa SWITCH com opções não traduzidas')
  const always = subject.kind === 'call' && subject.name === 'TRUE'
  let result: DaxNode | undefined = rest.length % 2 ? rest.at(-1) : undefined
  for (let index = Math.floor(rest.length / 2) * 2 - 2; index >= 0; index -= 2) {
    const option = rest[index]!
    if (!always && !((option.kind === 'number' && Number(option.value) !== 0) || (option.kind === 'string' && option.value !== ''))) throw new NotConverted('usa SWITCH comparando com vazio, zero ou outro cálculo')
    result = { kind: 'call', name: 'IF', args: [always ? option : { kind: 'binary', operator: '=', left: subject, right: option }, rest[index + 1]!, ...(result ? [result] : [])] }
  }
  return result!
}

/** A condição deixa de fora a linha vazia que o Power BI acrescenta ao cadastro quando o fato tem código sem par? Na dúvida, não. */
function excludesBlank(node: DaxNode): boolean {
  const filled = (item: DaxNode) => (item.kind === 'number' && Number(item.value) !== 0) || (item.kind === 'string' && item.value !== '') || (item.kind === 'call' && item.name === 'DATE')
  if (node.kind !== 'binary') return false
  if (node.operator === '&&') return excludesBlank(node.left) || excludesBlank(node.right)
  if (node.operator === '||') return excludesBlank(node.left) && excludesBlank(node.right)
  if (node.operator === 'IN') return node.left.kind === 'column' && node.right.kind === 'list' && node.right.rows.every((row) => row.every(filled))
  return node.operator === '=' && node.left.kind === 'column' && filled(node.right)
}

/** Duas contas aproximadas podem diferir na última casa. Perto demais do limite, a escolha não é confiável, e a consulta para. */
const nearly = (limit: string) => `1e-9 * GREATEST(1, ABS(${limit}))`

export class DatabricksConverter {
  readonly lineage: DatabricksLineage
  readonly measures: ConvertedMeasure[]
  private readonly tables: Map<string, PowerBITable>
  private readonly tableIds: Map<PowerBITable, string>
  private readonly columnIds = new Map<string, string>()
  private readonly measureHome = new Map<string, PowerBITable>()
  private readonly model: PowerBIReportSpec['model']
  private readonly target: DatabricksTarget
  /** Colunas que o visual mostra, durante a tradução de uma consulta. Fora dela, ISINSCOPE ainda não tem resposta. */
  private scope?: Set<string>
  /** Filtros da tela, durante a tradução de uma consulta. */
  private screen: Filter[] = []
  /** O que a última medida lida usou: motivos para não entrar na metric view e formas ainda não comparadas. */
  private sqlOnly = new Set<string>()
  private unproven = new Set<string>()

  constructor(model: PowerBIReportSpec['model'], target: DatabricksTarget) {
    this.model = model
    this.target = target
    this.lineage = traceDatabricksLineage(model)
    this.tables = new Map(model.tables.map((table) => [table.name.toLowerCase(), table]))
    this.tableIds = uniqueSlugs(model.tables, (table) => table.name)
    const columns = model.tables.flatMap((table) => table.columns.map((column) => ({ table, column })))
    for (const [item, id] of uniqueSlugs(columns, ({ table, column }) => `${this.tableIds.get(table)} ${column.name}`)) this.columnIds.set(key({ table: item.table.name, column: item.column.name }), id)
    for (const table of model.tables) for (const measure of table.measures) this.measureHome.set(measure.name.toLowerCase(), table)
    const all = model.tables.flatMap((table) => table.measures.map((measure) => ({ table, measure })))
    const ids = uniqueSlugs(all, ({ measure }) => measure.name)
    this.measures = all.map((item) => {
      const { table, measure } = item
      const base: Omit<ConvertedMeasure, 'status'> = { table: table.name, name: measure.name, id: ids.get(item)!, expression: measure.expression, formatString: measure.formatString }
      try {
        this.sqlOnly.clear(); this.unproven.clear()
        const { scalar, leaves } = this.scalar({ kind: 'reference', name: measure.name })
        for (const leaf of leaves) for (const table of this.tablesOf(leaf)) this.checkBase(table)
        if (this.sqlOnly.size || leaves.some((leaf) => leaf.removed.length || leaf.period || leaf.rank || leaf.via)) base.changesContext = true
        if (this.unproven.size) base.unproven = [...this.unproven]
        try {
          if (this.sqlOnly.size) throw new NotConverted([...this.sqlOnly].join('; '))
          const { base: home, sql } = this.metric(scalar, leaves)
          return { ...base, status: 'converted' as const, base: home, sql }
        } catch (error) {
          if (!(error instanceof NotConverted)) throw error
          return { ...base, status: 'sql-only' as const, reason: error.message }
        }
      } catch (error) {
        if (!(error instanceof NotConverted) && !(error instanceof DaxSyntaxError)) throw error
        return { ...base, status: 'not-converted' as const, reason: error.message }
      }
    })
  }

  private table(name: string): PowerBITable {
    const table = this.tables.get(name.toLowerCase())
    if (!table) throw new NotConverted(`tabela não encontrada: ${name}`)
    return table
  }

  private column(ref: ColumnRef) {
    const table = this.table(ref.table)
    const column = table.columns.find((item) => same(item.name, ref.column))
    if (!column) throw new NotConverted(`coluna não encontrada: ${ref.table}[${ref.column}]`)
    return { table, column }
  }

  columnId(ref: ColumnRef) { this.column(ref); return this.columnIds.get(key(ref))! }

  private type(ref: ColumnRef): SqlType {
    const type = this.column(ref).column.dataType.toLowerCase()
    if (['int64', 'double', 'decimal'].includes(type)) return 'number'
    if (type === 'string') return 'string'
    if (type === 'datetime') return 'date'
    if (type === 'boolean') return 'boolean'
    throw new NotConverted(`tipo de coluna sem tradução: ${ref.table}[${ref.column}]`)
  }

  private precision(ref: ColumnRef): Precision | undefined {
    return ({ int64: 'int', decimal: 'fixed', double: 'real' } as const)[this.column(ref).column.dataType.toLowerCase() as 'int64']
  }

  /** Tabelas alcançadas a partir da base por relacionamentos ativos muitos-para-um: são as que filtram a base. */
  private reach(base: string): Map<string, { from: string; fromColumn: string; toColumn: string } | null> {
    const reached = new Map<string, { from: string; fromColumn: string; toColumn: string } | null>([[this.table(base).name, null]])
    const queue = [this.table(base).name]
    while (queue.length) {
      const current = queue.shift()!
      for (const item of this.model.relationships.filter((relationship) => relationship.isActive && !special(relationship) && same(relationship.fromTable, current))) {
        const to = this.table(item.toTable).name
        if (reached.has(to)) throw new NotConverted(`há mais de um caminho de relacionamento até ${to}`)
        reached.set(to, { from: current, fromColumn: item.fromColumn, toColumn: item.toColumn })
        queue.push(to)
      }
    }
    return reached
  }

  /**
   * Tabelas que também filtram a base, mas por um caminho sem tradução: relacionamento que não é muitos-para-um, ou o sentido
   * contrário de um que filtra nos dois. Enquanto a consulta não usa nenhuma delas, esse caminho não muda o número.
   */
  private beyond(base: string): Map<string, string> {
    const reached = this.reach(base), found = new Map<string, string>()
    // A volta pelo mesmo relacionamento que levou até a tabela não é outro caminho: filtrar a base por ela mesma não muda nada.
    const queue = [...reached].map(([name, path]) => ({ name, by: path ? this.linkOf(name, path) : undefined }))
    const seen = new Set<Relationship>()
    while (queue.length) {
      const { name, by } = queue.shift()!
      for (const item of this.model.relationships) {
        if (!item.isActive || item === by || seen.has(item)) continue
        const other = same(item.fromTable, name) ? item.toTable : same(item.toTable, name) && filtersBothWays(item) ? item.fromTable : undefined
        if (!other) continue
        // O caminho comum, muitos-para-um a partir da base, já está em `reached`.
        if (!found.has(name) && same(item.fromTable, name) && !special(item)) continue
        seen.add(item)
        const table = this.table(other).name
        const reason = found.get(name) ?? (special(item) ? `o relacionamento ${item.fromTable}–${item.toTable} não é muitos-para-um` : `o relacionamento ${item.fromTable}–${item.toTable} filtra nos dois sentidos`)
        if (reached.has(table)) throw new NotConverted(`${reason}, e há outro caminho até ${table}`)
        if (!found.has(table)) { found.set(table, reason); queue.push({ name: table, by: item }) }
      }
    }
    return found
  }

  /** O relacionamento comum que levou de `path.from` até a tabela. */
  private linkOf(name: string, path: { from: string; fromColumn: string; toColumn: string }) {
    return this.model.relationships.find((item) => item.isActive && !special(item) && same(item.fromTable, path.from) && same(item.toTable, name) && same(item.fromColumn, path.fromColumn) && same(item.toColumn, path.toColumn))
  }

  /** Recusa a consulta que usa uma tabela ligada à base por um caminho sem tradução. */
  private avoid(base: string, columns: ColumnRef[]) {
    const beyond = this.beyond(base)
    for (const column of columns) { const reason = beyond.get(column.table); if (reason) throw new NotConverted(`${reason}, e a consulta usa ${column.table}[${column.column}]`) }
  }

  /** Todas as visões que a folha lê: a base, o calendário e a lista da classificação. */
  private tablesOf(leaf: Leaf): string[] {
    return [leaf.base, ...(leaf.period ? [leaf.period.date.table] : []), ...(leaf.rank ? [leaf.rank.column.table] : [])]
  }

  private checkBase(base: string) {
    if (this.beyond(base).size || [...this.reach(base)].some(([name, path]) => path && filtersBothWays(this.linkOf(name, path)!))) this.unproven.add('relacionamento muitos-para-muitos ou nos dois sentidos perto da medida')
    for (const name of this.reach(base).keys()) {
      const source = this.lineage.tables.find((table) => table.table === name)!
      if (source.status === 'unresolved') throw new NotConverted(`a origem da tabela ${name} não foi mapeada: ${source.reason}`)
    }
  }

  /** Expressão calculada linha a linha. `column` decide como cada coluna aparece no SQL. */
  private row(node: DaxNode, home: string, column: (ref: ColumnRef) => string, depth = 0): Value {
    if (depth > 60) throw new NotConverted('fórmula com colunas calculadas em círculo')
    const run = (item: DaxNode) => this.row(item, home, column, depth + 1)
    const typed = (item: DaxNode, type: SqlType) => { const value = run(item); if (value.type !== type && value.type !== 'blank') throw new NotConverted('usa um tipo de dado inesperado'); return value.sql }
    const number = (item: DaxNode) => { typed(item, 'number'); return run(item) }
    if (node.kind === 'number') return { sql: node.value, type: 'number', precision: precisionOf(node.value) }
    if (node.kind === 'string') return { sql: sqlText(node.value), type: 'string' }
    if (node.kind === 'column' || node.kind === 'reference') {
      const ref = node.kind === 'column' ? { table: node.table, column: node.name } : { table: home, column: node.name }
      if (node.kind === 'reference' && this.measureHome.has(node.name.toLowerCase())) throw new NotConverted(`calcula a medida [${node.name}] para cada linha`)
      return { sql: column(ref), type: this.type(ref), precision: this.precision(ref) }
    }
    if (node.kind === 'unary') return node.operator === 'NOT' ? { sql: `NOT COALESCE(${typed(node.value, 'boolean')}, FALSE)`, type: 'boolean' } : { ...number(node.value), sql: `(-${typed(node.value, 'number')})`, type: 'number' }
    if (node.kind === 'binary' && node.operator === 'IN') {
      if (node.right.kind !== 'list' || !node.right.rows.length) throw new NotConverted('usa uma lista calculada')
      const lefts = node.left.kind === 'list' ? node.left.rows[0]! : [node.left]
      const options = node.right.rows.map((values) => {
        if (values.length !== lefts.length) throw new NotConverted('usa uma lista com quantidade de colunas diferente')
        return values.map((value, index) => inList(run(lefts[index]!), run(value))).join(' AND ')
      })
      return { sql: options.length > 1 ? `(${options.map((item) => lefts.length > 1 ? `(${item})` : item).join(' OR ')})` : lefts.length > 1 ? `(${options[0]})` : options[0]!, type: 'boolean' }
    }
    if (node.kind === 'binary') return binary(node.operator, run(node.left), run(node.right))
    if (node.kind !== 'call') throw new NotConverted('usa uma construção sem tradução em cálculo por linha')
    const [first, second, third] = node.args
    const count = (...sizes: number[]) => { if (!sizes.includes(node.args.length)) throw new NotConverted(`usa ${node.name} com opções não traduzidas`) }
    switch (node.name) {
      case 'RELATED': count(1); if (first!.kind !== 'column') throw new NotConverted('usa RELATED sem coluna'); return run(first!)
      case 'BLANK': count(0); return { sql: 'NULL', type: 'blank' }
      case 'TRUE': case 'FALSE': count(0); return { sql: node.name, type: 'boolean' }
      case 'NOT': count(1); return run({ kind: 'unary', operator: 'NOT', value: first! })
      case 'ISBLANK': count(1); return { sql: `(${run(first!).sql} IS NULL)`, type: 'boolean' }
      case 'DIVIDE': { count(2); const right = number(second!); const { sql, precision } = divide(number(first!), right, `NULLIF(${right.sql}, 0)`); return { sql: `(${sql})`, type: 'number', precision } }
      case 'ABS': count(1); return { ...number(first!), sql: `ABS(${typed(first!, 'number')})`, type: 'number' }
      case 'YEAR': case 'MONTH': case 'DAY': count(1); return { sql: `${node.name}(${typed(first!, 'date')})`, type: 'number', precision: 'int' }
      case 'DATE': {
        count(3)
        const parts = node.args.map((item) => { if (item.kind !== 'number' || !/^\d+$/.test(item.value)) throw new NotConverted('monta uma data por cálculo'); return Number(item.value) })
        const date = new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!))
        if (parts[0]! < 1900 || date.getUTCMonth() !== parts[1]! - 1 || date.getUTCDate() !== parts[2]) throw new NotConverted('usa uma data fora do calendário comum')
        return { sql: `DATE'${date.toISOString().slice(0, 10)}'`, type: 'date' }
      }
      case 'IF': {
        count(2, 3)
        const yes = run(second!), no = third ? run(third) : { sql: 'NULL', type: 'blank' as const }
        if (yes.type !== no.type && yes.type !== 'blank' && no.type !== 'blank') throw new NotConverted('devolve tipos diferentes conforme a condição')
        return { sql: `CASE WHEN ${typed(first!, 'boolean')} THEN ${yes.sql} ELSE ${no.sql} END`, type: yes.type === 'blank' ? no.type : yes.type, precision: blend(yes, no) }
      }
      case 'SWITCH': this.unproven.add('SWITCH'); return run(switchToIf(node.args))
      case 'CONTAINSSTRING': case 'LEFT': case 'RIGHT': case 'LEN': return this.textCall(node.name, node.args, typed)
      default: throw unsupported(node.name)
    }
  }

  private textCall(name: string, args: DaxNode[], typed: (node: DaxNode, type: SqlType) => string): Value {
    if (name === 'LEN' && args.length === 1) return { sql: `LENGTH(${typed(args[0]!, 'string')})`, type: 'number', precision: 'int' }
    if ((name === 'LEFT' || name === 'RIGHT') && args.length === 2) return { sql: `${name}(${typed(args[0]!, 'string')}, ${typed(args[1]!, 'number')})`, type: 'string' }
    const search = args[1]
    if (name === 'CONTAINSSTRING' && search?.kind === 'string' && !/[?*~]/.test(search.value)) return { sql: `CONTAINS(LOWER(${typed(args[0]!, 'string')}), ${sqlText(search.value.toLocaleLowerCase('pt-BR'))})`, type: 'boolean' }
    throw new NotConverted(`usa ${name} com opções não traduzidas`)
  }

  private predicateColumns(node: DaxNode): ColumnRef[] {
    const columns = new Map<string, ColumnRef>()
    walkDax(node, (item) => {
      if (item.kind === 'reference') throw new NotConverted('filtra pelo resultado de uma medida')
      if (item.kind === 'column') { const { table, column } = this.column({ table: item.table, column: item.name }); const ref = { table: table.name, column: column.name }; columns.set(key(ref), ref) }
    })
    const result = [...columns.values()]
    if (!result.length || new Set(result.map((item) => item.table)).size !== 1) throw new NotConverted('usa um filtro que combina tabelas ou não tem coluna')
    return result
  }

  /** Argumento de filtro do CALCULATE: condição direta, KEEPFILTERS ou FILTER sobre ALL/VALUES das mesmas colunas. */
  private filterArgument(node: DaxNode, keep = false): Filter {
    // TREATAS com valores escritos na fórmula é o mesmo que escolher esses valores na coluna.
    if (node.kind === 'call' && node.name === 'TREATAS' && node.args[0]?.kind === 'list' && node.args[0].rows.every((row) => row.length === node.args.length - 1 && row.every(constant)) && node.args.slice(1).every((item) => item.kind === 'column')) {
      this.unproven.add('TREATAS')
      const columns = node.args.slice(1)
      return this.filterArgument({ kind: 'binary', operator: 'IN', left: columns.length > 1 ? { kind: 'list', rows: [columns] } : columns[0]!, right: node.args[0] }, keep)
    }
    if (node.kind === 'call' && node.name === 'KEEPFILTERS' && node.args.length === 1) return this.filterArgument(node.args[0]!, true)
    if (node.kind === 'call' && node.name === 'FILTER' && node.args.length === 2) {
      let source = node.args[0]!
      if (source.kind === 'call' && source.name === 'KEEPFILTERS' && source.args.length === 1) { source = source.args[0]!; keep = true }
      const columns = this.predicateColumns(node.args[1]!)
      if (source.kind === 'table' && columns.every((item) => same(item.table, source.kind === 'table' ? source.name : ''))) {
        this.unproven.add('FILTER sobre a tabela inteira')
        return { columns, node: node.args[1]!, keep: true, table: this.table(source.name).name }
      }
      if (source.kind !== 'call' || !['ALL', 'VALUES', 'SUMMARIZE'].includes(source.name)) throw new NotConverted('filtra uma tabela inteira dentro do CALCULATE')
      const listed = source.args.filter((_item, index) => !(source.kind === 'call' && source.name === 'SUMMARIZE' && index === 0)).map((item) => { if (item.kind !== 'column') throw new NotConverted('filtra uma tabela inteira dentro do CALCULATE'); return key({ table: item.table, column: item.name }) })
      if (listed.length !== columns.length || columns.some((item) => !listed.includes(key(item)))) throw new NotConverted('filtra colunas diferentes das que lista')
      return { columns, node: node.args[1]!, keep: keep || source.name !== 'ALL' }
    }
    if (node.kind === 'call' && REASONS.some(([pattern]) => pattern.test(node.name))) throw unsupported(node.name)
    if (node.kind === 'table') throw new NotConverted('usa uma tabela como filtro dentro do CALCULATE')
    return { columns: this.predicateColumns(node), node, keep }
  }

  private usesDouble(node: DaxNode): boolean {
    let found = false
    walkDax(node, (item) => {
      if (item.kind !== 'column') return
      const { column } = this.column({ table: item.table, column: item.name })
      if (same(column.dataType, 'double') || column.expression) found = true
    })
    return found
  }

  /** Coluna de data que liga o fato ao calendário. Só nesse caso o Power BI limpa sozinho os outros filtros do calendário. */
  private calendar(node: DaxNode | undefined): ColumnRef {
    if (node?.kind !== 'column') throw new NotConverted('usa inteligência de tempo sem indicar a coluna de data')
    const { table, column } = this.column({ table: node.table, column: node.name })
    const ref = { table: table.name, column: column.name }
    const incoming = this.model.relationships.filter((item) => item.isActive && same(item.toTable, table.name))
    if (this.type(ref) !== 'date' || !incoming.length || incoming.some((item) => !same(item.toColumn, column.name))) throw new NotConverted(`usa inteligência de tempo em ${table.name}[${column.name}], que não é a data do relacionamento com o calendário`)
    if (this.model.relationships.some((item) => item.isActive && same(item.fromTable, table.name))) throw new NotConverted(`usa inteligência de tempo com ${table.name}, que depende de outra tabela`)
    return ref
  }

  /** Aplica os argumentos do CALCULATE na ordem do DAX: primeiro o que remove filtros, depois o que filtra. */
  private changeContext(context: Context, args: DaxNode[]): Context {
    let { filters, period, via, unkeyed } = context
    const removed = new Map(context.removed.map((column) => [key(column), column]))
    const drop = (names: string[]) => {
      filters = filters.filter((filter) => {
        // O filtro da tabela inteira leva junto as colunas dela e das que a filtram; tirar uma parte não tem tradução garantida.
        if (filter.table && names.some((name) => [...this.reach(filter.table!).keys()].some((table) => name.startsWith(`${table.toLowerCase()}[`)))) throw new NotConverted('troca só uma parte de um filtro da tabela inteira')
        const shared = filter.columns.filter((column) => names.includes(key(column))).length
        if (shared && shared < filter.columns.length) throw new NotConverted('troca só uma parte de um filtro combinado')
        return !shared
      })
    }
    const isCall = (node: DaxNode, names: string[]) => node.kind === 'call' && names.includes(node.name)
    const removes = (node: DaxNode) => isCall(node, ['ALL', 'REMOVEFILTERS'])
    const times = (node: DaxNode) => isCall(node, ['DATESYTD', 'DATESQTD', 'DATESMTD', 'SAMEPERIODLASTYEAR'])
    // A documentação define SAMEPERIODLASTYEAR como DATEADD de menos um ano.
    args = args.map((node): DaxNode => {
      const [dates, amount, unit] = node.kind === 'call' && node.name === 'DATEADD' && node.args.length === 3 ? node.args : []
      if (!dates || amount?.kind !== 'unary' || amount.value.kind !== 'number' || amount.value.value !== '1' || unit?.kind !== 'table' || !same(unit.name, 'YEAR')) return node
      this.unproven.add('DATEADD')
      return { kind: 'call', name: 'SAMEPERIODLASTYEAR', args: [dates] }
    })
    const selected = args.filter((node) => isCall(node, ['ALLSELECTED']))
    if (selected.length) {
      if (filters.length || context.removed.length || period || via) throw new NotConverted('usa ALLSELECTED depois de trocar os filtros da tela')
      args = args.filter((node) => !selected.includes(node))
      if (args.some((node) => removes(node) || times(node) || isCall(node, ['USERELATIONSHIP']))) throw new NotConverted('usa ALLSELECTED junto com outra função que troca os filtros da tela')
      const every = (name: string) => this.table(name).columns.map((column) => ({ table: this.table(name).name, column: column.name }))
      unkeyed = [...unkeyed ?? [], ...selected.flatMap((node): ColumnRef[] => {
        if (node.kind !== 'call' || !node.args.length) return this.model.tables.flatMap((table) => every(table.name))
        return node.args.flatMap((item) => {
          if (item.kind === 'table') return [...this.reach(item.name).keys()].flatMap(every)
          if (item.kind !== 'column') throw new NotConverted('usa ALLSELECTED com opções não traduzidas')
          return [this.unsorted(item.table, item.name)]
        })
      })]
      this.unproven.add('ALLSELECTED')
      this.sqlOnly.add('compara com o total do que está na tela (ALLSELECTED)')
    }
    const links = args.filter((node) => isCall(node, ['USERELATIONSHIP']))
    if (links.length > 1 || (links.length && via)) throw new NotConverted('ativa mais de um relacionamento no mesmo cálculo')
    if (links[0]) via = this.alternative(links[0])
    if (filters.some((filter) => filter.table) && (links.length || args.some(times))) throw new NotConverted('troca só uma parte de um filtro da tabela inteira')
    args = args.filter((node) => !links.includes(node))
    for (const node of args) {
      if (node.kind !== 'call' || !removes(node)) continue
      if (!node.args.length) throw new NotConverted(`ignora todos os filtros da tela (${node.name} sem coluna)`)
      const columns = node.args.flatMap((item): ColumnRef[] => {
        // ALL de uma tabela também limpa as tabelas que a filtram.
        if (item.kind === 'table') return [...this.reach(item.name).keys()].flatMap((name) => this.table(name).columns.map((column) => ({ table: name, column: column.name })))
        if (item.kind !== 'column') throw new NotConverted(`usa ${node.name} com opções não traduzidas`)
        const { table, column } = this.column({ table: item.table, column: item.name })
        if (column.sortByColumn) throw new NotConverted(`ignora o filtro de ${table.name}[${column.name}], que é ordenada por outra coluna; o Power BI pode manter o filtro dela`)
        return [{ table: table.name, column: column.name }]
      })
      drop(columns.map(key))
      for (const column of columns) removed.set(key(column), column)
    }
    const periods = args.filter(times)
    if (periods.length > 1 || (periods.length && period)) throw new NotConverted('aplica uma inteligência de tempo dentro de outra')
    for (const node of periods) {
      if (node.kind !== 'call' || node.args.length !== 1) throw new NotConverted('usa inteligência de tempo com opções não traduzidas')
      period = { date: this.calendar(node.args[0]), kind: TO_DATE[node.name] ?? 'previous-year' }
    }
    const added = args.filter((node) => !removes(node) && !times(node)).map((node) => this.filterArgument(node))
    // FILTER(Tabela, …) é calculado com os filtros de antes; junto com algo que os troca, o resultado seria outro.
    if (added.some((filter) => filter.table) && (via !== context.via || args.some((node) => removes(node) || times(node)) || added.some((filter) => !filter.keep))) throw new NotConverted('filtra uma tabela inteira e troca outros filtros no mesmo CALCULATE')
    for (const filter of added) if (!filter.keep) drop(filter.columns.map(key))
    if (selected.length && added.some((filter) => filter.keep)) throw new NotConverted('usa ALLSELECTED junto com um filtro que mantém os da tela')
    // Uma troca feita por fora continua valendo sobre a tela, mesmo que a de dentro use KEEPFILTERS.
    return { filters: [...filters, ...added], removed: [...removed.values()], period, via, unkeyed }
  }

  /** Coluna que pode ser liberada sozinha: ordenada por outra, o Power BI pode manter o filtro da que a ordena. */
  private unsorted(name: string, columnName: string): ColumnRef {
    const { table, column } = this.column({ table: name, column: columnName })
    if (column.sortByColumn) throw new NotConverted(`ignora a separação por ${table.name}[${column.name}], que é ordenada por outra coluna; o Power BI pode manter o filtro dela`)
    return { table: table.name, column: column.name }
  }

  /** USERELATIONSHIP: só quando o relacionamento inativo troca um ativo entre as mesmas tabelas e a mesma coluna de cadastro. */
  private alternative(node: DaxNode): Relationship {
    const columns = node.kind === 'call' ? node.args.map((item) => { if (item.kind !== 'column') throw new NotConverted('usa USERELATIONSHIP sem indicar duas colunas'); return key({ table: item.table, column: item.name }) }) : []
    const link = columns.length === 2 && this.model.relationships.find((item) => columns.includes(key({ table: item.fromTable, column: item.fromColumn })) && columns.includes(key({ table: item.toTable, column: item.toColumn })))
    if (!link) throw new NotConverted('usa USERELATIONSHIP com um relacionamento que não está no modelo')
    if (link.isActive) throw new NotConverted('usa USERELATIONSHIP com um relacionamento que já é o ativo')
    const current = this.model.relationships.filter((item) => item.isActive && same(item.fromTable, link.fromTable) && same(item.toTable, link.toTable))
    if (current.length !== 1 || !same(current[0]!.toColumn, link.toColumn) || [link, current[0]!].some((item) => special(item) || filtersBothWays(item))) throw new NotConverted(`usa USERELATIONSHIP entre ${link.fromTable} e ${link.toTable} de uma forma ainda sem tradução`)
    this.unproven.add('USERELATIONSHIP')
    return link
  }

  /** Traduz uma medida para folhas de agregação e a conta que as combina. */
  private scalar(root: DaxNode): { scalar: Scalar; leaves: Leaf[] } {
    const leaves: Leaf[] = []
    const add = (base: string, aggregate: Leaf['aggregate'], context: Context, row: DaxNode[], type: SqlType = 'number', precision?: Precision): Scalar => {
      const name = this.table(base).name
      const reached = this.reach(name)
      this.avoid(name, [...context.filters.flatMap((filter) => filter.columns), ...(context.period ? [context.period.date] : [])])
      const whole = context.filters.find((filter) => filter.table && !same(filter.table, name))
      if (whole) throw new NotConverted(`filtra a tabela ${whole.table} inteira para calcular sobre ${name}`)
      const { via } = context
      if (via) {
        if (!same(via.fromTable, name)) throw new NotConverted(`ativa um relacionamento de ${via.fromTable} para calcular sobre ${name}`)
        const swapped = this.reach(via.toTable)
        for (const item of row) walkDax(item, (part) => { if (part.kind === 'column' && swapped.has(this.column({ table: part.table, column: part.name }).table.name)) throw new NotConverted(`lê ${part.table}[${part.name}] linha a linha com outro relacionamento ativo`) })
      }
      const filters = context.filters.filter((filter) => reached.has(filter.columns[0]!.table))
      const removed = context.removed.filter((column) => reached.has(column.table))
      const period = context.period && reached.has(context.period.date.table) ? context.period : undefined
      if (period) {
        if (same(period.date.table, name)) throw new NotConverted('aplica inteligência de tempo sobre o próprio calendário')
        if ([...removed, ...filters.flatMap((filter) => filter.columns)].some((column) => same(column.table, period.date.table))) throw new NotConverted('combina inteligência de tempo com outro filtro do calendário')
      }
      return { kind: 'leaf', type, precision, leaf: leaves.push({ base: name, aggregate, filters, removed, period, via, row, unkeyed: context.unkeyed }) - 1 }
    }
    const iterated = (node: DaxNode): { base: string; conditions: DaxNode[] } => {
      if (node.kind === 'table') return { base: this.table(node.name).name, conditions: [] }
      if (node.kind === 'call' && node.name === 'FILTER' && node.args.length === 2) { const inner = iterated(node.args[0]!); return { base: inner.base, conditions: [...inner.conditions, node.args[1]!] } }
      if (node.kind === 'call') throw unsupported(node.name)
      throw new NotConverted('percorre uma tabela calculada')
    }
    const rowSql = (base: string, node: DaxNode) => {
      const reached = this.reach(base)
      return this.row(node, base, (ref) => {
        const { table } = this.column(ref)
        if (!reached.has(table.name)) throw new NotConverted(`usa ${table.name}[${ref.column}] sem relacionamento com ${base}`)
        return sqlName(this.columnId(ref))
      })
    }
    const conditional = (base: string, conditions: DaxNode[]) => conditions.map((item) => { const value = rowSql(base, item); if (value.type !== 'boolean') throw new NotConverted('usa um filtro que não é verdadeiro ou falso'); return value.sql })
    const op = (type: SqlType, parts: Scalar[], sql: (parts: string[]) => string, blank: (parts: boolean[]) => boolean, precision?: Precision): Scalar => ({ kind: 'op', type, precision, parts, sql, blank })
    const combine = (operator: string, left: Scalar, right: Scalar): Scalar => {
      const as = (sql: string, { type, precision }: Scalar): Value => ({ sql, type, precision })
      const { type, precision } = binary(operator, as('a', left), as('b', right))
      return op(type, [left, right], ([a, b]) => binary(operator, as(a!, left), as(b!, right)).sql, ([a, b]) => operator === '*' ? a! || b! : ['+', '-'].includes(operator) ? a! && b! : false, precision)
    }
    const truth = (item: Scalar): boolean | undefined => item.kind === 'literal' && item.type === 'boolean' ? item.sql === 'TRUE' : undefined
    const fixed = (value: boolean): Scalar => ({ kind: 'literal', sql: value ? 'TRUE' : 'FALSE', type: 'boolean' })
    /** Troca as variáveis pelo que elas guardam, nos lugares em que a fórmula espera uma tabela ou um cálculo por linha. */
    const inline = (node: DaxNode, context: Context, variables: Variables, constants: Map<string, DaxNode>): DaxNode => {
      const run = (item: DaxNode) => inline(item, context, variables, constants)
      if (node.kind === 'table') {
        const name = node.name.toLowerCase(), variable = variables.get(name)
        if (constants.has(name)) return constants.get(name)!
        if (!variable) return node
        if (variable.kind !== 'table-variable') throw new NotConverted(`usa a variável ${node.name}, que guarda o resultado de um cálculo, para filtrar ou calcular linha a linha`)
        if (variable.context !== context) throw new NotConverted(`usa a tabela da variável ${node.name} depois de trocar os filtros em que ela foi calculada`)
        return variable.node
      }
      if (node.kind === 'call') return { ...node, args: node.args.map(run) }
      if (node.kind === 'binary') return { ...node, left: run(node.left), right: run(node.right) }
      if (node.kind === 'unary') return { ...node, value: run(node.value) }
      if (node.kind === 'list') return { ...node, rows: node.rows.map((row) => row.map(run)) }
      return node
    }
    const literals = new WeakMap<Variables, Map<string, DaxNode>>()
    const visit = (node: DaxNode, context: Context, variables: Variables, stack: string[]): Scalar => {
      const run = (item: DaxNode) => visit(item, context, variables, stack)
      if (node.kind === 'number') return { kind: 'literal', sql: node.value, type: 'number', precision: precisionOf(node.value) }
      if (node.kind === 'string') return { kind: 'literal', sql: sqlText(node.value), type: 'string' }
      if (node.kind === 'block') {
        const inner = new Map(variables)
        const known = new Map(literals.get(variables))
        literals.set(inner, known)
        for (const { name, value } of node.variables) {
          const id = name.toLowerCase()
          known.delete(id)
          if (constant(value)) known.set(id, value)
          const holdsTable = value.kind === 'call' ? TABLE_FUNCTIONS.has(value.name) : value.kind === 'table' && (inner.get(value.name.toLowerCase())?.kind === 'table-variable' || (!inner.has(value.name.toLowerCase()) && this.tables.has(value.name.toLowerCase())))
          if (holdsTable) { this.unproven.add('variável que guarda uma tabela'); inner.set(id, { kind: 'table-variable', node: inline(value, context, inner, known), context }) }
          else inner.set(id, visit(value, context, inner, stack))
        }
        return visit(node.result, context, inner, stack)
      }
      if (node.kind === 'table') {
        const variable = variables.get(node.name.toLowerCase())
        if (!variable) throw new NotConverted(`usa a tabela ${node.name} como valor`)
        if (variable.kind === 'table-variable') throw new NotConverted(`usa a tabela da variável ${node.name} como valor`)
        return variable
      }
      if (node.kind === 'reference' || node.kind === 'column') {
        const home = this.measureHome.get(node.name.toLowerCase())
        if (!home || (node.kind === 'column' && this.tables.get(node.table.toLowerCase())?.columns.some((column) => same(column.name, node.name)))) throw new NotConverted(`usa a coluna ${node.name} fora de uma agregação`)
        if (stack.includes(node.name.toLowerCase()) || stack.length > 40) throw new NotConverted('medidas que dependem umas das outras em círculo')
        const measure = home.measures.find((item) => same(item.name, node.name))!
        return visit(parseDax(measure.expression), context, new Map(), [...stack, node.name.toLowerCase()])
      }
      if (node.kind === 'unary') {
        const value = run(node.value)
        if (node.operator === 'NOT' && truth(value) !== undefined) return fixed(!truth(value))
        if (value.type !== (node.operator === '-' ? 'number' : 'boolean')) throw new NotConverted('usa um tipo de dado inesperado')
        return op(value.type, [value], ([a]) => node.operator === '-' ? `(-${a})` : `NOT COALESCE(${a}, FALSE)`, ([a]) => node.operator === '-' && a!, value.precision)
      }
      if (node.kind === 'binary') { if (node.operator === 'IN') throw new NotConverted('compara o resultado com uma lista');
        const left = run(node.left), right = run(node.right), [a, b] = [truth(left), truth(right)]
        if (['&&', '||'].includes(node.operator) && a !== undefined && b !== undefined) return fixed(node.operator === '&&' ? a && b : a || b)
        if (node.operator !== '/') return combine(node.operator, left, right)
        if ([left, right].some((part) => part.type !== 'number')) throw new NotConverted('divide um campo que não é número')
        this.unproven.add('divisão com /')
        this.sqlOnly.add('usa o operador /, que para com erro na divisão por zero em vez de devolver infinito')
        const value = (sql: string, part: Scalar): Value => ({ sql, type: part.type, precision: part.precision })
        const split = (x: string, y: string) => divide(value(x, left), value(y, right), y)
        return op('number', [left, right], ([x, y]) => `CASE WHEN ${x} IS NULL AND ${y} IS NULL THEN NULL WHEN COALESCE(${y}, 0) = 0 THEN raise_error('Divisão por zero: no Power BI o resultado seria infinito') ELSE ${split(x!, y!).sql} END`, ([x]) => x!, split('x', 'y').precision)
      }
      if (node.kind !== 'call') throw new NotConverted('usa uma lista como valor')
      const plain = (item: DaxNode) => inline(item, context, variables, literals.get(variables) ?? new Map())
      const [first, second, third] = Object.hasOwn(ITERATORS, node.name) || node.name === 'COUNTROWS' ? node.args.map(plain) : node.args
      const size = (...sizes: number[]) => { if (!sizes.includes(node.args.length)) throw new NotConverted(`usa ${node.name} com opções não traduzidas`) }
      const measured = (base: string, sql: string, wrap: (value: string, filter: string) => string, conditions: DaxNode[], rows: DaxNode[], type: SqlType = 'number', precision: Precision = 'int') => {
        const where = conditional(base, conditions)
        return add(base, (filter) => { const all = [...where, ...(filter ? [filter] : [])]; return wrap(sql, all.length ? ` FILTER (WHERE ${all.join(' AND ')})` : '') }, context, [...rows, ...conditions], type, precision)
      }
      const aggregated = (name: string, precision: Precision = 'real'): Precision => {
        if (!name.startsWith('AVERAGE')) return precision
        if (precision === 'fixed') throw new NotConverted('tira a média de um número decimal fixo, cujo arredondamento não foi comprovado')
        return 'real'
      }
      if (Object.hasOwn(AGGREGATES, node.name) || ['COUNT', 'COUNTA', 'DISTINCTCOUNT', 'COUNTBLANK', 'DISTINCTCOUNTNOBLANK'].includes(node.name)) {
        size(1)
        if (first!.kind !== 'column') throw new NotConverted(`usa ${node.name} sem indicar uma coluna`)
        const { sql, type, precision } = rowSql(first!.table, first!)
        if (node.name === 'DISTINCTCOUNT') {
          if (this.model.relationships.some((item) => same(item.toTable, first!.kind === 'column' ? first!.table : ''))) throw new NotConverted('conta valores distintos em uma tabela de cadastro, onde o Power BI pode acrescentar uma linha vazia')
          // DISTINCTCOUNT conta o vazio como um valor; COUNT(DISTINCT) não.
          return measured(first!.table, type === 'string' ? sameText(sql) : sql, (value, filter) => `NULLIF(COUNT(DISTINCT ${value})${filter} + COALESCE(MAX(CASE WHEN ${value} IS NULL THEN 1 ELSE 0 END)${filter}, 0), 0)`, [], [first!])
        }
        if (node.name === 'DISTINCTCOUNTNOBLANK') return measured(first!.table, type === 'string' ? sameText(sql) : sql, (value, filter) => `NULLIF(COUNT(DISTINCT ${value})${filter}, 0)`, [], [first!])
        if (node.name === 'COUNT' && type === 'boolean') throw new NotConverted('usa COUNT em um campo verdadeiro ou falso, o que o Power BI não aceita')
        if (node.name === 'COUNTBLANK') return measured(first!.table, sql, (value, filter) => `NULLIF(COUNT(CASE WHEN ${value} IS NULL${type === 'string' ? ` OR ${value} = ''` : ''} THEN 1 END)${filter}, 0)`, [], [first!])
        if (node.name.startsWith('COUNT')) return measured(first!.table, sql, (value, filter) => `NULLIF(COUNT(${value})${filter}, 0)`, [], [first!])
        // É o "Primeiro" e o "Último" de um campo de texto. A ordem do DAX não diferencia maiúsculas e segue o alfabeto, com acentos.
        if (type === 'string' && ['MIN', 'MAX'].includes(node.name)) return measured(first!.table, sql, (value, filter) => `${node.name}_BY(${value}, ${value} COLLATE UNICODE_CI)${filter}`, [], [first!], type)
        if (type !== 'number' && !(type === 'date' && ['MIN', 'MAX'].includes(node.name))) throw new NotConverted(`usa ${node.name} em um campo que não é número`)
        return measured(first!.table, sql, (value, filter) => `${AGGREGATES[node.name]}(${value})${filter}`, [], [first!], type, aggregated(node.name, precision))
      }
      if (Object.hasOwn(ITERATORS, node.name) || node.name === 'COUNTROWS') {
        size(node.name === 'COUNTROWS' ? 1 : 2)
        const { base, conditions } = iterated(first!)
        if (node.name === 'COUNTROWS') return measured(base, '1', (value, filter) => `NULLIF(COUNT(${value})${filter}, 0)`, conditions, [])
        const value = rowSql(base, second!)
        if (value.type !== 'number') throw new NotConverted(`usa ${node.name} em um cálculo que não é número`)
        return measured(base, value.sql, (sql, filter) => `${ITERATORS[node.name]}(${sql})${filter}`, conditions, [second!], 'number', aggregated(node.name, value.precision))
      }
      switch (node.name) {
        case 'CALCULATE': {
          if (!first) throw new NotConverted('usa CALCULATE sem expressão')
          const inner = this.changeContext(context, node.args.slice(1).map(plain))
          return visit(first, inner, variables, stack)
        }
        case 'TOTALYTD': case 'TOTALQTD': case 'TOTALMTD': size(2); return visit(first!, this.changeContext(context, [{ kind: 'call', name: node.name.replace('TOTAL', 'DATES'), args: [second!] }]), variables, stack)
        case 'RANKX': {
          size(2)
          if (first!.kind !== 'call' || !['ALL', 'ALLSELECTED'].includes(first!.name) || first!.args.length !== 1 || first!.args[0]!.kind !== 'column') throw new NotConverted('classifica uma lista que não é ALL nem ALLSELECTED de uma única coluna')
          if (changed(context)) throw new NotConverted('classifica dentro de outra mudança de filtro')
          const { table, column } = this.column({ table: first!.args[0]!.table, column: first!.args[0]!.name })
          if (column.sortByColumn) throw new NotConverted(`classifica ${table.name}[${column.name}], que é ordenada por outra coluna; o Power BI pode manter o filtro dela`)
          const before = this.sqlOnly
          this.sqlOnly = new Set()
          const inside = this.scalar(second!), special = this.sqlOnly.size
          this.sqlOnly = before
          if (special) throw new NotConverted('classifica por uma medida que depende do visual ou divide com /')
          const base = inside.leaves[0]?.base
          if (!base || inside.leaves.some((leaf) => leaf.base !== base || leaf.rank || leaf.period || leaf.via || leaf.removed.length || leaf.filters.some((filter) => !filter.keep))) throw new NotConverted('classifica por uma medida que combina tabelas ou muda filtros')
          if (inside.scalar.type !== 'number' || !this.isBlank(inside.scalar, () => true)) throw new NotConverted('classifica por uma medida que tem valor mesmo sem registros')
          if (!this.reach(base).has(table.name) || same(base, table.name)) throw new NotConverted(`classifica ${table.name}, que não filtra ${base}`)
          // Com número aproximado, um empate no Power BI pode virar diferença na última casa, e vice-versa.
          const text = this.render(inside.scalar, (index) => inside.leaves[index]!.aggregate(''))
          if (/\bAS DOUBLE\b|\bAVG\(/.test(text) || inside.leaves.some((leaf) => leaf.row.some((item) => this.usesDouble(item)))) throw new NotConverted('classifica por um número aproximado, em que empates podem sair diferentes')
          const selected = first!.name === 'ALLSELECTED'
          if (selected) { this.unproven.add('ALLSELECTED'); this.sqlOnly.add('classifica só o que está na tela (ALLSELECTED)') }
          return { kind: 'leaf', type: 'number', precision: 'int', leaf: leaves.push({ base, filters: [], removed: [], row: [], aggregate: () => text, rank: { selected, column: { table: table.name, column: column.name }, ...inside } }) - 1 }
        }
        case 'DIVIDE': {
          size(2, 3)
          const parts = [run(first!), run(second!), ...(third ? [run(third)] : [])]
          if (parts.some((part) => part.type !== 'number' && part.type !== 'blank')) throw new NotConverted('divide um campo que não é número')
          const value = (index: number, sql: string): Value => ({ sql, type: parts[index]!.type, precision: parts[index]!.precision })
          const split = (a: string, b: string, divisor: string) => divide(value(0, a), value(1, b), divisor)
          const precision = blend({ type: 'number', precision: split('a', 'b', 'b').precision }, ...(third ? [parts[2]!] : []))
          return op('number', parts, ([a, b, c]) => c === undefined ? split(a!, b!, /^NULLIF\(COUNT\(1\)[^()]*, 0\)$/.test(b!) ? b! : `NULLIF(${b}, 0)`).sql : `CASE WHEN COALESCE(${b}, 0) = 0 THEN ${c} ELSE ${split(a!, b!, b!).sql} END`, ([a, b]) => !third && (a! || b!), precision)
        }
        case 'IF': {
          size(2, 3)
          const condition = run(first!), known = truth(condition), nothing = { kind: 'literal', sql: 'NULL', type: 'blank' } satisfies Scalar
          if (known !== undefined) return known ? run(second!) : third ? run(third) : nothing
          const parts = [condition, run(second!), third ? run(third) : nothing]
          const types = new Set(parts.slice(1).map((part) => part.type).filter((type) => type !== 'blank'))
          if (parts[0]!.type !== 'boolean' || types.size > 1) throw new NotConverted('devolve tipos diferentes conforme a condição')
          return op([...types][0] ?? 'blank', parts, ([a, b, c]) => `CASE WHEN ${a} THEN ${b} ELSE ${c} END`, ([, b, c]) => b! && c!, blend(parts[1]!, parts[2]!))
        }
        case 'COALESCE': {
          const parts = node.args.map(run)
          const types = new Set(parts.map((part) => part.type).filter((type) => type !== 'blank'))
          if (types.size !== 1) throw new NotConverted('combina tipos diferentes')
          return op([...types][0]!, parts, (items) => `COALESCE(${items.join(', ')})`, (items) => items.every(Boolean), blend(...parts))
        }
        case 'ISBLANK': size(1); return op('boolean', [run(first!)], ([a]) => `(${a} IS NULL)`, () => false)
        case 'ABS': { size(1); const value = run(first!); if (value.type !== 'number') throw new NotConverted('usa ABS em um campo que não é número'); return op('number', [value], ([a]) => `ABS(${a})`, ([a]) => a!, value.precision) }
        case 'SWITCH': this.unproven.add('SWITCH'); return run(switchToIf(node.args))
        case 'TRUE': case 'FALSE': size(0); return fixed(node.name === 'TRUE')
        case 'DATE': return { kind: 'literal', ...this.row(node, '', () => '') }
        case 'ISINSCOPE': {
          size(1)
          if (first!.kind !== 'column') throw new NotConverted('usa ISINSCOPE sem indicar uma coluna')
          if (changed(context)) throw new NotConverted('usa ISINSCOPE depois de trocar os filtros da tela')
          const { table, column } = this.column({ table: first!.table, column: first!.name })
          this.unproven.add('ISINSCOPE')
          this.sqlOnly.add('muda conforme o nível que o visual mostra (ISINSCOPE)')
          // Fora de uma consulta, os dois lados da condição são lidos, para que nenhuma origem fique sem conferir.
          return this.scope ? fixed(this.scope.has(key({ table: table.name, column: column.name }))) : op('boolean', [], () => 'FALSE', () => false)
        }
        case 'SELECTEDVALUE': case 'HASONEVALUE': {
          size(1, ...(node.name === 'SELECTEDVALUE' ? [2] : []))
          if (first!.kind !== 'column') throw new NotConverted(`usa ${node.name} sem indicar uma coluna`)
          if (changed(context)) throw new NotConverted(`usa ${node.name} depois de trocar os filtros da tela`)
          const { table, column } = this.column({ table: first!.table, column: first!.name })
          const ref = { table: table.name, column: column.name }, wanted = node.name === 'SELECTEDVALUE'
          this.unproven.add(node.name)
          this.sqlOnly.add(`depende do que está escolhido na tela (${node.name})`)
          // O visual separa por esta coluna: em cada linha há um valor só, o da própria linha.
          const place = [...this.scope ?? []].indexOf(key(ref))
          if (place >= 0) return wanted ? { kind: 'literal', sql: `\uE000${place}\uE000`, type: this.type(ref), precision: this.precision(ref) } : fixed(true)
          const near = this.reach(table.name)
          if ([...this.scope ?? []].some((item) => [...near.keys()].some((name) => item.startsWith(`${name.toLowerCase()}[`)))) throw new NotConverted(`usa ${node.name} em ${table.name}[${column.name}], e o visual separa por outra coluna ligada a ela`)
          // Com código sem par no fato, o cadastro ganha uma linha vazia no Power BI, que seria um segundo valor.
          const extra = this.model.relationships.some((item) => item.isActive && same(item.toTable, table.name)) && !this.screen.some((filter) => near.has(filter.columns[0]!.table) && !filter.chosen && excludesBlank(filter.node))
          const { sql, type, precision } = rowSql(table.name, first!), value = type === 'string' ? sameText(sql) : sql
          const single = (result: string, other: string) => () => `CASE WHEN COUNT(DISTINCT ${value}) + COALESCE(MAX(CASE WHEN ${value} IS NULL THEN 1 ELSE 0 END), 0) = 1 THEN ${extra ? `raise_error('${node.name}: há um valor só em ${`${table.name}[${column.name}]`.replace(/['\\]/g, ' ')}, e um código sem par no fato mudaria a resposta no Power BI')` : result} ELSE ${other} END`
          const one = () => add(table.name, single('TRUE', 'FALSE'), context, [first!], 'boolean')
          if (!wanted) return one()
          const chosen = add(table.name, single(`MAX(${sql})`, 'NULL'), context, [first!], type, precision)
          if (!third && !second) return chosen
          const other = run(second!)
          if (other.type !== type && other.type !== 'blank') throw new NotConverted('devolve tipos diferentes conforme a condição')
          return op(type, [one(), chosen, other], ([a, b, c]) => `CASE WHEN ${a} THEN ${b} ELSE ${c} END`, () => false, blend(chosen, other))
        }
        case 'BLANK': size(0); return { kind: 'literal', sql: 'NULL', type: 'blank' }
        default: throw unsupported(node.name)
      }
    }
    return { scalar: visit(root, { filters: [], removed: [] }, new Map(), []), leaves }
  }

  private render(scalar: Scalar, leaf: (index: number) => string): string {
    if (scalar.kind === 'leaf') return leaf(scalar.leaf)
    if (scalar.kind === 'literal') return scalar.sql
    return scalar.sql(scalar.parts.map((part) => { const sql = this.render(part, leaf); return /^[\w`.]+$|^\w+\([^()]*\)$/.test(sql) || part.kind !== 'op' ? sql : `(${sql})` }))
  }

  private isBlank(scalar: Scalar, leaf: (index: number) => boolean): boolean {
    if (scalar.kind === 'leaf') return leaf(scalar.leaf)
    if (scalar.kind === 'literal') return scalar.sql === 'NULL'
    return scalar.blank(scalar.parts.map((part) => this.isBlank(part, leaf)))
  }

  private filterSql(filter: Filter, base: string): string {
    if (filter.chosen) return `EXISTS (SELECT 1 FROM escolha WHERE ${filter.columns.map((ref, index) => `escolha.c${index + 1} <=> ${sqlName(this.columnId(ref))}`).join(' AND ')})`
    const value = this.row(filter.node, filter.columns[0]!.table, (ref) => sqlName(this.columnId(ref)))
    if (value.type !== 'boolean') throw new NotConverted('usa um filtro que não é verdadeiro ou falso')
    if (!this.reach(base).has(filter.columns[0]!.table)) throw new NotConverted(`filtra ${filter.columns[0]!.table}, sem relacionamento com ${base}`)
    return value.sql
  }

  /** Total de outra tabela, sem relação com a base: vira uma coluna constante da visão. */
  private constants = new Map<string, { id: string; base: string; sql: string }>()

  /** Uma metric view só aceita medidas em que o usuário pode filtrar à vontade sem mudar a regra. */
  private metric(scalar: Scalar, leaves: Leaf[]): { base: string; sql: string } {
    if (!leaves.length) throw new NotConverted('é um valor fixo, sem agregação')
    if (leaves.some((leaf) => leaf.period)) throw new NotConverted('usa um período calculado a partir da seleção da tela; só a consulta própria foi traduzida')
    if (leaves.some((leaf) => leaf.via)) throw new NotConverted('usa um relacionamento que não é o ativo; só a consulta própria foi traduzida')
    if (leaves.some((leaf) => leaf.rank)) throw new NotConverted('compara com itens que não estão na tela; só a consulta própria foi traduzida')
    if (leaves.some((leaf) => leaf.removed.length)) throw new NotConverted('ignora filtros da tela; em uma metric view o filtro da pessoa valeria também para o total')
    const replaced = leaves.flatMap((leaf) => leaf.filters.filter((filter) => !filter.keep))
    if (replaced.length) throw new NotConverted(`troca o filtro de ${[...new Set(replaced.flatMap((filter) => filter.columns.map((column) => `${column.table}[${column.column}]`)))].join(', ')}; em uma metric view o filtro da pessoa se somaria ao da medida`)
    const bases = [...new Set(leaves.map((leaf) => leaf.base))]
    const main = bases.find((base) => this.isBlank(scalar, (index) => leaves[index]!.base === base))
    if (!main) throw new NotConverted(bases.length > 1 ? 'combina tabelas diferentes e pode ter valor mesmo sem registros na principal' : 'tem valor mesmo quando não há registros')
    const mine = this.reach(main)
    const sql = this.render(scalar, (index) => {
      const leaf = leaves[index]!
      const filter = leaf.filters.map((item) => this.filterSql(item, leaf.base)).join(' AND ')
      if (leaf.base === main) return leaf.aggregate(filter)
      if ([...this.reach(leaf.base).keys(), ...this.beyond(leaf.base).keys()].some((name) => mine.has(name))) throw new NotConverted(`combina ${main} e ${leaf.base}, que compartilham dimensões; precisa de uma consulta própria`)
      // O total sai só da própria tabela, sem as dimensões dela.
      const outside = leaf.filters.flatMap((item) => item.columns).find((column) => !same(column.table, leaf.base))
      if (outside) throw new NotConverted(`filtra o total de ${leaf.base} por ${outside.table}[${outside.column}]; precisa de uma consulta própria`)
      const text = leaf.aggregate(filter)
      const constantKey = `${leaf.base}:${text}`
      const known = this.constants.get(constantKey) ?? { id: `total_${this.tableIds.get(this.table(leaf.base))}_${this.constants.size + 1}`, base: leaf.base, sql: text }
      this.constants.set(constantKey, known)
      return `MAX(${sqlName(known.id)})`
    })
    return { base: main, sql }
  }

  private object(name: string) { return [this.target.catalog, this.target.schema, name].map(sqlName).join('.') }
  baseName(base: string) { return `base_${this.tableIds.get(this.table(base))}` }
  metricName(base: string) { return `metricas_${this.tableIds.get(this.table(base))}` }
  /** Dois sublinhados não aparecem em nome de tabela convertido, então a visão alternativa nunca toma o nome de outra. */
  viewName(base: string, via?: Relationship) { return `${this.baseName(base)}${via ? `__por_${slug(via.fromColumn)}` : ''}` }
  baseObject(base: string, via?: Relationship) { return this.object(this.viewName(base, via)) }
  metricObject(base: string) { return this.object(this.metricName(base)) }

  /** Uma tabela do modelo como subconsulta do Databricks, inclusive as colunas calculadas. */
  private relation(name: string): string {
    const table = this.table(name)
    const source = this.lineage.tables.find((item) => item.table === table.name)!
    if (!source.from) throw new NotConverted(`a origem da tabela ${table.name} não foi mapeada: ${source.reason}`)
    const sqlOf = (column: string, trail: string[]): string => {
      const { column: found } = this.column({ table: table.name, column })
      if (!found.expression) return source.columns[found.name]!.sql
      if (trail.includes(found.name)) throw new NotConverted('colunas calculadas em círculo')
      const value = this.row(parseDax(found.expression), table.name, (ref) => {
        if (!same(ref.table, table.name)) throw new NotConverted(`a coluna calculada ${table.name}[${found.name}] usa outra tabela`)
        return sqlOf(ref.column, [...trail, found.name])
      })
      if (value.type === 'number' && value.precision !== 'int' && value.precision !== this.precision({ table: table.name, column: found.name })) throw new NotConverted(`a coluna calculada ${table.name}[${found.name}] guarda o número em outro formato`)
      return `(${value.sql})`
    }
    const columns = table.columns.flatMap((column) => {
      try { return [`${sqlOf(column.name, [])} AS ${sqlName(this.columnId({ table: table.name, column: column.name }))}`] }
      catch (error) { if (error instanceof NotConverted || error instanceof DaxSyntaxError) return []; throw error }
    })
    return `SELECT\n    ${columns.join(',\n    ')}\n  FROM ${source.from}${source.where.length ? `\n  WHERE ${source.where.join(' AND ')}` : ''}`
  }

  /** Colunas que não puderam ser convertidas ficam fora da visão; aqui aparece o motivo. */
  unavailableColumns(): { column: string; reason: string }[] {
    return this.model.tables.flatMap((table) => table.columns.filter((column) => column.expression).flatMap((column) => {
      try {
        this.row(parseDax(column.expression!), table.name, (ref) => { if (!same(ref.table, table.name)) throw new NotConverted('usa outra tabela'); return sqlName(this.columnId(ref)) })
        return []
      } catch (error) { if (error instanceof NotConverted || error instanceof DaxSyntaxError) return [{ column: `${table.name}[${column.name}]`, reason: error.message }]; throw error }
    }))
  }

  /** Tabelas que entram na visão: as ligadas à base e as que entram só como total. */
  private usedBy(base: string): Set<string> {
    const totals = [...this.constants.values()].filter((item) => this.measures.some((measure) => measure.base === base && measure.sql?.includes(sqlName(item.id))))
    return new Set([base, ...totals.map((item) => item.base)].flatMap((name) => [...this.reach(name).keys()]).map((name) => name.toLowerCase()))
  }

  private security(base: string): string | undefined {
    if (this.model.unreadSecurity?.length) throw new NotConverted(`não foi lida por inteiro em ${this.model.unreadSecurity.join(', ')}`)
    if (!this.model.roles.length) return undefined
    const reached = this.reach(base)
    // A visão entrega todas as colunas das tabelas alcançadas; ela não sabe esconder uma tabela ou uma coluna de um papel.
    for (const role of this.model.roles) {
      if (role.noRead) throw new NotConverted(`o papel ${role.name} não pode ler o modelo`)
      const hidden = role.permissions.find((permission) => permission.blocked && this.usedBy(base).has(permission.table.toLowerCase()))
      if (hidden) throw new NotConverted(`o papel ${role.name} não pode ver ${hidden.blocked!.includes('*') ? `a tabela ${hidden.table}` : `${hidden.table}[${hidden.blocked!.join('], [')}]`}`)
    }
    const beyond = this.beyond(base)
    const far = this.model.roles.flatMap((role) => role.permissions).find((permission) => permission.filterExpression.trim() && beyond.has(this.table(permission.table).name))
    if (far) throw new NotConverted(`há uma regra sobre ${far.table}, e ${beyond.get(this.table(far.table).name)}`)
    // Basta uma ponta: a regra de outra tabela de fatos chegaria a esta visão pela dimensão em comum.
    const other = this.model.relationships.find((item) => item.isActive && item.securityFilteringBehavior && [item.fromTable, item.toTable].some((name) => [...reached.keys()].some((table) => same(table, name))))
    if (other) throw new NotConverted(`o relacionamento ${other.fromTable}–${other.toTable} aplica a regra de acesso de outra forma`)
    const roles = this.model.roles.map((role) => {
      const conditions = role.permissions.filter((permission) => permission.filterExpression.trim() && reached.has(this.table(permission.table).name)).map((permission) => {
        const value = this.row(parseDax(permission.filterExpression), permission.table, (ref) => { if (!same(ref.table, permission.table)) throw new NotConverted('usa outra tabela'); return sqlName(this.columnId(ref)) })
        if (value.type !== 'boolean') throw new NotConverted('não é verdadeiro ou falso')
        return value.sql
      })
      return `(${[`is_account_group_member(${sqlText(this.target.groups?.[role.name] ?? `pbi_${slug(role.name)}`)})`, ...conditions].join(' AND ')})`
    })
    return [`is_account_group_member(${sqlText(this.target.fullAccessGroup ?? 'pbi_acesso_total')})`, ...roles].join('\n   OR ')
  }

  bases(): string[] {
    const leaves = this.measures.flatMap((measure) => { if (measure.status === 'not-converted') return []; return this.scalar({ kind: 'reference', name: measure.name }).leaves })
    // Fatos primeiro; calendário e lista da classificação só entram quando alguma medida precisa deles.
    return [...new Set([...leaves.map((leaf) => leaf.base), ...leaves.flatMap((leaf) => this.tablesOf(leaf))])]
  }

  /** Visões a mais, com o relacionamento que USERELATIONSHIP ativa no lugar do ativo. */
  alternatives(): { base: string; via: Relationship }[] {
    const leaves = this.measures.flatMap((measure) => measure.status === 'not-converted' ? [] : this.scalar({ kind: 'reference', name: measure.name }).leaves)
    return [...new Set(leaves.flatMap((leaf) => leaf.via ? [leaf.via] : []))].map((via) => ({ base: this.table(via.fromTable).name, via }))
  }

  /** Fato e dimensões em uma linha por registro, com a mesma direção dos relacionamentos do modelo. */
  baseView(base: string, via?: Relationship): string {
    const reached = this.reach(base)
    if (via) {
      reached.set(this.table(via.toTable).name, { from: this.table(base).name, fromColumn: via.fromColumn, toColumn: via.toColumn })
      const ruled = [...this.reach(via.toTable).keys()].find((name) => this.model.roles.some((role) => role.permissions.some((permission) => same(permission.table, name) && permission.filterExpression.trim())))
      if (ruled) throw new NotConverted(`há uma regra de acesso sobre ${ruled}, que esta visão liga por outro relacionamento`)
    }
    const alias = (name: string) => sqlName(this.tableIds.get(this.table(name))!)
    const joins = [...reached].flatMap(([name, link]) => {
      if (!link) return []
      const from = { table: link.from, column: link.fromColumn }, to = { table: name, column: link.toColumn }
      const text = this.type(from) === 'string' && this.type(to) === 'string'
      const side = (ref: ColumnRef) => { const sql = `${alias(ref.table)}.${sqlName(this.columnId(ref))}`; return text ? sameText(sql) : sql }
      return [`LEFT JOIN ${alias(name)} ON ${side(from)} = ${side(to)}`]
    })
    const constants = via ? [] : [...this.constants.values()].filter((item) => this.measures.some((measure) => measure.base === base && measure.sql?.includes(sqlName(item.id))))
    let security: string | undefined
    try {
      security = this.security(base)
      const open = constants.flatMap((item) => [...this.reach(item.base).keys()]).find((name) => this.model.roles.some((role) => role.permissions.some((permission) => same(permission.table, name) && permission.filterExpression.trim())))
      if (open) throw new NotConverted(`há uma regra sobre ${open}, que entra só como total`)
    } catch (error) {
      if (error instanceof NotConverted || error instanceof DaxSyntaxError) throw new NotConverted(`a regra de acesso não foi convertida (${error.message}); a visão não é gerada sem ela`)
      throw error
    }
    return [
      `CREATE OR REPLACE VIEW ${this.baseObject(base, via)} AS`,
      `WITH ${[...reached.keys()].map((name) => `${alias(name)} AS (\n  ${this.relation(name)}\n)`).join(',\n')}`,
      `SELECT ${[...[...reached.keys()].map((name) => `${alias(name)}.*`), ...constants.map((item) => `(SELECT ${item.sql} FROM (${this.relation(item.base)})) AS ${sqlName(item.id)}`)].join(',\n  ')}`,
      `FROM ${alias(base)}`, ...joins, ...(security ? [`WHERE ${security}`] : []),
    ].join('\n')
  }

  dimensions(base: string): (ColumnRef & { id: string; hidden: boolean })[] {
    const reached = this.reach(base)
    const unavailable = new Set(this.unavailableColumns().map((item) => item.column))
    const keys = new Set(this.model.relationships.flatMap((item) => [key({ table: item.fromTable, column: item.fromColumn }), key({ table: item.toTable, column: item.toColumn })]))
    return [...reached.keys()].flatMap((name) => this.table(name).columns.flatMap((column) => {
      const ref = { table: name, column: column.name }
      // Chaves e números a somar não são dimensões; colunas ocultas de cadastro ficam, porque ordenam as visíveis.
      if (unavailable.has(`${name}[${column.name}]`)) return []
      if (column.isHidden && (name === base || keys.has(key(ref)))) return []
      if (name === base && ['decimal', 'double', 'int64'].includes(column.dataType.toLowerCase())) return []
      if (name === base && keys.has(key(ref))) return []
      return [{ ...ref, id: this.columnId(ref), hidden: column.isHidden }]
    }))
  }

  /** `version` 0.1 existe para rodar no Spark aberto, que ainda não lê a 1.1. As regras são as mesmas. */
  metricView(base: string, version: '1.1' | '0.1' = '1.1'): string | null {
    const measures = this.measures.filter((measure) => measure.status === 'converted' && measure.base === base)
    if (!measures.length) return null
    // Dois cifrões seguidos fechariam o texto da visão antes da hora.
    const text = (value: string) => JSON.stringify(value).replaceAll('$$', '$\\u0024')
    const rich = version === '1.1', dimensions = this.dimensions(base)
    const lines = [
      `version: ${rich ? '1.1' : '"0.1"'}`, ...(rich ? [`comment: ${text(`Medidas do Power BI convertidas a partir da tabela ${base}. Só entram as que têm tradução.`)}`] : []),
      `source: ${text(this.baseObject(base).replaceAll('`', ''))}`,
      // Só com medidas a seção não pode existir vazia.
      ...(dimensions.length ? [`${rich ? 'fields' : 'dimensions'}:`] : []),
      ...dimensions.flatMap((item) => [`  - name: ${item.id}`, `    expr: ${text(sqlName(item.id))}`, ...(rich ? [`    display_name: ${text(item.column)}`, `    comment: ${text(`Power BI: ${item.table}[${item.column}]${item.hidden ? '. Use para ordenar.' : ''}`)}`] : [])]),
      'measures:',
      ...measures.flatMap((item) => [`  - name: ${item.id}`, `    expr: ${text(item.sql!)}`, ...(rich ? [`    display_name: ${text(item.name)}`, `    comment: ${text(`Power BI: ${item.expression.replace(/\s+/g, ' ').trim()}`)}`] : [])]),
    ]
    return `CREATE OR REPLACE VIEW ${this.metricObject(base)}\nWITH METRICS\nLANGUAGE YAML\nAS $$\n${lines.join('\n')}\n$$`
  }

  /** Converte a mesma consulta DAX que é executada no Power BI. */
  query(dax: string): ConvertedQuery {
    try { return this.translate(dax) } finally { this.scope = undefined; this.screen = [] }
  }

  private translate(dax: string): ConvertedQuery {
    const body = /^\s*EVALUATE\s+([\s\S]*?)(?:\s+ORDER\s+BY\s+[\s\S]*)?$/i.exec(dax)?.[1]
    if (!body) throw new NotConverted('consulta DAX em formato inesperado')
    const root = parseDax(body)
    if (root.kind !== 'block') return this.summarize(root)
    // Uma lista de itens calculada antes: `VAR __f1 = … RETURN SUMMARIZECOLUMNS(…, __f1, …)`.
    if (root.variables.length !== 1) throw new NotConverted('consulta DAX em formato inesperado')
    const { name, value } = root.variables[0]!, choice = this.choose(value)
    return this.summarize(root.result, { name, ...choice })
  }

  /** Itens que passam por um filtro sobre resultado: os N maiores ou os que atendem a uma condição sobre medidas. */
  private choose(node: DaxNode): { columns: ColumnRef[]; sql: string } {
    const [first, second, third, fourth] = node.kind === 'call' && ['TOPN', 'FILTER'].includes(node.name) ? node.args : []
    const top = node.kind === 'call' && node.name === 'TOPN', source = top ? second : first
    if (!source || !second) throw new NotConverted('consulta DAX em formato inesperado')
    const special = this.sqlOnly
    this.sqlOnly = new Set()
    const { keys, precisions, sql, types } = this.summarize(source, undefined, 'f'), dependent = this.sqlOnly.size
    this.sqlOnly = special
    if (!keys.length || types.some((type) => type !== 'number')) throw new NotConverted('filtra por um resultado que não é número')
    if (dependent && keys.length > 1) throw new NotConverted('filtra por uma medida que depende do que está na tela, em um visual com mais de uma coluna')
    const inner = `(\n  ${sql.replaceAll('\n', '\n  ')}\n)`, listed = keys.map((item, index) => `${sqlName(this.columnId(item))} AS c${index + 1}`).join(', '), out = keys.map((_item, index) => `c${index + 1}`).join(', ')
    if (top) {
      const direction = fourth?.kind === 'table' ? fourth.name.toUpperCase() : ''
      if (first?.kind !== 'number' || third?.kind !== 'reference' || !['ASC', 'DESC'].includes(direction)) throw new NotConverted('consulta DAX em formato inesperado')
      const ranked = `SELECT ${listed}, \`ordem\` AS v, RANK() OVER (ORDER BY \`ordem\` ${direction}) AS posicao FROM ${inner}`
      // Empate na última posição traz todos os empatados, como no TOPN.
      if (precisions[0] === 'int') return { columns: keys, sql: `SELECT ${out} FROM (${ranked}) WHERE posicao <= ${first.value}` }
      const cut = `SELECT *, ${direction === 'DESC' ? 'MIN' : 'MAX'}(CASE WHEN posicao <= ${first.value} THEN v END) OVER () AS corte FROM (${ranked})`
      const close = `SELECT *, COUNT(CASE WHEN ${direction === 'DESC' ? `v >= corte - ${precisions[0] === 'fixed' ? '0.00011' : nearly('corte')}` : `v <= corte + ${precisions[0] === 'fixed' ? '0.00011' : nearly('corte')}`} THEN 1 END) OVER () AS perto FROM (${cut})`
      return { columns: keys, sql: `SELECT ${out} FROM (${close}) WHERE CASE WHEN perto > ${first.value} THEN raise_error('Empate na última posição dos N maiores com número aproximado: o Power BI pode escolher outros itens') ELSE posicao <= ${first.value} END` }
    }
    const test = (item: DaxNode): Value => {
      if (item.kind === 'reference') { const index = /^f([1-9]\d*)$/.exec(item.name)?.[1], precision = precisions[Number(index) - 1]; if (!precision) throw new NotConverted('consulta DAX em formato inesperado'); return { sql: sqlName(item.name), type: 'number', precision } }
      if (item.kind === 'unary' && item.operator === 'NOT') return { sql: `NOT COALESCE(${test(item.value).sql}, FALSE)`, type: 'boolean' }
      if (item.kind === 'call' && item.name === 'NOT' && item.args.length === 1) return test({ kind: 'unary', operator: 'NOT', value: item.args[0]! })
      if (item.kind === 'call' && item.name === 'ISBLANK' && item.args.length === 1) return { sql: `(${test(item.args[0]!).sql} IS NULL)`, type: 'boolean' }
      if (item.kind !== 'binary') return this.row(item, '', () => '')
      const left = test(item.left), right = test(item.right), { sql: compared } = binary(item.operator, left, right)
      if (left.type !== 'number' || left.precision === 'int') return { sql: compared, type: 'boolean' }
      const gap = left.precision === 'fixed' ? '0.00011' : nearly(right.sql)
      return { sql: `CASE WHEN ${left.sql} <> 0 AND ABS(${left.sql} - ${right.sql}) <= ${gap} THEN raise_error('Resultado aproximado em cima do limite do filtro: o Power BI pode decidir o contrário') ELSE ${compared} END`, type: 'boolean' }
    }
    return { columns: keys, sql: `SELECT ${listed} FROM ${inner} WHERE ${test(second).sql}` }
  }

  private summarize(root: DaxNode, choice?: { name: string; columns: ColumnRef[]; sql: string }, prefix = ''): ConvertedQuery & { keys: ColumnRef[]; types: SqlType[]; precisions: Precision[] } {
    if (root.kind !== 'call' || root.name !== 'SUMMARIZECOLUMNS') throw new NotConverted('consulta DAX em formato inesperado')
    const keys: ColumnRef[] = [], context: Filter[] = [], values: { name: string; node: DaxNode }[] = []
    for (let index = 0; index < root.args.length; index += 1) {
      const item = root.args[index]!
      if (item.kind === 'column') { const { table, column } = this.column({ table: item.table, column: item.name }); keys.push({ table: table.name, column: column.name }) }
      else if (item.kind === 'string') values.push({ name: item.value, node: root.args[++index]! })
      else if (item.kind === 'table' && choice && same(item.name, choice.name)) context.push({ columns: choice.columns, node: item, keep: true, chosen: true })
      else context.push(this.filterArgument(item))
    }
    if (!values.length) throw new NotConverted('o visual só lista valores, sem medida')
    this.scope = new Set(keys.map(key))
    this.screen = context
    const blocks = new Map<string, Block>(), types: SqlType[] = [], precisions: Precision[] = []
    const rendered = values.map(({ node }) => {
      const { scalar, leaves } = this.scalar(node)
      if (!leaves.length) throw new NotConverted('o visual tem um valor fixo')
      types.push(scalar.type)
      const names = leaves.map((leaf) => {
        for (const table of this.tablesOf(leaf)) this.checkBase(table)
        const { id, block } = leaf.rank ? this.rankBlock(leaf, leaf.rank, keys, context) : this.leafBlock(leaf, keys, context)
        const known = blocks.get(id) ?? block
        blocks.set(id, known)
        const aggregate = leaf.rank ? '' : leaf.aggregate(leaf.filters.map((filter) => this.filterSql(filter, leaf.base)).join(' AND '))
        if (!known.select.includes(aggregate)) known.select.push(aggregate)
        return { id, column: known.select.indexOf(aggregate), complete: known.keys.length === keys.length }
      })
      if (keys.length && !this.isBlank(scalar, (index) => names[index]!.complete)) throw new NotConverted('o visual mostraria também combinações sem registros')
      const text = this.render(scalar, (index) => { const place = names[index]!; return `${prefix}b${[...blocks.keys()].indexOf(place.id) + 1}.a${place.column + 1}` })
      // Decimal fixo só é exato enquanto não passa por uma divisão.
      precisions.push(scalar.precision === 'fixed' && !/ AS DOUBLE\)/.test(text) ? 'int' : scalar.precision ?? 'real')
      return text
    })
    const list = [...blocks.values()]
    const ids = keys.map((item) => sqlName(this.columnId(item)))
    const complete = list.map((block, index) => ({ block, alias: `${prefix}b${index + 1}` })).sort((a, b) => b.block.keys.length - a.block.keys.length)
    const ctes = list.map((block, index) => {
      return `${prefix}b${index + 1} AS (\n  ${block.body(block.select).replaceAll('\n', '\n  ')}\n)`
    })
    const seen: string[] = []
    const from = complete.map(({ block, alias }, index) => {
      const full = block.keys.length === keys.length
      const on = block.keys.map((item) => { const id = sqlName(this.columnId(item)); return `${seen.length > 1 ? `COALESCE(${seen.map((name) => `${name}.${id}`).join(', ')})` : `${seen[0]}.${id}`} <=> ${alias}.${id}` })
      const text = index === 0 ? `FROM ${alias}` : on.length ? `${full ? 'FULL OUTER' : 'LEFT'} JOIN ${alias} ON ${on.join(' AND ')}` : `CROSS JOIN ${alias}`
      if (full) seen.push(alias)
      return text
    })
    const keySql = ids.map((id) => `${seen.length > 1 ? `COALESCE(${seen.map((name) => `${name}.${id}`).join(', ')})` : `${seen[0]}.${id}`} AS ${id}`)
    const outputs = values.map((value) => sqlName(value.name))
    // Onde a medida lê o valor da própria linha (SELECTEDVALUE), entra a coluna que o visual mostra.
    const shown = rendered.map((item) => item.replace(/\uE000(\d+)\uE000/g, (_match, index) => keySql[Number(index)]!.replace(/ AS `[^`]*`$/, '')))
    const sql = `WITH ${[...(choice ? [`escolha AS (\n  ${choice.sql.replaceAll('\n', '\n  ')}\n)`] : []), ...ctes].join(',\n')},\n${prefix}resultado AS (\n  SELECT ${[...keySql, ...shown.map((item, index) => `${item} AS ${outputs[index]}`)].join(',\n    ')}\n  ${from.join('\n  ')}\n)\nSELECT * FROM ${prefix}resultado\nWHERE ${outputs.map((name) => `${name} IS NOT NULL`).join(' OR ')}`
    return { sql, columns: [...ids.map((id) => id.slice(1, -1)), ...values.map((value) => value.name)], ...(choice ? { metricViewReason: 'o visual só mostra os itens escolhidos por um resultado (N maiores ou valor de medida)' } : prefix ? {} : this.metricQuery(keys, context, values)), keys, types, precisions }
  }

  /** Agregação sobre a visão base, com as chaves e os filtros da tela que ainda valem para ela. */
  private leafBlock(leaf: Leaf, everyKey: ColumnRef[], allFilters: Filter[]): { id: string; block: Block } {
    const reached = this.reach(leaf.base)
    const free = new Set(leaf.unkeyed?.map(key)), allKeys = everyKey.filter((item) => !free.has(key(item)))
    if (everyKey.some((item) => free.has(key(item)) && allKeys.some((other) => same(other.table, item.table)))) throw new NotConverted('usa ALLSELECTED em uma coluna, e o visual separa por outra da mesma tabela')
    this.whole(allFilters, reached, leaf.base)
    const removed = new Set(leaf.removed.map(key))
    const screen = [...allKeys, ...allFilters.flatMap((filter) => filter.columns)]
    this.avoid(leaf.base, screen)
    for (const column of leaf.removed) {
      if (!screen.some((item) => key(item) === key(column))) continue
      if (screen.some((item) => same(item.table, column.table) && !removed.has(key(item)))) throw new NotConverted('a medida ignora um filtro que o visual combina com outros da mesma tabela')
    }
    const without = (filter: Filter, names: Set<string>, partial: string) => {
      const shared = filter.columns.filter((column) => names.has(key(column))).length
      if (shared && shared < filter.columns.length) throw new NotConverted(partial)
      return !shared
    }
    const keys = allKeys.filter((item) => reached.has(item.table) && !removed.has(key(item)))
    const filters = allFilters.filter((filter) => without(filter, removed, 'a medida ignora só uma parte de um filtro do visual'))
    const replaced = leaf.filters.filter((filter) => !filter.keep).flatMap((filter) => filter.columns)
    const replacedKeys = new Set(replaced.map(key))
    const touched = [...keys, ...filters.flatMap((filter) => filter.columns)]
    if (keys.some((item) => replacedKeys.has(key(item)))) throw new NotConverted('a medida troca o filtro da coluna que o visual mostra')
    for (const column of replaced) {
      const siblings = touched.filter((item) => same(item.table, column.table))
      // Filtros de colunas da mesma tabela se combinam no Power BI; trocar só um deles não tem tradução garantida.
      if (siblings.some((item) => key(item) === key(column)) && siblings.some((item) => key(item) !== key(column))) throw new NotConverted('a medida troca um filtro que o visual combina com outros da mesma tabela')
    }
    const useful = filters.filter((filter) => reached.has(filter.columns[0]!.table)).filter((filter) => without(filter, replacedKeys, 'a medida troca só uma parte de um filtro do visual'))
    const { period } = leaf
    if (period && useful.some((filter) => filter.chosen && filter.columns.some((column) => this.reach(period.date.table).has(column.table)))) throw new NotConverted('combina inteligência de tempo com N maiores ou filtro de medida sobre o calendário')
    const onCalendar = (table: string) => Boolean(period && same(table, period.date.table))
    const where = useful.filter((filter) => !onCalendar(filter.columns[0]!.table)).map((filter) => this.filterSql(filter, leaf.base))
    const clause = (items: string[], indent = '') => items.length ? `\n${indent}WHERE ${items.join(`\n${indent}  AND `)}` : ''
    const own = keys.map((item) => sqlName(this.columnId(item)))
    if (!period) {
      const body = (select: string[]) => `SELECT ${[...own, ...select.map((sql, column) => `${sql} AS a${column + 1}`)].join(', ')}\nFROM ${this.baseObject(leaf.base, leaf.via)}${clause(where)}${own.length ? `\nGROUP BY ${own.join(', ')}` : ''}`
      return { id: JSON.stringify([leaf.base, own, where, leaf.via?.fromColumn]), block: { base: leaf.base, select: [], keys, body } }
    }

    // O período sai do calendário (as datas visíveis em cada linha do visual) e só então filtra o fato.
    const calendar = this.baseObject(period.date.table), date = sqlName(this.columnId(period.date))
    const dateKeys = keys.filter((item) => onCalendar(item.table)).map((item) => sqlName(this.columnId(item)))
    const factKeys = keys.filter((item) => !onCalendar(item.table)).map((item) => sqlName(this.columnId(item)))
    const visible = useful.filter((filter) => onCalendar(filter.columns[0]!.table)).map((filter) => this.filterSql(filter, period.date.table))
    const filter = clause([...visible, `${date} IS NOT NULL`], '  ')
    const names = dateKeys.map((_id, index) => `k${index + 1}`)
    const listed = dateKeys.map((id, index) => `${id} AS k${index + 1}`)
    const grouped = dateKeys.length ? `\n  GROUP BY ${dateKeys.join(', ')}` : ''
    let range = `SELECT ${[...listed, `CAST(TRUNC(MAX(${date}), '${period.kind}') AS DATE) AS inicio`, `MAX(${date}) AS fim`].join(', ')}\n  FROM ${calendar}${filter}${grouped}`
    let match = `f.${date} BETWEEN p.inicio AND p.fim`
    if (period.kind === 'previous-year') {
      // Cada data visível recua um ano. Meses inteiros salteados funcionam no Power BI; dias salteados e 29 de fevereiro não foram comprovados.
      const day = `CAST(${date} AS DATE)`
      const check = [
        `CASE WHEN COUNT(DISTINCT ${date}) NOT IN (DATEDIFF(MAX(${date}), MIN(${date})) + 1, AGGREGATE(COLLECT_SET(CAST(TRUNC(${date}, 'MONTH') AS DATE)), 0, (total, mes) -> total + DAY(LAST_DAY(mes)))) THEN raise_error('Ano anterior com dias salteados ainda não tem tradução comprovada')`,
        `WHEN MAX(CASE WHEN EXISTS(bissextos, dia -> dia IN (${day}, ADD_MONTHS(${date}, -12), DATE_ADD(ADD_MONTHS(${date}, -12), 1))) THEN 1 ELSE 0 END) = 1 THEN raise_error('Ano anterior com 29 de fevereiro ainda não tem tradução comprovada')`,
        `ELSE COLLECT_SET(ADD_MONTHS(${date}, -12)) END AS dias`,
      ].join('\n      ')
      const leap = `SELECT COLLECT_SET(CASE WHEN MONTH(${date}) = 2 AND DAY(${date}) = 29 THEN ${day} END) AS bissextos FROM ${calendar}`
      range = `SELECT ${[...names, 'EXPLODE(dias) AS dia'].join(', ')}\n  FROM (\n    SELECT ${[...listed, check].join(', ')}\n    FROM ${calendar} CROSS JOIN (${leap})${filter.replaceAll('\n', '\n  ')}${grouped.replaceAll('\n', '\n  ')}\n  )`
      match = `f.${date} = p.dia`
    }
    const groups = [...names.map((name) => `p.${name}`), ...factKeys.map((id) => `f.${id}`)]
    const body = (select: string[]) => `SELECT ${[...dateKeys.map((id, index) => `p.k${index + 1} AS ${id}`), ...factKeys.map((id) => `f.${id}`), ...select.map((sql, column) => `${sql} AS a${column + 1}`)].join(', ')}\nFROM (\n  ${range}\n) AS p JOIN ${this.baseObject(leaf.base, leaf.via)} AS f ON ${match}${clause(where)}${groups.length ? `\nGROUP BY ${groups.join(', ')}` : ''}`
    return { id: JSON.stringify([leaf.base, own, where, period, visible, leaf.via?.fromColumn]), block: { base: leaf.base, select: [], keys, body } }
  }

  /** Uma lista de itens que combina tabelas só pode ser aplicada onde todas elas filtram a base. */
  private whole(filters: Filter[], reached: Map<string, unknown>, base: string) {
    if (filters.some((filter) => filter.chosen && new Set(filter.columns.map((column) => reached.has(column.table))).size > 1)) throw new NotConverted(`o visual filtra pelo resultado de uma medida em colunas que nem todas filtram ${base}`)
  }

  /** Posição na lista completa, como RANKX(ALL(coluna), medida): sem registros vale zero, e empate repete a posição. */
  private rankBlock(leaf: Leaf, rank: Rank, keys: ColumnRef[], context: Filter[]): { id: string; block: Block } {
    if (keys.length > 1 || (keys[0] && key(keys[0]) !== key(rank.column))) throw new NotConverted(`a posição só foi traduzida no total ou por ${rank.column.table}[${rank.column.column}]`)
    if (!rank.selected && context.some((filter) => filter.columns.some((column) => same(column.table, rank.column.table)))) throw new NotConverted(`o visual filtra ${rank.column.table}, e a posição ignora só parte desse filtro`)
    const reached = this.reach(leaf.base)
    this.avoid(leaf.base, [...keys, ...context.flatMap((filter) => filter.columns)])
    this.whole(context, reached, leaf.base)
    const where = context.filter((filter) => reached.has(filter.columns[0]!.table)).map((filter) => this.filterSql(filter, leaf.base))
    // ALLSELECTED: a própria lista também respeita os filtros sobre o cadastro. Filtros de outras tabelas não encurtam a lista.
    const near = this.reach(rank.column.table)
    if (rank.selected) this.whole(context, near, rank.column.table)
    const own = rank.selected ? context.filter((filter) => near.has(filter.columns[0]!.table)).map((filter) => this.filterSql(filter, rank.column.table)) : []
    const listing = own.length ? ` WHERE ${own.join(' AND ')}` : ''
    const id = sqlName(this.columnId(rank.column)), fact = this.baseObject(leaf.base)
    const value = this.render(rank.scalar, (index) => { const item = rank.leaves[index]!; return item.aggregate(item.filters.map((filter) => this.filterSql(filter, leaf.base)).join(' AND ')) })
    const from = `FROM ${fact}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`
    const listed = `SELECT lista.${id}, COALESCE(valores.v, 0) AS v\n  FROM (SELECT ${id} FROM ${this.baseObject(rank.column.table)}${listing} UNION SELECT ${id} FROM ${fact}${listing}) AS lista\n  LEFT JOIN (SELECT ${id}, ${value} AS v ${from} GROUP BY ${id}) AS valores ON lista.${id} <=> valores.${id}`
    const body = () => keys.length
      ? `SELECT ${id}, RANK() OVER (ORDER BY v DESC) AS a1\nFROM (\n  ${listed}\n)`
      : `SELECT 1 + COUNT(CASE WHEN itens.v > total.v THEN 1 END) AS a1\nFROM (\n  ${listed}\n) AS itens CROSS JOIN (SELECT COALESCE(${value}, 0) AS v ${from}) AS total`
    return { id: JSON.stringify(['rank', leaf.base, id, value, where, rank.selected]), block: { base: leaf.base, select: [], keys, body } }
  }

  private metricQuery(keys: ColumnRef[], context: Filter[], values: { name: string; node: DaxNode }[]): Pick<ConvertedQuery, 'metricView' | 'metricViewReason'> {
    const measures: ConvertedMeasure[] = []
    for (const { node } of values) {
      const measure = node.kind === 'column' || node.kind === 'reference' ? this.measures.find((item) => same(item.name, node.name)) : undefined
      if (!measure) return { metricViewReason: 'o visual soma uma coluna direto, sem medida' }
      if (measure.status !== 'converted') return { metricViewReason: `${measure.name}: ${measure.reason}` }
      measures.push(measure)
    }
    const base = measures[0]!.base!
    if (measures.some((item) => item.base !== base)) return { metricViewReason: 'as medidas ficam em metric views diferentes' }
    const allowed = new Set(this.dimensions(base).map(key))
    const missing = [...keys, ...context.flatMap((filter) => filter.columns)].find((item) => !allowed.has(key(item)))
    if (missing) return { metricViewReason: `${missing.table}[${missing.column}] não é uma dimensão da metric view` }
    const ids = keys.map((item) => sqlName(this.columnId(item)))
    const outputs = values.map((value) => sqlName(value.name))
    const where = context.map((filter) => this.filterSql(filter, base))
    return { metricView: `SELECT * FROM (\n  SELECT ${[...ids, ...measures.map((item, index) => `MEASURE(${sqlName(item.id)}) AS ${outputs[index]}`)].join(', ')}\n  FROM ${this.metricObject(base)}${where.length ? `\n  WHERE ${where.join('\n    AND ')}` : ''}${ids.length ? `\n  GROUP BY ${ids.join(', ')}` : ''}\n)\nWHERE ${outputs.map((name) => `${name} IS NOT NULL`).join(' OR ')}` }
  }

  /** O que o Power BI garante no modelo e o Databricks não garante sozinho. Cada consulta precisa devolver zero. */
  integrityChecks(): { id: string; title: string; sql: string }[] {
    const known = new Set(this.lineage.tables.filter((table) => table.status !== 'unresolved').map((table) => table.table))
    const checks = this.model.relationships.filter((item) => item.isActive && !special(item) && this.model.tables.some((table) => same(table.name, item.toTable)) && known.has(this.table(item.toTable).name)).map((item) => {
      const table = this.table(item.toTable).name, id = sqlName(this.columnId({ table, column: item.toColumn }))
      const value = this.type({ table, column: item.toColumn }) === 'string' ? sameText(id) : id
      return { id: `chave-${slug(table)}`, title: `${table}[${item.toColumn}] sem repetição`, sql: `SELECT COUNT(*) AS problemas FROM (SELECT ${value} FROM (${this.relation(table)}) GROUP BY ${value} HAVING COUNT(*) > 1)` }
    })
    for (const base of this.bases()) for (const item of this.dimensions(base)) {
      if (this.type(item) !== 'string' || checks.some((check) => check.id === `texto-${item.id}`)) continue
      const id = sqlName(item.id)
      checks.push({ id: `texto-${item.id}`, title: `${item.table}[${item.column}] sem o mesmo texto escrito de formas diferentes`, sql: `SELECT COUNT(*) AS problemas FROM (SELECT LOWER(TRIM(${id})) FROM ${this.baseObject(base)} GROUP BY LOWER(TRIM(${id})) HAVING COUNT(DISTINCT ${id}) > 1)` })
    }
    return checks
  }

  /** Consultas para a linhagem oficial do Unity Catalog confirmar o que foi lido no arquivo. */
  catalogChecks(): string[] {
    const objects = [...new Set(this.lineage.tables.flatMap((table) => table.objects))].map((name) => name.split('.') as [string, string, string])
    const columns = objects.map(([catalog, schema, table]) => `SELECT table_catalog, table_schema, table_name, column_name, full_data_type\nFROM ${qualified(catalog)}.information_schema.columns\nWHERE table_schema = ${sqlText(schema)} AND table_name = ${sqlText(table)}\nORDER BY ordinal_position`)
    const upstream = objects.length ? [`SELECT DISTINCT source_table_full_name, target_table_full_name, entity_type\nFROM system.access.table_lineage\nWHERE target_table_full_name IN (${objects.map((parts) => sqlText(parts.join('.'))).join(', ')})\n  AND event_date >= current_date() - INTERVAL 90 DAYS`] : []
    return [...columns, ...upstream]
  }
}
