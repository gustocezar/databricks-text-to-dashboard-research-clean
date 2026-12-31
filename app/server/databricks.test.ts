import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import type { PowerBIReportSpec } from '../shared/powerbi'
import { lojaAmpliada } from '../scripts/build-databricks-example.mjs'
import { parseDax } from './dax-expression'
import { buildGenieCertification, buildGenieSpace, certifiedChecks, labelGenieAnswer } from './databricks-genie'
import { traceDatabricksLineage } from './databricks-lineage'
import { compareWithPowerBI, DatabricksPlanError, planDatabricks, type DatabricksPlan, type TableResult } from './databricks-plan'
import { renderDatabricksReport } from './databricks-report'
import { DatabricksConverter } from './databricks-sql'
import { loadPowerBISource, planPowerBIChecks } from './powerbi-homologation'
import { parseDataModelSchema } from './powerbi-model'

const target = { catalog: 'loja_ficticia', schema: 'power_bi' }
const source = (origin: 'importada' | 'databricks', change: (files: Map<string, string>) => void = () => {}) => {
  const files = lojaAmpliada(origin)
  change(files)
  return loadPowerBISource(zipSync(Object.fromEntries([...files].map(([path, content]) => [path, strToU8(content)]))), 'loja.zip')
}
const planOf = (input: ReturnType<typeof source>) => planDatabricks(input.spec, planPowerBIChecks(input), target)
const plan = planOf(source('databricks'))
const measure = (name: string, from: DatabricksPlan = plan) => from.measures.find((item) => item.name === name)!
const check = (id: string, from: DatabricksPlan = plan) => from.checks.find((item) => item.id === id)!

type Model = PowerBIReportSpec['model']
const column = (name: string, dataType = 'int64', expression?: string) => ({ name, dataType, sourceColumn: expression ? undefined : name, expression, isHidden: false })
const origin = (table: string) => `let F = Databricks.Catalogs("h", "p", []), C = F{[Name="c",Kind="Database"]}[Data], S = C{[Name="s",Kind="Schema"]}[Data], T = S{[Name="${table}",Kind="Table"]}[Data] in T`
const small = (measures: Record<string, string>, change: Partial<Model['relationships'][number]> = {}): Model => ({
  tables: [
    { name: 'F', isHidden: false, columns: [column('k'), column('v', 'decimal'), column('t', 'string'), column('u', 'string'), column('d', 'dateTime')], measures: Object.entries(measures).map(([name, expression]) => ({ name, expression })), partitions: [{ name: 'F', mode: 'import', sourceType: 'm', expression: origin('f') }], sources: [] },
    { name: 'D', isHidden: false, columns: [column('k'), column('r', 'string')], measures: [], partitions: [{ name: 'D', mode: 'import', sourceType: 'm', expression: origin('d') }], sources: [] },
  ],
  relationships: [{ name: 'r', fromTable: 'F', fromColumn: 'k', toTable: 'D', toColumn: 'k', crossFilteringBehavior: 'não informado', isActive: true, ...change }],
  roles: [],
})
const convert = (expression: string, change = {}) => new DatabricksConverter(small({ M: expression }, change), target).measures[0]!

test('leitor de DAX respeita precedência, nomes com aspas, comentários e VAR', () => {
  assert.deepEqual(parseDax('1 + 2 * 3'), { kind: 'binary', operator: '+', left: { kind: 'number', value: '1' }, right: { kind: 'binary', operator: '*', left: { kind: 'number', value: '2' }, right: { kind: 'number', value: '3' } } })
  assert.deepEqual(parseDax("SUM('Tabela d''Água'[Valor ]] x]) -- comentário"), { kind: 'call', name: 'SUM', args: [{ kind: 'column', table: "Tabela d'Água", name: 'Valor ] x' }] })
  assert.equal(parseDax('VAR a = 1 VAR b = a RETURN a + b').kind, 'block')
  for (const wrong of ['SUM(', '1 +', 'VAR a = 1', 'SUM(x) y', '§']) assert.throws(() => parseDax(wrong))
})

test('linhagem liga a medida à coluna física, mesmo com renomeação e consulta SQL', () => {
  assert.deepEqual(measure('Receita').sources, ['loja_ficticia.vendas.fato_vendas.vl_venda'])
  assert.deepEqual(plan.visuals.find((item) => item.id === 'regional/porte')!.sources, ['loja_ficticia.vendas.dim_calendario.sg_mes', 'loja_ficticia.vendas.fato_vendas.vl_venda'])
  assert.deepEqual(plan.tables.find((item) => item.table === 'Lojas')!.columns['Região'], { sql: '`Região`', source: 'loja_ficticia.vendas.dim_loja.ds_regiao' })
  assert.equal(plan.tables.find((item) => item.table === 'Metas por Categoria')!.status, 'power-bi-only')
  // O filtro do Power Query muda o número: precisa ir junto.
  assert.match(plan.baseViews.find((item) => item.base === 'Vendas')!.sql!, /WHERE NOT \(`fl_cancelada` <=> 'S'\)/)
})

