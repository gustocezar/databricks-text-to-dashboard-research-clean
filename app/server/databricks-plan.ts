import { createHash } from 'node:crypto'
import type { PowerBIReportSpec } from '../shared/powerbi'
import { reconcileIndependentTable } from '../shared/independent-reconciliation'
import { DaxSyntaxError } from './dax-expression'
import { DatabricksConverter, NotConverted, slug, type ConvertedMeasure, type DatabricksTarget } from './databricks-sql'
import type { DatabricksTableSource } from './databricks-lineage'
import { daxColumn } from './powerbi-filters'
import { identifySource, type MissingField, type PowerBICheckPlan, type SourceIdentity } from './powerbi-homologation'

export interface DatabricksCheck {
  id: string
  title: string
  /** `level`: total de tabela, ou total, subtotal e nível fechado de matriz, conferido só em SQL. */
  kind: 'visual' | 'measure' | 'level'
  /** Em `level`: o visual a que pertence e as colunas da consulta, como `Tabela[Coluna]`. */
  visual?: string
  columns?: string[]
  /** Consulta executada no Power BI, que é a referência. */
  dax: string
  keys: { name: string; id: string }[]
  values: { name: string; id: string }[]
  filters: string[]
  sql?: string
  metricView?: string
  reason?: string
  metricViewReason?: string
}

export interface DatabricksPlan {
  kind: 'PowerBIDatabricksPlan'
  version: 1
  report: string
  target: DatabricksTarget
  measures: (ConvertedMeasure & { sources: string[]; complete: boolean })[]
  tables: DatabricksTableSource[]
  visuals: { id: string; title: string; fields: string[]; sources: string[]; complete: boolean; reason?: string }[]
  unavailableColumns: { column: string; reason: string }[]
  /** Muda quando muda o relatório, o modelo ou uma consulta. Resultado guardado com outro código não serve para este plano. */
  id: string
  source: SourceIdentity
  /** Campos que o relatório usa e o modelo lido não tem. Costuma ser relatório e modelo de versões diferentes. */
  missingFields: MissingField[]
  baseViews: { base: string; name: string; sql?: string; reason?: string }[]
  metricViews: { base: string; name: string; sql: string; openSparkSql: string }[]
  integrity: { id: string; title: string; sql: string }[]
  catalogChecks: string[]
  dimensions: { base: string; id: string; table: string; column: string; hidden: boolean }[]
  checks: DatabricksCheck[]
}

const NO_MODEL = 'O arquivo não traz as tabelas nem as fórmulas do modelo. Peça a definição do modelo publicado (TMDL ou BIM) a quem administra o workspace.'
export class DatabricksPlanError extends Error {}

const refused = (error: unknown) => { if (error instanceof NotConverted || error instanceof DaxSyntaxError) return error.message; throw error }
const label = (value: string) => /^(?:[A-Z.]+ de )?(.*)\[(.*)\]$/.exec(value)

