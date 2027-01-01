import type { PowerBIAggregateFilter, PowerBIFilter, PowerBIFilterScope } from '../shared/powerbi'
import { asArray, asRecord, parseEmbeddedJson, text } from './powerbi-ast'

type Node = Record<string, unknown>
class Untranslated extends Error {}

export const daxColumn = (table: string, name: string) => `'${table.replaceAll("'", "''")}'[${name.replaceAll(']', ']]')}]`
const readable = (table: string, name: string) => `${table}[${name}]`
const daxText = (value: string) => `"${value.replaceAll('"', '""')}"`

const COMPARISONS = ['=', '>', '>=', '<', '<=']
/** Função DAX de cada agregação que o visual aplica sozinho, na ordem em que o relatório as numera. */
export const AGGREGATE = ['SUM', 'AVERAGE', 'DISTINCTCOUNT', 'MIN', 'MAX', 'COUNTA', 'MEDIAN', 'STDEV.P', 'VAR.P']
const AGGREGATIONS = ['Soma', 'Média', 'Contagem distinta', 'Mínimo', 'Máximo', 'Contagem', 'Mediana']

/** Tabela e campo de uma expressão de coluna ou medida, com o alias da consulta já resolvido. */
export function fieldReference(value: unknown, sources: Map<string, string> = new Map()): { kind: 'column' | 'measure' | 'aggregation' | 'hierarchy'; table: string; name: string; aggregation?: number } | null {
  const node = asRecord(value)
  if (node.HierarchyLevel) {
    const level = asRecord(node.HierarchyLevel)
    const hierarchy = asRecord(asRecord(level.Expression).Hierarchy)
    const source = asRecord(asRecord(hierarchy.Expression).SourceRef)
    return { kind: 'hierarchy', table: text(source.Entity) || sources.get(text(source.Source)) || '', name: `${text(hierarchy.Hierarchy, 'hierarquia')}.${text(level.Level)}` }
  }
  if (node.Aggregation) {
    const aggregation = asRecord(node.Aggregation)
    const column = fieldReference(aggregation.Expression, sources)
    return column?.kind === 'column' ? { ...column, kind: 'aggregation', aggregation: Number(aggregation.Function) } : null
  }
  const measure = Boolean(node.Measure)
  const property = asRecord(node.Column || node.Measure)
  const source = asRecord(asRecord(property.Expression).SourceRef)
  const table = text(source.Entity) || sources.get(text(source.Source)) || ''
  const name = typeof property.Property === 'string' ? property.Property : ''
  return table && name ? { kind: measure ? 'measure' : 'column', table, name } : null
}

export function querySources(from: unknown): Map<string, string> {
  return new Map(asArray(from).map(asRecord).flatMap((item) => {
    const entity = text(item.Entity) || text(asRecord(item.Entity).Name)
    return entity ? [[text(item.Name), entity] as const] : []
  }))
}

let serviceDay: string | undefined
/** Relatório publicado: o serviço do Power BI calcula datas relativas em UTC, e não no fuso da pessoa. O dia fica fixo até o fim da execução. */
export const useServiceDay = (now: Date | null = new Date()) => { serviceDay = now?.toISOString().slice(0, 10) }
/** Dia da leitura: o do serviço, quando fixado, ou o do relógio deste computador, como no Power BI Desktop. */
const TODAY = () => { if (serviceDay) return new Date(`${serviceDay}T00:00:00Z`); const now = new Date(); return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) }
const UNITS = ['dia', 'semana', 'mês', 'ano']

/** `hoje`, somado de dias, semanas, meses ou anos. No Power BI a conta de meses recua para o último dia quando o dia não existe. */
function moment(value: unknown): Date {
  const node = asRecord(value)
  if (node.Now) return TODAY()
  const add = asRecord(node.DateAdd), amount = Number(add.Amount), unit = Number(add.TimeUnit)
  if (!node.DateAdd || !Number.isInteger(amount) || !UNITS[unit]) throw new Untranslated('usa uma data relativa com horas ou outra unidade não suportada')
  const date = moment(add.Expression)
  if (unit < 2) { date.setUTCDate(date.getUTCDate() + amount * (unit ? 7 : 1)); return date }
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + amount * (unit === 3 ? 12 : 1))
  date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()))
  return date
}