test('etapa de origem sem tradução bloqueia a medida em vez de ser ignorada', () => {
  const steps = ['Table.Group(Tabela, {"k"}, {})', 'Table.SelectRows(Tabela, each Text.Contains([x], "a"))', 'Table.Distinct(Tabela)', 'Table.AddColumn(Tabela, "z", each 1)']
  for (const step of steps) {
    const input = source('databricks', (files) => { const path = 'LojaFicticia.SemanticModel/definition/tables/Produtos.tmdl'; files.set(path, files.get(path)!.replace(/Renomeada = Table\.RenameColumns.*/, `Renomeada = ${step}`)) })
    const result = planOf(input)
    assert.equal(result.tables.find((item) => item.table === 'Produtos')!.status, 'unresolved', step)
    assert.equal(measure('Receita', result).status, 'not-converted')
  }
  const typed = planOf(source('importada'))
  assert.match(typed.tables.find((item) => item.table === 'Vendas')!.reason!, /digitados no Power BI/)
  assert.ok(typed.checks.every((item) => !item.sql))
  const parameter = small({ M: 'SUM(F[v])' }); parameter.tables[0]!.partitions[0]!.expression = origin('f').replace('Name="s"', 'Name=Esquema')
  assert.equal(traceDatabricksLineage(parameter).tables[0]!.status, 'unresolved')
})

test('medidas são convertidas, limitadas a SQL ou recusadas com motivo', () => {
  const status = Object.fromEntries(plan.measures.map((item) => [item.name, item.status]))
  assert.deepEqual(status, {
    Receita: 'converted', Pedidos: 'converted', 'Ticket Médio': 'converted', '% da Meta': 'converted', 'Receita do Balcão': 'converted', 'Preço Médio de Tabela': 'converted', 'Produtos Vendidos': 'converted', 'Diferença Grandes e Balcão': 'converted',
    'Receita de Grandes': 'sql-only', Situação: 'sql-only', 'Receita Acumulada no Ano': 'sql-only', 'Receita do Ano Anterior': 'sql-only', '% do Total': 'sql-only', 'Posição da Loja': 'sql-only',
  })
  assert.ok(plan.measures.every((item) => item.status === 'converted' || item.reason))
  assert.equal(plan.metricViews.length, 1)
  assert.doesNotMatch(plan.metricViews[0]!.sql, /Receita de Grandes|Acumulada|Ano Anterior|% do Total|Posição/)
  assert.equal(plan.checks.filter((item) => item.kind === 'visual' && item.sql && item.metricView).length, 11)
})

test('regras do DAX sobre vazio, maiúsculas e contagem são preservadas', () => {
  assert.equal(convert('COUNTROWS(F)').sql, 'NULLIF(COUNT(1), 0)')
  assert.match(convert('SUM(F[v]) + COUNTROWS(F)').sql!, /IS NULL AND .* IS NULL THEN NULL ELSE COALESCE/)
  assert.match(convert('CALCULATE(SUM(F[v]), KEEPFILTERS(F[t] = "ABC"))').sql!, /FILTER \(WHERE LOWER\(RTRIM\(COALESCE\(`f_t`, ''\)\)\) = 'abc'\)/)
  assert.match(convert('DISTINCTCOUNT(F[t])').sql!, /IS NULL THEN 1/)
  assert.match(convert('SUMX(F, IF(NOT F[t] = "x", F[v], 0))').sql!, /CASE WHEN NOT COALESCE/)
})

test('decimal fixo dividido por inteiro ou aproximado é arredondado em quatro casas, como no Power BI', () => {
  const model = (expression: string) => { const item = small({ M: expression }); item.tables[0]!.columns.push(column('x', 'double')); return new DatabricksConverter(item, target).measures[0]! }
  for (const expression of ['DIVIDE(SUM(F[v]), COUNTROWS(F))', 'DIVIDE(SUM(F[v]), SUM(F[x]))', 'SUMX(F, DIVIDE(F[v], F[k]))']) assert.match(model(expression).sql!, /AS DECIMAL\(19,4\)\)/, expression)
  for (const expression of ['DIVIDE(SUM(F[v]), SUM(F[v]))', 'DIVIDE(SUM(F[x]), COUNTROWS(F))', 'DIVIDE(COUNTROWS(F), SUM(F[k]))']) assert.doesNotMatch(model(expression).sql!, /DECIMAL/, expression)
  for (const expression of ['SUM(F[v]) + SUM(F[x])', 'SUMX(F, F[v] * 0.9)', 'IF(COUNTROWS(F) > 1, SUM(F[v]), SUM(F[x]))']) assert.match(model(expression).reason!, /mistura número decimal fixo/, expression)
  assert.match(model('AVERAGE(F[v])').reason!, /média de um número decimal fixo/)
  assert.equal(model('AVERAGE(F[x])').status, 'converted')
})

test('fórmulas arriscadas não são aproximadas', () => {
  for (const [expression, reason] of [
    ['SUMX(F, [M2])', /coluna não encontrada/], ['CALCULATE(SUM(F[v]), F)', /tabela como filtro/], ['CALCULATE(SUM(F[v]), FILTER(D, D[r] = "a"))', /./],
    ['CALCULATE(SUM(F[v]), USERELATIONSHIP(F[k], D[k]))', /./], ['ISFILTERED(D[r])', /selecionado/], ['DISTINCTCOUNT(D[r])', /linha vazia/], ['SUM(F[t])', /não é número/], ['[M]', /círculo/], ['EXTERNALMEASURE("x")', /EXTERNALMEASURE/], ['F[v]', /fora de uma agregação/],
  ] as const) { const result = convert(expression); assert.equal(result.status, 'not-converted', expression); assert.match(result.reason!, reason, expression) }
  assert.equal(convert('SUM(F[v])', { isActive: false }).status, 'converted')
})