export function planDatabricks(spec: PowerBIReportSpec, visuals: PowerBICheckPlan, target: DatabricksTarget): DatabricksPlan {
  if (!spec.model.tables.some((table) => table.measures.length || table.partitions.length)) throw new DatabricksPlanError(NO_MODEL)
  const converter = new DatabricksConverter(spec.model, target)
  const { lineage, measures } = converter
  const bases = converter.bases()
  const baseViews = [...bases.map((base) => ({ base, via: undefined })), ...converter.alternatives()].map(({ base, via }): DatabricksPlan['baseViews'][number] => {
    const view = { base, name: converter.viewName(base, via) }
    try { return { ...view, sql: converter.baseView(base, via) } } catch (error) { return { ...view, reason: refused(error) } }
  })
  const blocked = baseViews.find((view) => view.reason)
  // Medida com valor até sem registros faz a consulta trazer todos os itens; ela é conferida sozinha, para não mudar as linhas das outras.
  const alone = new Set<string>()
  const convert = (dax: string): Pick<DatabricksCheck, 'sql' | 'metricView' | 'reason' | 'metricViewReason'> => {
    if (blocked) return { reason: blocked.reason }
    try { const { sql, metricView, metricViewReason, everyItem } = converter.query(dax); if (everyItem) alone.add(dax); return { sql, metricView, metricViewReason } } catch (error) { return { reason: refused(error) } }
  }
  const measureId = (name: string) => measures.find((item) => item.name === name)?.id ?? slug(name)
  // Um visual pode apontar para um campo que já saiu do modelo. Só ele fica sem conversão; o motivo vem de `convert`.
  const column = (text: string) => {
    const [, table, name] = label(text)!
    try { return { name: name!, id: converter.columnId({ table: table!, column: name! }) } } catch (error) { refused(error); return { name: name!, id: slug(text) } }
  }

  const valuesOf = (items: string[]) => items.map((value) => { const name = label(value)![2]!; return { name, id: / de /.test(value.split('[')[0]!) ? slug(value) : measureId(name) } })
  const checks: DatabricksCheck[] = visuals.checks.flatMap((check): DatabricksCheck[] => [{
    id: check.id, title: check.title, kind: 'visual', dax: check.dax, filters: check.filters, keys: check.keys.map(column), values: valuesOf(check.values), ...convert(check.dax),
  }, ...(check.levels ?? []).map((level): DatabricksCheck => {
    const { sql, reason } = level.reason ? { sql: undefined, reason: level.reason } : convert(level.dax)
    return { id: `${check.id}/nivel-${level.id}`, title: `${check.title} (${level.keys.length ? `por ${level.keys.map((key) => label(key)![2]).join(' e ')}` : level.reason ? `nível ${level.id}` : 'total geral'})`, kind: 'level', visual: check.id, columns: level.keys, dax: level.dax, filters: check.filters, keys: level.keys.map(column), values: valuesOf(check.values), sql, reason, metricViewReason: 'total de tabela ou nível de matriz: conferido só em SQL' }
  })])

  // Cada medida convertida também é conferida no total e por dimensão, sem os filtros da tela.
  const usable = blocked ? [] : measures.filter((measure) => measure.status !== 'not-converted')
  const dimensions = bases.flatMap((base) => converter.dimensions(base).map((item) => ({ base, id: item.id, table: item.table, column: item.column, hidden: item.hidden })))
  const visible = dimensions.filter((item, index) => !item.hidden && dimensions.findIndex((other) => other.id === item.id) === index)
  for (const dimension of [undefined, ...visible]) {
    const group = dimension && daxColumn(dimension.table, dimension.column)
    const query = (items: ConvertedMeasure[]) => `EVALUATE\nSUMMARIZECOLUMNS(\n  ${[...(group ? [group] : []), ...items.map((item, index) => `"v${index + 1}", ${daxColumn(item.table, item.name)}`)].join(',\n  ')}\n)${group ? `\nORDER BY ${group}` : ''}`
    const accepted = usable.filter((measure) => !measure.changesContext && convert(query([measure])).sql && !alone.has(query([measure])))
    const where = dimension ? `por ${dimension.table}[${dimension.column}]` : 'no total'
    const id = dimension ? `medidas/${dimension.id}` : 'medidas/total'
    const base = { kind: 'measure' as const, filters: [], keys: dimension ? [{ name: dimension.column, id: dimension.id }] : [] }
    if (accepted.length) checks.push({ ...base, id, title: `Medidas ${where}`, dax: query(accepted), values: accepted.map((item) => ({ name: item.name, id: item.id })), ...convert(query(accepted)) })
    const published = accepted.filter((item) => item.status === 'converted')
    // Uma medida que só existe em SQL não pode impedir a conferência das outras na metric view.
    if (published.length && published.length < accepted.length) checks.push({ ...base, id: `${id}/metric-view`, title: `Medidas da metric view ${where}`, dax: query(published), values: published.map((item) => ({ name: item.name, id: item.id })), ...convert(query(published)) })
    // As que mudam o contexto podem dar erro no próprio Power BI em certos recortes; sozinhas, não derrubam as outras.
    for (const measure of usable.filter((item) => !accepted.includes(item))) checks.push({ ...base, id: `${id}/${measure.id}`, title: `${measure.name} ${where}`, dax: query([measure]), values: [{ name: measure.name, id: measure.id }], ...convert(query([measure])) })
  }

  if (!blocked) for (const base of converter.extraBases()) baseViews.push({ base, name: converter.viewName(base), sql: converter.baseView(base) })
  const source = visuals.source ?? identifySource({ spec, parts: [] })
  return {
    kind: 'PowerBIDatabricksPlan', version: 1, id: sha256(JSON.stringify([source.report, source.model, checks.map((check) => [check.id, check.dax])])).slice(0, 16), report: spec.title, source, missingFields: visuals.missing ?? [], target,
    measures: measures.map((measure) => { const { sources, complete } = lineage.field(measure.table, measure.name); return { ...measure, sources, complete } }),
    tables: lineage.tables,
    visuals: [
      ...visuals.checks.map((check) => {
        const fields = [...check.keys, ...check.values]
        const traced = fields.map((field) => { const [, table, name] = label(field)!; return lineage.field(table!, name!) })
        return { id: check.id, title: check.title, fields, sources: [...new Set(traced.flatMap((item) => item.sources))].sort(), complete: traced.every((item) => item.complete) }
      }),
      ...visuals.pending.map((item) => ({ id: item.id, title: item.title, fields: [], sources: [], complete: false, reason: item.reason })),
    ],
    unavailableColumns: converter.unavailableColumns(), baseViews,
    metricViews: blocked ? [] : bases.flatMap((base) => { const sql = converter.metricView(base); return sql ? [{ base, name: converter.metricName(base), sql, openSparkSql: converter.metricView(base, '0.1')! }] : [] }),
    integrity: blocked ? [] : converter.integrityChecks(), catalogChecks: converter.catalogChecks(), dimensions, checks,
  }
}

