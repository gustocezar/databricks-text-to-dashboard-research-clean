import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { lojaAmpliada } from '../scripts/build-databricks-example.mjs'
import { analyzePowerBIArchive } from './powerbi'
import { applyUnityCatalog, buildEntityMap, summarizeEntityMap, unityQueries, type EntityMap } from './powerbi-entity-map'
import { renderEntityMap } from './powerbi-entity-map-html'
import { loadPowerBISource } from './powerbi-homologation'

const HOST = 'Databricks.Catalogs("host.interno", "/sql", [])'
const from = (table: string, catalog = '"c"', schema = '"s"') => `Fonte = ${HOST}, C = Fonte{[Name=${catalog},Kind="Database"]}[Data], S = C{[Name=${schema},Kind="Schema"]}[Data], T = S{[Name="${table}",Kind="Table"]}[Data]`
type Source = string | { type: string; expression?: string }
const table = (name: string, source: Source, extra: object = {}) => ({ name, columns: ['Id', 'Nome'].map((column) => ({ name: column, dataType: 'string', sourceColumn: column })), partitions: [{ name, mode: 'import', source: typeof source === 'string' ? { type: 'm', expression: source } : source }], ...extra })
const mapOf = (tables: object[], relationships: object[] = [], expressions: object[] = []) => buildEntityMap({ parts: [], spec: analyzePowerBIArchive(zipSync({ DataModelSchema: strToU8(JSON.stringify({ model: { name: 'Fictício', tables, relationships, expressions } })) }), 'ficticio.pbit') })
const entity = (map: EntityMap, name: string) => map.entities.find((item) => item.name === name)!
const origin = (source: Source, expressions: object[] = [], others: object[] = []) => entity(mapOf([table('X', source), ...others], [], expressions), 'X')

test('a origem no Unity Catalog é achada mesmo com etapas que a conversão não traduz', () => {
  for (const [source, expected] of [
    [`let ${from('t')} in T`, ['c.s.t']],
    [`let ${from('t')}, G = Table.Group(T, {"Id"}, {{"n", each Table.RowCount(_)}}) in G`, ['c.s.t']],
    [`let F = ${HOST}{[Name="c",Kind="Database"]}[Data]{[Name="s",Kind="Schema"]}[Data]{[Name="v",Kind="View"]}[Data] in F`, ['c.s.v']],
    [`let F = Value.NativeQuery(${HOST}{[Name="c",Kind="Database"]}[Data], "with a as (select * from s.t1) -- nota#(lf)select * from a join outro.s.t2 using (id)", null, [EnableFolding=true]) in F`, ['c.s.t1', 'outro.s.t2']],
  ] as const) {
    const found = origin(source)
    assert.deepEqual([...found.objects].sort(), [...expected], source)
    assert.equal(found.link, 'direct')
  }
  // Etapa desligada por comentário não conta como origem.
  assert.deepEqual(origin(`let ${from('t')} /* , S2 = Sql.Database("a", "b") */ in T`).others, [])
})

test('parâmetros, textos juntados e consultas auxiliares são seguidos', () => {
  const expressions = [
    { name: 'Ambiente', expression: '"prod" meta [IsParameterQuery=true, Type="Text"]' },
    { name: 'Base', expression: `let ${from('auxiliar', 'Ambiente')} in T` },
    { name: 'Esquema', expression: `let F = ${HOST}, C = F{[Name=Ambiente,Kind="Database"]}[Data], S = C{[Name="s",Kind="Schema"]}[Data] in S` },
  ]
  assert.deepEqual(origin(`let ${from('t', 'Ambiente')} in T`, expressions).objects, ['prod.s.t'])
  assert.deepEqual(origin('let A = Table.Distinct(Base) in A', expressions).objects, ['prod.s.auxiliar'])
  assert.deepEqual(origin('let T = Esquema{[Name="t",Kind="Table"]}[Data] in T', expressions).objects, ['prod.s.t'])
  assert.deepEqual(origin(`let q = "select * from " & Ambiente & ".s.t", F = Value.NativeQuery(${HOST}, q) in F`, expressions).objects, ['prod.s.t'])
  const dynamic = origin(`let ${from('t', 'BuscarCatalogo()')} in T`)
  assert.equal(dynamic.link, 'unknown')
  assert.match(dynamic.notes[0]!, /parâmetro ou uma função/)
  // Uma consulta que cita a si mesma não trava a leitura.
  assert.equal(origin('let A = Table.Distinct(X) in A').link, 'none')
})