test('CALCULATE que troca filtro descarta só o filtro da mesma coluna, ou é recusado', () => {
  const converter = new DatabricksConverter(small({ M: 'CALCULATE(SUM(F[v]), F[t] = "a")' }), target)
  const filter = (name: string, value: string) => `FILTER(KEEPFILTERS(VALUES(${name})), ${name} = "${value}")`
  const query = (args: string) => converter.query(`EVALUATE\nSUMMARIZECOLUMNS(${args}, "v1", 'F'[M])`)
  const swapped = query(filter("'F'[t]", 'b')).sql
  assert.match(swapped, /= 'a'/); assert.doesNotMatch(swapped, /= 'b'/)
  assert.match(query(filter("'D'[r]", 'b')).sql, /WHERE LOWER\(RTRIM\(COALESCE\(`d_r`, ''\)\)\) = 'b'/)
  // Trocada pela medida, a coluna deixa de separar o cálculo: todas as linhas mostram o mesmo número.
  assert.match(query("'F'[t]").sql, /CROSS JOIN b1|JOIN b1/)
  // Filtros da mesma tabela valem juntos: o que sobra são só os valores de `u` que existem com `t` = b.
  assert.match(query(`${filter("'F'[t]", 'b')}, ${filter("'F'[u]", 'c')}`).sql, /EXISTS \(SELECT 1 FROM \(SELECT `f_u` AS n1 FROM .* WHERE .*= 'b'.* AND .*= 'c'.*\) AS juntos WHERE juntos\.n1 <=> `f_u`\)/)
})

