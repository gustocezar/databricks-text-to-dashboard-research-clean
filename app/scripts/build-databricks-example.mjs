// Loja Fictícia ampliada: as mesmas vendas, medidas mais difíceis e duas versões da origem.
//   importada  = dados digitados no Power BI, para abrir no Desktop e obter os valores de referência
//   databricks = as mesmas tabelas lidas de um catálogo fictício do Databricks
// Também grava os dados físicos em CSV, para carregar em um Spark ou em um Databricks de teste.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projetoFicticio, vendasFicticias } from './build-powerbi-replica-source.mjs'

const VENDAS = 'LojaFicticia.SemanticModel/definition/tables/Vendas.tmdl'
const medidas = [
  ['Receita de Grandes', 'CALCULATE([Receita], Vendas[Porte] = "Grande")'],
  ['Receita do Balcão', 'CALCULATE([Receita], KEEPFILTERS(Vendas[Canal] = "balcão"))'],
  ['Preço Médio de Tabela', 'DIVIDE(SUMX(Vendas, Vendas[Quantidade] * RELATED(Produtos[Preço])), SUM(Vendas[Quantidade]))'],
  ['Produtos Vendidos', 'DISTINCTCOUNT(Vendas[Produto ID])'],
  ['Diferença Grandes e Balcão', 'CALCULATE([Receita], KEEPFILTERS(Vendas[Porte] = "Grande")) - [Receita do Balcão]'],
  ['Situação', 'IF([Ticket Médio] >= 100, "Alto", "Normal")'],
  ['Receita Acumulada no Ano', 'TOTALYTD([Receita], Calendario[Data])'],
  ['Receita do Ano Anterior', 'CALCULATE([Receita], SAMEPERIODLASTYEAR(Calendario[Data]))'],
  ['% do Total', 'DIVIDE([Receita], CALCULATE([Receita], ALL(Produtos)))'],
  ['Posição da Loja', 'RANKX(ALL(Lojas[Loja]), [Receita])'],
]

const conexao = 'DatabricksMultiCloud.Catalogs("exemplo.cloud.databricks.com", "/sql/1.0/warehouses/0000000000000000", [Catalog = null, Database = null])'
const navegar = (tabela, etapas) => ['let', `\tFonte = ${conexao},`, '\tCatalogo = Fonte{[Name="loja_ficticia",Kind="Database"]}[Data],', '\tEsquema = Catalogo{[Name="vendas",Kind="Schema"]}[Data],', `\tTabela = Esquema{[Name="${tabela}",Kind="Table"]}[Data],`, ...etapas, 'in']
const renomear = (de, pares) => `\tRenomeada = Table.RenameColumns(${de}, {${pares.map(([a, b]) => `{"${a}", "${b}"}`).join(', ')}})`
const origens = {
  Vendas: [...navegar('fato_vendas', [
    '\tValidas = Table.SelectRows(Tabela, each [fl_cancelada] <> "S"),',
    '\tTipos = Table.TransformColumnTypes(Validas, {{"dt_venda", type date}, {"vl_venda", Currency.Type}}),',
    renomear('Tipos', [['id_venda', 'Venda ID'], ['dt_venda', 'Data'], ['id_produto', 'Produto ID'], ['id_loja', 'Loja ID'], ['ds_canal', 'Canal'], ['qt_item', 'Quantidade'], ['vl_venda', 'Valor']]),
  ]), '\tRenomeada'],
  Produtos: [...navegar('dim_produto', [renomear('Tabela', [['id_produto', 'Produto ID'], ['nm_produto', 'Produto'], ['ds_categoria', 'Categoria'], ['vl_preco', 'Preço']])]), '\tRenomeada'],
  Calendario: [...navegar('dim_calendario', [renomear('Tabela', [['dt_dia', 'Data'], ['nr_ano', 'Ano'], ['nr_mes', 'Mês Número'], ['sg_mes', 'Mês']])]), '\tRenomeada'],
  Lojas: ['let', `\tFonte = Value.NativeQuery(${conexao}{[Name="loja_ficticia",Kind="Database"]}[Data], "SELECT id_loja AS \`Loja ID\`, nm_loja AS Loja, ds_regiao AS \`Região\` FROM loja_ficticia.vendas.dim_loja", null, [EnableFolding=true])`, 'in', '\tFonte'],
}

