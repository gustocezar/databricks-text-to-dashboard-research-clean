import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { PowerBIFilter } from '../shared/powerbi'
import { analyzePowerBIArchive, PowerBIImportError } from './powerbi'
import { buildPowerBIProjectInWorker } from './powerbi-analysis'
import { applyPowerBIChangeSet, readPowerBIProject } from './powerbi-as-code'
import { PowerBIDataModelError, readMetadataDatabase } from './powerbi-datamodel'
import { comparePowerBILayouts, comparePowerBIResults, loadPowerBISource, planPowerBIChecks, type PowerBIQueryResult } from './powerbi-homologation'
import { buildPowerBIProject, zipPowerBIProject } from './powerbi-project'
import { buildTmslFromMetadata } from './powerbi-tmsl'
import { projetoFicticio, valoresEsperados } from '../scripts/build-powerbi-replica-source.mjs'

// Salvo pelo Power BI Desktop 2.161 a partir de scripts/build-powerbi-replica-source.mjs. Só dados inventados; sem SecurityBindings.
const pbix = () => new Uint8Array(readFileSync(new URL('../fixtures/powerbi-pbix/LojaFicticia.pbix', import.meta.url)))
const NAME = 'LojaFicticia.pbix'
const withCode = (code: string) => (error: unknown) => error instanceof PowerBIImportError && error.code === code
const changed = (change: (files: Record<string, Uint8Array>) => void) => { const files = unzipSync(pbix()); change(files); return zipSync(files) }
const replicaZip = (input = pbix()) => zipPowerBIProject(buildPowerBIProject(input, NAME))
const lines = (value: Uint8Array | undefined) => strFromU8(value!).replace(/\r\n/g, '\n')

test('PBIX sozinho revela modelo, medidas, relacionamentos, RLS e filtros', () => {
  const spec = analyzePowerBIArchive(pbix(), NAME)
  assert.equal(spec.source.hasReadableModel, true)
  assert.deepEqual(spec.model.tables.map((table) => table.name).sort(), ['Calendario', 'Lojas', 'Metas por Categoria', 'Produtos', 'Vendas'])
  assert.deepEqual([spec.summary.pages, spec.summary.visuals, spec.summary.measures, spec.summary.relationships, spec.summary.roles], [3, 17, 4, 3, 1])
  assert.equal(spec.model.tables.find((table) => table.name === 'Vendas')!.measures.find((measure) => measure.name === 'Receita')!.expression, 'SUM(Vendas[Valor])')
  const filters = spec.filterContext!
  assert.equal(filters.length, 6)
  assert.ok(filters.every((filter: PowerBIFilter) => filter.translated))
  assert.match(filters.find((filter) => filter.scope === 'slicer' && filter.page === 'visaoGeral')!.description, /^Calendario\[Data\] de 01\/01\/2026 a 11\/11\/2026$/)
})

test('réplica mantém todas as tabelas, inclusive a calculada, e copia o relatório byte a byte', () => {
  const original = unzipSync(pbix())
  const project = buildPowerBIProject(pbix(), NAME)
  const model = `${project.name}.SemanticModel/definition`
  assert.equal(project.name, 'LojaFicticia - replica')
  assert.deepEqual([...project.files.keys()].filter((path) => path.startsWith(`${model}/tables/`)).map((path) => path.split('/').pop()).sort(), ['Calendario.tmdl', 'Lojas.tmdl', 'Metas por Categoria.tmdl', 'Produtos.tmdl', 'Vendas.tmdl'])
  assert.match(lines(project.files.get(`${model}/tables/Metas por Categoria.tmdl`)), /partition 'Metas por Categoria' = calculated\n[\s\S]*DATATABLE/)
  assert.match(lines(project.files.get(`${model}/model.tmdl`)), /ref table 'Metas por Categoria'/)
  for (const path of Object.keys(original).filter((item) => item.startsWith('Report/'))) assert.deepEqual(project.files.get(`${project.name}.Report/${path.slice(7)}`), original[path], path)
  assert.ok(project.warnings.some((warning) => warning.includes('dados não são copiados')))
})

