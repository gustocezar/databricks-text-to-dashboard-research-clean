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
import { useServiceDay } from './powerbi-filters'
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
    table('D', [column('k'), column('r', 'string'), column('g', 'string')]), table('X', [column('k'), column('z', 'string')]), table('C', [column('dia', 'dateTime'), column('ano')]),
  ], relationships, roles,
})
const converter = (...args: Parameters<typeof model>) => new DatabricksConverter(model(...args), target)
const sqlOf = (from: DatabricksConverter, keys = '') => from.query(`EVALUATE\nSUMMARIZECOLUMNS(${keys}${keys ? ', ' : ''}"v1", 'F'[M])`).sql

test('divisão com / para com erro na divisão por zero, em vez de sair em branco', () => {
  const from = converter('SUM(F[v]) / COUNTROWS(F)')
  assert.equal(from.measures[0]!.status, 'sql-only')
  assert.match(sqlOf(from), /raise_error\('Divisão por zero/)
  assert.equal(from.measures[0]!.unproven, undefined)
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

test('TREATAS vale como lista, com valores escritos ou com os valores visíveis de outra tabela', () => {
  assert.match(sqlOf(converter('CALCULATE([S], TREATAS({"a", "b"}, D[r]))')), /= 'a' OR .*= 'b'/)
  const from = converter('CALCULATE([S], TREATAS(VALUES(X[z]), D[r]))')
  assert.match(sqlOf(from), /IN \(SELECT .* FROM \(SELECT \* FROM `c`\.`s`\.`base_x` WHERE TRUE\) AS origem\)/)
  assert.throws(() => sqlOf(from, "'X'[z]"), /o visual separa por uma coluna dela/)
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
  // Resultado vazio aceito: entram só as linhas em que o visual tem algum valor.
  assert.match(lido(filtrar('lojas', [porMedida(comparar(medida('Receita'), 3, '10L'))]), 'regional/lojas').check!.dax, /"v1", .*"f1", 'Vendas'\[Receita\]\), \[f1\] < 10\)/)
  const pending = (visual: string, filters: Json[], owner?: string) => lido(filtrar(visual.split('/')[1]!, filters, owner), visual).pending ?? ''
  assert.match(pending('regional/lojas', [porMedida(comparar(medida('Receita'), 1, '10L')), porMedida(comparar(medida('Receita'), 1, '20L'))]), /mais de um filtro do mesmo tipo/)
  assert.match(pending('regional/lojas', [maiores(2)], 'regional/page.json'), /fora do próprio visual/)
})

test('filtros que dependem de resultado entram na ordem das consultas do Power BI Desktop', () => {
  const dax = (visual: string, filters: Json[]) => lido(filtrar(visual.split('/')[1]!, filters), visual).check!.dax.replace(/\s+/g, ' '), maior = porMedida(comparar(medida('Receita'), 1, '10L'))
  // Os N maiores vêm depois dos filtros de coluna, inclusive os do próprio visual; o filtro sobre medida, já dentro deles.
  assert.match(dax('produtos/grandes', [maiores(2)]), /VAR __f1 = TOPN\(2, SUMMARIZECOLUMNS\('Lojas'\[Loja\],.*'Vendas'\[Porte\].*"ordem"/)
  assert.match(dax('regional/lojas', [maiores(2), maior]), /VAR __f1 = TOPN\(2, .*VAR __f2 = FILTER\(SUMMARIZECOLUMNS\('Lojas'\[Loja\], .*__f1, .*RETURN SUMMARIZECOLUMNS\( 'Lojas'\[Loja\], .*__f1, __f2,/)
  // Matriz: vale o total de cada linha, contando só as combinações que ela mostra; a lista auxiliar não chega ao visual.
  assert.match(dax('produtos/detalhe', [maior]), /VAR __f1 = SUMMARIZECOLUMNS\(.*VAR __f2 = FILTER\(SUMMARIZECOLUMNS\(.*__f1, .*RETURN SUMMARIZECOLUMNS\((?!.*__f1).*__f2/)
  // Cartão: o Power BI não leva o filtro sobre medida.
  assert.doesNotMatch(dax('visaoGeral/receita', [maior]), /VAR|FILTER\(SUMMARIZECOLUMNS/)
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

test('medida que só repete a linha do visual não derruba as outras: lista todos os itens, como no Power BI', () => {
  const visual = (from: DatabricksConverter, keys: string) => from.query(`EVALUATE\nSUMMARIZECOLUMNS(${keys}, "v1", 'F'[M], "v2", 'F'[S])`)
  for (const measure of ['SELECTEDVALUE(D[r], "nada")', 'HASONEVALUE(D[r])', '"Ano: " & SELECTEDVALUE(D[r])']) {
    const { sql, everyItem } = visual(converter(measure), "'D'[r]")
    assert.match(sql, /SELECT `d_r` FROM `c`\.`s`\.`base_d` UNION SELECT `d_r` FROM `c`\.`s`\.`base_f`/, measure)
    assert.match(sql, /LEFT JOIN b1 ON b2\.`d_r` <=> b1\.`d_r`/, measure)
    assert.equal(everyItem, true); assert.ok(!sql.includes('\uE000'))
  }
  assert.match(sqlOf(converter('SELECTEDVALUE(D[r])'), "'D'[r]"), /b1\.`d_r` AS `v1`/)
  assert.match(sqlOf(converter('SELECTEDVALUE(X[z])'), "'X'[z]"), /SELECT DISTINCT `x_z` FROM `c`\.`s`\.`base_x`/)
  // Com dois fatos no mesmo cadastro, o código sem par de qualquer um cria a linha vazia.
  assert.match(sqlOf(converter('HASONEVALUE(D[r])', [link('F.k', 'D.k'), link('X.k', 'D.k')]), "'D'[r]"), /base_d` UNION SELECT `d_r` FROM `c`\.`s`\.`base_f` UNION SELECT `d_r` FROM `c`\.`s`\.`base_x`/)
  // Sem coluna no visual não há linhas a listar.
  assert.throws(() => sqlOf(converter('1')), /valor fixo/)
})

// Conversões comparadas com o Power BI Desktop em dados fictícios (PBI-039 a PBI-042).
const comCalendario = (expression: string) => new DatabricksConverter({ ...model(expression, [link('F.k', 'D.k'), link('F.d', 'C.dia')]), culture: 'pt-BR' }, target)
const mes = "FILTER(KEEPFILTERS(VALUES('C'[ano])), 'C'[ano] = 2026)"

test('DATEADD leva cada data ao outro mês, e só os dois últimos dias juntos chegam ao fim dele', () => {
  const month = sqlOf(comCalendario('CALCULATE([S], DATEADD(C[dia], -1, MONTH))'), `'C'[ano], ${mes}`)
  assert.match(month, /EXPLODE\(SEQUENCE\(ADD_MONTHS\(CAST\(`c_dia` AS DATE\), -1\)/)
  assert.match(month, /AND anterior = DATE_ADD\(CAST\(`c_dia` AS DATE\), -1\) THEN LAST_DAY/)
  assert.match(month, /OVER \(PARTITION BY `c_ano` ORDER BY/)
  assert.match(sqlOf(comCalendario('CALCULATE([S], DATEADD(C[dia], -2, QUARTER))')), /ADD_MONTHS\(CAST\(`c_dia` AS DATE\), -6\)/)
  const day = sqlOf(comCalendario('CALCULATE([S], DATEADD(C[dia], -7, DAY))'))
  assert.match(day, /DATE_ADD\(CAST\(`c_dia` AS DATE\), -7\) AS dia/)
  assert.doesNotMatch(day, /SEQUENCE/)
})

test('PREVIOUSMONTH, PARALLELPERIOD, DATESINPERIOD e acumulado geral calculam o começo e o fim pelas datas visíveis', () => {
  for (const [expression, expected] of [
    ['CALCULATE([S], PREVIOUSMONTH(C[dia]))', /AS inicio/], ['CALCULATE([S], PARALLELPERIOD(C[dia], -1, YEAR))', /AS inicio/],
    ['CALCULATE([S], DATESINPERIOD(C[dia], MAX(C[dia]), -3, MONTH))', /LAST_DAY\(CAST\(MAX\(`c_dia`\) AS DATE\)\)|LAST_DAY\(/], ['CALCULATE([S], FILTER(ALL(C), C[dia] <= MAX(C[dia])))', /f\.`c_dia` IS NULL/],
  ] as const) { const sql = sqlOf(comCalendario(expression), mes); assert.match(sql, expected, expression); assert.doesNotMatch(sql, /raise_error/, expression) }
  assert.equal(comCalendario('CALCULATE([S], DATESINPERIOD(C[dia], MAX(C[dia]), 3, MONTH))').measures[0]!.status, 'not-converted')
  assert.equal(comCalendario('CALCULATE([S], DATEADD(C[dia], [S], MONTH))').measures[0]!.status, 'not-converted')
})

test('ALLEXCEPT e ALL de uma coluna guardam os outros filtros já combinados', () => {
  const tela = `FILTER(KEEPFILTERS(VALUES('D'[g])), 'D'[g] IN {"x", "y"}), FILTER(KEEPFILTERS(VALUES('D'[r])), 'D'[r] IN {"a"})`
  for (const expression of ['CALCULATE([S], ALLEXCEPT(D, D[g]))', 'CALCULATE([S], ALL(D[r]))']) {
    const sql = sqlOf(converter(expression), tela)
    assert.match(sql, /EXISTS \(SELECT 1 FROM \(SELECT `d_g` AS n1 FROM `c`\.`s`\.`base_d` WHERE .*'x'.*'a'.* UNION SELECT .*\) AS juntos WHERE juntos\.n1 <=> `d_g`\)/, expression)
  }
  const lista = `EVALUATE\nVAR __f1 = TOPN(2, SUMMARIZECOLUMNS('D'[r], "ordem", 'F'[S]), [ordem], DESC)\nRETURN\nSUMMARIZECOLUMNS(FILTER(KEEPFILTERS(VALUES('D'[g])), 'D'[g] = "x"), __f1, "v1", 'F'[M])`
  // A lista calculada também age junto: sai a coluna ignorada, e a outra fica com as combinações que passaram nela.
  assert.match(converter('CALCULATE([S], ALL(D[r]))').query(lista).sql, /EXISTS \(SELECT 1 FROM \(SELECT `d_g` AS n1 FROM [\s\S]*escolha[\s\S]*\) AS juntos WHERE juntos\.n1 <=> `d_g`\)/)
})

test('SUMX e AVERAGEX sobre uma lista calculam a medida para cada item antes de juntar', () => {
  const sql = sqlOf(converter('AVERAGEX(VALUES(D[r]), COUNTROWS(F))'))
  assert.match(sql, /AVG\(.*v/)
  assert.match(sql, /GROUP BY `d_r`/)
  assert.match(sqlOf(converter('SUMX(VALUES(D[r]), [S])'), "'F'[t]"), /GROUP BY `f_t`, `d_r`/)
  assert.match(sqlOf(converter('COUNTROWS(VALUES(F[t]))')), /COUNT\(DISTINCT/)
})

test('medida com valor sem registros mostra todos os itens, e só os filtros da própria tabela os encurtam', () => {
  const tela = `FILTER(KEEPFILTERS(VALUES('D'[g])), 'D'[g] = "x")`
  assert.match(sqlOf(converter('COALESCE([S], 0)'), `'D'[r], ${tela}`), /SELECT `d_r` FROM `c`\.`s`\.`base_d` WHERE .*= 'x'\)? UNION/)
  const fato = sqlOf(converter('COALESCE([S], 0)'), `'F'[t], ${tela}`)
  assert.match(fato, /\(SELECT DISTINCT `f_t` FROM `c`\.`s`\.`base_f`\) AS g1/)
  const item = converter('COALESCE([S], 0)').query(`EVALUATE\nSUMMARIZECOLUMNS('D'[r], "v1", 'F'[M])`)
  assert.equal(item.everyItem, true); assert.equal(item.metricView, undefined)
})

test('valor escolhido na tela entra no filtro do CALCULATE', () => {
  const sql = sqlOf(converter('VAR S = SELECTEDVALUE(X[z], "nada") RETURN CALCULATE([S], D[r] = S)'))
  assert.match(sql, /AS escolhido\d+ FROM/)
  assert.match(sql, /`d_r`.*= .*escolhido\d+/)
  assert.equal(/\uE001/.test(sql), false)
})

test('FORMAT segue o idioma do modelo e nunca devolve vazio', () => {
  const sql = sqlOf(comCalendario('FORMAT([S], "R$ #,##0.00")'))
  assert.match(sql, /FORMAT_NUMBER\(ABS\(.*\), 2\), ',\.', '\.,'\)/)
  assert.match(sql, /IS NULL THEN ''/)
  for (const wrong of ['FORMAT([S], "Currency")', 'FORMAT([S], "#,##0;(#,##0)")', 'FORMAT(MAX(C[dia]), "mmm/yy")']) assert.equal(comCalendario(wrong).measures[0]!.status, 'not-converted', wrong)
})

test('código sem par em um relacionamento inativo também cria a linha vazia do cadastro', () => {
  const sql = sqlOf(converter('RANKX(ALLSELECTED(D[r]), [S])', [link('F.k', 'D.k'), link('F.k2', 'D.k', { isActive: false })]), "'D'[r]")
  assert.match(sql, /LEFT ANTI JOIN `c`\.`s`\.`base_d`/)
})

test('calendário feito por fórmula no Power Query vira uma sequência de dias no Databricks', () => {
  const lido = (expression: string, sourceType = 'm') => {
    const model = { culture: 'pt-BR', measureReferences: [], roles: [], relationships: [], expressions: [{ name: 'AnoBase', kind: 'm', expression: '2026 meta [IsParameterQuery=true]' }],
      tables: [{ name: 'C', isHidden: false, measures: [], sources: [], columns: [{ name: 'Data', dataType: 'dateTime', isHidden: false, sourceColumn: 'Data' }, { name: 'Mes', dataType: 'string', isHidden: false, sourceColumn: 'Mes' }], partitions: [{ name: 'C', mode: 'import', sourceType, expression }] }] } as unknown as PowerBIReportSpec['model']
    return traceDatabricksLineage(model).tables[0]!
  }
  const calendario = (limite: string) => `let Inicio = #date(AnoBase - 1, 1, 1), Fim = ${limite}, Dias = List.Dates(Inicio, Duration.Days(Fim - Inicio) + 1, #duration(1, 0, 0, 0)), Base = Table.FromList(Dias, Splitter.SplitByNothing(), type table [Data = date]), Nomes = {"jan", "fev"}, Fim2 = Table.AddColumn(Base, "Mes", each Nomes{Date.Month([Data]) - 1}, type text) in Fim2`
  const table = lido(calendario('#date(AnoBase, 12, 31)'))
  assert.equal(table.status, 'power-bi-only')
  assert.match(table.from!, /EXPLODE\(SEQUENCE\(MAKE_DATE\(\(2026 - 1\), 1, 1\)/)
  assert.match(JSON.stringify(table.columns), /ELEMENT_AT\(ARRAY\('jan', 'fev'\)/)
  assert.equal(lido(calendario('List.Max(Outra[Data])')).status, 'unresolved')
})

test('data relativa é fixada no dia da leitura', () => {
  const now = Date
  const soma = (value: Json, amount: number, unit: number) => ({ DateAdd: { Expression: value, Amount: amount, TimeUnit: unit } }), dia = (value: Json) => ({ DateSpan: { Expression: value, TimeUnit: 0 } })
  const data = { Column: { Expression: origem, Property: 'Data' } }
  const filtro = (lower: Json) => ({ name: 'r', field: { Column: { Expression: { SourceRef: { Entity: 'Calendario' } }, Property: 'Data' } }, type: 'RelativeDate', filter: { Version: 2, From: [{ Name: 'a', Entity: 'Calendario', Type: 0 }], Where: [{ Condition: { Between: { Expression: data, LowerBound: lower, UpperBound: dia({ Now: {} }) } } }] } })
  const fixo = new Date(2026, 11, 31, 10)
  globalThis.Date = class extends now { constructor(...args: unknown[]) { super(...(args.length ? args : [fixo]) as [number]) } } as DateConstructor
  try {
    const { check } = lido(filtrar('lojas', [filtro(dia(soma(soma({ Now: {} }, 1, 0), -3, 2)))]), 'regional/lojas')
    // Últimos três meses em 31/12/2026: soma um dia, recua três meses.
    assert.match(check!.dax, />= DATE\(2026, 10, 1\) && 'Calendario'\[Data\] < DATE\(2027, 1, 1\)/)
    // Relatório publicado: às 22h de Brasília, o serviço já está no dia seguinte. O dia não muda no meio da execução.
    useServiceDay(new now('2027-01-01T01:00:00Z'))
    const servico = lido(filtrar('lojas', [filtro(dia(soma(soma({ Now: {} }, 1, 0), -3, 2)))]), 'regional/lojas').check!
    assert.match(servico.dax, />= DATE\(2026, 10, 2\) && 'Calendario'\[Data\] < DATE\(2027, 1, 2\)/)
    assert.match(JSON.stringify(servico), /calculado em 01\/01\/2027, dia em UTC/)
  } finally { useServiceDay(null); globalThis.Date = now }
})
