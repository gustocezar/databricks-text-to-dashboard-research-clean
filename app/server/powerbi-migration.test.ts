import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { analyzePowerBIArchive } from './powerbi'
import { allPowerBISelection, buildPowerBIMigrationPlan, defaultPowerBISyntheticContract, resolvePowerBISelection, type PowerBIEnhancement } from '../shared/powerbi-migration'
import { buildPowerBISyntheticDashboard, generatePowerBIDbldatagenScript, generatePowerBISyntheticDataset, parseSupportedPowerBIMeasure } from '../shared/powerbi-synthetic'
import type { PowerBIReportSpec } from '../shared/powerbi'
import { createPowerBIGuidedDraft, parsePowerBIGuidedDraft, powerBIGuidedSteps, type PowerBIGuidedDraftInput } from '../shared/powerbi-guided-draft'

const json = (value: unknown) => strToU8(JSON.stringify(value))

function migrationFixture() {
  return analyzePowerBIArchive(zipSync({
    DataModelSchema: json({ model: {
      name: 'Modelo comercial sintético', culture: 'pt-BR',
      tables: [
        { name: 'Vendas', columns: [
          { name: 'Valor', dataType: 'double', sourceColumn: 'Valor' },
          { name: 'RegiaoId', dataType: 'int64', sourceColumn: 'RegiaoId' },
          { name: 'Categoria', dataType: 'string', sourceColumn: 'Categoria' },
          { name: 'Data', dataType: 'dateTime', sourceColumn: 'Data' },
        ], measures: [
          { name: 'Receita', expression: 'SUM(Vendas[Valor])' },
          { name: 'Receita dobrada', expression: 'Vendas[Receita] * 2' },
          { name: 'Transações', expression: 'COUNTROWS(Vendas)' },
          { name: 'Receita filtrada', expression: 'CALCULATE(SUM(Vendas[Valor]), Vendas[Categoria] = "A")' },
        ], partitions: [{ name: 'Vendas', mode: 'directQuery', source: { type: 'm', expression: 'let q = DatabricksMultiCloud.Catalogs("host.internal") in q' } }] },
        { name: 'Regioes', columns: [
          { name: 'Id', dataType: 'int64', sourceColumn: 'Id' },
          { name: 'Regiao', dataType: 'string', sourceColumn: 'Regiao' },
        ], measures: [], partitions: [] },
      ],
      relationships: [{ name: 'Vendas_Regioes', fromTable: 'Vendas', fromColumn: 'RegiaoId', toTable: 'Regioes', toColumn: 'Id', isActive: true }],
      roles: [{ name: 'Regional', tablePermissions: [{ tableName: 'Vendas', filterExpression: '[Categoria] = "A"' }] }],
    } }),
    'Report/definition/pages/pages.json': json({ pageOrder: ['resumo'] }),
    'Report/definition/pages/resumo/page.json': json({ name: 'resumo', displayName: 'Resumo', width: 1280, height: 720 }),
    'Report/definition/pages/resumo/visuals/cartao/visual.json': json({ name: 'cartao', position: { x: 10, y: 20, width: 250, height: 120 }, visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ queryRef: 'Vendas.Receita', displayName: 'Receita' }] } } } } }),
    'Report/definition/pages/resumo/visuals/barras/visual.json': json({ name: 'barras', position: { x: 300, y: 20, width: 500, height: 300 }, visual: { visualType: 'clusteredColumnChart', query: { queryState: { Category: { projections: [{ queryRef: 'Vendas.Categoria', displayName: 'Categoria' }] }, Values: { projections: [{ queryRef: 'Vendas.Receita', displayName: 'Receita' }] } } } } }),
    'Report/definition/pages/resumo/visuals/regioes/visual.json': json({ name: 'regioes', position: { x: 300, y: 350, width: 500, height: 300 }, visual: { visualType: 'barChart', query: { queryState: { Category: { projections: [{ queryRef: 'Regioes.Regiao', displayName: 'Regiao' }] }, Values: { projections: [{ queryRef: 'Vendas.Receita', displayName: 'Receita' }] } } } } }),
    'Report/definition/report.json': json({ filters: [] }),
  }), 'comercial.pbit')
}

