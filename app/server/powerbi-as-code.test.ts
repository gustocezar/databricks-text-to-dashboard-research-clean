import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parsePowerBIChangeSet } from '../shared/powerbi-changeset'
import { applyPowerBIChangeSet, readPowerBIProject, rollbackPowerBIWorkingCopy } from './powerbi-as-code'

const fixture = fileURLToPath(new URL('../fixtures/powerbi-as-code/', import.meta.url))
const addMeasure = {
  op: 'add-measure', table: 'Sales', name: 'Total Sales', expression: 'SUM(Sales[Amount])',
  formatString: '#,0.00', description: 'Synthetic total for the controlled P0 fixture.',
} as const
const addCard = {
  op: 'add-card', page: 'Overview', name: 'totalSalesCard', measure: 'Sales[Total Sales]',
  position: { x: 420, y: 24, width: 280, height: 120 }, title: 'Total Sales',
} as const

async function changeset(operations: object[] = [addMeasure, addCard]) {
  const source = await readPowerBIProject(fixture)
  return {
    kind: 'PowerBIChangeSet', version: 1, changesetId: 'p0-synthetic',
    baselineId: source.baselineId, sourceFingerprint: source.sourceFingerprint, operations,
  }
}

async function workspace(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'dtd-powerbi-p0-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return { root, destination: join(root, 'copy') }
}

test('P0 adiciona medida e cartão em cópia com diff cirúrgico, idempotência e rollback', async (t) => {
  const { destination } = await workspace(t)
  const before = await readPowerBIProject(fixture)
  const originalTable = await readFile(join(fixture, 'Synthetic.SemanticModel/definition/tables/Sales.tmdl'), 'utf8')
  const originalVisual = await readFile(join(fixture, 'Synthetic.Report/definition/pages/Overview/visuals/status/visual.json'), 'utf8')
  const evidence = await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset() })
  const after = await readPowerBIProject(destination)
  const sourceAfter = await readPowerBIProject(fixture)

  assert.equal(evidence.status, 'passed')
  assert.equal(evidence.alreadyApplied, false)
  assert.deepEqual(evidence.changedFiles, [
    'Synthetic.Report/definition/pages/Overview/visuals/totalSalesCard/visual.json',
    'Synthetic.SemanticModel/definition/tables/Sales.tmdl',
  ])
  assert.equal(after.model.tables[0]?.measures.length, before.model.tables[0]!.measures.length + 1)
  assert.equal(after.report.pages[0]?.visuals.length, before.report.pages[0]!.visuals.length + 1)
  assert.equal(after.model.tables[0]?.measures.find((measure) => measure.name === 'Total Sales')?.expression, 'SUM(Sales[Amount])')
  assert.equal(after.report.pages[0]?.visuals.find((visual) => visual.id === 'totalSalesCard')?.mappedKind, 'kpi')
  const card = JSON.parse(await readFile(join(destination, 'Synthetic.Report/definition/pages/Overview/visuals/totalSalesCard/visual.json'), 'utf8'))
  assert.deepEqual(card.visual.query.queryState.Values.projections[0].field, {
    Measure: { Expression: { SourceRef: { Entity: 'Sales' } }, Property: 'Total Sales' },
  })
  assert.equal(sourceAfter.sourceFingerprint, before.sourceFingerprint)
  assert.equal(await readFile(join(fixture, 'Synthetic.SemanticModel/definition/tables/Sales.tmdl'), 'utf8'), originalTable)
  assert.equal(await readFile(join(destination, 'Synthetic.Report/definition/pages/Overview/visuals/status/visual.json'), 'utf8'), originalVisual)
  assert.equal(evidence.validation.daxExecution, 'not-run')
  assert.equal(evidence.validation.desktop, 'not-run')

  const repeated = await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset() })
  assert.equal(repeated.alreadyApplied, true)
  assert.equal(repeated.targetHashAfter, evidence.targetHashAfter)
  assert.equal((await readPowerBIProject(destination)).model.tables[0]?.measures.filter((measure) => measure.name === 'Total Sales').length, 1)

  const rollback = await rollbackPowerBIWorkingCopy(repeated)
  assert.deepEqual(rollback, { status: 'passed', sourcePreserved: true, destinationRemoved: true })
  assert.equal(existsSync(destination), false)
  assert.equal((await readPowerBIProject(fixture)).sourceFingerprint, before.sourceFingerprint)
})

test('atualização de indicador substitui somente a expressão e preserva propriedades não alteradas', async (t) => {
  const { destination } = await workspace(t)
  const update = {
    op: 'update-measure', table: 'Sales', name: 'Baseline Sales',
    expectedExpression: 'SUM(Sales[Amount])', expression: 'SUM(Sales[Amount]) * 2',
  }
  const evidence = await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset([update]) })
  const updated = await readPowerBIProject(destination)
  const text = await readFile(join(destination, 'Synthetic.SemanticModel/definition/tables/Sales.tmdl'), 'utf8')
  assert.deepEqual(evidence.changedFiles, ['Synthetic.SemanticModel/definition/tables/Sales.tmdl'])
  assert.equal(updated.model.tables[0]?.measures.find((measure) => measure.name === 'Baseline Sales')?.expression, 'SUM(Sales[Amount]) * 2')
  assert.match(text, /displayFolder: Synthetic/)
  assert.match(text, /formatString: #,0\.00/)
  assert.equal((await readPowerBIProject(fixture)).model.tables[0]?.measures[0]?.expression, 'SUM(Sales[Amount])')
})

