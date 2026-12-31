import { createHash } from 'node:crypto'
import { unzipSync } from 'fflate'
import type { PowerBIAggregateFilter, PowerBIFilter, PowerBIReportSpec } from '../shared/powerbi'
import { reconcileIndependentTable, type IndependentTableReconciliation } from '../shared/independent-reconciliation'
import { asArray, asRecord, parseEmbeddedJson, parsePowerBIJson, text } from './powerbi-ast'
import { analyzePowerBIArchive } from './powerbi'
import { AGGREGATE, daxColumn, fieldReference, querySources } from './powerbi-filters'
import { mapPowerBIVisualKind } from './powerbi-report'

type Json = Record<string, unknown>
type Part = { path: string; bytes: Uint8Array }

export interface PowerBISource { spec: PowerBIReportSpec; parts: Part[] }

/** Análise mais as partes brutas do relatório, necessárias para montar as consultas e comparar a formatação. */
export function loadPowerBISource(input: Uint8Array, fileName: string, maxFileBytes?: number): PowerBISource {
  const spec = analyzePowerBIArchive(input, fileName, maxFileBytes)
  const files = unzipSync(input, { filter: (entry) => /(?:^|\/)definition\/pages\/.+\.json$|(?:^|\/)Report\/Layout$|\.Report\/report\.json$/i.test(entry.name.replace(/\\/g, '/')) })
  return { spec, parts: Object.entries(files).map(([path, bytes]) => ({ path: path.replace(/\\/g, '/'), bytes })) }
}

export interface PowerBICheck {
  id: string
  page: string
  visual: string
  title: string
  dax: string
  keys: string[]
  values: string[]
  filters: string[]
  contextHash: string
  /** Matriz: os totais, subtotais e níveis que o usuário pode abrir. Tabela: a linha de Total. Cada um com a sua consulta. */
  levels?: { id: string; keys: string[]; dax: string; reason?: string }[]
}

export interface PowerBICheckPlan {
  checks: PowerBICheck[]
  pending: { id: string; title: string; reason: string }[]
  source?: SourceIdentity
  missing?: MissingField[]
}

/** Qual relatório e qual modelo foram lidos. Os códigos vêm do conteúdo: mudam com ele, e não com a data ou o nome do arquivo. */
export interface SourceIdentity { report: string; model: string; tables: number; measures: number; relationships: { from: string; to: string; active: boolean; bothWays: boolean; manyToMany: boolean }[] }
export interface MissingField { page: string; visual: string; title: string; field: string }

export interface PowerBIQueryResult { id: string; columns: number; rows: (string | number | boolean | null)[][]; error?: string; truncated?: boolean }

export interface PowerBILayoutDifference { where: string; what: string; original: string; replica: string }

interface RawField { role: string; value: unknown }
interface RawVisual { page: string; id: string; type: string; fields: RawField[]; sources: Map<string, string>; totals?: { rows: unknown[]; columns: unknown[] } }

const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

/** Num eixo com vários níveis, só os níveis ativos aparecem antes de o usuário detalhar. */
function visibleLevels<T extends { active: boolean }>(items: T[]) {
  return items.some((item) => item.active) ? items.filter((item) => item.active) : items
}

/** O que o visual soma por conta própria: os níveis da matriz e a linha de Total da tabela, que vem ligada no Power BI. */
function totalsOf(visual: Json, all: (role: string) => unknown[]): RawVisual['totals'] {
  if (visual.visualType === 'pivotTable') return { rows: all('Rows'), columns: all('Columns') }
  if (visual.visualType !== 'tableEx') return undefined
  const off = asArray(asRecord(visual.objects).total).some((item) => text(asRecord(asRecord(asRecord(asRecord(asRecord(item).properties).totals).expr).Literal).Value) === 'false')
  return off ? undefined : { rows: [], columns: [] }
}