function planFor(strategy: 'as_is' | 'selective' | 'enhancement' | 'redesign' = 'as_is', enhancements: PowerBIEnhancement[] = []) {
  const spec = migrationFixture()
  return buildPowerBIMigrationPlan(spec, {
    accessMode: 'metadata_only', strategy, delivery: 'react-app', layoutModelId: 'comercial',
    selection: strategy === 'selective' || strategy === 'redesign' ? { pages: [], visuals: ['resumo/barras'], measures: [] } : allPowerBISelection(spec),
    enhancements, createdAt: '2026-12-18T12:00:00.000Z',
  })
}

test('migração as-is seleciona o escopo legível e não declara homologação real', () => {
  const spec = migrationFixture()
  const plan = planFor()
  assert.equal(plan.selection.pages.length, 1)
  assert.equal(plan.selection.visuals.length, 3)
  assert.equal(plan.selection.measures.length, 4)
  assert.equal(plan.selection.tables.length, 2)
  assert.deepEqual(plan.selection.relationships, ['Vendas_Regioes'])
  assert.equal(plan.evidence.kind, 'synthetic')
  assert.equal(plan.evidence.syntheticOnly, true)
  assert.equal(plan.evidence.productionRlsValidation, false)
  assert.equal(plan.evidence.productionPerformanceComparison, false)
  assert.equal(plan.workingCopy.originalPreserved, true)
  assert.equal(spec.containsData, false)
})

test('seleção por página inclui visuais; seleção por medida resolve dependências DAX recursivas', () => {
  const spec = migrationFixture()
  const pageClosure = resolvePowerBISelection(spec, { pages: ['resumo'], visuals: [], measures: [] }, 'selective')
  assert.equal(pageClosure.visuals.length, 3)
  assert.ok(pageClosure.visuals.includes('resumo/cartao'))
  assert.ok(pageClosure.automatic.visuals.includes('resumo/cartao'))

  const measureClosure = resolvePowerBISelection(spec, { pages: [], visuals: [], measures: ['Vendas[Receita dobrada]'] }, 'selective')
  assert.ok(measureClosure.measures.includes('Vendas[Receita dobrada]'))
  assert.ok(measureClosure.measures.includes('Vendas[Receita]'))
  assert.ok(measureClosure.columns.includes('Vendas[Valor]'))
  assert.ok(measureClosure.automatic.measures.includes('Vendas[Receita]'))
})

test('seleção de visual entre tabelas inclui relacionamento e RLS aplicável', () => {
  const spec = migrationFixture()
  const closure = resolvePowerBISelection(spec, { pages: [], visuals: ['resumo/regioes'], measures: [] }, 'selective')
  assert.deepEqual(closure.pages, ['resumo'])
  assert.ok(closure.tables.includes('Vendas'))
  assert.ok(closure.tables.includes('Regioes'))
  assert.ok(closure.columns.includes('Regioes[Regiao]'))
  assert.deepEqual(closure.relationships, ['Vendas_Regioes'])
  assert.deepEqual(closure.roles, ['Regional'])
  assert.ok(closure.columns.includes('Vendas[RegiaoId]'))
  assert.ok(closure.columns.includes('Regioes[Id]'))
})

test('aprimoramento entra em cópia planejada sem alterar baseline e rejeita colisões', () => {
  const spec = migrationFixture()
  const enhancement: PowerBIEnhancement = { id: 'Vendas[Receita nova]', kind: 'measure', table: 'Vendas', name: 'Receita nova', expression: 'SUM(Vendas[Valor])', rationale: 'Demonstrar indicador adicional' }
  const plan = planFor('enhancement', [enhancement])
  assert.ok(plan.selection.measures.includes(enhancement.id))
  assert.equal(spec.model.tables[0]?.measures.some((measure) => measure.name === enhancement.name), false)
  assert.throws(() => planFor('enhancement', [{ ...enhancement, id: 'Vendas[Receita]', name: 'Receita' }]), /Já existe um campo/)
})