/** O dia, mês ou ano inteiro de uma data relativa: começo e começo do seguinte. */
function span(value: unknown): { start: Date; next: Date } | undefined {
  const node = asRecord(asRecord(value).DateSpan)
  if (!asRecord(value).DateSpan) return undefined
  const unit = Number(node.TimeUnit), date = moment(node.Expression)
  if (unit === 1 || !UNITS[unit]) throw new Untranslated('usa uma data relativa por semana do calendário, que depende do dia em que a semana começa')
  const start = new Date(Date.UTC(date.getUTCFullYear(), unit === 3 ? 0 : date.getUTCMonth(), unit ? 1 : date.getUTCDate()))
  const next = new Date(start)
  if (unit === 3) next.setUTCFullYear(next.getUTCFullYear() + 1); else if (unit === 2) next.setUTCMonth(next.getUTCMonth() + 1); else next.setUTCDate(next.getUTCDate() + 1)
  return { start, next }
}
const daxDate = (date: Date) => `DATE(${date.getUTCFullYear()}, ${date.getUTCMonth() + 1}, ${date.getUTCDate()})`
const showDate = (date: Date) => date.toISOString().slice(0, 10).split('-').reverse().join('/')
/** Intervalo fixado no dia da leitura: os dois lados da comparação recebem as mesmas datas. */
function relative(target: { dax: string; label: string }, from: Date, until: Date): { dax: string; label: string } {
  const last = new Date(until); last.setUTCDate(last.getUTCDate() - 1)
  return { dax: `(${target.dax} >= ${daxDate(from)} && ${target.dax} < ${daxDate(until)})`, label: `${target.label} de ${showDate(from)} a ${showDate(last)} (período relativo, calculado em ${showDate(TODAY())}${serviceDay ? ', dia em UTC, como no serviço do Power BI' : ''})` }
}

function literal(value: unknown): { dax: string; label: string } {
  const raw = asRecord(asRecord(value).Literal).Value
  if (typeof raw !== 'string') throw new Untranslated('usa um valor calculado (por exemplo, data relativa)')
  if (raw === 'null') return { dax: 'BLANK()', label: '(vazio)' }
  if (raw === 'true' || raw === 'false') return { dax: raw.toUpperCase(), label: raw === 'true' ? 'verdadeiro' : 'falso' }
  const date = /^datetime'(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?)?'$/.exec(raw)
  if (date) {
    const [, year, month, day, hour = '00', minute = '00', second = '00'] = date
    const time = `${hour}:${minute}:${second}`
    return {
      dax: `DATE(${Number(year)}, ${Number(month)}, ${Number(day)})${time === '00:00:00' ? '' : ` + TIME(${Number(hour)}, ${Number(minute)}, ${Number(second)})`}`,
      label: `${day}/${month}/${year}${time === '00:00:00' ? '' : ` ${time}`}`,
    }
  }
  if (/^'[\s\S]*'$/.test(raw)) { const content = raw.slice(1, -1).replaceAll("''", "'"); return { dax: daxText(content), label: content } }
  const number = /^(-?\d+(?:\.\d+)?(?:E[+-]?\d+)?)[LDM]?$/i.exec(raw)
  if (number) return { dax: number[1]!, label: number[1]! }
  throw new Untranslated('usa um tipo de valor não suportado')
}

/** O Power BI grava "até 11/11" como "antes de 12/11 às 0h"; a descrição usa os dias que a pessoa vê na tela. */
function fullDays(and: Node): string | null {
  const from = asRecord(asRecord(and.Left).Comparison), to = asRecord(asRecord(and.Right).Comparison)
  if (from.ComparisonKind !== 2 || to.ComparisonKind !== 3 || JSON.stringify(from.Left) !== JSON.stringify(to.Left)) return null
  const midnight = (value: unknown) => /^datetime'(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?)?'$/.exec(String(asRecord(asRecord(value).Literal).Value))?.[1]
  const start = midnight(from.Right), end = midnight(to.Right)
  if (!start || !end || start >= end) return null
  const last = new Date(`${end}T00:00:00Z`)
  last.setUTCDate(last.getUTCDate() - 1)
  const show = (value: string) => value.split('-').reverse().join('/')
  return `de ${show(start)} a ${show(last.toISOString().slice(0, 10))}`
}

interface Condition { dax: string; label: string; columns: Set<string> }