function readRaw(parts: Part[]): { visuals: RawVisual[]; ignored: Set<string> } {
  const visuals: RawVisual[] = []
  // Segmentações que o autor desligou de um visual em "Editar interações".
  const ignored = new Set<string>()
  const pbir = parts.some((part) => /(?:^|\/)definition\/pages\/[^/]+\/page\.json$/i.test(part.path))
  for (const part of parts) {
    const page = /(?:^|\/)definition\/pages\/([^/]+)\/page\.json$/i.exec(part.path)?.[1]
    const visualPath = /(?:^|\/)definition\/pages\/([^/]+)\/visuals\/([^/]+)\/visual\.json$/i.exec(part.path)
    if (page) {
      for (const item of asArray(asRecord(parsePowerBIJson(part.bytes)).visualInteractions).map(asRecord)) if (item.type === 'NoFilter') ignored.add(`${page}/${text(item.source)}/${text(item.target)}`)
    } else if (visualPath) {
      const root = asRecord(parsePowerBIJson(part.bytes))
      const visual = asRecord(root.visual)
      const state = asRecord(asRecord(visual.query).queryState)
      const all = (role: string) => asArray(asRecord(state[role]).projections).map((item) => asRecord(item).field)
      visuals.push({
        page: visualPath[1]!, id: text(root.name, visualPath[2]), type: text(visual.visualType, 'unknown'), sources: new Map(), totals: totalsOf(visual, all),
        fields: Object.entries(state).flatMap(([role, value]) => visibleLevels(asArray(asRecord(value).projections).map((item) => ({ role, value: asRecord(item).field, active: asRecord(item).active === true })))),
      })
    } else if (!pbir && (/(?:^|\/)Report\/Layout$/i.test(part.path) || /\.Report\/report\.json$/i.test(part.path))) {
      for (const [pageIndex, section] of asArray(asRecord(parsePowerBIJson(part.bytes)).sections).map(asRecord).entries()) {
        const id = text(section.name) || text(section.id, `page-${pageIndex + 1}`)
        for (const item of asArray(asRecord(parseEmbeddedJson(section.config)).relationships).map(asRecord)) if (item.type === 3) ignored.add(`${id}/${text(item.source)}/${text(item.target)}`)
        for (const [index, container] of asArray(section.visualContainers).map(asRecord).entries()) {
          const config = asRecord(parseEmbeddedJson(container.config))
          const visual = asRecord(config.singleVisual)
          const query = asRecord(visual.prototypeQuery)
          const selects = new Map(asArray(query.Select).map(asRecord).map((item) => [text(item.Name), item]))
          const all = (role: string) => asArray(asRecord(visual.projections)[role]).map((item) => selects.get(text(asRecord(item).queryRef)))
          visuals.push({
            page: id, id: text(config.name) || text(container.id, `visual-${index + 1}`), type: text(visual.visualType, 'unknown'), sources: querySources(query.From), totals: totalsOf(visual, all),
            fields: Object.entries(asRecord(visual.projections)).flatMap(([role, value]) => visibleLevels(asArray(value).map(asRecord).map((item) => ({ role, value: selects.get(text(item.queryRef)), active: item.active === true })))),
          })
        }
      }
    }
  }
  return { visuals, ignored }
}

/** Campos do modelo que cada página mostra, com a tabela de verdade e não o rótulo da tela. */
export function usedFields(parts: Part[]): { page: string; table: string; name: string }[] {
  return readRaw(parts).visuals.flatMap((visual) => visual.fields.flatMap((field) => { const found = fieldReference(field.value, visual.sources); return found?.table ? [{ page: visual.page, table: found.table, name: found.name }] : [] }))
}

/** Filtros que valem para um visual: relatório, página, o próprio visual e as segmentações da página que agem sobre ele. */
function contextFor(filters: PowerBIFilter[], visual: { page: string; id: string }, ignored: Set<string>) {
  return filters.filter((filter) => filter.scope === 'report'
    || (filter.page === visual.page && (filter.scope === 'page'
      || (filter.scope === 'visual' && filter.visual === visual.id)
      || (filter.scope === 'slicer' && filter.visual !== visual.id && !ignored.has(`${visual.page}/${filter.visual}/${visual.id}`)))))
}

const contextHash = (filters: PowerBIFilter[]) => sha256(filters.map((filter) => filter.translated ? filter.after ? JSON.stringify(filter.after) : filter.dax.join(' ') : filter.description).sort())

/** `inside`: só serve para calcular a lista seguinte; o visual não a recebe como filtro. */
interface LateList { name: string; dax: string; inside?: boolean }
/** Um visual com medidas, colunas e filtros já lidos. */
interface LateContext { keys: string[]; values: string[]; early: string[]; late: PowerBIAggregateFilter[] }

/**
 * Listas calculadas antes do visual, na ordem das consultas que o Power BI Desktop escreve: os N maiores entram depois de todos os
 * filtros de coluna, e o filtro sobre medida vem por último, já dentro dos N maiores. Um texto no lugar da lista é o motivo da recusa.
 */