test('acumulado, ano anterior, % do total e posição saem em consultas próprias', () => {
  const sqlOf = (id: string) => check(id).sql!
  const accumulated = sqlOf('medidas/calendario_mes/receita_acumulada_no_ano')
  assert.match(accumulated, /TRUNC\(MAX\(`calendario_data`\), 'YEAR'\)/)
  assert.match(accumulated, /ON f\.`calendario_data` BETWEEN p\.inicio AND p\.fim/)
  const previous = sqlOf('medidas/calendario_ano/receita_do_ano_anterior')
  // Cada dia vai ao mesmo dia do ano anterior, e só os dois últimos dias de fevereiro juntos chegam ao dia 29.
  assert.match(previous, /ADD_MONTHS\(/)
  assert.match(previous, /RANGE BETWEEN 1 PRECEDING/)
  assert.doesNotMatch(previous, /raise_error/)
  // O denominador perde a chave de Produtos, mas mantém as outras.
  assert.match(sqlOf('medidas/produtos_categoria/pct_do_total'), /b2 AS \(\n {2}SELECT SUM\(`vendas_valor`\) AS a1\n {2}FROM \S+\n\)/)
  assert.match(sqlOf('medidas/lojas_regiao/pct_do_total'), /CAST\(b1\.a1 AS DOUBLE\) \/ NULLIF\(b1\.a1, 0\)/)
  const position = sqlOf('medidas/lojas_loja/posicao_da_loja')
  assert.match(position, /RANK\(\) OVER \(ORDER BY v DESC\)/)
  assert.match(position, /base_lojas` UNION SELECT/)
  assert.ok(plan.baseViews.some((view) => view.base === 'Lojas' && view.sql) && plan.baseViews.some((view) => view.base === 'Calendario' && view.sql))
  // Sozinhas: um erro do Power BI em um recorte não derruba as outras medidas.
  assert.ok(plan.checks.filter((item) => item.kind === 'measure' && item.values.length > 1).every((item) => !/Acumulada|Ano Anterior|% do Total|Posição/.test(item.dax)))
  // Separada por outra coluna, a posição compara a linha com cada loja daquela mesma linha.
  assert.match(sqlOf('medidas/lojas_regiao/posicao_da_loja'), /LEFT JOIN valores AS outros ON outros\.`lojas_regiao` <=> g\.`lojas_regiao`/)
  assert.ok(plan.checks.every((item) => !item.metricView || !/Acumulada|Ano Anterior|% do Total|Posição/.test(item.dax)))
})

test('mudança de contexto que não dá para garantir continua recusada', () => {
  const model = (expression: string, change: (item: Model) => void = () => {}) => {
    const item = small({ M: expression, S: 'SUM(F[v])' })
    item.tables.push({ name: 'C', isHidden: false, columns: [column('dia', 'dateTime'), column('ano')], measures: [], partitions: [{ name: 'C', mode: 'import', sourceType: 'm', expression: origin('c') }], sources: [] })
    item.relationships.push({ name: 'c', fromTable: 'F', fromColumn: 'd', toTable: 'C', toColumn: 'dia', crossFilteringBehavior: 'não informado', isActive: true })
    change(item)
    return new DatabricksConverter(item, target)
  }
  const first = (expression: string, change?: (item: Model) => void) => model(expression, change).measures[0]!
  for (const expression of ['TOTALYTD([S], C[dia])', 'TOTALQTD([S], C[dia])', 'CALCULATE([S], DATESMTD(C[dia]))', 'CALCULATE([S], SAMEPERIODLASTYEAR(C[dia]))', 'CALCULATE([S], REMOVEFILTERS(D[r]))', 'CALCULATE([S], ALL(D), D[r] = "a")', 'RANKX(ALL(D[r]), [S])', 'CALCULATE([S], DATEADD(C[dia], -1, MONTH))', 'CALCULATE([S], ALLEXCEPT(D, D[r]))']) assert.equal(first(expression).status, 'sql-only', expression)
  for (const [expression, reason] of [
    ['TOTALYTD([S], C[dia], "30/6")', /opções/], ['TOTALYTD([S], F[d])', /não é a data do relacionamento/], ['TOTALYTD(CALCULATE([S], SAMEPERIODLASTYEAR(C[dia])), C[dia])', /dentro de outra/], ['CALCULATE(TOTALYTD([S], C[dia]), C[ano] = 2026)', /outro filtro do calendário/],
    ['CALCULATE([S], ALL())', /todos os filtros/], ['CALCULATE([S], ALLCROSSFILTERED(D))', /ALLCROSSFILTERED/],
    ['RANKX(ALL(D), [S])', /única coluna/], ['RANKX(ALL(D[r]), [S], , ASC)', /./], ['RANKX(ALL(D[r]), DIVIDE([S], COUNTROWS(F)))', /aproximado/], ['CALCULATE(RANKX(ALL(D[r]), [S]), F[t] = "a")', /dentro de outra mudança/], ['RANKX(ALL(C[ano]), CALCULATE([S], ALL(D)))', /muda filtros/],
  ] as const) { const result = first(expression); assert.equal(result.status, 'not-converted', expression); assert.match(result.reason!, reason, expression) }
  const sorted = (item: Model) => { item.tables[1]!.columns[1]!.sortByColumn = 'k' }
  for (const expression of ['CALCULATE([S], ALL(D[r]))', 'RANKX(ALL(D[r]), [S])']) assert.match(first(expression, sorted).reason!, /ordenada por outra coluna/)
  const double = (item: Model) => { item.tables[0]!.columns[1]!.dataType = 'double' }
  assert.match(first('RANKX(ALL(D[r]), [S])', double).reason!, /aproximado/)
  const query = (converter: DatabricksConverter, args: string) => converter.query(`EVALUATE\nSUMMARIZECOLUMNS(${args}, "v1", 'F'[M])`)
  // Só uma coluna de D é liberada: a outra continua separando o cálculo, e o visual mostra os itens do cadastro, mesmo sem registros.
  const share = query(model('DIVIDE([S], CALCULATE([S], ALL(D[r])))'), "'D'[r], 'D'[k]").sql
  assert.match(share, /GROUP BY `d_k`\n/)
  assert.match(query(model('CALCULATE([S], ALL(D))'), "'D'[r]").sql, /SELECT `d_r` FROM `loja_ficticia`\.`power_bi`\.`base_d` UNION SELECT `d_r` FROM `loja_ficticia`\.`power_bi`\.`base_f`/)
})

test('regra de acesso por linha entra na visão, e sem tradução a visão não é gerada', () => {
  assert.match(plan.baseViews.find((item) => item.base === 'Vendas')!.sql!, /is_account_group_member\('pbi_regional_sul'\) AND LOWER\(RTRIM\(COALESCE\(`lojas_regiao`, ''\)\)\) = 'sul'/)
  const blocked = planOf(source('databricks', (files) => { const path = 'LojaFicticia.SemanticModel/definition/roles/Regional Sul.tmdl'; files.set(path, files.get(path)!.replace('Lojas[Região] = "Sul"', 'Lojas[Região] = USERPRINCIPALNAME()')) }))
  assert.equal(blocked.metricViews.length, 0)
  assert.ok(blocked.checks.every((item) => !item.sql))
  assert.match(blocked.baseViews[0]!.reason!, /regra de acesso não foi convertida/)
})

test('regra de acesso que não foi lida por inteiro impede a visão, em vez de sumir', () => {
  const folder = 'LojaFicticia.SemanticModel/definition', role = `${folder}/roles/Regional Sul.tmdl`
  const rule = 'Lojas[Região] = "Sul"', head = "role 'Regional Sul'\n\tmodelPermission: read\n\n"
  const view = (change: (files: Map<string, string>) => void) => { const input = source('databricks', change); return { view: planOf(input).baseViews.find((item) => item.base === 'Vendas'), model: input.spec.model } }
  const written = (content: string) => (files: Map<string, string>) => { files.set(role, content) }
  const move = (path: string) => (files: Map<string, string>) => { const content = files.get(role)!; files.delete(role); files.set(path, `${files.get(path) ?? ''}\n${content}`) }
  const lost: Record<string, (files: Map<string, string>) => void> = {
    'texto que não é TMDL': written('%%%'), vazio: written(''),
    'recuo com espaços, que o leitor não aceita': written(`role 'Regional Sul'\n    modelPermission: read\n\n    tablePermission Lojas = ${rule}\n`),
    'dois papéis no mesmo arquivo': written(`role A\n\tmodelPermission: read\n\n${head}\ttablePermission Lojas = ${rule}\n`),
    'permissão sem tabela': written(`${head}\ttablePermission = ${rule}\n`),
    'permissão sem regra nem bloqueio': written(`${head}\ttablePermission Lojas\n\t\tfilterExpression: ${rule}\n`),
    'papel fora da pasta': move(`${folder}/Regional Sul.tmdl`), 'papel dentro do modelo': move(`${folder}/model.tmdl`),
    'relacionamentos ilegíveis': (files) => { files.set(`${folder}/relationships.tmdl`, '%%%') },
  }
  // Antes, estas formas viravam um papel sem filtro, e o grupo dele via todas as linhas.
  Object.assign(lost, {
    'linha desconhecida': written(`${head}\t:::nada\n`), 'permissão com nome trocado': written(`${head}\ttablePermissions Lojas = ${rule}\n`),
    'papel sem dizer que lê': written("role 'Regional Sul'\n"), 'linha desconhecida depois da regra': written(`${head}\ttablePermission Lojas = ${rule}\n\t\toutraCoisa: 1\n`),
    'filtro escrito como propriedade': written(`${head}\ttablePermission Lojas\n\t\tfilterExpression = ${rule}\n\t\tmetadataPermission: read\n`),
    'crases sem fechar': written(`${head}\ttablePermission Lojas = \`\`\`\n\t\t\t${rule}\n`),
  })
  for (const [name, change] of Object.entries(lost)) assert.match(view(change).view?.reason ?? 'visão gerada', /não foi lida por inteiro em .+\.tmdl/, name)
  // Sem papéis, um arquivo ilegível não vira problema de acesso.
  assert.equal(view((files) => { files.delete(role); files.set(`${folder}/relationships.tmdl`, '%%%') }).model.unreadSecurity, undefined)
  // Nem a tabela que faltou derruba o plano.
  assert.doesNotThrow(() => view((files) => { files.set(`${folder}/tables/Lojas.tmdl`, '%%%') }))
  // Formas válidas continuam aceitas, inclusive a regra em várias linhas com uma linha em branco no meio.
  for (const lines of [`\ttablePermission Lojas = ${rule}\n\n\tmember 'pessoa@exemplo.com' = user\n\n\tannotation A = 1\n`, `\ttablePermission Lojas =\n\t\t\t${rule}\n\n\t\t\t|| Lojas[Região] = "Norte"\n`, `\ttablePermission Lojas = \`\`\`\n\t\t\t${rule}\n\n\t\t\t|| Lojas[Região] = "Norte"\n\t\t\t\`\`\`\n`, `\ttablePermission Lojas = \`\`\`\n\t\t${rule}\n\t\t|| Lojas[Região] = "Norte"\n\t\t\`\`\`\n`, `\ttablePermission Lojas = ${rule}\n\t\tmetadataPermission: read\n\n\t\tannotation A =\n\t\t\t\tfilterExpression = 1\n\n\tmember 'pessoa@exemplo.com'\n\t\tidentityProvider = AzureAD\n`]) for (const end of ['\n', '\r\n']) {
    const read = view(written(`${head}${lines}`.replaceAll('\n', end)))
    assert.equal(read.model.unreadSecurity, undefined)
    assert.match(read.view!.sql!, /= 'sul'/)
    assert.equal(/= 'norte'/.test(read.view!.sql!), lines.includes('Norte'))
  }
  // No TMSL, uma permissão sem tabela também não some.
  const loose = parseDataModelSchema({ model: { tables: [], roles: [{ name: 'Sul', tablePermissions: [{ filterExpression: rule }] }] } })
  assert.deepEqual(loose.model.unreadSecurity, ['papel Sul'])
})