function condition(value: unknown, sources: Map<string, string>, columns: Map<string, { table: string; name: string }>): Omit<Condition, 'columns'> {
  const node = asRecord(value)
  const column = (expression: unknown) => {
    const field = fieldReference(expression, sources)
    if (!field) throw new Untranslated('usa uma expressão não suportada')
    if (field.kind !== 'column') throw new Untranslated(field.kind === 'hierarchy' ? 'usa um nível de hierarquia de datas' : 'filtra pelo resultado de uma medida')
    const dax = daxColumn(field.table, field.name)
    columns.set(dax, field)
    return { dax, label: readable(field.table, field.name) }
  }
  const pair = (item: unknown, operator: string, word: string) => {
    const left = condition(asRecord(item).Left, sources, columns), right = condition(asRecord(item).Right, sources, columns)
    return { dax: `(${left.dax} ${operator} ${right.dax})`, label: `${left.label} ${word} ${right.label}` }
  }
  if (node.And) {
    const result = pair(node.And, '&&', 'e')
    const period = fullDays(asRecord(node.And))
    return period ? { ...result, label: `${column(asRecord(asRecord(asRecord(node.And).Left).Comparison).Left).label} ${period}` } : result
  }
  if (node.Or) return pair(node.Or, '||', 'ou')
  if (node.Not) {
    const expression = asRecord(asRecord(node.Not).Expression)
    const inner = condition(expression, sources, columns)
    return { dax: `NOT (${inner.dax})`, label: expression.In ? inner.label.replace(' é ', ' não é ') : `não (${inner.label})` }
  }
  if (node.In) {
    const inside = asRecord(node.In)
    const expressions = asArray(inside.Expressions).map(column)
    const values = asArray(inside.Values).map((row) => asArray(row).map(literal))
    if (!expressions.length || !values.length || inside.Table) throw new Untranslated('usa uma lista calculada, como os N maiores')
    const many = expressions.length > 1
    return {
      dax: `${many ? `(${expressions.map((item) => item.dax).join(', ')})` : expressions[0]!.dax} IN {${values.map((row) => many ? `(${row.map((item) => item.dax).join(', ')})` : row[0]!.dax).join(', ')}}`,
      label: `${expressions.map((item) => item.label).join(' e ')} é ${values.map((row) => row.map((item) => item.label).join(' / ')).join(', ')}`,
    }
  }
  if (node.Comparison) {
    const comparison = asRecord(node.Comparison)
    const operator = COMPARISONS[Number(comparison.ComparisonKind)]
    if (!operator) throw new Untranslated('usa uma comparação não suportada')
    const left = column(comparison.Left), around = span(comparison.Right)
    if (around && operator === '=') return relative(left, around.start, around.next)
    const right = literal(comparison.Right)
    return { dax: `${left.dax} ${operator} ${right.dax}`, label: `${left.label} ${operator} ${right.label}` }
  }
  if (node.Between) {
    const between = asRecord(node.Between)
    const target = column(between.Expression), from = span(between.LowerBound), until = span(between.UpperBound)
    if (from && until) return relative(target, from.start, until.next)
    const lower = literal(between.LowerBound), upper = literal(between.UpperBound)
    return { dax: `(${target.dax} >= ${lower.dax} && ${target.dax} <= ${upper.dax})`, label: `${target.label} entre ${lower.label} e ${upper.label}` }
  }
  for (const [kind, word, build] of [
    ['Contains', 'contém', (left: string, right: string) => `CONTAINSSTRING(${left}, ${right})`],
    ['StartsWith', 'começa com', (left: string, right: string) => `LEFT(${left}, LEN(${right})) = ${right}`],
    ['EndsWith', 'termina com', (left: string, right: string) => `RIGHT(${left}, LEN(${right})) = ${right}`],
  ] as const) {
    if (!node[kind]) continue
    const left = column(asRecord(node[kind]).Left), right = literal(asRecord(node[kind]).Right)
    // CONTAINSSTRING interpreta ? e * como curingas.
    if (kind === 'Contains' && /[?*~]/.test(right.dax)) throw new Untranslated('procura um texto com caractere curinga')
    return { dax: build(left.dax, right.dax), label: `${left.label} ${word} ${right.label}` }
  }
  throw new Untranslated('usa uma condição não suportada (por exemplo, data relativa ou N maiores)')
}

/** Medida, ou coluna agregada pelo próprio visual. */
function aggregated(expression: unknown, sources: Map<string, string>): { dax: string; label: string } {
  const field = fieldReference(expression, sources)
  if (field?.kind === 'measure') return { dax: daxColumn(field.table, field.name), label: readable(field.table, field.name) }
  const name = field?.kind === 'aggregation' ? AGGREGATE[field.aggregation ?? -1] : undefined
  if (!field || !name) throw new Untranslated('combina o resultado de uma medida com outra condição')
  return { dax: `${name}(${daxColumn(field.table, field.name)})`, label: `${AGGREGATIONS[field.aggregation ?? -1] || name} de ${readable(field.table, field.name)}` }
}

