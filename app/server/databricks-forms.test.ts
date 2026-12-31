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

// Filtros escritos como o Power BI os grava no visual.
type Json = Record<string, unknown>
const origem = { SourceRef: { Source: 'a' } }
const medida = (name: string, source: Json = origem) => ({ Measure: { Expression: source, Property: name } })
const campo = (name: string) => ({ Column: { Expression: origem, Property: name } })
const comparar = (left: Json, kind: number, value: string) => ({ Comparison: { ComparisonKind: kind, Left: left, Right: { Literal: { Value: value } } } })
const porMedida = (condition: Json) => ({ name: 'm', field: medida('Receita', { SourceRef: { Entity: 'Vendas' } }), type: 'Advanced', filter: { Version: 2, From: [{ Name: 'a', Entity: 'Vendas', Type: 0 }], Where: [{ Condition: condition }] } })
const maiores = (count: number, direction = 2) => ({ name: 't', field: { Column: { Expression: { SourceRef: { Entity: 'Lojas' } }, Property: 'Loja' } }, type: 'TopN', filter: {
  Version: 2,
  From: [{ Name: 's', Expression: { Subquery: { Query: { Version: 2, From: [{ Name: 'a', Entity: 'Lojas', Type: 0 }, { Name: 'v', Entity: 'Vendas', Type: 0 }], Select: [{ ...campo('Loja'), Name: 'field' }], OrderBy: [{ Direction: direction, Expression: medida('Receita', { SourceRef: { Source: 'v' } }) }], Top: count } } }, Type: 2 }, { Name: 'a', Entity: 'Lojas', Type: 0 }],
  Where: [{ Condition: { In: { Expressions: [campo('Loja')], Table: { SourceRef: { Source: 's' } } } } }],
} })
const filtrar = (visual: string, filters: Json[], owner = `visuals/${visual}/visual.json`) => loja((files) => {
  const path = [...files.keys()].find((item) => item.endsWith(owner))!, json = JSON.parse(files.get(path)!)
  json.filterConfig = { filters: [...json.filterConfig?.filters ?? [], ...filters] }
  files.set(path, JSON.stringify(json))
})
const lido = (source: ReturnType<typeof loja>, visual: string) => { const plan = planOf(source); return { check: plan.checks.find((item) => item.id === visual), levels: plan.checks.filter((item) => item.id.startsWith(`${visual}/nivel`)), pending: planPowerBIChecks(source).pending.find((item) => item.id === visual)?.reason } }