test('texto com espaço no fim na fórmula é recusado, em vez de nunca bater', () => {
  for (const rule of ['F[t] = "Sul "', 'F[t] <> "Sul "', 'F[t] IN { "Norte", "Sul " }']) assert.match(convert(`CALCULATE(SUM(F[v]), KEEPFILTERS(${rule}))`).reason ?? 'convertida', /termina em espaço/, rule)
  assert.equal(convert('CALCULATE(SUM(F[v]), KEEPFILTERS(F[t] = "Sul Leste"))').status, 'converted')
})

test('metric view só com medidas sai sem a seção de campos vazia', () => {
  const model = small({ M: 'SUM(F[v])' })
  model.relationships = []; model.tables = [{ ...model.tables[0]!, columns: model.tables[0]!.columns.filter((column) => column.name === 'v') }]
  assert.doesNotMatch(new DatabricksConverter(model, target).metricView('F')!, /fields:/)
})

test('dois cifrões em uma fórmula não encerram o texto da metric view', () => {
  const view = new DatabricksConverter(small({ M: 'SUM(F[v]) /* $$$ */' }), target).metricView('F')!
  assert.equal(view.split('$$').length, 3)
})

test('tabela tem a linha de Total conferida à parte, a não ser que ela esteja desligada', () => {
  const totals = (value?: string) => planOf(source('databricks', (files) => {
    const path = [...files.keys()].find((item) => item.endsWith('regional/visuals/lojas/visual.json'))!, root = JSON.parse(files.get(path)!)
    if (value) root.visual.objects = { ...root.visual.objects, total: [{ properties: { totals: { expr: { Literal: { Value: value } } } } }] }
    files.set(path, JSON.stringify(root))
  })).checks.filter((check) => check.visual === 'regional/lojas')
  const [total, ...rest] = totals()
  assert.equal(rest.length, 0)
  assert.deepEqual([total!.keys, total!.values.length, Boolean(total!.sql)], [[], 3, true])
  assert.equal(totals('true').length, 1)
  assert.equal(totals('false').length, 0)
})

test('texto vazio e sem valor são chaves diferentes na comparação', () => {
  const item = plan.checks.find((entry) => entry.sql && entry.keys.length === 1 && entry.values.length === 1)!
  const run = (rows: TableResult['rows']) => ({ engine: 'teste', results: [{ id: item.id, columns: 2, rows }] })
  const verdict = (left: TableResult['rows'], right: TableResult['rows']) => compareWithPowerBI(plan, { powerbi: run(left), sql: run(right) }).find((entry) => entry.id === item.id)!.routes.sql.status
  assert.equal(verdict([['', 1]], [[null, 1]]), 'divergent')
  assert.equal(verdict([['', 1], [null, 2]], [[null, 2], ['', 1]]), 'passed')
})