/** N maiores ou menores: o relatório guarda uma subconsulta que ordena os itens por uma medida. */
function topItems(definition: Node): { after: PowerBIAggregateFilter; label: string; fields: string[] } {
  const from = asArray(definition.From).map(asRecord), where = asArray(definition.Where).map(asRecord)
  const inside = asRecord(asRecord(where[0]?.Condition).In)
  const source = from.find((item) => item.Expression), query = asRecord(asRecord(asRecord(source?.Expression).Subquery).Query)
  const wanted = text(asRecord(asRecord(inside.Table).SourceRef).Source)
  const strange = () => new Untranslated('usa uma subconsulta que não é a dos N maiores')
  if (where.length !== 1 || asArray(where[0]!.Target).length || !source || from.filter((item) => item.Expression).length !== 1 || wanted !== text(source.Name) || asArray(query.Where).length) throw strange()
  const expressions = asArray(inside.Expressions), selected = asArray(query.Select), order = asArray(query.OrderBy).map(asRecord)
  if (expressions.length !== 1 || selected.length !== 1 || order.length !== 1 || !Number.isInteger(query.Top) || Number(query.Top) < 1 || ![1, 2].includes(Number(order[0]!.Direction))) throw strange()
  const inner = querySources(query.From)
  const column = fieldReference(expressions[0], querySources(definition.From)), listed = fieldReference(selected[0], inner)
  if (column?.kind !== 'column' || listed?.kind !== 'column' || column.table !== listed.table || column.name !== listed.name) throw strange()
  const by = aggregated(order[0]!.Expression, inner), direction = order[0]!.Direction === 1 ? 'ASC' : 'DESC', name = readable(column.table, column.name)
  return { after: { kind: 'top', count: Number(query.Top), direction, column: daxColumn(column.table, column.name), by: by.dax }, label: `${name}: os ${Number(query.Top)} ${direction === 'ASC' ? 'menores' : 'maiores'} por ${by.label}`, fields: [name] }
}

/** Condição sobre medidas. `blank` diz se ela aceitaria um resultado vazio, caso em que o Power BI mostraria itens sem registro. */
function measureCondition(value: unknown, sources: Map<string, string>, values: string[]): { dax: string; label: string; blank: boolean } {
  const node = asRecord(value)
  for (const [kind, operator, word] of [['And', '&&', 'e'], ['Or', '||', 'ou']] as const) {
    if (!node[kind]) continue
    const [left, right] = ['Left', 'Right'].map((side) => measureCondition(asRecord(node[kind])[side], sources, values)) as [ReturnType<typeof measureCondition>, ReturnType<typeof measureCondition>]
    return { dax: `(${left.dax} ${operator} ${right.dax})`, label: `${left.label} ${word} ${right.label}`, blank: kind === 'And' ? left.blank && right.blank : left.blank || right.blank }
  }
  if (node.Not) {
    const inner = measureCondition(asRecord(node.Not).Expression, sources, values)
    return { dax: `NOT (${inner.dax})`, label: `não (${inner.label})`, blank: !inner.blank }
  }
  const comparison = asRecord(node.Comparison), operator = COMPARISONS[Number(comparison.ComparisonKind)]
  if (!node.Comparison || !operator) throw new Untranslated('filtra pelo resultado de uma medida com uma condição não suportada')
  const measure = aggregated(comparison.Left, sources), right = literal(comparison.Right)
  if (!values.includes(measure.dax)) values.push(measure.dax)
  const name = `[f${values.indexOf(measure.dax) + 1}]`
  if (right.dax === 'BLANK()' && operator === '=') return { dax: `ISBLANK(${name})`, label: `${measure.label} é (vazio)`, blank: true }
  if (!/^-?\d+(?:\.\d+)?$/.test(right.dax)) throw new Untranslated('compara o resultado de uma medida com algo que não é um número simples')
  const limit = Number(right.dax)
  return { dax: `${name} ${operator} ${right.dax}`, label: `${measure.label} ${operator} ${right.label}`, blank: { '=': limit === 0, '>': limit < 0, '>=': limit <= 0, '<': limit > 0, '<=': limit >= 0 }[operator]! }
}