export function lojaAmpliada(origem) {
  const files = projetoFicticio()
  const extra = medidas.map(([nome, formula]) => `\tmeasure '${nome}' = ${formula}\n\t\tdisplayFolder: Indicadores\n`).join('\n')
  files.set(VENDAS, files.get(VENDAS).replace("\tmeasure '% da Meta' =", `${extra}\n\tmeasure '% da Meta' =`))
  if (origem === 'databricks') for (const [nome, linhas] of Object.entries(origens)) {
    const path = `LojaFicticia.SemanticModel/definition/tables/${nome}.tmdl`
    const text = files.get(path)
    files.set(path, `${text.slice(0, text.indexOf(`\tpartition ${nome} = m`))}\tpartition ${nome} = m\n\t\tmode: import\n\t\tsource =\n${linhas.map((linha) => `\t\t\t\t${linha}`).join('\n')}\n`)
  }
  return files
}

/** Linhas como estariam no Databricks, com vendas canceladas que o Power Query descarta. */
export function dadosFisicos() {
  const files = projetoFicticio()
  const linhas = (tabela) => [...files.get(`LojaFicticia.SemanticModel/definition/tables/${tabela}.tmdl`).matchAll(/^\t+\{(\d+, .*)\},?$/gm)].map((match) => JSON.parse(`[${match[1]}]`))
  const dias = []
  const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  for (let date = new Date(Date.UTC(2025, 0, 1)); date.getUTCFullYear() < 2027; date.setUTCDate(date.getUTCDate() + 1)) dias.push([date.toISOString().slice(0, 10), date.getUTCFullYear(), date.getUTCMonth() + 1, nomes[date.getUTCMonth()]])
  const vendas = vendasFicticias().map((row) => [...row, 'N'])
  return {
    fato_vendas: { colunas: 'id_venda BIGINT, dt_venda DATE, id_produto BIGINT, id_loja BIGINT, ds_canal STRING, qt_item BIGINT, vl_venda DECIMAL(18,2), fl_cancelada STRING', linhas: [...vendas, [9001, '2026-03-10', 6, 1, 'Balcão', 100, 3490, 'S'], [9002, '2026-05-02', 9, 3, 'Telefone', 50, 1550, 'S']] },
    dim_produto: { colunas: 'id_produto BIGINT, nm_produto STRING, ds_categoria STRING, vl_preco DOUBLE', linhas: linhas('Produtos') },
    dim_loja: { colunas: 'id_loja BIGINT, nm_loja STRING, ds_regiao STRING', linhas: linhas('Lojas') },
    dim_calendario: { colunas: 'dt_dia DATE, nr_ano BIGINT, nr_mes BIGINT, sg_mes STRING', linhas: dias },
  }
}

/** Comandos que criam e carregam as tabelas fictícias; servem no Spark aberto e no Databricks. */
export function cargaFicticia() {
  const literal = (value) => typeof value === 'number' ? String(value) : `'${value}'`
  return Object.entries(dadosFisicos()).flatMap(([nome, { colunas, linhas }]) => {
    const campos = colunas.split(', ').map((item) => item.split(' '))
    return [`CREATE TABLE loja_ficticia.vendas.${nome} (${colunas})`, `INSERT INTO loja_ficticia.vendas.${nome} SELECT ${campos.map(([campo, tipo]) => `CAST(${campo} AS ${tipo})`).join(', ')} FROM VALUES ${linhas.map((linha) => `(${linha.map(literal).join(', ')})`).join(', ')} AS t(${campos.map(([campo]) => campo).join(', ')})`]
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] || 'artifacts/databricks-exemplo')
  if (existsSync(root)) throw new Error(`${root} já existe. Escolha outra pasta.`)
  const write = (path, content) => { const file = join(root, path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, content, 'utf8') }
  for (const origem of ['importada', 'databricks']) for (const [path, content] of lojaAmpliada(origem)) write(`${origem}/${path}`, content)
  write('carga.json', `${JSON.stringify(cargaFicticia(), null, 1)}\n`)
  console.log(root)
}