test('tabela ou coluna bloqueada para um papel não aparece em nenhuma visão', () => {
  const role = 'LojaFicticia.SemanticModel/definition/roles/Regional Sul.tmdl'
  const withRole = (lines: string[]) => source('databricks', (files) => { files.set(role, ["role 'Regional Sul'", '\tmodelPermission: read', '', ...lines].join('\n')) })
  const rule = '\ttablePermission Lojas = Lojas[Região] = "Sul"'
  const table = withRole([rule, '', '\ttablePermission Produtos', '\t\tmetadataPermission: none'])
  assert.deepEqual(table.spec.model.roles[0]!.permissions.map((item) => [item.table, item.blocked]), [['Lojas', undefined], ['Produtos', ['*']]])
  assert.match(planOf(table).baseViews.find((item) => item.base === 'Vendas')!.reason!, /Regional Sul não pode ver a tabela Produtos/)
  for (const line of ["\t\tcolumnPermission 'Região' = none", '\t\tcolumnPermission Região\n\t\t\tmetadataPermission: none']) {
    const column = withRole([rule, '', line])
    assert.deepEqual(column.spec.model.roles[0]!.permissions[0]!.blocked, ['Região'])
    const result = planOf(column)
    assert.match(result.baseViews.find((item) => item.base === 'Vendas')!.reason!, /não pode ver Lojas\[Região\]/)
    assert.equal(result.metricViews.length, 0)
  }
  const views = (change: (model: Model) => void) => { const model = small({ M: 'SUM(F[v])' }); change(model); const converter = new DatabricksConverter(model, target); return () => converter.baseView('F') }
  assert.throws(views((model) => { model.roles.push({ name: 'P', permissions: [], noRead: true }) }), /não pode ler o modelo/)
  assert.throws(views((model) => { model.roles.push({ name: 'P', permissions: [] }); model.relationships[0]!.securityFilteringBehavior = 'bothDirections' }), /aplica a regra de acesso de outra forma/)
  // A regra de outra tabela de fatos chega pela dimensão em comum: também não dá para gerar a visão.
  const shared = (securityFilteringBehavior?: string) => views((model) => {
    model.tables.push({ ...model.tables[0]!, name: 'G', measures: [] }); model.relationships.push({ ...model.relationships[0]!, name: 'g', fromTable: 'G', ...(securityFilteringBehavior ? { securityFilteringBehavior } : {}) })
    model.roles.push({ name: 'P', permissions: [{ table: 'G', filterExpression: 'G[t] = "a"' }] })
  })
  assert.throws(shared('bothDirections'), /aplica a regra de acesso de outra forma/)
  assert.doesNotThrow(shared())
  // Uma tabela que a visão não usa não impede a visão.
  assert.doesNotThrow(views((model) => { model.roles.push({ name: 'P', permissions: [{ table: 'Outra', filterExpression: '', blocked: ['*'] }] }) }))
})

test('chave de texto liga sem diferenciar maiúsculas nem espaços no fim, e a verificação usa a mesma regra', () => {
  const model = small({ M: 'SUM(F[v])' })
  for (const table of model.tables) table.columns[0]!.dataType = 'string'
  const converter = new DatabricksConverter(model, target)
  assert.match(converter.baseView('F'), /ON LOWER\(RTRIM\([^)]+\)\) = LOWER\(RTRIM\([^)]+\)\)/)
  assert.doesNotMatch(new DatabricksConverter(small({ M: 'SUM(F[v])' }), target).baseView('F'), /RTRIM/)
})

test('total de uma tabela sem ligação não vira SQL inválido quando a fórmula filtra pela dimensão', () => {
  const model = (expression: string) => {
    const item = small({ M: expression })
    item.tables.push({ name: 'G', isHidden: false, columns: [column('g', 'decimal'), column('k')], measures: [], partitions: [{ name: 'G', mode: 'import', sourceType: 'm', expression: origin('g') }], sources: [] })
    item.relationships.push({ name: 'g', fromTable: 'G', fromColumn: 'k', toTable: 'D', toColumn: 'k', crossFilteringBehavior: 'não informado', isActive: true })
    return new DatabricksConverter(item, target).measures[0]!
  }
  const result = model('DIVIDE(SUM(F[v]), CALCULATE(SUM(G[g]), D[r] = "a"))')
  assert.notEqual(result.status, 'converted'); assert.ok(result.reason)
  const flag = small({ M: 'COUNT(F[b])' }); flag.tables[0]!.columns.push(column('b', 'boolean'))
  assert.match(new DatabricksConverter(flag, target).measures[0]!.reason!, /COUNT em um campo verdadeiro ou falso/)
})

test('troca de tipo com formato de país bloqueia a origem; sem cultura ou só com texto, não', () => {
  const status = (step: string) => { const model = small({ M: 'SUM(F[v])' }); model.tables[0]!.partitions[0]!.expression = origin('f').replace(' in T', `, U = ${step} in U`); return traceDatabricksLineage(model).tables[0]! }
  const local = status('Table.TransformColumnTypes(T, {{"v", type number}}, "pt-BR")')
  assert.equal(local.status, 'unresolved'); assert.match(local.reason!, /formato de país/)
  assert.notEqual(status('Table.TransformColumnTypes(T, {{"v", type number}})').status, 'unresolved')
  assert.notEqual(status('Table.TransformColumnTypes(T, {{"t", type text}}, "pt-BR")').status, 'unresolved')
})

test('primeiro e último de um texto seguem a ordem do alfabeto, sem diferenciar maiúsculas', () => {
  const converter = new DatabricksConverter(small({ Primeiro: 'MIN(F[t])', Ultimo: 'MAX(F[t])' }), target)
  const { sql } = converter.query(`EVALUATE\nSUMMARIZECOLUMNS('F'[k], "v1", 'F'[Primeiro], "v2", 'F'[Ultimo])`)
  assert.match(sql!, /MIN_BY\(`f_t`, `f_t` COLLATE UNICODE_CI\)/)
  assert.match(sql!, /MAX_BY\(`f_t`, `f_t` COLLATE UNICODE_CI\)/)
})