function lateFilters(visual: RawVisual, { keys, values, early, late }: LateContext): LateList[] | string {
  const top = late.filter((item) => item.kind === 'top'), measured = late.filter((item) => item.kind === 'measure'), lists: LateList[] = []
  const add = (dax: string, inside = false) => lists.push({ name: `__f${lists.length + 1}`, dax, ...(inside ? { inside } : {}) })
  const names = () => lists.map((item) => item.name)
  if (top.length > 1 || measured.length > 1) return 'combina mais de um filtro do mesmo tipo que depende de resultados, e a ordem entre eles não foi comprovada'
  if (top[0]) add(`TOPN(${top[0].count}, SUMMARIZECOLUMNS(${[top[0].column, ...early, '"ordem"', top[0].by].join(', ')}), [ordem], ${top[0].direction})`)
  const [filter] = measured
  if (!filter) return lists
  // Em um cartão, ou em uma tabela só com medidas, a consulta do Power BI Desktop não leva o filtro sobre medida: o número sai como se ele não existisse.
  if (['card', 'multiRowCard'].includes(visual.type) || (visual.type === 'tableEx' && !keys.length)) return lists
  if (!keys.length) return 'filtra pelo resultado de uma medida sem mostrar nenhuma coluna'
  const columnsOf = (items: unknown[]) => items.map((value) => { const field = JSON.stringify(value ?? null).includes('"Schema":"extension"') ? null : fieldReference(value, visual.sources); return field?.kind === 'column' ? daxColumn(field.table, field.name) : undefined })
  const results = values.map((value, index) => `"v${index + 1}", ${value}`)
  let level = keys
  if (visual.type === 'pivotTable') {
    // Um nível de coluna ainda fechado não entra na consulta; os de linha entram todos.
    const rows = columnsOf(visual.totals!.rows), columns = columnsOf(visual.totals!.columns).filter((item) => !item || keys.includes(item))
    if ([...rows, ...columns].some((item) => !item) || columns.length > 1) return 'filtra pelo resultado de uma medida uma matriz com vários níveis de coluna, e o nível em que o Power BI aplica esse filtro não foi comprovado'
    level = (rows.length ? rows : columns) as string[]
    // Com colunas, vale o total de cada linha, contando só as combinações que a matriz mostra.
    if (rows.length && columns.length) add(`SUMMARIZECOLUMNS(${[...rows, ...columns, ...early, ...names(), ...results].join(', ')})`, true)
  }
  // Só existem as linhas em que o visual tem algum valor, mesmo que a condição aceite um resultado vazio ou use outra medida.
  const outside = filter.values.some((value) => !values.includes(value)), shown = outside || filter.blank
  const empty = values.map((_value, index) => `ISBLANK([v${index + 1}])`).join(' && ')
  add(`FILTER(SUMMARIZECOLUMNS(${[...level, ...early, ...names(), ...(shown ? results : []), ...filter.values.map((value, index) => `"f${index + 1}", ${value}`)].join(', ')}), ${shown && outside ? `(${filter.condition}) && NOT (${empty})` : filter.condition})`)
  return lists
}

/** Totais e subtotais não são a soma das linhas quando a medida é média, contagem distinta ou índice: cada nível é uma pergunta própria. */
function totalLevels(visual: RawVisual, main: string[], query: (columns: string[]) => string): NonNullable<PowerBICheck['levels']> {
  const { rows, columns } = visual.totals!, levels: NonNullable<PowerBICheck['levels']> = [], seen = new Set([[...main].sort().join()])
  for (let row = 0; row <= rows.length; row++) for (let column = 0; column <= columns.length; column++) {
    const id = `${row}-${column}`
    const fields = [...rows.slice(0, row), ...columns.slice(0, column)].map((value) => JSON.stringify(value ?? null).includes('"Schema":"extension"') ? null : fieldReference(value, visual.sources))
    if (fields.some((field) => field?.kind !== 'column')) { levels.push({ id, keys: [], dax: '', reason: 'usa um campo que o leitor não traduz' }); continue }
    const keys = new Map(fields.map((field) => [daxColumn(field!.table, field!.name), `${field!.table}[${field!.name}]`]))
    const signature = [...keys.keys()].sort().join()
    if (seen.has(signature)) continue
    seen.add(signature)
    levels.push({ id, keys: [...keys.values()], dax: query([...keys.keys()]) })
  }
  return levels
}