export type Cell = string | number | boolean | null
export interface TableResult { id: string; columns?: string[] | number; rows: Cell[][]; error?: string; truncated?: boolean; sql?: string }
export type Verdict = 'passed' | 'divergent' | 'pending' | 'not-converted'
/** `plan`: código do plano que gerou as consultas, quando quem executou o informa. */
export interface SourceRun { engine: string; results: TableResult[]; plan?: string }
export interface ThreeWayOutcome { id: string; title: string; reference: { rows: number; error?: string } | null; routes: Record<'sql' | 'metricView' | 'genie', { status: Verdict; reason?: string }> }

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
/** Chaves podem vir como data, número ou texto conforme o leitor; valores continuam numéricos. */
const keyCell = (value: Cell): Cell => {
  if (value === null) return null
  const text = String(value)
  return /^\d{4}-\d{2}-\d{2}[T ]00:00:00(?:\.0+)?(?:Z)?$/.test(text) ? text.slice(0, 10) : text
}

/** Põe as colunas de uma resposta na ordem esperada. Sem nomes reconhecíveis, não há comparação. */
function align(check: DatabricksCheck, result: TableResult): Cell[][] | null {
  const expected = [...check.keys.map((item) => [item.id, slug(item.name)]), ...check.values.map((item, index) => [item.id, slug(item.name), `v${index + 1}`])]
  if (!Array.isArray(result.columns)) return result.rows.every((row) => row.length === expected.length) ? result.rows : null
  // Sem apelido, o Databricks devolve a medida como `measure(receita)`: é a própria medida, não outra conta.
  const names = result.columns.map((name) => slug(/^\s*measure\s*\(\s*(?:.*\.)?([^().]+?)\s*\)\s*$/i.exec(name)?.[1] ?? name))
  const order = expected.map((options) => names.findIndex((name) => options.includes(name)))
  return order.includes(-1) || new Set(order).size !== order.length ? null : result.rows.map((row) => order.map((index) => row[index] ?? null))
}