test('visual com campo que saiu do modelo não derruba a conversão dos outros', () => {
  const partial = planOf(source('databricks', (files) => { const path = [...files.keys()].find((item) => item.endsWith('/visuals/canais/visual.json'))!; files.set(path, files.get(path)!.replace('"Entity": "Vendas"', '"Entity": "Removida"')) }))
  assert.match(check('visaoGeral/canais', partial).reason!, /tabela não encontrada: Removida/)
  assert.ok(check('visaoGeral/categorias', partial).sql)
})

test('relatório ligado a modelo publicado pede o arquivo do modelo', () => {
  const input = source('databricks')
  assert.throws(() => planDatabricks({ ...input.spec, model: { tables: [], relationships: [], roles: [] } }, planPowerBIChecks(input), target), DatabricksPlanError)
})

const run = (results: TableResult[]) => ({ engine: 'teste', results })
test('comparação usa o Power BI como referência e nunca aprova o que não rodou', () => {
  const id = 'visaoGeral/canais'
  const powerbi = run([{ id, columns: 2, rows: [['Balcão', 101], ['Telefone', 100]] }])
  const outcome = (sql?: TableResult, genie?: TableResult, reference = powerbi) => compareWithPowerBI(plan, { powerbi: reference, ...(sql ? { sql: run([sql]) } : {}), ...(genie ? { genie: run([genie]) } : {}) }).find((item) => item.id === id)!.routes
  assert.equal(outcome({ id, columns: ['vendas_canal', 'v1'], rows: [['Telefone', '100'], ['Balcão', 101]] }).sql.status, 'passed')
  assert.equal(outcome({ id, columns: ['vendas_canal', 'v1'], rows: [['Telefone', 100], ['Balcão', 102]] }).sql.status, 'divergent')
  assert.equal(outcome({ id, columns: ['vendas_canal', 'v1'], rows: [['Telefone', 100]] }).sql.status, 'divergent')
  assert.equal(outcome({ id, columns: [], rows: [], error: 'falhou' }).sql.status, 'divergent')
  assert.equal(outcome().sql.status, 'pending')
  assert.equal(outcome({ id, columns: ['vendas_canal', 'v1'], rows: [] }, undefined, run([])).sql.status, 'pending')
  // Nenhuma linha dos dois lados não prova nada: não pode entrar no selo da Genie.
  const empty = outcome({ id, columns: ['vendas_canal', 'v1'], rows: [] }, undefined, run([{ id, columns: 2, rows: [] }])).sql
  assert.equal(empty.status, 'pending'); assert.match(empty.reason!, /nenhum número foi comparado/)
  const text = (value: string) => { const total = check('medidas/total').values.map((item) => item.name === 'Situação' ? value : 1); return { id: 'medidas/total', columns: total.length, rows: [total] } }
  const total = (value: string) => compareWithPowerBI(plan, { powerbi: run([text('Normal')]), sql: run([{ ...text(value), columns: check('medidas/total').values.map((_item, index) => `v${index + 1}`) }]) }).find((item) => item.id === 'medidas/total')!.routes.sql.status
  assert.deepEqual([total('Normal'), total('Alto')], ['passed', 'divergent'])
  // A Genie pode inverter colunas; com outro nome não há como saber o que é cada número.
  assert.equal(outcome(undefined, { id, columns: ['Pedidos', 'Canal'], rows: [[101, 'Balcão'], [100, 'Telefone']] }).genie.status, 'passed')
  assert.equal(outcome(undefined, { id, columns: ['total', 'Canal'], rows: [[101, 'Balcão'], [100, 'Telefone']] }).genie.status, 'pending')
  // Sem apelido, o Databricks real devolve `measure(pedidos)`. Outra conta com o mesmo nome dentro não vale.
  for (const name of ['measure(pedidos)', 'MEASURE(`pedidos`)', 'measure(metricas_vendas.pedidos)']) assert.equal(outcome(undefined, { id, columns: ['vendas_canal', name], rows: [['Balcão', 101], ['Telefone', 100]] }).genie.status, 'passed')
  assert.equal(outcome(undefined, { id, columns: ['vendas_canal', 'measure(pedidos)'], rows: [['Balcão', 101], ['Telefone', 99]] }).genie.status, 'divergent')
  assert.equal(outcome(undefined, { id, columns: ['vendas_canal', 'sum(pedidos)'], rows: [['Balcão', 101], ['Telefone', 100]] }).genie.status, 'pending')
})

