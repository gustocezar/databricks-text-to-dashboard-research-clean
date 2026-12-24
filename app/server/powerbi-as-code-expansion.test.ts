import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expansionOperations } from '../scripts/powerbi-expansion-changeset.mjs'
import { parsePowerBIChangeSet } from '../shared/powerbi-changeset'
import { applyPowerBIChangeSet, readPowerBIProject, rollbackPowerBIWorkingCopy } from './powerbi-as-code'

const fixture = fileURLToPath(new URL('../fixtures/powerbi-as-code/', import.meta.url))
const definition = 'Synthetic.SemanticModel/definition'
const position = { x: 0, y: 0, width: 200, height: 100 }
const tabela = { op: 'add-table', name: 'Metas', columns: [{ name: 'Chave', type: 'text' }, { name: 'Valor', type: 'integer' }], rows: [['a', 1], ['b', 2]] }
const coluna = { op: 'add-column', table: 'Sales', name: 'Chave', type: 'text', expression: '"a"' }
const relacao = { op: 'add-relationship', name: 'r1', from: 'Sales[Chave]', to: 'Metas[Chave]' }
const visual = (definition: object, name = 'novo') => ({ op: 'add-visual', page: 'Overview', name, position, visual: definition })

async function changeset(operations: object[], source = fixture) {
  const { baselineId, sourceFingerprint } = await readPowerBIProject(source)
  return { kind: 'PowerBIChangeSet', version: 1, changesetId: 'p2-synthetic', baselineId, sourceFingerprint, operations }
}

async function workspace(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'dtd-powerbi-p2-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return { root, destination: join(root, 'copy') }
}

test('P2 cria dados e seis tipos de visual, repete sem duplicar e desfaz', async (t) => {
  const { destination } = await workspace(t)
  const input = { sourceRoot: fixture, destinationRoot: destination, changeset: await changeset(expansionOperations) }
  const evidence = await applyPowerBIChangeSet(input)
  assert.equal(evidence.scenarioId, 'P2')
  assert.deepEqual(evidence.warnings, [])
  assert.equal(evidence.changedFiles.length, 10)
  assert.equal(evidence.validation.desktop, 'not-run')

  const { model, report } = await readPowerBIProject(destination)
  assert.deepEqual(model.relationships.map(({ fromTable, fromColumn, toTable, toColumn }) => [fromTable, fromColumn, toTable, toColumn]), [['Sales', 'Faixa', 'Faixas de Valor', 'Faixa']])
  assert.deepEqual(model.tables.find((table) => table.name === 'Faixas de Valor')?.columns.map((column) => column.dataType), ['string', 'int64', 'double'])
  assert.deepEqual(Object.fromEntries(report.pages[0]!.visuals.map((item) => [item.id, item.type])), {
    status: 'textbox', totalSalesCard: 'card', faixaSlicer: 'slicer', vendasColunas: 'clusteredColumnChart',
    vendasBarras: 'clusteredBarChart', vendasLinhas: 'lineChart', faixasTabela: 'tableEx', faixasMatriz: 'pivotTable',
  })
  const chart = JSON.parse(await readFile(join(destination, 'Synthetic.Report/definition/pages/Overview/visuals/vendasColunas/visual.json'), 'utf8'))
  assert.deepEqual(chart.visual.query.queryState.Category.projections, [{
    field: { Column: { Expression: { SourceRef: { Entity: 'Faixas de Valor' } }, Property: 'Faixa' } },
    queryRef: 'Faixas de Valor.Faixa', nativeQueryRef: 'Faixa', active: true,
  }])
  assert.equal(chart.visual.query.queryState.Y.projections.length, 2)

  const repeated = await applyPowerBIChangeSet(input)
  assert.equal(repeated.alreadyApplied, true)
  assert.equal(repeated.targetHashAfter, evidence.targetHashAfter)
  assert.equal((await rollbackPowerBIWorkingCopy(repeated)).status, 'passed')
  assert.equal(existsSync(destination), false)
})

test('valores da tabela nova são escapados em M e nomes com pontuação recebem aspas no TMDL', async (t) => {
  const { destination } = await workspace(t)
  await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset([{
    op: 'add-table', name: 'Metas 2026', columns: [{ name: 'Texto: livre', type: 'text' }, { name: 'Dia', type: 'date' }, { name: 'Ativo', type: 'boolean' }],
    rows: [['diz "oi" #(lf)\nfim', '2026-02-28', true], [null, null, false]],
  }]) })
  const text = await readFile(join(destination, definition, 'tables/Metas 2026.tmdl'), 'utf8')
  assert.ok(text.startsWith("table 'Metas 2026'\n\tcolumn 'Texto: livre'\n\t\tdataType: string\n"))
  assert.ok(text.includes('type table [#"Texto: livre" = text, #"Dia" = date, #"Ativo" = logical]'))
  assert.ok(text.includes('{"diz ""oi"" #(#)(lf)#(lf)fim", #date(2026, 2, 28), true},\n'))
  assert.ok(text.includes('{null, null, false}\n'))
})