/** Uma consulta DAX por visual, com os mesmos campos e os mesmos filtros que o relatório original aplica ao abrir. */
export function planPowerBIChecks({ spec, parts }: PowerBISource): PowerBICheckPlan {
  const plan: PowerBICheckPlan = { checks: [], pending: [], source: identifySource({ spec, parts }), missing: findMissingFields({ spec, parts }) }
  const { visuals, ignored } = readRaw(parts)
  const titles = new Map<string, string>(spec.report.pages.flatMap((page) => page.visuals.map((visual) => [`${page.id}/${visual.id}`, `${page.name} › ${visual.title || visual.type}`] as const)))
  const order = new Map(spec.report.pages.map((page) => [page.id, page.ordinal]))
  for (const visual of visuals.sort((a, b) => (order.get(a.page) ?? 0) - (order.get(b.page) ?? 0) || a.id.localeCompare(b.id, 'en'))) {
    if (mapPowerBIVisualKind(visual.type) === 'filter' || !visual.fields.length) continue
    const id = `${visual.page}/${visual.id}`
    const title = titles.get(id) || id
    const pend = (reason: string) => plan.pending.push({ id, title, reason })
    const fields = visual.fields.map((field) => JSON.stringify(field.value ?? null).includes('"Schema":"extension"') ? null : fieldReference(field.value, visual.sources))
    if (fields.some((field) => !field)) { pend('usa um campo criado só no relatório ou um cálculo visual, que não existe no modelo'); continue }
    if (fields.some((field) => field!.kind === 'hierarchy')) { pend('usa a hierarquia automática de datas'); continue }
    const context = contextFor(spec.filterContext || [], visual, ignored)
    const blocked = context.find((filter) => !filter.translated)
    if (blocked) { pend(`tem um filtro que ainda não foi traduzido: ${blocked.description}`); continue }

    const keys = new Map<string, string>(), values = new Map<string, string>()
    for (const field of fields) {
      const { kind, table, name, aggregation } = field!
      const column = daxColumn(table, name)
      if (kind === 'column') keys.set(column, `${table}[${name}]`)
      else if (kind === 'measure') values.set(column, `${table}[${name}]`)
      else if (AGGREGATE[aggregation ?? -1]) values.set(`${AGGREGATE[aggregation!]}(${column})`, `${AGGREGATE[aggregation!]} de ${table}[${name}]`)
    }
    if (!values.size && new Set(fields.map((field) => field!.table)).size > 1) { pend('lista colunas de tabelas diferentes sem nenhuma medida'); continue }
    // Como nas consultas do próprio Power BI: primeiro uma tabela com os itens que passam, depois ela filtra o visual e os totais dele.
    const early = context.flatMap((filter) => filter.dax)
    const lists = lateFilters(visual, { keys: [...keys.keys()], values: [...values.keys()], early, late: context.flatMap((filter) => filter.after ? [filter.after] : []) })
    if (typeof lists === 'string') { pend(lists); continue }
    const query = (columns: string[]) => `EVALUATE\n${lists.map((item) => `VAR ${item.name} = ${item.dax}\n`).join('')}${lists.length ? 'RETURN\n' : ''}SUMMARIZECOLUMNS(\n  ${[...columns, ...early, ...lists.filter((item) => !item.inside).map((item) => item.name), ...[...values.keys()].map((expression, index) => `"v${index + 1}", ${expression}`)].join(',\n  ')}\n)${columns.length ? `\nORDER BY ${columns.join(', ')}` : ''}`
    const levels = visual.totals && values.size ? totalLevels(visual, [...keys.keys()], query) : []
    plan.checks.push({
      id, page: visual.page, visual: visual.id, title, keys: [...keys.values()], values: [...values.values()], filters: context.map((filter) => filter.description), contextHash: contextHash(context),
      dax: query([...keys.keys()]), ...(levels.length ? { levels } : {}),
    })
  }
  return plan
}

export function identifySource({ spec, parts }: PowerBISource): SourceIdentity {
  const { tables, relationships, roles } = spec.model
  const pages = parts.map((part) => [part.path.replace(/^.*?(?=definition\/|Report\/|report\.json$)/i, ''), createHash('sha256').update(part.bytes).digest('hex')] as const).sort(([a], [b]) => a.localeCompare(b, 'en'))
  return {
    report: sha256(pages).slice(0, 16), model: sha256({ tables, relationships, roles }).slice(0, 16), tables: tables.length, measures: tables.reduce((total, table) => total + table.measures.length, 0),
    relationships: relationships.map((item) => ({ from: `${item.fromTable}[${item.fromColumn}]`, to: `${item.toTable}[${item.toColumn}]`, active: item.isActive, bothWays: /both|automatic/i.test(item.crossFilteringBehavior), manyToMany: /many/i.test(item.toCardinality || 'one') && /many/i.test(item.fromCardinality || 'many') })),
  }
}

