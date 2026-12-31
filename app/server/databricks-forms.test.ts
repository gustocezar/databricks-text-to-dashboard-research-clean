import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import type { PowerBIReportSpec } from '../shared/powerbi'
import { lojaAmpliada } from '../scripts/build-databricks-example.mjs'
import { traceDatabricksLineage } from './databricks-lineage'
import { compareWithPowerBI, DatabricksPlanError, planDatabricks } from './databricks-plan'
import { renderDatabricksReport } from './databricks-report'
import { DatabricksConverter, NotConverted } from './databricks-sql'
import { translateM } from './power-query-expression'
import { loadPowerBISource, planPowerBIChecks } from './powerbi-homologation'

// Formas de DAX e de Power Query traduzidas pela documentação. Modelo e dados são inventados.
type Model = PowerBIReportSpec['model']
type Link = Model['relationships'][number]
const target = { catalog: 'c', schema: 's' }
const column = (name: string, dataType = 'int64') => ({ name, dataType, sourceColumn: name, isHidden: false })
const origin = (table: string, steps = '', last = 'T') => `let F = Databricks.Catalogs("h", "p", []), C = F{[Name="c",Kind="Database"]}[Data], S = C{[Name="s",Kind="Schema"]}[Data], T = S{[Name="${table}",Kind="Table"]}[Data]${steps} in ${last}`
const table = (name: string, columns: ReturnType<typeof column>[], measures: Record<string, string> = {}, expression = origin(name.toLowerCase())) => ({ name, isHidden: false, columns, measures: Object.entries(measures).map(([key, value]) => ({ name: key, expression: value })), partitions: [{ name, mode: 'import', sourceType: 'm', expression }], sources: [] })
const link = (from: string, to: string, change: Partial<Link> = {}): Link => { const [fromTable, fromColumn] = from.split('.'), [toTable, toColumn] = to.split('.'); return { name: `${from}-${to}`, fromTable: fromTable!, fromColumn: fromColumn!, toTable: toTable!, toColumn: toColumn!, crossFilteringBehavior: 'oneDirection', isActive: true, ...change } }
const model = (measure: string, relationships = [link('F.k', 'D.k')], roles: Model['roles'] = []): Model => ({
  tables: [
    table('F', [column('k'), column('k2'), column('v', 'decimal'), column('t', 'string'), column('n'), column('d', 'dateTime')], { M: measure, S: 'SUM(F[v])' }),
    table('D', [column('k'), column('r', 'string')]), table('X', [column('k'), column('z', 'string')]), table('C', [column('dia', 'dateTime'), column('ano')]),
  ], relationships, roles,
})
const converter = (...args: Parameters<typeof model>) => new DatabricksConverter(model(...args), target)
const sqlOf = (from: DatabricksConverter, keys = '') => from.query(`EVALUATE\nSUMMARIZECOLUMNS(${keys}${keys ? ', ' : ''}"v1", 'F'[M])`).sql