function byResult(definition: Node): { after: PowerBIAggregateFilter; label: string } {
  const sources = querySources(definition.From), values: string[] = []
  const parts = asArray(definition.Where).map((item) => {
    if (asArray(asRecord(item).Target).length) throw new Untranslated('usa um alvo específico')
    return measureCondition(asRecord(item).Condition, sources, values)
  })
  return { after: { kind: 'measure', values, condition: parts.map((part) => part.dax).join(' && '), ...(parts.every((part) => part.blank) ? { blank: true as const } : {}) }, label: parts.map((part) => part.label).join(' e ') }
}

function translate(filter: unknown): { dax: string[]; label: string; fields: string[] } {
  const definition = asRecord(filter)
  if (asArray(definition.From).some((item) => asRecord(item).Expression)) throw new Untranslated('usa uma subconsulta, como os N maiores')
  const sources = querySources(definition.From)
  const parts = asArray(definition.Where).map((item) => {
    if (asArray(asRecord(item).Target).length) throw new Untranslated('usa um alvo específico')
    const columns = new Map<string, { table: string; name: string }>()
    const result = condition(asRecord(item).Condition, sources, columns)
    const fields = [...columns.values()]
    if (!fields.length || new Set(fields.map((field) => field.table)).size !== 1) throw new Untranslated('combina campos de tabelas diferentes')
    // Mesma forma usada pelo Power BI: a condição reduz os valores visíveis, sem apagar outros filtros.
    const values = fields.length === 1 ? `VALUES(${daxColumn(fields[0]!.table, fields[0]!.name)})` : `SUMMARIZE('${fields[0]!.table.replaceAll("'", "''")}', ${[...columns.keys()].join(', ')})`
    return { dax: `FILTER(KEEPFILTERS(${values}), ${result.dax})`, label: result.label, fields: fields.map((field) => readable(field.table, field.name)) }
  })
  return { dax: parts.map((part) => part.dax), label: parts.map((part) => part.label).join(' e '), fields: [...new Set(parts.flatMap((part) => part.fields))] }
}

function describeField(container: Node, definition: Node): string {
  const field = fieldReference(container.field || container.expression, querySources(definition.From))
  if (!field) return 'campo não identificado'
  return field.kind === 'aggregation' ? `${AGGREGATIONS[field.aggregation ?? -1] || 'Agregação'} de ${readable(field.table, field.name)}` : readable(field.table, field.name)
}

/** Lê um filtro do painel ou a seleção de uma segmentação. Campos sem condição não restringem nada e são ignorados. */
export function readFilter(value: unknown, scope: PowerBIFilterScope, location: { page?: string; visual?: string }): PowerBIFilter | null {
  const container = asRecord(value)
  const definition = asRecord(container.filter)
  if (!asArray(definition.Where).length) return null
  const field = describeField(container, definition)
  try {
    const kind = fieldReference(container.field || container.expression, querySources(definition.From))?.kind
    const top = asArray(definition.From).some((item) => asRecord(item).Expression)
    if (top || kind === 'measure' || kind === 'aggregation') {
      // O Power BI só oferece esses dois filtros no próprio visual; em outro lugar, o arquivo foi escrito de um jeito que não conhecemos.
      if (scope !== 'visual') throw new Untranslated(top ? 'usa os N maiores fora do próprio visual' : 'filtra pelo resultado de uma medida fora do próprio visual')
      const { after, label } = top ? topItems(definition) : byResult(definition)
      return { scope, ...location, field, description: label, dax: [], translated: true, after }
    }
    const { dax, label, fields } = translate(definition)
    return { scope, ...location, field: container.field || container.expression ? field : fields.join(' e '), description: label, dax, translated: true }
  } catch (error) {
    if (!(error instanceof Untranslated)) throw error
    return { scope, ...location, field, description: `${field}: ${error.message}`, dax: [], translated: false }
  }
}

/** No formato legado a lista vem como texto JSON; no PBIR, dentro de `filterConfig.filters`. */
export function filterContainers(owner: Node): unknown[] {
  const configured = asRecord(owner.filterConfig).filters
  const value = parseEmbeddedJson(configured ?? owner.filters)
  return asArray(value)
}

/** Seleção salva em uma segmentação, inclusive o período de uma segmentação de datas. */
export function slicerSelection(visual: Node): unknown {
  const properties = asRecord(asRecord(asArray(asRecord(visual.objects).general)[0]).properties)
  return asRecord(properties.filter)
}