test('N maiores: os itens são escolhidos antes, com os filtros da página, e valem também para o Total', () => {
  const { check, levels } = lido(filtrar('lojas', [maiores(2)]), 'regional/lojas')
  assert.match(check!.dax, /^EVALUATE\nVAR __f1 = TOPN\(2, SUMMARIZECOLUMNS\('Lojas'\[Loja\],.*"ordem", 'Vendas'\[Receita\]\), \[ordem\], DESC\)\nRETURN\nSUMMARIZECOLUMNS\(/)
  assert.match(check!.sql!, /RANK\(\) OVER \(ORDER BY `ordem` DESC\)[\s\S]*posicao <= 2/)
  assert.match(check!.sql!, /EXISTS \(SELECT 1 FROM escolha WHERE escolha\.c1 <=> `lojas_loja`\)/)
  assert.ok(check!.metricViewReason)
  assert.equal(levels.length, 1)
  assert.match(levels[0]!.sql!, /EXISTS \(SELECT 1 FROM escolha/)
  assert.match(lido(filtrar('lojas', [maiores(2, 1)]), 'regional/lojas').check!.sql!, /ORDER BY `ordem` ASC/)
})

test('filtro sobre medida escolhe as linhas; o que não tem regra comprovada fica pendente', () => {
  const { check, levels } = lido(filtrar('lojas', [porMedida(comparar(medida('Receita'), 1, '1000L'))]), 'regional/lojas')
  assert.match(check!.dax, /VAR __f1 = FILTER\(SUMMARIZECOLUMNS\('Lojas'\[Loja\],.*"f1", 'Vendas'\[Receita\]\), \[f1\] > 1000\)/)
  assert.match(check!.sql!, /WHERE COALESCE\(`f1`, 0\) > 1000/)
  assert.match(levels[0]!.sql!, /escolha/)
  const naoVazio = { Not: { Expression: comparar(medida('Receita'), 0, 'null') } }
  assert.match(lido(filtrar('lojas', [porMedida(naoVazio)]), 'regional/lojas').check!.sql!, /NOT COALESCE\(\(`f1` IS NULL\), FALSE\)/)
  const pending = (visual: string, filters: Json[], owner?: string) => lido(filtrar(visual.split('/')[1]!, filters, owner), visual).pending ?? ''
  assert.match(pending('regional/lojas', [porMedida(comparar(medida('Receita'), 3, '10L'))]), /aceita resultado vazio/)
  assert.match(pending('regional/lojas', [maiores(2), porMedida(comparar(medida('Receita'), 1, '10L'))]), /dois filtros/)
  assert.match(pending('produtos/grandes', [maiores(2)]), /outro filtro do próprio visual/)
  assert.match(pending('produtos/detalhe', [porMedida(comparar(medida('Receita'), 1, '10L'))]), /matriz/)
  assert.match(pending('visaoGeral/receita', [porMedida(comparar(medida('Receita'), 1, '10L'))]), /sem mostrar nenhuma coluna/)
  assert.match(pending('regional/lojas', [maiores(2)], 'regional/page.json'), /fora do próprio visual/)
})

test('N maiores ou limite sobre número aproximado para em caso de empate ou de valor em cima do limite', () => {
  const from = converter('AVERAGE(F[n])')
  const dax = (choice: string) => `EVALUATE\nVAR __f1 = ${choice}\nRETURN\nSUMMARIZECOLUMNS('D'[r], __f1, "v1", 'F'[S])`
  assert.match(from.query(dax(`TOPN(3, SUMMARIZECOLUMNS('D'[r], "ordem", 'F'[M]), [ordem], DESC)`)).sql, /raise_error\('Empate/)
  assert.match(from.query(dax(`FILTER(SUMMARIZECOLUMNS('D'[r], "f1", 'F'[M]), [f1] > 2)`)).sql, /raise_error\('Resultado aproximado/)
  assert.doesNotMatch(from.query(dax(`TOPN(3, SUMMARIZECOLUMNS('D'[r], "ordem", 'F'[S]), [ordem], DESC)`)).sql, /raise_error/)
})

test('ALLSELECTED deixa de separar pela coluna e mantém o filtro da tela', () => {
  const tela = `FILTER(KEEPFILTERS(VALUES('D'[r])), 'D'[r] IN {"a", "b"})`
  const from = converter('DIVIDE([S], CALCULATE([S], ALLSELECTED(D[r])))'), sql = sqlOf(from, `'D'[r], ${tela}`)
  assert.equal(from.measures[0]!.status, 'sql-only')
  assert.deepEqual(from.measures[0]!.unproven, ['ALLSELECTED'])
  assert.equal(sql.match(/WHERE \(.*= 'a' OR .*= 'b'\)/g)?.length, 2)
  assert.equal(sql.match(/GROUP BY/g)?.length, 1)
  const rank = sqlOf(converter('RANKX(ALLSELECTED(D[r]), [S])'), `'D'[r], ${tela}`)
  assert.match(rank, /FROM `c`\.`s`\.`base_d` WHERE .* UNION SELECT `d_r` FROM `c`\.`s`\.`base_f` WHERE/)
  for (const wrong of ['CALCULATE([S], ALLSELECTED(D[r]), ALL(F[t]))', 'CALCULATE(CALCULATE([S], ALLSELECTED(D[r])), D[r] = "a")', 'SUMX(ALLSELECTED(F), F[v])', 'CALCULATE([S], ALLCROSSFILTERED(F))']) assert.equal(converter(wrong).measures[0]!.status, 'not-converted', wrong)
})

test('SELECTEDVALUE e HASONEVALUE seguem a linha do visual ou a escolha da tela', () => {
  const tela = (value: string) => `FILTER(KEEPFILTERS(VALUES('D'[r])), 'D'[r] IN {${value}})`
  const from = converter('IF(SELECTEDVALUE(D[r], "nada") = "a", [S], [S] * 2)')
  assert.equal(from.measures[0]!.status, 'sql-only')
  const linha = sqlOf(from, "'D'[r]")
  assert.match(linha, /CASE WHEN \(?LOWER\(RTRIM\(COALESCE\(b1\.`d_r`, ''\)\)\) = 'a'/)
  assert.ok(!linha.includes('\uE000'))
  // Escolha feita na tela: conta os valores que sobraram no cadastro. A linha vazia do Power BI só preocupa se o filtro a aceitar.
  assert.doesNotMatch(sqlOf(from, tela('"a"')), /raise_error/)
  assert.match(sqlOf(from), /COUNT\(DISTINCT LOWER\(RTRIM\(`d_r`\)\)\)[\s\S]*raise_error/)
  assert.match(sqlOf(converter('IF(HASONEVALUE(X[z]), [S], 0 * [S])')), /FROM `c`\.`s`\.`base_x`/)
  assert.equal(converter('CALCULATE(IF(HASONEVALUE(D[r]), [S]), D[r] = "a")').measures[0]!.status, 'not-converted')
})