test('modo embedded é somente candidato e PBIP de destino não promete regravar binário', () => {
  const spec = migrationFixture()
  const plan = buildPowerBIMigrationPlan(spec, {
    accessMode: 'embedded_data', strategy: 'as_is', delivery: 'powerbi-pbip', layoutModelId: 'executivo', selection: allPowerBISelection(spec),
  })
  assert.equal(plan.access.availability, 'embedded-candidate')
  assert.match(plan.access.detail, /Nenhum DataModel binário/)
  assert.equal(plan.evidence.kind, 'synthetic')
  assert.equal(plan.workingCopy.status, 'planned-not-written')
  assert.match(plan.warnings.join(' '), /não regrava PBIX\/PBIT binário/)
})

test('geração local é reproduzível, altera com a seed e preserva integridade referencial', () => {
  const spec = migrationFixture()
  const plan = planFor()
  const first = generatePowerBISyntheticDataset(spec, plan)
  const second = generatePowerBISyntheticDataset(spec, plan)
  assert.deepEqual(first.tables, second.tables)
  assert.deepEqual(first.relationships, [{ id: 'Vendas_Regioes', status: 'verified', detail: 'Integridade referencial verificada na amostra; zero registros órfãos.' }])
  const changed = generatePowerBISyntheticDataset(spec, { ...plan, synthetic: { ...plan.synthetic, seed: 'outra-seed' } })
  assert.notDeepEqual(first.tables[0]?.rows, changed.tables[0]?.rows)
})

test('subconjunto DAX calcula números somente da massa e deixa CALCULATE sem valor inventado', () => {
  const spec = migrationFixture()
  const plan = planFor()
  const dataset = generatePowerBISyntheticDataset(spec, plan)
  const table = dataset.tables.find((item) => item.name === 'Vendas')!
  const valueIndex = table.columns.indexOf('Valor')
  const expected = table.rows.reduce((total, row) => total + (typeof row[valueIndex] === 'number' ? row[valueIndex] as number : 0), 0)
  const revenue = dataset.indicators.find((item) => item.id === 'Vendas[Receita]')!
  assert.equal(revenue.status, 'calculated')
  assert.ok(Math.abs((revenue.value || 0) - expected) < 0.001)
  assert.equal(dataset.indicators.find((item) => item.id === 'Vendas[Transações]')?.value, 40)
  const filtered = dataset.indicators.find((item) => item.id === 'Vendas[Receita filtrada]')!
  assert.equal(filtered.status, 'unsupported')
  assert.equal(filtered.value, null)
  assert.equal(parseSupportedPowerBIMeasure('CALCULATE(SUM(Vendas[Valor]))'), null)
})

test('prévia React/HTML compartilha DashboardSpec sintético e gráfico de medida simples', () => {
  const spec = migrationFixture()
  const plan = planFor()
  const dataset = generatePowerBISyntheticDataset(spec, plan)
  const dashboard = buildPowerBISyntheticDashboard(spec, plan, dataset)
  assert.equal(dashboard.kind, 'DashboardSpec')
  assert.equal(dashboard.source, 'synthetic')
  assert.equal(dashboard.modelId, 'comercial')
  assert.ok(dashboard.kpis.some((item) => item.label === 'Receita' && typeof item.value === 'number'))
  assert.ok(dashboard.charts.some((chart) => chart.id === 'synthetic-resumo-barras'))
  assert.match(dashboard.narrative, /sem consultar as fontes/)
  assert.equal(dashboard.suggestedQuestions.length, 0)
})