test('cada tabela fica no grupo certo, com o motivo', () => {
  const map = mapOf([
    table('Vendas', `let ${from('vendas')} in T`, { measures: [{ name: 'Total', expression: 'COUNTROWS(Vendas)' }] }),
    table('Mista', `let ${from('metas')}, P = Excel.Workbook(File.Contents("metas.xlsx")), J = Table.NestedJoin(T, {"Id"}, P, {"Id"}, "n") in J`),
    table('Planilha', 'let F = Excel.Workbook(Web.Contents("https://exemplo.com/a.xlsx")) in F'),
    table('Banco', 'let F = Sql.Databases("srv"), D = F{[Name="erp"]}[Data], T = D{[Schema="dbo",Item="Clientes"]}[Data] in T'),
    table('Antiga', `let ${from('t', '"hive_metastore"')} in T`),
    table('Fluxo', 'let F = PowerPlatform.Dataflows(null) in F'),
    table('Digitada', 'let F = Table.FromRows(Json.Document(Binary.Decompress(Binary.FromText("abc", BinaryEncoding.Base64), Compression.Deflate)), {"Id"}) in F'),
    table('Direta', { type: 'entity' }),
    table('Calendario', { type: 'calculated', expression: 'CALENDAR(MIN(Vendas[Id]), MAX(Vendas[Id]))' }),
    table('Resumo', { type: 'calculated', expression: "SUMMARIZE(Calendario, 'Calendario'[Id], \"t\", [Total])" }),
    table('Anos', { type: 'calculated', expression: 'CALENDAR(DATE(2025,1,1), DATE(2025,12,31))' }),
    table('LocalDateTable_0a1b2c3d-0000-4000-8000-000000000000', { type: 'calculated', expression: 'Calendar(Date(2025,1,1), Date(2025,12,31))' }),
    table('Medidas', { type: 'calculated', expression: '{1}' }, { columns: [{ name: 'Value', dataType: 'int64', isHidden: true }], measures: [{ name: 'Dobro', expression: '[Total] * 2' }] }),
    { name: 'Incremental', columns: [], partitions: [{ name: 'p', source: { type: 'policyRange' } }], refreshPolicy: { sourceExpression: `let ${from('grande')} in T` } },
  ])
  assert.deepEqual(Object.fromEntries(map.entities.map((item) => [item.name.slice(0, 12), item.link])), {
    Vendas: 'direct', Mista: 'partial', Planilha: 'none', Banco: 'none', Antiga: 'none', Fluxo: 'unknown', Digitada: 'none', Direta: 'unknown', Calendario: 'derived', Resumo: 'derived', Anos: 'none', LocalDateTab: 'none', Medidas: 'none', Incremental: 'direct',
  })
  assert.match(entity(map, 'Antiga').others[0]!, /fora do Unity Catalog/)
  assert.deepEqual(entity(map, 'Banco').others, ['SQL Server'])
  assert.deepEqual(entity(map, 'Medidas').measuresRead, ['Vendas'])
  assert.deepEqual(entity(map, 'Resumo').uses.sort(), ['Calendario', 'Vendas'])
  assert.deepEqual(entity(map, 'Incremental').objects, ['c.s.grande'])
  const total = summarizeEntityMap(map)
  assert.deepEqual([total.tables, total.automatic, total.direct, total.partial, total.derived, total.none, total.unknown], [13, 1, 2, 1, 2, 6, 2])
})

const files = lojaAmpliada('databricks')
const loja = loadPowerBISource(zipSync(Object.fromEntries([...files].map(([path, content]) => [path, strToU8(content)]))), 'loja.zip')
const base = buildEntityMap(loja, 'Loja')
const relation = (map: EntityMap, to: string) => map.relationships.find((item) => item.to.table === to)!