test('TMDL gerado usa aspas, descrição com /// e expressão multilinha no formato aceito pelo Power BI', async (t) => {
  const { destination } = await workspace(t)
  const operations = [
    addMeasure,
    { op: 'add-measure', table: 'Sales', name: 'Total: revisado', expression: 'VAR x = 1\nRETURN x', formatString: '0' },
    { op: 'add-measure', table: 'Sales', name: 'Simples', expression: '1' },
  ]
  await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset(operations) })
  // O escritor preserva as quebras de linha da origem, que no Windows podem ser CRLF.
  const text = (await readFile(join(destination, 'Synthetic.SemanticModel/definition/tables/Sales.tmdl'), 'utf8')).replaceAll('\r\n', '\n')
  assert.ok(text.includes("\t/// Synthetic total for the controlled P0 fixture.\n\tmeasure 'Total Sales' = SUM(Sales[Amount])\n\t\tformatString: #,0.00\n"))
  assert.ok(text.includes("\tmeasure 'Total: revisado' =\n\t\t\tVAR x = 1\n\t\t\tRETURN x\n\t\tformatString: 0\n"))
  assert.ok(text.includes('\tmeasure Simples = 1\n'))
  assert.doesNotMatch(text, /description:/)
})

test('fingerprint, baseline e expressão esperada divergentes bloqueiam antes da cópia', async (t) => {
  const { destination } = await workspace(t)
  const invalid = await changeset()
  invalid.sourceFingerprint = '0'.repeat(64)
  await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: invalid }), /fingerprint divergente/i)
  assert.equal(existsSync(destination), false)

  const stale = await changeset([{ op: 'update-measure', table: 'Sales', name: 'Baseline Sales', expectedExpression: 'SUM(Sales[Amount]) * 99', expression: '1' }])
  await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: stale }), /diverge da baseline esperada/)
  assert.equal(existsSync(destination), false)
})

test('medida duplicada, página ausente, visual duplicado e posição inválida não escrevem', async (t) => {
  const { destination } = await workspace(t)
  await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset([{ ...addMeasure, name: 'Baseline Sales' }]) }), /Já existe um campo/)
  await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset([addMeasure, { ...addCard, page: 'Missing' }]) }), /página Missing não existe/)
  await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset([addMeasure, { ...addCard, name: 'status', measure: 'Sales[Baseline Sales]' }]) }), /visual Overview\/status já existe/)
  await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset([addMeasure, { ...addCard, position: { x: 1200, y: 0, width: 200, height: 100 } }]) }), /ultrapassa os limites/)
  assert.equal(existsSync(destination), false)
})

test('path traversal e operações duplicadas são recusados pelo contrato', async () => {
  const valid = await changeset()
  assert.throws(() => parsePowerBIChangeSet({ ...valid, operations: [{ ...addCard, name: '../escape' }] }))
  assert.throws(() => parsePowerBIChangeSet({ ...valid, operations: [{ ...addCard, page: '../../outside' }] }))
  assert.throws(() => parsePowerBIChangeSet({ ...valid, operations: [addMeasure, addMeasure] }), /Operação duplicada/)
  assert.throws(() => parsePowerBIChangeSet({ ...valid, operations: [addMeasure, { op: 'update-measure', table: 'Sales', name: 'Total Sales', expectedExpression: '1', expression: '2' }] }), /Operação duplicada/)
})

test('cópia com alteração fora do escopo gera conflito e não é sobrescrita', async (t) => {
  const { root, destination } = await workspace(t)
  await cp(fixture, destination, { recursive: true })
  await writeFile(join(root, 'source-note.txt'), 'outside destination')
  await writeFile(join(destination, 'unexpected.txt'), 'preserve conflict')
  await assert.rejects(applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset() }), /fora do changeset/)
  assert.equal(await readFile(join(destination, 'unexpected.txt'), 'utf8'), 'preserve conflict')
})

test('rollback recusa cópia modificada depois da evidência', async (t) => {
  const { destination } = await workspace(t)
  const evidence = await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset: await changeset() })
  await writeFile(join(destination, 'later-change.txt'), 'do not delete')
  await assert.rejects(rollbackPowerBIWorkingCopy(evidence), /cópia foi modificada/)
  assert.equal(existsSync(destination), true)
})


test('segunda execução rejeita alteração manual escondida no mesmo arquivo autorizado', async (t) => {
  const { destination } = await workspace(t)
  const input = { sourceRoot: fixture, destinationRoot: destination, changeset: await changeset() }
  await applyPowerBIChangeSet(input)
  const table = join(destination, 'Synthetic.SemanticModel/definition/tables/Sales.tmdl')
  await writeFile(table, `${await readFile(table, 'utf8')}\tcustomUnreviewedChange: true\n`)
  await assert.rejects(applyPowerBIChangeSet(input), /diverge do conteúdo esperado/)
  assert.match(await readFile(table, 'utf8'), /customUnreviewedChange: true/)
})

test('preflight bloqueia projeto sem definition.pbir antes de criar a cópia', async (t) => {
  const { root, destination } = await workspace(t)
  await cp(fixture, destination, { recursive: true })
  await rm(join(destination, 'Synthetic.Report/definition.pbir'))
  const output = join(root, 'output')
  await assert.rejects(applyPowerBIChangeSet({
    sourceRoot: destination,
    destinationRoot: output,
    changeset: await changeset(),
  }), /definition\.pbir/)
  assert.equal(existsSync(output), false)
})