test('perfil de performance limita amostra local e script conserva volume sem escrita automática', () => {
  const spec = migrationFixture()
  const base = planFor()
  const plan = { ...base, synthetic: { ...base.synthetic, profile: 'performance' as const, rowsPerTable: 5_000, localSampleRowsPerTable: 200 } }
  const dataset = generatePowerBISyntheticDataset(spec, plan)
  assert.equal(dataset.tables[0]?.materializedRowCount, 200)
  assert.equal(dataset.tables[0]?.requestedRowCount, 5_000)
  const script = generatePowerBIDbldatagenScript(spec, plan)
  assert.match(script, /ROWS_PER_TABLE = 5000/)
  assert.match(script, /WRITE_TO_UC = False/)
  assert.match(script, /import dbldatagen as dg/)
  assert.match(script, /id % 5000/)
  assert.doesNotMatch(script, /id % ROWS_PER_TABLE/)
  assert.doesNotMatch(script, /host\.internal/)
})

test('script Spark escapa SQL e comentários, protege id e escreve identificadores Delta seguros', () => {
  const spec = migrationFixture()
  const source = spec.model.tables[0]!
  const target = spec.model.tables[1]!
  const relationship = spec.model.relationships[0]!
  source.name = 'Vendas (2025)\nunsafe = True'
  source.columns[1]!.name = 'id'
  source.columns[1]!.dataType = 'string'
  target.columns[0]!.name = "Região'Oeste"
  target.columns[0]!.dataType = 'string'
  relationship.fromTable = source.name
  relationship.fromColumn = 'id'
  relationship.toColumn = target.columns[0]!.name
  const plan = buildPowerBIMigrationPlan(spec, {
    accessMode: 'metadata_only', strategy: 'as_is', delivery: 'react-app', layoutModelId: 'comercial',
    selection: allPowerBISelection(spec), createdAt: '2026-12-18T12:00:00.000Z',
  })
  const script = generatePowerBIDbldatagenScript(spec, plan)
  assert.match(script, /withColumn\('_dtd_source_row_id', col\('id'\)\)/)
  assert.match(script, /\.drop\('_dtd_source_row_id'\)/)
  assert.match(script, /_dtd_source_row_id % 40/)
  assert.match(script, /concat\(\\'Região\\'\\'Oeste-/)
  assert.doesNotMatch(script, /\nunsafe = True/)
  assert.match(script, /re\.sub\(r"\[\^a-z0-9_\]\+"/)
  assert.match(script, /saveAsTable\(f"`\{CATALOG\}`\.`\{SCHEMA\}`\.`\{safe_name\}`"\)/)
})

test('filtros do relatório acompanham qualquer seleção com páginas', () => {
  const spec = migrationFixture()
  spec.report.filters = ['Vendas[Categoria] = "A"']
  const closure = resolvePowerBISelection(spec, { pages: [], visuals: ['resumo/barras'], measures: [] }, 'redesign')
  assert.deepEqual(closure.filters, ['Vendas[Categoria] = "A"'])
  assert.ok(closure.columns.includes('Vendas[Categoria]'))
})

test('coluna calculada entre tabelas fecha relacionamento antes da geração', () => {
  const spec = migrationFixture()
  const enhancement: PowerBIEnhancement = { id: 'Vendas[Regiao calculada]', kind: 'calculated-column', table: 'Vendas', name: 'Regiao calculada', expression: 'RELATED(Regioes[Regiao])', rationale: 'Testar dependência' }
  const closure = resolvePowerBISelection(spec, { pages: [], visuals: ['resumo/barras'], measures: [] }, 'redesign', [enhancement])
  assert.ok(closure.tables.includes('Regioes'))
  assert.ok(closure.columns.includes('Regioes[Regiao]'))
  assert.deepEqual(closure.relationships, ['Vendas_Regioes'])
})

test('configuração sintética inválida e escopo vazio são bloqueados', () => {
  const spec = migrationFixture()
  const synthetic = { ...defaultPowerBISyntheticContract(spec), destination: { catalog: 'main;drop', schema: 'safe', writeToUnityCatalog: false as const } }
  assert.throws(() => buildPowerBIMigrationPlan(spec, { accessMode: 'metadata_only', strategy: 'as_is', delivery: 'html', layoutModelId: 'executivo', selection: allPowerBISelection(spec), synthetic }), /Catálogo e schema/)
  assert.throws(() => buildPowerBIMigrationPlan(spec, { accessMode: 'metadata_only', strategy: 'selective', delivery: 'html', layoutModelId: 'executivo', selection: { pages: [], visuals: [], measures: [] } }), /Selecione ao menos/)
})

function guidedInputFor(spec: PowerBIReportSpec, strategy: 'as_is' | 'selective' | 'enhancement' | 'redesign' = 'as_is'): PowerBIGuidedDraftInput {
  return {
    currentStep: 'review', accessMode: 'metadata_only', strategy, delivery: 'react-app', layoutModelId: 'comercial',
    selection: allPowerBISelection(spec), enhancements: [], synthetic: defaultPowerBISyntheticContract(spec),
  }
}

test('fluxo guiado inclui aprimoramentos somente na estratégia correspondente', () => {
  assert.deepEqual(powerBIGuidedSteps('as_is'), ['access', 'strategy', 'scope', 'layout', 'synthetic', 'review'])
  assert.deepEqual(powerBIGuidedSteps('enhancement'), ['access', 'strategy', 'scope', 'enhancements', 'layout', 'synthetic', 'review'])
})

test('rascunho guiado preserva escolhas no round-trip sem incluir relatório ou dados', () => {
  const spec = migrationFixture()
  const draft = createPowerBIGuidedDraft(spec, guidedInputFor(spec), '2026-12-23T12:00:00.000Z')
  const restored = parsePowerBIGuidedDraft(spec, structuredClone(draft))
  assert.deepEqual(restored, draft)
  assert.equal(restored.baselineId, spec.assessment.baselineId)
  assert.equal(restored.sourceFingerprint, spec.assessment.sourceFingerprint)
  assert.equal('report' in restored, false)
  assert.equal('dataset' in restored, false)
})

test('rascunho guiado rejeita baseline e fingerprint diferentes', () => {
  const spec = migrationFixture()
  const draft = createPowerBIGuidedDraft(spec, guidedInputFor(spec), '2026-12-23T12:00:00.000Z')
  assert.throws(() => parsePowerBIGuidedDraft(spec, { ...draft, baselineId: 'outra-baseline' }), /outra baseline ou versão/)
  assert.throws(() => parsePowerBIGuidedDraft(spec, { ...draft, sourceFingerprint: 'outro-fingerprint' }), /outra baseline ou versão/)
})

test('rascunho guiado rejeita seleção desconhecida', () => {
  const spec = migrationFixture()
  const draft = createPowerBIGuidedDraft(spec, guidedInputFor(spec), '2026-12-23T12:00:00.000Z')
  assert.throws(() => parsePowerBIGuidedDraft(spec, { ...draft, selection: { ...draft.selection, visuals: ['pagina/visual-inexistente'] } }), /referência desconhecida em visuals/)
})

test('rascunho guiado rejeita aprimoramento com ID inconsistente', () => {
  const spec = migrationFixture()
  const input = guidedInputFor(spec, 'enhancement')
  input.enhancements = [{ id: 'Vendas[Receita nova]', kind: 'measure', table: 'Vendas', name: 'Receita nova', expression: 'SUM(Vendas[Valor])', rationale: 'Testar rascunho' }]
  const draft = createPowerBIGuidedDraft(spec, input, '2026-12-23T12:00:00.000Z')
  draft.enhancements[0]!.id = 'Vendas[Outro nome]'
  assert.throws(() => parsePowerBIGuidedDraft(spec, draft), /identificador do aprimoramento/)
})

test('rascunho guiado rejeita etapa incompatível e aprimoramento malformado', () => {
  const spec = migrationFixture()
  const draft = createPowerBIGuidedDraft(spec, guidedInputFor(spec), '2026-12-23T12:00:00.000Z')
  assert.throws(() => parsePowerBIGuidedDraft(spec, { ...draft, currentStep: 'enhancements' }), /não pertence à estratégia/)
  assert.throws(() => parsePowerBIGuidedDraft(spec, { ...draft, enhancements: [null] }), /não é um objeto válido/)
  assert.throws(() => parsePowerBIGuidedDraft(spec, { ...draft, enhancements: [{ kind: 'measure', expression: 42 }] }), /deve ser um texto/)
})