/** Resposta do Unity Catalog para a Loja, com uma chave estrangeira declarada em cada situação. */
function unity(change: (id: string, rows: string[][]) => string[][] | string = (_id, rows) => rows) {
  const place = (name: string) => name.split('.')
  const names = base.objects.map((item) => item.name)
  const key = (table: string, name: string, column: string, parent?: string, parentColumn?: string) => [...place(table), name, parent ? 'FOREIGN KEY' : 'PRIMARY KEY', column, ...(parent ? [...place(parent), parentColumn!] : [null as unknown as string, null as unknown as string, null as unknown as string, null as unknown as string])]
  const v = 'loja_ficticia.vendas.'
  const data: Record<string, [string[], string[][]]> = {
    'tables/loja_ficticia': [['TABLE_CATALOG', 'table_schema', 'table_name', 'table_type'], names.map((name) => [...place(name), 'MANAGED'])],
    'columns/loja_ficticia': [['table_catalog', 'table_schema', 'table_name', 'column_name', 'full_data_type'], [['fato_vendas', 'id_produto'], ['fato_vendas', 'id_loja'], ['fato_vendas', 'dt_venda'], ['dim_produto', 'id_produto'], ['dim_loja', 'id_loja'], ['dim_calendario', 'outra']].map(([name, column]) => [...place(`${v}${name}`), column!, 'bigint'])],
    'keys/loja_ficticia': [['table_catalog', 'table_schema', 'table_name', 'constraint_name', 'constraint_type', 'column_name', 'parent_catalog', 'parent_schema', 'parent_table', 'parent_column'], [key(`${v}dim_produto`, 'pk', 'id_produto'), key(`${v}fato_vendas`, 'fk', 'id_produto', `${v}dim_produto`, 'id_produto'), key(`${v}dim_loja`, 'fk2', 'id_regiao', `${v}dim_calendario`, 'dt_dia')]],
    upstream: [['source_table_full_name', 'target_table_full_name'], [['bruto.erp.pedidos', `${v}fato_vendas`], [`${v}fato_vendas`, `${v}fato_vendas`]]],
  }
  return { engine: 'teste', results: Object.entries(data).map(([id, [columns, rows]]) => { const value = change(id, rows); return typeof value === 'string' ? { id, rows: [], error: value } : { id, columns, rows: value } }) }
}

test('relacionamentos chegam à coluna física e são cruzados com as chaves do Unity Catalog', () => {
  assert.deepEqual(relation(base, 'Produtos').from.physical, { object: 'loja_ficticia.vendas.fato_vendas', column: 'id_produto', certain: true })
  assert.equal(relation(base, 'Produtos').declared, 'not-checked')
  const map = applyUnityCatalog(base, unity())
  assert.deepEqual(['Produtos', 'Lojas'].map((name) => relation(map, name).declared), ['yes', 'no'])
  assert.equal(relation(map, 'Calendario').to.physical!.found, false)
  assert.equal(relation(map, 'Lojas').to.physical!.found, true)
  assert.deepEqual(map.onlyInUnity.map((item) => [item.from, item.to]), [['loja_ficticia.vendas.dim_loja', 'loja_ficticia.vendas.dim_calendario']])
  const fato = map.objects.find((item) => item.name.endsWith('fato_vendas'))!
  assert.deepEqual([fato.status, fato.upstream, fato.primaryKey], ['found', ['bruto.erp.pedidos'], []])
  assert.deepEqual(map.unity!.warnings, [])
})

test('falta de acesso fica como não conferido, e tabela ausente só com o catálogo lido', () => {
  const denied = applyUnityCatalog(base, unity((id, rows) => /^(?:tables|keys)/.test(id) ? 'sem permissão' : rows))
  assert.ok(denied.objects.every((item) => item.status === 'not-checked'))
  assert.equal(relation(denied, 'Produtos').declared, 'not-checked')
  assert.equal(denied.unity!.warnings.length, 2)
  const missing = applyUnityCatalog(base, unity((id, rows) => id.startsWith('tables') ? rows.filter((row) => row[2] !== 'dim_loja') : rows))
  assert.equal(missing.objects.find((item) => item.name.endsWith('dim_loja'))!.status, 'missing')
  assert.equal(relation(missing, 'Lojas').declared, 'not-checked')
  assert.equal(summarizeEntityMap(missing).found, base.objects.length - 1)
  const cut = unity(); cut.results = cut.results.map((item) => item.id.startsWith('tables') ? { ...item, truncated: true } : item)
  assert.ok(applyUnityCatalog(base, cut).objects.every((item) => item.status === 'not-checked'))
})