test('Genie só recebe o que passou, no formato exigido, e o selo depende do SQL', () => {
  const ids = ['visaoGeral/canais', 'visaoGeral/receita', 'visaoGeral/pedidos']
  const results = ids.map((id): TableResult => ({ id, columns: [...check(id).keys.map((item) => item.id), 'v1'], rows: [[...check(id).keys.map(() => 'x'), 1]] }))
  const outcomes = compareWithPowerBI(plan, { powerbi: run(results.map((item) => ({ ...item, columns: item.rows[0]!.length }))), metricView: run(results) })
  const certified = certifiedChecks(plan, outcomes)
  assert.deepEqual(certified.map((item) => item.id).sort(), [...ids].sort())
  const space = JSON.parse(buildGenieSpace(plan, certified, ['Vendas[Canal] não é Teste']).serialized_space)
  assert.equal(space.version, 2)
  const questions = [...space.config.sample_questions, ...space.benchmarks.questions]
  assert.equal(new Set(questions.map((item: { id: string }) => item.id)).size, questions.length)
  for (const items of [space.config.sample_questions, space.instructions.example_question_sqls, space.benchmarks.questions]) {
    assert.ok(items.every((item: { id: string }) => /^[0-9a-f]{32}$/.test(item.id)))
    assert.deepEqual(items.map((item: { id: string }) => item.id), items.map((item: { id: string }) => item.id).sort())
  }
  assert.equal(space.instructions.text_instructions.length, 1)
  assert.match(space.instructions.text_instructions[0].content.join(''), /Posição da Loja/)
  assert.match(space.instructions.text_instructions[0].content.join(''), /sem nenhum filtro", não aplique nenhum deles/)
  // Um exemplo sem filtro entra no espaço e sai das provas.
  const semFiltro = plan.checks.find((item) => item.id === 'medidas/total/metric-view')!
  const comExemplo = JSON.parse(buildGenieSpace(plan, [...certified, semFiltro], []).serialized_space)
  const pergunta = (item: { question: string[] }) => /sem nenhum filtro/.test(item.question[0]!)
  assert.equal(comExemplo.instructions.example_question_sqls.filter(pergunta).length, 1)
  assert.equal(comExemplo.benchmarks.questions.filter(pergunta).length, 0)
  // O arquivo do aplicativo dá o mesmo selo que o plano completo e não carrega consultas DAX nem origens.
  const seal = buildGenieCertification(plan, certified, '2026-12-24T12:00:00.000Z')
  assert.doesNotMatch(JSON.stringify(seal), /SUMMARIZECOLUMNS|fato_vendas/)
  // O aplicativo só soma entre linhas as medidas cuja fórmula permite.
  assert.deepEqual(['receita', 'pedidos', 'ticket_medio', 'produtos_vendidos', 'pct_da_meta'].map((id) => seal.additive!.includes(id)), [true, true, false, false, false])
  for (const sql of [check('visaoGeral/canais').metricView, 'SELECT 1', undefined]) assert.deepEqual(labelGenieAnswer(seal, seal.checks, sql), labelGenieAnswer(plan, certified, sql))
  assert.equal(certifiedChecks(plan, compareWithPowerBI(plan, {})).length, 0)

  const trust = (sql?: string) => labelGenieAnswer(plan, certified, sql).trust
  const view = 'loja_ficticia.power_bi.metricas_vendas'
  assert.equal(trust(check('visaoGeral/canais').metricView), 'homologated')
  assert.equal(trust(`SELECT lojas_regiao, MEASURE(receita) AS total FROM ${view} WHERE calendario_ano = 2026 GROUP BY ALL ORDER BY total DESC LIMIT 3`), 'certified-measures')
  // O exemplo ensinado à Genie, com outro filtro, continua usando só medidas conferidas.
  const taught = check('visaoGeral/canais').metricView!, changed = taught.replaceAll('2026', '2025')
  assert.notEqual(changed, taught)
  assert.equal(trust(changed), 'certified-measures')
  assert.equal(trust(`${changed} ORDER BY v1 DESC LIMIT 5`), 'certified-measures')
  assert.equal(trust(changed.replace('MEASURE(`pedidos`)', 'SUM(`vendas_valor`)')), 'outside')
  assert.equal(trust(changed.replace('metricas_vendas', 'base_vendas')), 'outside')
  for (const tail of ['WHERE v1 > 10', 'WHERE v1 IS NOT NULL UNION ALL SELECT 1', 'WHERE v1 IS NOT NULL AND v1 IN (SELECT 1)', 'JOIN a.b.c WHERE v1 IS NOT NULL']) assert.equal(trust(`SELECT * FROM (SELECT MEASURE(receita) AS v1 FROM ${view}) ${tail}`), 'outside', tail)
  assert.equal(trust(`SELECT m.lojas_regiao, MEASURE(m.receita) FROM ${view} AS m GROUP BY m.lojas_regiao`), 'certified-measures')
  for (const sql of [
    undefined, '', `SELECT SUM(vendas_valor) FROM loja_ficticia.power_bi.base_vendas`, `SELECT MEASURE(receita) * 2 FROM ${view}`, `SELECT MEASURE(ticket_medio) FROM ${view}`, `SELECT lojas_regiao FROM ${view}`,
    `SELECT MEASURE(receita) FROM ${view} JOIN outra.x.y ON 1 = 1`, `SELECT MEASURE(receita) FROM ${view} WHERE lojas_loja IN (SELECT nome FROM a.b.c)`, `SELECT MEASURE(receita) FROM ${view} UNION ALL SELECT 1`,
    `WITH x AS (SELECT 1) SELECT MEASURE(receita) FROM ${view}`, `SELECT MEASURE(receita) FROM outro.power_bi.metricas_vendas`, `SELECT upper(lojas_regiao), MEASURE(receita) FROM ${view} GROUP BY 1`,
  ]) assert.equal(trust(sql), 'outside', sql)
})

test('relatório mostra onde rodou, não promete homologação e escapa textos', () => {
  const page = renderDatabricksReport({ ...plan, report: '<img src=x>' }, compareWithPowerBI(plan, {}), { engines: {}, generatedAt: 'hoje' })
  assert.match(page, /nada foi homologado/)
  assert.doesNotMatch(page, /<img|https?:\/\//)
  assert.match(page, /Só em SQL/)
  const refused = planOf(source('databricks', (files) => { const path = 'LojaFicticia.SemanticModel/definition/tables/Vendas.tmdl'; files.set(path, files.get(path)!.replace('RANKX(ALL(Lojas[Loja]), [Receita])', 'RANKX(ALL(Lojas), [Receita])')) }))
  assert.match(renderDatabricksReport(refused, compareWithPowerBI(refused, {}), { engines: {}, generatedAt: 'hoje' }), /Não convertida<\/span><small>classifica uma lista/)
})
