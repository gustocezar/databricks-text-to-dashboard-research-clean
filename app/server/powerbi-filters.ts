import type { PowerBIFilter, PowerBIFilterScope } from '../shared/powerbi'
import { asArray, asRecord, parseEmbeddedJson, text } from './powerbi-ast'

type Node = Record<string, unknown>
class Untranslated extends Error {}

export const daxColumn = (table: string, name: string) => `'${table.replaceAll("'", "''")}'[${name.replaceAll(']', ']]')}]`
const readable = (table: string, name: string) => `${table}[${name}]`
const daxText = (value: string) => `"${value.replaceAll('"', '""')}"`

const COMPARISONS = ['=', '>', '>=', '<', '<=']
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
    const left = column(comparison.Left), right = literal(comparison.Right)
    return { dax: `${left.dax} ${operator} ${right.dax}`, label: `${left.label} ${operator} ${right.label}` }
  }
  if (node.Between) {
    const between = asRecord(node.Between)
    const target = column(between.Expression), lower = literal(between.LowerBound), upper = literal(between.UpperBound)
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