/** Compara cada campo do relatório, inclusive o das segmentações, com o modelo lido. Nada é trocado por um nome parecido. */
export function findMissingFields({ spec, parts }: PowerBISource): MissingField[] {
  if (!spec.model.tables.length) return []
  const known = new Set(spec.model.tables.flatMap((table) => [...table.columns, ...table.measures].map((item) => `${table.name}[${item.name}]`.toLowerCase())))
  const measures = new Set(spec.model.tables.flatMap((table) => table.measures.map((item) => item.name.toLowerCase())))
  const pages = new Map(spec.report.pages.map((page) => [page.id, page])), found = new Map<string, MissingField>()
  for (const visual of readRaw(parts).visuals) for (const { value } of visual.fields) {
    if (JSON.stringify(value ?? null).includes('"Schema":"extension"')) continue
    const field = fieldReference(value, visual.sources)
    // O Power BI acha a medida pelo nome, mesmo que ela tenha mudado de tabela.
    if (!field?.table || field.kind === 'hierarchy' || known.has(`${field.table}[${field.name}]`.toLowerCase()) || (field.kind === 'measure' && measures.has(field.name.toLowerCase()))) continue
    const page = pages.get(visual.page), name = `${field.table}[${field.name}]`
    found.set(`${visual.page}/${visual.id}/${name}`, { page: page?.name ?? visual.page, visual: visual.id, title: page?.visuals.find((item) => item.id === visual.id)?.title || visual.type, field: name })
  }
  return [...found.values()]
}

export interface PowerBICheckOutcome {
  id: string
  title: string
  status: 'passed' | 'divergent' | 'pending'
  rows: number
  reason?: string
  differences: IndependentTableReconciliation['differences']
}

/** Compara a mesma consulta executada nos dois modelos. O contexto de filtros de cada relatório também precisa ser igual. */
export function comparePowerBIResults(input: { original: PowerBICheckPlan; replica: PowerBICheckPlan; originalResults: PowerBIQueryResult[]; replicaResults: PowerBIQueryResult[]; executionId: string }): PowerBICheckOutcome[] {
  const find = (results: PowerBIQueryResult[], id: string) => results.find((result) => result.id === id)
  const outcomes = input.original.checks.map((check): PowerBICheckOutcome => {
    const source = find(input.originalResults, check.id), target = find(input.replicaResults, check.id)
    const outcome = (status: PowerBICheckOutcome['status'], reason?: string): PowerBICheckOutcome => ({ id: check.id, title: check.title, status, reason, rows: source?.rows.length || 0, differences: [] })
    if (!source || !target) return outcome('pending', 'a consulta não foi executada nos dois modelos')
    if (source.error) return outcome('pending', `erro no original: ${source.error}`)
    if (target.error) return outcome('divergent', `erro na réplica: ${target.error}`)
    if (source.truncated || target.truncated) return outcome('pending', 'o resultado passa do limite de linhas')
    const twin = input.replica.checks.find((item) => item.id === check.id)
    if (!twin) return outcome('divergent', 'o visual não existe na réplica ou não pôde ser lido')
    if (twin.contextHash !== check.contextHash) return outcome('divergent', `os filtros são diferentes: original com ${check.filters.join('; ') || 'nenhum filtro'}; réplica com ${twin.filters.join('; ') || 'nenhum filtro'}`)
    if (twin.dax !== check.dax) return outcome('divergent', 'os campos do visual são diferentes')
    if (source.columns !== target.columns) return outcome('divergent', 'a quantidade de colunas é diferente')
    if (!source.rows.length && !target.rows.length) return outcome('pending', 'sem linhas nos dois lados: nenhum número foi comparado')
    const columns = [...check.keys, ...check.values]
    const side = (name: string, result: PowerBIQueryResult, hash: string) => ({ adapterId: `power-bi-desktop:${name}`, executionId: `${input.executionId}:${name}`, queryHash: sha256(check.dax), contextHash: hash, columns, rows: result.rows })
    const result = reconcileIndependentTable({
      kind: 'IndependentTableEvidence', version: 1, caseId: check.id, generatedAt: new Date().toISOString(), orderRequired: false,
      keyFields: check.keys.slice(0, 20), numericColumns: check.values, absoluteTolerance: 1e-6, relativeTolerance: 1e-9,
      source: side('original', source, check.contextHash), target: side('replica', target, twin.contextHash),
    })
    return { ...outcome(result.status, result.status === 'passed' ? undefined : 'os valores são diferentes'), differences: result.differences }
  })
  return [...outcomes, ...input.original.pending.map((item): PowerBICheckOutcome => ({ id: item.id, title: item.title, status: 'pending', reason: item.reason, rows: 0, differences: [] }))]
}