test('relacionamento novo preserva os existentes e avisa quando a chave não pôde ser conferida', async (t) => {
  const { root, destination } = await workspace(t)
  const source = join(root, 'source')
  await cp(fixture, source, { recursive: true })
  const original = "relationship antigo\r\n\tisActive: false\r\n\tfromColumn: Sales.Amount\r\n\ttoColumn: 'Outra Tabela'.Id\r\n"
  await writeFile(join(source, definition, 'relationships.tmdl'), original)
  await writeFile(join(source, definition, 'tables/Outra Tabela.tmdl'), "table 'Outra Tabela'\n\tcolumn Id\n\t\tdataType: decimal\n\t\tsourceColumn: Id\n")
  const operations = [{ op: 'add-relationship', name: 'novo', from: 'Sales[Amount]', to: 'Outra Tabela[Id]' }]
  const evidence = await applyPowerBIChangeSet({ sourceRoot: source, destinationRoot: destination, changeset: await changeset(operations, source) })
  const text = await readFile(join(destination, definition, 'relationships.tmdl'), 'utf8')
  assert.equal(text, `${original}\r\nrelationship novo\r\n\tfromColumn: Sales.Amount\r\n\ttoColumn: 'Outra Tabela'.Id\r\n`)
  assert.match(evidence.warnings.join('\n'), /não foram lidos/)
})

test('modelo sem o formato de metadados atual gera aviso, porque o Desktop não atualiza os dados', async (t) => {
  const { root, destination } = await workspace(t)
  assert.deepEqual((await readPowerBIProject(fixture)).warnings, [])
  const source = join(root, 'source')
  await cp(fixture, source, { recursive: true })
  await writeFile(join(source, definition, 'model.tmdl'), 'model Model\n\tculture: pt-BR\n')
  const evidence = await applyPowerBIChangeSet({ sourceRoot: source, destinationRoot: destination, changeset: await changeset([coluna], source) })
  assert.match(evidence.warnings.join('\n'), /defaultPowerBIDataSourceVersion: powerBI_V3/)
})

test('a fonte da fixture declara o tipo numérico que as medidas somam', async () => {
  const text = await readFile(join(fixture, definition, 'tables/Sales.tmdl'), 'utf8')
  assert.ok(text.includes('#table(type table [Amount = Currency.Type], {{10}, {20}, {30}})'))
})

const invalid: [string, object[], RegExp][] = [
  ['campo inexistente', [visual({ type: 'slicer', field: 'Sales[Nada]' })], /O campo Sales\[Nada\] não existe/],
  ['coluna no lugar de medida', [visual({ type: 'table', fields: ['Sales[Amount]'] }), visual({ type: 'bar', category: 'Sales[Amount]', values: ['Sales[Amount]'] }, 'b')], /exige uma medida em Y/],
  ['medida no lugar de coluna', [visual({ type: 'slicer', field: 'Sales[Baseline Sales]' })], /exige uma coluna em Values/],
  ['campo repetido', [visual({ type: 'table', fields: ['Sales[Amount]', 'sales[amount]'] })], /repete um campo/],
  ['tabela existente', [{ ...tabela, name: 'sales' }], /A tabela sales já existe/],
  ['tabela ausente', [{ ...coluna, table: 'Nada' }], /A tabela Nada não existe/],
  ['medida repetida em outra tabela', [tabela, { op: 'add-measure', table: 'Metas', name: 'Baseline Sales', expression: '1' }], /medidas são únicos/],
  ['tipos diferentes', [tabela, { ...relacao, from: 'Sales[Amount]' }], /liga tipos diferentes/],
  ['chave repetida', [{ ...tabela, rows: [['a', 1], ['A', 2]] }, coluna, relacao], /valores repetidos/],
  ['chave vazia', [{ ...tabela, rows: [['a', 1], [null, 2]] }, coluna, relacao], /valor vazio/],
  ['caminho ambíguo', [tabela, coluna, relacao, { ...relacao, name: 'r2' }], /caminho ambíguo/],
]
for (const [name, operations, message] of invalid) {
  test(`P2 bloqueia sem escrever: ${name}`, async (t) => {
    const { destination } = await workspace(t)
    await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset(operations) }), message)
    assert.equal(existsSync(destination), false)
  })
}

test('contrato P2 recusa nomes perigosos, linhas inválidas e combinações não suportadas', async () => {
  const valid = await changeset([tabela])
  const rejects = (operation: object, message = /./) => assert.throws(() => parsePowerBIChangeSet({ ...valid, operations: [operation] }), message)
  for (const name of ['../fora', 'a/b', 'NUL', 'com1', 'a.b']) rejects({ ...tabela, name })
  rejects({ ...tabela, rows: [['a']] }, /deve ter 2 valores/)
  rejects({ ...tabela, rows: [['a', 1.5]] }, /incompatível com Valor/)
  rejects({ ...tabela, columns: [{ name: 'Dia', type: 'date' }], rows: [['2026-02-30']] }, /incompatível com Dia/)
  rejects({ ...tabela, columns: [{ name: 'X', type: 'text' }, { name: 'x', type: 'integer' }] }, /repete nomes de colunas/)
  rejects({ ...coluna, expression: '1\n+ 1' }, /linha única/)
  rejects(visual({ type: 'line', category: 'Sales[Amount]', series: 'Sales[Amount]', values: ['Sales[A]', 'Sales[B]'] }), /legenda com mais de uma medida/)
  rejects(visual({ type: 'mapa', field: 'Sales[Amount]' }))
})