test('consultas ao Unity Catalog são uma leitura por catálogo e escapam os nomes', () => {
  assert.deepEqual(unityQueries(base).map((item) => item.id), ['tables/loja_ficticia', 'columns/loja_ficticia', 'keys/loja_ficticia', 'upstream'])
  const odd = mapOf([table('X', `let ${from("d'agua", '"c`x"')} in T`), table('Y', `let ${from('t', '"d"')} in T`)])
  const queries = unityQueries(odd)
  assert.equal(queries.length, 7)
  assert.match(queries[0]!.sql, /`c``x`\.information_schema\.tables[\s\S]*'d\\'agua'/)
  assert.ok(queries.every(({ sql }) => /^SELECT\b/.test(sql) && !sql.includes(';')))
  assert.deepEqual(unityQueries(mapOf([table('X', { type: 'calculated', expression: '{1}' })])), [])
})

test('TMDL e PBIX dão o mesmo mapa que o TMSL, com parâmetro e atualização incremental', () => {
  const changed = new Map(files), path = 'LojaFicticia.SemanticModel/definition/tables/Produtos.tmdl'
  changed.set('LojaFicticia.SemanticModel/definition/expressions.tmdl', 'expression Ambiente = "loja_ficticia" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]\n')
  const text = changed.get(path)!
  changed.set(path, `${text.slice(0, text.indexOf('\tpartition Produtos'))}\trefreshPolicy\n\t\tpolicyType: basic\n\t\trollingWindowGranularity: year\n\t\tsourceExpression =\n\t\t\t\tlet\n\t\t\t\t\t${from('dim_produto', 'Ambiente', '"vendas"')}\n\t\t\t\tin\n\t\t\t\t\tT\n\n\tpartition Produtos = policyRange\n\t\tmode: import\n\t\tsource\n\t\t\tstart: 2025-01-01\n`)
  const map = buildEntityMap(loadPowerBISource(zipSync(Object.fromEntries([...changed].map(([name, content]) => [name, strToU8(content)]))), 'loja.zip'))
  assert.ok(entity(map, 'Produtos').pages.length)
  assert.deepEqual(entity(map, 'Produtos').objects, ['loja_ficticia.vendas.dim_produto'])
  assert.deepEqual(map.objects.map((item) => item.name), base.objects.map((item) => item.name))
})

test('página é única, escapa nomes e diz o que não foi conferido', () => {
  const page = renderEntityMap(base, 'hoje')
  assert.match(page, /Falta confirmar no Databricks/)
  assert.doesNotMatch(page, /(?:src|href)=/)
  const evil = '<img src=x onerror=alert(1)>'
  assert.ok(!renderEntityMap(mapOf([table(evil, 'let F = Excel.Workbook(null) in F')]), 'hoje').includes(evil))
  // Ligado a modelo publicado: só há os nomes citados nos visuais.
  const live = buildEntityMap({ ...loja, spec: { ...loja.spec, model: { tables: [], relationships: [], roles: [] } } })
  assert.equal(live.modelMissing, true)
  assert.ok(live.entities.length > 1 && live.entities.every((item) => item.link === 'unknown'))
  assert.match(renderEntityMap(live, 'hoje'), /É preciso a definição do modelo publicado/)
  // Ciclo entre tabelas não trava o desenho.
  const loop = mapOf(['A', 'B', 'C'].map((name) => table(name, `let ${from(name)} in T`)), [['A', 'B'], ['B', 'C'], ['C', 'A']].map(([a, b]) => ({ name: `${a}${b}`, fromTable: a, fromColumn: 'Id', toTable: b, toColumn: 'Id' })))
  assert.match(renderEntityMap(loop, 'hoje'), /<svg/)
})