test('réplica tem a mesma definição e as mesmas consultas do original', () => {
  const original = loadPowerBISource(pbix(), NAME), replica = loadPowerBISource(replicaZip(), 'replica.zip')
  assert.deepEqual(comparePowerBILayouts(original, replica), [])
  const plan = planPowerBIChecks(original)
  assert.deepEqual(plan.pending, [])
  assert.equal(plan.checks.length, 11)
  assert.deepEqual(planPowerBIChecks(replica).checks, plan.checks)
  const revenue = plan.checks.find((check) => check.id === 'visaoGeral/receita')!
  assert.match(revenue.dax, /^EVALUATE\nSUMMARIZECOLUMNS\(/)
  assert.match(revenue.dax, /DATE\(2026, ?1, ?1\)[\s\S]*DATE\(2026, ?11, ?12\)/)
  assert.match(revenue.dax, /Teste/)
})

test('homologação acusa valor, filtro e layout diferentes, e nunca aprova consulta não executada', () => {
  const plan = planPowerBIChecks(loadPowerBISource(pbix(), NAME))
  const check = plan.checks.find((item) => item.id === 'visaoGeral/receita')!
  const only = { checks: [check], pending: [] }
  const result = (value: number): PowerBIQueryResult[] => [{ id: check.id, columns: 1, rows: [[value]] }]
  const run = (replica: typeof only, a: PowerBIQueryResult[], b: PowerBIQueryResult[]) => comparePowerBIResults({ original: only, replica, originalResults: a, replicaResults: b, executionId: 'teste' })[0]!
  assert.equal(run(only, result(29419.7), result(29419.7)).status, 'passed')
  assert.equal(run(only, result(29419.7), result(43007.3)).status, 'divergent')
  assert.equal(run(only, result(29419.7), []).status, 'pending')
  assert.equal(run(only, result(1), [{ id: check.id, columns: 0, rows: [], error: 'falhou' }]).status, 'divergent')

  // O problema relatado: o original filtra o período e a réplica não. Valores coincidentes não bastam para aprovar.
  const noPeriod = changed((files) => {
    const path = 'Report/definition/pages/visaoGeral/visuals/periodo/visual.json'
    const visual = JSON.parse(strFromU8(files[path]!)); visual.visual.objects = {}
    files[path] = strToU8(JSON.stringify(visual))
  })
  const other = loadPowerBISource(noPeriod, NAME)
  const twin = { checks: planPowerBIChecks(other).checks.filter((item) => item.id === check.id), pending: [] }
  const outcome = run(twin, result(1), result(1))
  assert.equal(outcome.status, 'divergent')
  assert.match(outcome.reason!, /filtros são diferentes/)
  assert.ok(comparePowerBILayouts(loadPowerBISource(pbix(), NAME), other).some((item) => /Período/.test(item.where)))

  const moved = changed((files) => {
    const path = 'Report/definition/pages/produtos/visuals/detalhe/visual.json'
    const visual = JSON.parse(strFromU8(files[path]!)); visual.position.x += 40; files[path] = strToU8(JSON.stringify(visual))
  })
  assert.deepEqual(comparePowerBILayouts(loadPowerBISource(pbix(), NAME), loadPowerBISource(moved, NAME)).map((item) => item.what), ['posição'])
})

test('arquivo sem modelo, corrompido ou de outro tipo tem erro claro', async () => {
  assert.throws(() => buildPowerBIProject(changed((files) => { delete files.DataModel }), NAME), withCode('POWERBI_MODEL_NOT_FOUND'))
  const broken = changed((files) => { files.DataModel = files.DataModel!.slice(0, 9_000) })
  assert.throws(() => buildPowerBIProject(broken, NAME), withCode('POWERBI_MODEL_UNREADABLE'))
  assert.equal(analyzePowerBIArchive(broken, NAME).source.hasReadableModel, false)
  assert.throws(() => readMetadataDatabase(strToU8('isto não é um modelo')), PowerBIDataModelError)
  // Cortado antes do primeiro bloco, na variante de várias linhas de execução.
  const signature = Buffer.from('This backup was created using multithreaded XPrs9.', 'utf16le')
  for (const extra of [0, 7, 39]) {
    const cut = changed((files) => { files.DataModel = new Uint8Array(Buffer.concat([signature, Buffer.alloc(102 - signature.length), Buffer.alloc(extra)])) })
    assert.equal(analyzePowerBIArchive(cut, NAME).source.hasReadableModel, false)
    assert.throws(() => buildPowerBIProject(cut, NAME), withCode('POWERBI_MODEL_UNREADABLE'))
  }
  // Um arquivo pequeno não pode pedir, ao ser aberto, mais memória que o limite.
  const huge = changed((files) => { files.DataModel = new Uint8Array(6 * 1024 * 1024) })
  assert.throws(() => buildPowerBIProject(huge, NAME, 5 * 1024 * 1024), withCode('POWERBI_PART_TOO_LARGE'))
  assert.throws(() => buildPowerBIProject(changed((files) => { files['Report/definition/../../fora.json'] = strToU8('{}') }), NAME), withCode('POWERBI_ARCHIVE_INVALID'))
  await assert.rejects(buildPowerBIProjectInWorker(replicaZip(), 'projeto.zip'), withCode('POWERBI_EXTENSION_INVALID'))
})

test('relatório ligado a modelo publicado vira projeto que usa o mesmo modelo', () => {
  const connected = changed((files) => {
    delete files.DataModel
    files.Connections = strToU8(JSON.stringify({ Version: 6, Connections: [{ Name: 'EntityDataSource', ConnectionString: 'Data Source=powerbi://api.powerbi.com/v1.0/myorg/Loja%20Teste;Initial Catalog="[Loja] Modelo; A";Integrated Security=ClaimsToken', ConnectionType: 'pbiServiceXmlaStyleLive', PbiModelDatabaseName: '00000000-0000-0000-0000-000000000001' }] }))
    files['docProps/custom.xml'] = strToU8('<Properties><property name="MSIP_Label_x_Name"><vt:lpwstr>Restrito</vt:lpwstr></property></Properties>')
  })
  const project = buildPowerBIProject(connected, NAME)
  assert.deepEqual(project.spec.source.publishedModel, { id: '00000000-0000-0000-0000-000000000001', name: '[Loja] Modelo; A', workspace: 'Loja Teste' })
  assert.ok(project.spec.warnings.some((warning) => warning.includes('modelo publicado')))
  assert.equal([...project.files.keys()].some((path) => path.includes('.SemanticModel')), false)
  const reference = JSON.parse(strFromU8(project.files.get(`${project.name}.Report/definition.pbir`)!)).datasetReference
  assert.equal(reference.byConnection.connectionString, 'Data Source=powerbi://api.powerbi.com/v1.0/myorg/Loja%20Teste;Initial Catalog="[Loja] Modelo; A";Integrated Security=ClaimsToken;Access Mode=readonly;semanticmodelid=00000000-0000-0000-0000-000000000001')
  assert.ok(project.warnings.some((warning) => warning.includes('"Restrito"')))
  const original = loadPowerBISource(connected, NAME), replica = loadPowerBISource(zipPowerBIProject(project), 'replica.zip')
  assert.deepEqual(comparePowerBILayouts(original, replica), [])
  assert.deepEqual(planPowerBIChecks(replica).checks, planPowerBIChecks(original).checks)
  const secret = changed((files) => { delete files.DataModel; files.Connections = strToU8(JSON.stringify({ Connections: [{ ConnectionString: 'Data Source=powerbi://api.powerbi.com/v1.0/myorg/A;Initial Catalog=B;User ID=u;Password=nao-copiar' }] })) })
  assert.equal([...buildPowerBIProject(secret, NAME).files.values()].some((content) => strFromU8(content).includes('nao-copiar')), false)
})

test('alteração por código funciona sobre a réplica e não toca no projeto de partida', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'dtd-powerbi-pbix-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const sourceRoot = join(root, 'replica')
  for (const [path, content] of buildPowerBIProject(pbix(), NAME).files) { await mkdir(dirname(join(sourceRoot, path)), { recursive: true }); await writeFile(join(sourceRoot, path), content) }
  const { baselineId, sourceFingerprint } = await readPowerBIProject(sourceRoot)
  const evidence = await applyPowerBIChangeSet({ sourceRoot, destinationRoot: join(root, 'alterada'), changeset: { kind: 'PowerBIChangeSet', version: 1, changesetId: 'altera-replica', baselineId, sourceFingerprint, operations: [
    { op: 'add-measure', table: 'Vendas', name: 'Maior Venda', expression: 'MAX(Vendas[Valor])' },
    { op: 'add-visual', page: 'Produtos', name: 'maiorVenda', title: 'Maior venda', position: { x: 24, y: 500, width: 300, height: 196 }, visual: { type: 'bar', category: 'Produtos[Categoria]', values: ['Vendas[Maior Venda]'] } },
  ] } })
  assert.equal(evidence.changedFiles.length, 2)
  assert.equal(evidence.sourceHashBefore, evidence.sourceHashAfter)
})