/** Compara o que define a aparência e o contexto: páginas, posições, tipos, títulos, campos, filtros, tema e propriedades visuais. */
export function comparePowerBILayouts(original: PowerBISource, replica: PowerBISource): PowerBILayoutDifference[] {
  const differences: PowerBILayoutDifference[] = []
  const check = (where: string, what: string, left: unknown, right: unknown) => {
    const [a, b] = [left, right].map((value) => typeof value === 'string' ? value : JSON.stringify(value) ?? 'ausente') as [string, string]
    if (a !== b) differences.push({ where, what, original: a.slice(0, 500), replica: b.slice(0, 500) })
  }
  const a = original.spec.report, b = replica.spec.report
  check('Relatório', 'páginas', a.pages.map((page) => page.name), b.pages.map((page) => page.name))
  check('Relatório', 'filtros', a.filters, b.filters)
  check('Relatório', 'modelo publicado', original.spec.source.publishedModel ?? null, replica.spec.source.publishedModel ?? null)
  check('Relatório', 'tema', a.theme, b.theme)
  const left = visualAppearance(original.parts), right = visualAppearance(replica.parts)
  for (const page of a.pages) {
    const twin = b.pages.find((item) => item.id === page.id)
    if (!twin) { check(page.name, 'página', 'presente', 'ausente'); continue }
    check(page.name, 'tamanho', [page.width, page.height], [twin.width, twin.height])
    check(page.name, 'filtros', page.filters, twin.filters)
    for (const visual of page.visuals) {
      const where = `${page.name} › ${visual.title || visual.type}`
      const match = twin.visuals.find((item) => item.id === visual.id)
      if (!match) { check(where, 'visual', 'presente', 'ausente'); continue }
      check(where, 'tipo', visual.type, match.type)
      check(where, 'título', visual.title || '', match.title || '')
      check(where, 'posição', visual.position, match.position)
      check(where, 'campos', visual.fields, match.fields)
      check(where, 'filtros', visual.filters, match.filters)
      // Só faz sentido comparar o texto das propriedades quando os dois lados estão no mesmo formato.
      if (original.spec.source.reportFormat === replica.spec.source.reportFormat) check(where, 'formatação', left.get(`${page.id}/${visual.id}`), right.get(`${page.id}/${visual.id}`))
    }
    for (const extra of twin.visuals.filter((item) => !page.visuals.some((visual) => visual.id === item.id))) check(`${page.name} › ${extra.title || extra.type}`, 'visual', 'ausente', 'presente')
  }
  for (const extra of b.pages.filter((item) => !a.pages.some((page) => page.id === item.id))) check(extra.name, 'página', 'ausente', 'presente')
  return differences
}

const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value as Json).sort(([a], [b]) => a.localeCompare(b, 'en')).map(([key, item]) => [key, sorted(item)])) : value

function visualAppearance(parts: Part[]): Map<string, string> {
  const result = new Map<string, string>()
  for (const part of parts) {
    const path = /(?:^|\/)definition\/pages\/([^/]+)\/visuals\/([^/]+)\/visual\.json$/i.exec(part.path)
    if (path) {
      const root = asRecord(parsePowerBIJson(part.bytes)), visual = asRecord(root.visual)
      result.set(`${path[1]}/${text(root.name, path[2])}`, sha256(sorted([visual.objects ?? null, visual.visualContainerObjects ?? null])).slice(0, 16))
    } else if (/(?:^|\/)Report\/Layout$/i.test(part.path) || /\.Report\/report\.json$/i.test(part.path)) {
      for (const section of asArray(asRecord(parsePowerBIJson(part.bytes)).sections).map(asRecord)) for (const container of asArray(section.visualContainers).map(asRecord)) {
        const config = asRecord(parseEmbeddedJson(container.config)), visual = asRecord(config.singleVisual)
        result.set(`${text(section.name) || text(section.id)}/${text(config.name)}`, sha256(sorted([visual.objects ?? null, visual.vcObjects ?? null])).slice(0, 16))
      }
    }
  }
  return result
}
