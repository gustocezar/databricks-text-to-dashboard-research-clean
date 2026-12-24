// Gera um projeto Power BI fictício, parecido com um relatório real, para provar a réplica a partir de um PBIX:
// quatro tabelas, três páginas, tema próprio, segmentações, filtros nos três níveis e período de 01/01/2026 a 11/11/2026.
import { mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCHEMA = 'https://developer.microsoft.com/json-schemas/fabric'
const produtos = [
  [1, 'Café Serra', 'Bebidas', 18.5], [2, 'Chá da Tarde', 'Bebidas', 12], [3, 'Suco Pomar', 'Bebidas', 9.9],
  [4, 'Pão Caseiro', 'Padaria', 7.5], [5, 'Bolo de Milho', 'Padaria', 22], [6, 'Queijo Vale', 'Frios', 34.9],
  [7, 'Presunto Campo', 'Frios', 28], [8, 'Geleia Amora', 'Mercearia', 16.4], [9, 'Mel Silvestre', 'Mercearia', 31],
]
const lojas = [[1, 'Loja Aurora', 'Sul'], [2, 'Loja Brisa', 'Sul'], [3, 'Loja Cedro', 'Sudeste'], [4, 'Loja Duna', 'Nordeste'], [5, 'Loja Estrela', 'Norte']]
const canais = ['Balcão', 'Aplicativo', 'Telefone', 'Teste']

/** Vendas de outubro de 2025 a dezembro de 2026, sem aleatoriedade, com linhas fora do período do relatório. */
export function vendasFicticias() {
  const rows = []
  const start = Date.UTC(2025, 9, 1)
  for (let index = 0; index < 457; index += 1) {
    const date = new Date(start + index * 86_400_000)
    const product = produtos[(index * 7 + Math.floor(index / 11)) % produtos.length]
    const store = lojas[(index * 3 + Math.floor(index / 17)) % lojas.length]
    const quantity = 1 + (index * 5 + Math.floor(index / 30)) % 9
    rows.push([index + 1, date.toISOString().slice(0, 10), product[0], store[0], canais[index % 23 === 0 ? 3 : index % 3], quantity, Number((quantity * product[3]).toFixed(2))])
  }
  return rows
}

/** Resultado esperado, calculado fora do Power BI. */
export function valoresEsperados(from = '2026-01-01', to = '2026-11-11') {
  const rows = vendasFicticias().filter((row) => row[4] !== 'Teste')
  const receita = (items) => Number(items.reduce((total, row) => total + row[6], 0).toFixed(2))
  const inside = rows.filter((row) => row[1] >= from && row[1] <= to)
  const categoria = (row) => produtos.find((product) => product[0] === row[2])[2]
  return {
    receitaSemPeriodo: receita(rows), receitaNoPeriodo: receita(inside), pedidosNoPeriodo: inside.length,
    receitaPorCategoria: Object.fromEntries([...new Set(produtos.map((product) => product[2]))].sort().map((name) => [name, receita(inside.filter((row) => categoria(row) === name))])),
  }
}

const mDate = (value) => `#date(${value.split('-').map(Number).join(', ')})`
const mTable = (types, rows) => ['let', `\tFonte = #table(type table [${types}], {`, ...rows.map((row, index) => `\t\t{${row.join(', ')}}${index < rows.length - 1 ? ',' : ''}`), '\t})', 'in', '\tFonte']
const mPartition = (name, lines) => [`\tpartition ${name} = m`, '\t\tmode: import', '\t\tsource =', ...lines.map((line) => `\t\t\t\t${line}`)]
const quote = (value) => `"${value}"`
const column = (name, type, extra = []) => [`\tcolumn ${/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? name : `'${name}'`}`, `\t\tdataType: ${type}`, ...extra.map((line) => `\t\t${line}`), '\t\tsummarizeBy: none', `\t\tsourceColumn: ${name}`, '']

const tmdl = {
  'database.tmdl': ['database LojaFicticia', '\tcompatibilityLevel: 1600'],
  'model.tmdl': ['model Model', '\tculture: pt-BR', '\tdefaultPowerBIDataSourceVersion: powerBI_V3', '\tsourceQueryCulture: pt-BR', '', 'annotation __PBI_TimeIntelligenceEnabled = 0', '', 'ref table Calendario', 'ref table Produtos', 'ref table Lojas', 'ref table Vendas', "ref table 'Metas por Categoria'", '', 'ref role Regional Sul'.replace('Regional Sul', "'Regional Sul'")],
  'expressions.tmdl': ['expression AnoBase = 2026 meta [IsParameterQuery=true, Type="Number", IsParameterQueryRequired=true]'],
  'relationships.tmdl': [
    ...[['VendasCalendario', 'Vendas.Data', 'Calendario.Data'], ['VendasProdutos', "Vendas.'Produto ID'", "Produtos.'Produto ID'"], ['VendasLojas', "Vendas.'Loja ID'", "Lojas.'Loja ID'"]]
      .flatMap(([name, from, to]) => [`relationship ${name}`, `\tfromColumn: ${from}`, `\ttoColumn: ${to}`, '']),
  ],
  'roles/Regional Sul.tmdl': ["role 'Regional Sul'", '\tmodelPermission: read', '', '\ttablePermission Lojas = Lojas[Região] = "Sul"'],
  'tables/Calendario.tmdl': [
    'table Calendario', '',
    ...column('Data', 'dateTime', ['isKey', 'formatString: dd/mm/yyyy']), ...column('Ano', 'int64', ['formatString: 0']),
    ...column('Mês Número', 'int64', ['isHidden', 'formatString: 0']), ...column('Mês', 'string', ["sortByColumn: 'Mês Número'"]),
    ...mPartition('Calendario', [
      'let', '\tInicio = #date(AnoBase - 1, 1, 1),', '\tFim = #date(AnoBase, 12, 31),',
      '\tDias = List.Dates(Inicio, Duration.Days(Fim - Inicio) + 1, #duration(1, 0, 0, 0)),',
      '\tBase = Table.FromList(Dias, Splitter.SplitByNothing(), type table [Data = date]),',
      '\tAno = Table.AddColumn(Base, "Ano", each Date.Year([Data]), Int64.Type),',
      '\tNumero = Table.AddColumn(Ano, "Mês Número", each Date.Month([Data]), Int64.Type),',
      '\tNomes = {"jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"},',
      '\tNome = Table.AddColumn(Numero, "Mês", each Nomes{[Mês Número] - 1}, type text)', 'in', '\tNome',
    ]),
  ],
  'tables/Produtos.tmdl': [
    'table Produtos', '',
    ...column('Produto ID', 'int64', ['isHidden', 'formatString: 0']), ...column('Produto', 'string'), ...column('Categoria', 'string'), ...column('Preço', 'double', ['formatString: #,0.00']),
    '\thierarchy Mix', '', '\t\tlevel Categoria', '\t\t\tcolumn: Categoria', '', '\t\tlevel Produto', '\t\t\tcolumn: Produto', '',
    ...mPartition('Produtos', mTable('#"Produto ID" = Int64.Type, Produto = text, Categoria = text, #"Preço" = number', produtos.map(([id, name, category, price]) => [id, quote(name), quote(category), price]))),
  ],
  'tables/Lojas.tmdl': [
    'table Lojas', '',
    ...column('Loja ID', 'int64', ['isHidden', 'formatString: 0']), ...column('Loja', 'string'), ...column('Região', 'string'),
    ...mPartition('Lojas', mTable('#"Loja ID" = Int64.Type, Loja = text, #"Região" = text', lojas.map(([id, name, region]) => [id, quote(name), quote(region)]))),
  ],
  'tables/Vendas.tmdl': [
    'table Vendas', '',
    '\t/// Soma do valor vendido.', '\tmeasure Receita = SUM(Vendas[Valor])', '\t\tformatString: "R$" #,0.00', '\t\tdisplayFolder: Indicadores', '',
    '\tmeasure Pedidos = COUNTROWS(Vendas)', '\t\tformatString: #,0', '\t\tdisplayFolder: Indicadores', '',
    "\tmeasure 'Ticket Médio' = DIVIDE([Receita], [Pedidos])", '\t\tformatString: "R$" #,0.00', '\t\tdisplayFolder: Indicadores', '',
    "\tmeasure '% da Meta' =", '\t\t\tVAR ReceitaAtual = [Receita]', "\t\t\tVAR Meta = SUM('Metas por Categoria'[Meta])", '\t\t\tRETURN', '\t\t\t\tDIVIDE(ReceitaAtual, Meta)', '\t\tformatString: 0.0%', '\t\tdisplayFolder: Indicadores', '',
    ...column('Venda ID', 'int64', ['isHidden', 'formatString: 0']), ...column('Data', 'dateTime', ['formatString: dd/mm/yyyy']), ...column('Produto ID', 'int64', ['isHidden', 'formatString: 0']),
    ...column('Loja ID', 'int64', ['isHidden', 'formatString: 0']), ...column('Canal', 'string'), ...column('Quantidade', 'int64', ['formatString: 0']), ...column('Valor', 'decimal', ['formatString: #,0.00']),
    '\tcolumn Porte = IF(Vendas[Valor] >= 100, "Grande", "Pequeno")', '\t\tdataType: string', '\t\tsummarizeBy: none', '',
    ...mPartition('Vendas', mTable('#"Venda ID" = Int64.Type, Data = date, #"Produto ID" = Int64.Type, #"Loja ID" = Int64.Type, Canal = text, Quantidade = Int64.Type, Valor = Currency.Type',
      vendasFicticias().map(([id, date, product, store, channel, quantity, value]) => [id, mDate(date), product, store, quote(channel), quantity, value]))),
  ],
  'tables/Metas por Categoria.tmdl': [
    "table 'Metas por Categoria'", '',
    '\tcolumn Categoria', '\t\tdataType: string', '\t\tisNameInferred', '\t\tisDataTypeInferred', '\t\tsummarizeBy: none', '\t\tsourceColumn: [Categoria]', '',
    '\tcolumn Meta', '\t\tdataType: double', '\t\tformatString: #,0.00', '\t\tisNameInferred', '\t\tisDataTypeInferred', '\t\tsummarizeBy: none', '\t\tsourceColumn: [Meta]', '',
    "\tpartition 'Metas por Categoria' = calculated", '\t\tmode: import',
    '\t\tsource = DATATABLE("Categoria", STRING, "Meta", DOUBLE, {{"Bebidas", 9000}, {"Padaria", 6000}, {"Frios", 12000}, {"Mercearia", 8000}})',
  ],
}

const field = (table, name, kind = 'Column') => ({ [kind]: { Expression: { SourceRef: { Entity: table } }, Property: name } })
const C = (table, name) => ({ field: field(table, name), queryRef: `${table}.${name}`, nativeQueryRef: name })
const M = (name, table = 'Vendas') => ({ field: field(table, name, 'Measure'), queryRef: `${table}.${name}`, nativeQueryRef: name })
const literal = (value) => ({ expr: { Literal: { Value: value } } })
const color = (value) => ({ solid: { color: literal(`'${value}'`) } })
const sourceColumn = (name, property) => ({ Column: { Expression: { SourceRef: { Source: name } }, Property: property } })
const compare = (kind, name, property, value) => ({ Comparison: { ComparisonKind: kind, Left: sourceColumn(name, property), Right: { Literal: { Value: value } } } })
const periodo = (from, endExclusive) => ({
  Version: 2, From: [{ Name: 'c', Entity: 'Calendario', Type: 0 }],
  Where: [{ Condition: { And: { Left: compare(2, 'c', 'Data', `datetime'${from}T00:00:00'`), Right: compare(3, 'c', 'Data', `datetime'${endExclusive}T00:00:00'`) } } }],
})
const lista = (alias, table, property, values, not = false) => {
  const inside = { In: { Expressions: [sourceColumn(alias, property)], Values: values.map((value) => [{ Literal: { Value: `'${value}'` } }]) } }
  return { Version: 2, From: [{ Name: alias, Entity: table, Type: 0 }], Where: [{ Condition: not ? { Not: { Expression: inside } } : inside }] }
}
const filtro = (name, table, property, filter, type) => ({ name, field: field(table, property), type, filter, howCreated: 'User' })
const visual = (name, visualType, [x, y, width, height], z, roles, options = {}) => ({
  $schema: `${SCHEMA}/item/report/definition/visualContainer/1.0.0/schema.json`, name,
  position: { x, y, z, width, height, tabOrder: z },
  visual: {
    visualType,
    ...(roles ? { query: { queryState: Object.fromEntries(Object.entries(roles).map(([role, projections]) => [role, { projections }])) } } : {}),
    ...(options.objects ? { objects: options.objects } : {}),
    visualContainerObjects: {
      ...(options.title ? { title: [{ properties: { show: literal('true'), text: literal(`'${options.title}'`), fontColor: color('#1F3A2E') } }] } : {}),
      ...(options.background ? { background: [{ properties: { show: literal('true'), color: color(options.background) } }] } : {}),
    },
    drillFilterOtherVisuals: true,
  },
  ...(options.filters ? { filterConfig: { filters: options.filters } } : {}),
})
const texto = (name, position, z, value) => visual(name, 'textbox', position, z, null, {
  background: '#1F3A2E', objects: { general: [{ properties: { paragraphs: [{ textRuns: [{ value, textStyle: { fontWeight: 'bold', fontSize: '20pt', color: '#FFFFFF' } }] }] } }] },
})
const cartao = { labels: [{ properties: { fontSize: literal('20D') } }], categoryLabels: [{ properties: { show: literal('false') } }] }
const segPeriodo = (name, position, z) => visual(name, 'slicer', position, z, { Values: [C('Calendario', 'Data')] }, {
  // O Desktop só restaura o período salvo quando as duas datas da tela acompanham o filtro; a data final da tela é inclusiva.
  title: 'Período', objects: { data: [{ properties: { startDate: literal("datetime'2026-01-01T00:00:00'"), endDate: literal("datetime'2026-11-11T00:00:00'"), mode: literal("'Between'") } }], general: [{ properties: { filter: { filter: periodo('2026-01-01', '2026-11-12') } } }] },
})

const paginas = [
  { id: 'visaoGeral', nome: 'Visão Geral', visuais: [
    texto('titulo', [0, 0, 1280, 64], 0, 'Loja Fictícia | Visão Geral'),
    segPeriodo('periodo', [24, 80, 300, 104], 1000),
    visual('regiao', 'slicer', [24, 200, 300, 150], 2000, { Values: [C('Lojas', 'Região')] }, { title: 'Região' }),
    visual('receita', 'card', [348, 80, 213, 104], 3000, { Values: [M('Receita')] }, { title: 'Receita', background: '#E8F1EC', objects: cartao }),
    visual('pedidos', 'card', [577, 80, 213, 104], 4000, { Values: [M('Pedidos')] }, { title: 'Pedidos', background: '#FFF4DF', objects: cartao }),
    visual('ticket', 'card', [806, 80, 213, 104], 5000, { Values: [M('Ticket Médio')] }, { title: 'Ticket médio', background: '#E8F1EC', objects: cartao }),
    visual('meta', 'card', [1035, 80, 221, 104], 6000, { Values: [M('% da Meta')] }, { title: '% da meta', background: '#FFF4DF', objects: cartao }),
    visual('evolucao', 'lineChart', [348, 200, 908, 236], 7000, { Category: [{ ...C('Calendario', 'Mês'), active: true }], Y: [M('Receita')] }, { title: 'Receita por mês' }),
    visual('categorias', 'clusteredBarChart', [24, 452, 600, 244], 8000, { Category: [{ ...C('Produtos', 'Categoria'), active: true }], Y: [M('Receita')] }, { title: 'Receita por categoria', objects: { dataPoint: [{ properties: { fill: color('#D98E04') } }] } }),
    visual('canais', 'donutChart', [640, 452, 616, 244], 9000, { Category: [{ ...C('Vendas', 'Canal'), active: true }], Y: [M('Pedidos')] }, { title: 'Pedidos por canal' }),
  ] },
  { id: 'produtos', nome: 'Produtos', visuais: [
    texto('titulo', [0, 0, 1280, 64], 0, 'Loja Fictícia | Produtos'),
    segPeriodo('periodo', [24, 80, 300, 104], 1000),
    visual('detalhe', 'pivotTable', [348, 80, 908, 616], 2000, { Rows: [{ ...C('Produtos', 'Categoria'), active: true }, C('Produtos', 'Produto')], Columns: [{ ...C('Lojas', 'Região'), active: true }], Values: [M('Receita')] }, { title: 'Receita por produto e região' }),
    visual('grandes', 'clusteredColumnChart', [24, 200, 300, 496], 3000, { Category: [{ ...C('Produtos', 'Categoria'), active: true }], Y: [M('Pedidos')] }, { title: 'Pedidos grandes', filters: [filtro('filtroPorte', 'Vendas', 'Porte', lista('v', 'Vendas', 'Porte', ['Grande']), 'Categorical')] }),
  ] },
  { id: 'regional', nome: 'Regional Sul', filtros: [
    filtro('filtroRegiao', 'Lojas', 'Região', lista('l', 'Lojas', 'Região', ['Sul']), 'Categorical'),
    filtro('filtroPeriodo', 'Calendario', 'Data', periodo('2026-01-01', '2026-11-12'), 'Advanced'),
  ], visuais: [
    texto('titulo', [0, 0, 1280, 64], 0, 'Loja Fictícia | Regional Sul'),
    visual('lojas', 'tableEx', [24, 80, 600, 616], 1000, { Values: [C('Lojas', 'Loja'), M('Receita'), M('Pedidos'), M('Ticket Médio')] }, { title: 'Resultado por loja' }),
    visual('porte', 'clusteredColumnChart', [648, 80, 608, 616], 2000, { Category: [{ ...C('Calendario', 'Mês'), active: true }], Series: [C('Vendas', 'Porte')], Y: [M('Receita')] }, { title: 'Receita por mês e porte' }),
  ] },
]

const tema = { name: 'Loja Fictícia', dataColors: ['#1F7A54', '#D98E04', '#2F5D8A', '#B5482F', '#6C5B7B', '#8AA399'], background: '#FFFFFF', foreground: '#1F3A2E', tableAccent: '#1F7A54' }

export function projetoFicticio() {
  const files = new Map()
  const json = (path, value) => files.set(path, `${JSON.stringify(value, null, 2)}\n`)
  json('LojaFicticia.pbip', { $schema: `${SCHEMA}/pbip/pbipProperties/1.0.0/schema.json`, version: '1.0', artifacts: [{ report: { path: 'LojaFicticia.Report' } }], settings: { enableAutoRecovery: true } })
  json('LojaFicticia.SemanticModel/definition.pbism', { $schema: `${SCHEMA}/item/semanticModel/definitionProperties/1.0.0/schema.json`, version: '4.0' })
  for (const [path, lines] of Object.entries(tmdl)) files.set(`LojaFicticia.SemanticModel/definition/${path}`, `${lines.join('\n').trimEnd()}\n`)
  const report = 'LojaFicticia.Report'
  json(`${report}/definition.pbir`, { $schema: `${SCHEMA}/item/report/definitionProperties/2.0.0/schema.json`, version: '4.0', datasetReference: { byPath: { path: '../LojaFicticia.SemanticModel' } } })
  json(`${report}/definition/version.json`, { $schema: `${SCHEMA}/item/report/definition/versionMetadata/1.0.0/schema.json`, version: '2.0.0' })
  json(`${report}/StaticResources/RegisteredResources/LojaFicticia.json`, tema)
  json(`${report}/definition/report.json`, {
    $schema: `${SCHEMA}/item/report/definition/report/1.0.0/schema.json`,
    themeCollection: {
      baseTheme: { name: 'CY24SU06', reportVersionAtImport: '5.55', type: 'SharedResources' },
      customTheme: { name: 'LojaFicticia.json', reportVersionAtImport: '5.55', type: 'RegisteredResources' },
    },
    layoutOptimization: 'None',
    filterConfig: { filters: [filtro('filtroCanal', 'Vendas', 'Canal', lista('v', 'Vendas', 'Canal', ['Teste'], true), 'Categorical')] },
    resourcePackages: [{ name: 'RegisteredResources', type: 'RegisteredResources', items: [{ name: 'LojaFicticia.json', path: 'LojaFicticia.json', type: 'CustomTheme' }] }],
  })
  json(`${report}/definition/pages/pages.json`, { $schema: `${SCHEMA}/item/report/definition/pagesMetadata/1.0.0/schema.json`, pageOrder: paginas.map((page) => page.id), activePageName: paginas[0].id })
  for (const page of paginas) {
    json(`${report}/definition/pages/${page.id}/page.json`, {
      $schema: `${SCHEMA}/item/report/definition/page/1.0.0/schema.json`, name: page.id, displayName: page.nome, displayOption: 'FitToPage', width: 1280, height: 720,
      ...(page.filtros ? { filterConfig: { filters: page.filtros } } : {}),
      objects: { background: [{ properties: { color: color('#F6F8F5'), transparency: literal('0D') } }] },
    })
    for (const item of page.visuais) json(`${report}/definition/pages/${page.id}/visuals/${item.name}/visual.json`, item)
  }
  return files
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] || 'artifacts/powerbi-replica/origem')
  if (existsSync(root)) {
    if (!existsSync(join(root, 'LojaFicticia.pbip'))) throw new Error(`${root} já existe e não foi criado por este gerador.`)
    rmSync(root, { recursive: true })
  }
  for (const [path, content] of projetoFicticio()) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content, 'utf8')
  }
  console.log(JSON.stringify({ projeto: join(root, 'LojaFicticia.pbip'), esperado: valoresEsperados() }, null, 2))
}