test('tabela de sistema fica fora do modelo, e tabela calculada fica dentro', () => {
  const tables: Record<string, Record<string, string | number | null>[]> = { Table: [{ ID: 1, ModelID: 1, Name: 'Normal', SystemFlags: 0 }, { ID: 2, ModelID: 1, Name: 'Calculada', SystemFlags: 2 }, { ID: 3, ModelID: 0, Name: 'H$Normal', SystemFlags: 1 }], Model: [{ ID: 1 }] }
  const { database } = buildTmslFromMetadata({ rows: (name) => (tables[name] || []) as never }, 'Teste')
  assert.deepEqual((database.model.tables as { name: string }[]).map((table) => table.name), ['Normal', 'Calculada'])
})

test('gerador fictício grava as datas que o Desktop exige para manter o período', () => {
  const files = projetoFicticio() as Map<string, string>
  for (const page of ['visaoGeral', 'produtos']) {
    const data = JSON.parse(files.get(`LojaFicticia.Report/definition/pages/${page}/visuals/periodo/visual.json`)!).visual.objects.data[0].properties
    assert.equal(data.startDate.expr.Literal.Value, "datetime'2026-01-01T00:00:00'")
    assert.equal(data.endDate.expr.Literal.Value, "datetime'2026-11-11T00:00:00'")
  }
  assert.ok(JSON.stringify(valoresEsperados()).includes('29419.7'))
})