test('divisão com / para com erro na divisão por zero, em vez de sair em branco', () => {
  const from = converter('SUM(F[v]) / COUNTROWS(F)')
  assert.equal(from.measures[0]!.status, 'sql-only')
  assert.match(sqlOf(from), /raise_error\('Divisão por zero/)
  assert.deepEqual(from.measures[0]!.unproven, ['divisão com /'])
})

test('SWITCH vira CASE na mesma ordem; opção em branco ou zero, que casa de outro jeito, é recusada', () => {
  assert.match(sqlOf(converter('SWITCH(TRUE(), [S] > 10, 1, [S] > 5, 2, 3)')), /CASE WHEN .*> 10.* THEN 1 ELSE \(CASE WHEN .*> 5.* THEN 2 ELSE 3 END\) END/)
  assert.match(sqlOf(converter('SUMX(F, SWITCH(F[t], "a", 1, "b", 2))')), /= 'a' THEN 1 ELSE CASE WHEN .*= 'b' THEN 2 ELSE NULL END/)
  assert.equal(converter('SUMX(F, SWITCH(F[n], 0, 1, 2))').measures[0]!.status, 'not-converted')
})

test('variável com tabela é resolvida onde é usada', () => {
  const from = converter('VAR T = FILTER(F, F[t] = "a") VAR L = 10 RETURN SUMX(T, F[v] * L)')
  assert.equal(from.measures[0]!.status, 'converted')
  assert.match(sqlOf(from), /SUM\(\(`f_v` \* 10\)\) FILTER \(WHERE .*= 'a'\)/)
})

test('ISINSCOPE segue o nível de cada consulta, e não um valor único', () => {
  const from = converter('IF(ISINSCOPE(D[r]), [S], [S] * 2)')
  assert.equal(from.measures[0]!.status, 'sql-only')
  assert.doesNotMatch(sqlOf(from, "'D'[r]"), /\* 2/)
  assert.match(sqlOf(from), /\* 2/)
})

test('lista com zero não traz os vazios; BLANK() na lista traz', () => {
  assert.match(sqlOf(converter('CALCULATE([S], F[n] IN {0, 1})')), /`f_n` IS NOT NULL AND COALESCE\(`f_n`, 0\) = 0/)
  assert.match(sqlOf(converter('CALCULATE([S], F[n] IN {1, BLANK()})')), /`f_n` IS NULL/)
})

test('TREATAS com valores escritos vale como lista; entre tabelas é recusado', () => {
  assert.match(sqlOf(converter('CALCULATE([S], TREATAS({"a", "b"}, D[r]))')), /= 'a' OR .*= 'b'/)
  assert.equal(converter('CALCULATE([S], TREATAS(VALUES(X[z]), D[r]))').measures[0]!.status, 'not-converted')
})

test('relacionamento sem tradução só bloqueia a consulta que passa por ele', () => {
  const many = { toCardinality: 'many' }, both = { crossFilteringBehavior: 'bothDirections' }
  const far = converter('SUM(F[v])', [link('F.k', 'D.k'), link('F.k2', 'X.k', many)])
  assert.equal(far.measures[0]!.status, 'converted')
  assert.ok(far.measures[0]!.unproven?.length)
  assert.match(sqlOf(far, "'D'[r]"), /GROUP BY `d_r`/)
  assert.throws(() => sqlOf(far, "'X'[z]"), (error: Error) => error instanceof NotConverted && /não é muitos-para-um/.test(error.message))
  // O sentido contrário não muda a tabela de fatos do próprio relacionamento.
  assert.match(sqlOf(converter('SUM(F[v])', [link('F.k', 'D.k', both)]), "'D'[r]"), /GROUP BY `d_r`/)
  // X chega até F por D, contra o sentido comum: sem X na consulta, tudo bem; com X, é recusada.
  const through = converter('SUM(F[v])', [link('F.k', 'D.k'), link('X.k', 'D.k', both)])
  assert.match(sqlOf(through, "'D'[r]"), /GROUP BY `d_r`/)
  assert.throws(() => sqlOf(through, "'X'[z]"), /nos dois sentidos/)
  // Dois caminhos até a mesma tabela mudam o número mesmo sem aparecer na consulta.
  assert.equal(converter('SUM(F[v])', [link('F.k', 'D.k'), link('F.k2', 'X.k'), link('X.k', 'D.k', both)]).measures[0]!.status, 'not-converted')
  // Uma regra de acesso em X também filtraria F.
  const secured = converter('SUM(F[v])', [link('F.k', 'D.k'), link('X.k', 'D.k', both)], [{ name: 'p', permissions: [{ table: 'X', filterExpression: 'X[z] = "a"' }] }])
  assert.throws(() => secured.baseView('F'), NotConverted)
})

test('USERELATIONSHIP lê uma visão própria, com a outra ligação, e respeita a regra de acesso', () => {
  const links = [link('F.k', 'D.k'), link('F.k2', 'D.k', { isActive: false })], measure = 'CALCULATE([S], USERELATIONSHIP(F[k2], D[k]))'
  const from = converter(measure, links)
  assert.equal(from.measures[0]!.status, 'sql-only')
  assert.match(sqlOf(from, "'D'[r]"), /FROM `c`\.`s`\.`base_f__por_k2`/)
  const [view] = from.alternatives()
  assert.match(from.baseView(view!.base, view!.via), /ON `f`\.`f_k2` = `d`\.`d_k`/)
  const secured = converter(measure, links, [{ name: 'p', permissions: [{ table: 'D', filterExpression: 'D[r] = "a"' }] }])
  sqlOf(secured)
  assert.throws(() => { const [other] = secured.alternatives(); secured.baseView(other!.base, other!.via) }, /regra de acesso/)
})

test('calendário feito no Power Query é traduzido, com aviso sobre a data de hoje', () => {
  const steps = ', A = Table.AddColumn(T, "ano", each Date.Year([dia]), Int64.Type), B = Table.AddColumn(A, "mm", each Text.PadStart(Text.From(Date.Month([dia])), 2, "0")), Z = Table.SelectRows(B, each [dia] <= Date.From(DateTime.LocalNow()))'
  const item = model('SUM(F[v])')
  item.tables[3] = table('C', [column('dia', 'dateTime'), column('ano'), column('mm', 'string')], {}, origin('c', steps, 'Z'))
  const traced = traceDatabricksLineage(item).tables[3]!
  assert.equal(traced.status, 'mapped')
  assert.match(traced.columns.ano!.sql, /YEAR\(`dia`\)/)
  assert.match(traced.columns.mm!.sql, /LPAD\(CAST\(MONTH\(`dia`\) AS STRING\)/)
  assert.deepEqual(traced.where, ['`dia` <= CURRENT_DATE()'])
  assert.match(traced.notes.join(), /última atualização/)
  // Sem tipo declarado, só entra o que combina com o tipo da coluna no modelo.
  item.tables[3]!.columns[2]!.dataType = 'int64'
  assert.equal(traceDatabricksLineage(item).tables[3]!.status, 'unresolved')
})

test('cálculo do Power Query que depende de idioma, ou que não é conhecido, é recusado', () => {
  const run = (source: string) => translateM(`each ${source}`, (name) => `\`${name}\``, (value) => `'${value}'`)
  assert.equal(run('if [x] = null then 0 else 1').sql, 'CASE WHEN (`x` <=> NULL) THEN 0 WHEN NOT ((`x` <=> NULL)) THEN 1 END')
  assert.equal(run('Date.Year([d]) * 100 + Date.Month([d])').sql, '((YEAR(`d`) * 100) + MONTH(`d`))')
  for (const wrong of ['Date.ToText([d], "MMM")', 'Date.MonthName([d])', '[a] / 2', '[a] [b]', '"x', 'if [x] then 1', 'Text.From([x])', 'Date.Year([d]) & "x"', '1 + ']) assert.throws(() => run(wrong), /não traduzido/, wrong)
})

const loja = (change: (files: Map<string, string>) => void = () => {}) => {
  const files = lojaAmpliada('databricks')
  change(files)
  return loadPowerBISource(zipSync(Object.fromEntries([...files].map(([path, content]) => [path, strToU8(content)]))), 'loja.zip')
}
const planOf = (source: ReturnType<typeof loja>) => planDatabricks(source.spec, planPowerBIChecks(source), target)
const PRODUTOS = 'LojaFicticia.SemanticModel/definition/tables/Produtos.tmdl'

test('o plano diz qual relatório e qual modelo foram lidos, e muda com o conteúdo', () => {
  const plan = planOf(loja()), again = planOf(loja())
  assert.equal(plan.id, again.id)
  assert.deepEqual(plan.missingFields, [])
  const other = planOf(loja((files) => { files.set(PRODUTOS, files.get(PRODUTOS)!.replace('sourceColumn: Preço', 'sourceColumn: Preço\n\t\tdescription: outra')) })), renamed = planOf(loja((files) => { files.set(PRODUTOS, files.get(PRODUTOS)!.replace(/column Categoria\b/, 'column Grupo')) }))
  assert.equal(other.source.report, plan.source.report)
  assert.notEqual(renamed.source.model, plan.source.model)
  assert.notEqual(renamed.id, plan.id)
  // O campo que sumiu do modelo é citado com a página e o visual, sem troca por um nome parecido.
  assert.ok(renamed.missingFields.length)
  assert.ok(renamed.missingFields.every((item) => item.field === 'Produtos[Categoria]' && item.page && item.visual))
  const page = renderDatabricksReport(renamed, compareWithPowerBI(renamed, {}), { engines: {}, generatedAt: 'agora' })
  assert.match(page, /versões diferentes/)
  assert.ok(page.includes(renamed.source.model))
})

test('resultado de outro plano não entra na comparação', () => {
  const plan = planOf(loja())
  assert.doesNotThrow(() => compareWithPowerBI(plan, { powerbi: { engine: 'x', plan: plan.id, results: [] } }))
  assert.throws(() => compareWithPowerBI(plan, { powerbi: { engine: 'x', plan: 'outro', results: [] } }), DatabricksPlanError)
})