export function compareWithPowerBI(plan: DatabricksPlan, runs: { powerbi?: SourceRun; sql?: SourceRun; metricView?: SourceRun; genie?: SourceRun }): ThreeWayOutcome[] {
  for (const [route, run] of Object.entries(runs)) if (run?.plan && plan.id && run.plan !== plan.id) throw new DatabricksPlanError(`Os resultados de ${route} foram gerados com outro plano (${run.plan}), e este é o ${plan.id}. O relatório, o modelo ou as consultas mudaram: rode as consultas de novo.`)
  return plan.checks.map((check) => {
    const reference = runs.powerbi?.results.find((item) => item.id === check.id)
    const compare = (route: 'sql' | 'metricView' | 'genie'): { status: Verdict; reason?: string } => {
      if (route === 'sql' && !check.sql) return { status: 'not-converted', reason: check.reason }
      if (route !== 'sql' && !check.metricView) return { status: 'not-converted', reason: check.reason ?? check.metricViewReason }
      const run = runs[route]
      if (!run) return { status: 'pending', reason: 'não executado' }
      if (!reference) return { status: 'pending', reason: 'sem o valor do Power BI' }
      if (reference.error) return { status: 'pending', reason: `erro no Power BI: ${reference.error}` }
      const result = run.results.find((item) => item.id === check.id)
      if (!result) return { status: 'pending', reason: 'não executado' }
      if (result.error) return { status: 'divergent', reason: `erro: ${result.error}` }
      if (reference.truncated || result.truncated) return { status: 'pending', reason: 'o resultado passa do limite de linhas' }
      const left = align(check, { ...reference, columns: undefined }), right = align(check, result)
      if (!left) return { status: 'pending', reason: 'o resultado do Power BI tem colunas inesperadas' }
      if (!right) return { status: 'pending', reason: 'a resposta tem colunas com outros nomes' }
      if (!left.length && !right.length) return { status: 'pending', reason: 'sem linhas nos dois lados: nenhum número foi comparado' }
      const columns = [...check.keys.map((item) => `chave ${item.id}`), ...check.values.map((item) => `valor ${item.id}`)]
      const rows = (items: Cell[][]) => items.map((row) => row.map((value, index) => index < check.keys.length ? keyCell(value) : value))
      const side = (adapterId: string, query: string, items: Cell[][]) => ({ adapterId, executionId: `${adapterId}:${check.id}`, queryHash: sha256(query), contextHash: sha256(check.dax), columns, rows: rows(items) })
      const outcome = reconcileIndependentTable({
        kind: 'IndependentTableEvidence', version: 1, caseId: check.id, generatedAt: new Date().toISOString(), orderRequired: false,
        // Uma medida pode devolver texto; quem diz isso é o Power BI.
        keyFields: columns.slice(0, check.keys.length), numericColumns: columns.filter((_name, index) => index >= check.keys.length && !left.some((row) => typeof row[index] === 'string')), absoluteTolerance: 1e-6, relativeTolerance: 1e-9,
        source: side(`power-bi:${runs.powerbi!.engine}`, check.dax, left), target: side(`${route}:${run.engine}`, result.sql ?? (route === 'sql' ? check.sql! : check.metricView!), right),
      })
      if (outcome.status === 'passed') return { status: 'passed' }
      return { status: 'divergent', reason: outcome.checks.rowCountMatch ? `${new Set(outcome.differences.map((item) => item.row)).size} linha(s) com valor diferente` : `${left.length} linha(s) no Power BI e ${right.length} aqui` }
    }
    return { id: check.id, title: check.title, reference: reference ? { rows: reference.rows.length, error: reference.error } : null, routes: { sql: compare('sql'), metricView: compare('metricView'), genie: compare('genie') } }
  })
}
