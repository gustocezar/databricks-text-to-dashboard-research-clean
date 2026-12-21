import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { analyzePowerBIArchive } from './powerbi'
import { comparePowerBIPerformance, createPowerBIPerformanceTemplate, parsePowerBIPerformanceEvidence, POWERBI_REPORT_OPEN_ID, type PowerBIPerformanceEvidence } from '../shared/powerbi-performance'

const json = (value: unknown) => strToU8(JSON.stringify(value))

function performanceSpec() {
  const visual = (id: string) => json({ name: id, position: { x: 0, y: 0, z: 0, width: 200, height: 100 }, visual: { visualType: 'card' } })
  return analyzePowerBIArchive(zipSync({
    DataModelSchema: json({ model: { name: 'Performance', tables: [{ name: 'Vendas', columns: [], measures: [], partitions: [] }] } }),
    'Report/definition/pages/pages.json': json({ pageOrder: ['resumo'] }),
    'Report/definition/pages/resumo/page.json': json({ name: 'resumo', displayName: 'Resumo', width: 1280, height: 720 }),
    'Report/definition/pages/resumo/visuals/a/visual.json': visual('a'),
    'Report/definition/pages/resumo/visuals/b/visual.json': visual('b'),
    'Report/definition/pages/resumo/visuals/c/visual.json': visual('c'),
    'Report/definition/report.json': json({ filters: [] }),
  }), 'performance.pbit')
}

function evidence(spec: ReturnType<typeof performanceSpec>, observations: PowerBIPerformanceEvidence['observations']): PowerBIPerformanceEvidence {
  return { kind: 'PowerBIPerformanceEvidence', version: 1, baselineId: spec.assessment.baselineId, sourceLabel: 'Original', targetLabel: 'Destino', observations }
}

test('modelo de desempenho contém abertura do relatório e todos os visuais', () => {
  const spec = performanceSpec()
  const template = createPowerBIPerformanceTemplate(spec)
  assert.equal(template.baselineId, spec.assessment.baselineId)
  assert.deepEqual(template.observations.map((item) => item.visualId), [POWERBI_REPORT_OPEN_ID, 'resumo/a', 'resumo/b', 'resumo/c'])
  assert.ok(template.observations.every((item) => item.sourceDurationMs === null && item.targetDurationMs === null))
})

test('comparativo classifica ganho, regressão, equivalência e pendência', () => {
  const spec = performanceSpec()
  const comparison = comparePowerBIPerformance(spec, evidence(spec, [
    { visualId: POWERBI_REPORT_OPEN_ID, context: 'Mesmos filtros', sourceDurationMs: 1000, targetDurationMs: 500 },
    { visualId: 'resumo/a', context: 'Mesmos filtros', sourceDurationMs: 100, targetDurationMs: 200 },
    { visualId: 'resumo/b', context: 'Mesmos filtros', sourceDurationMs: 1000, targetDurationMs: 990 },
    { visualId: 'resumo/c', context: 'Aguardando origem', sourceDurationMs: null, targetDurationMs: 50 },
  ]), '2026-12-17T00:00:00.000Z')
  assert.deepEqual(comparison.rows.map((row) => row.status), ['improved', 'regressed', 'unchanged', 'pending'])
  assert.equal(comparison.rows[0]?.improvementPct, 50)
  assert.equal(comparison.rows[1]?.improvementPct, -100)
  assert.equal(comparison.summary.compared, 3)
  assert.equal(comparison.summary.pending, 1)
  assert.equal(comparison.summary.sourceComparedMs, 2100)
  assert.equal(comparison.summary.targetComparedMs, 1690)
  assert.ok(comparison.summary.improvementPct! > 0)
})

test('origem zero não produz divisão ou percentual inválido', () => {
  const spec = performanceSpec()
  const comparison = comparePowerBIPerformance(spec, evidence(spec, [
    { visualId: POWERBI_REPORT_OPEN_ID, context: 'Zero', sourceDurationMs: 0, targetDurationMs: 0 },
  ]))
  assert.equal(comparison.rows[0]?.status, 'unchanged')
  assert.equal(comparison.rows[0]?.improvementPct, null)
  assert.equal(comparison.summary.improvementPct, null)
})

test('evidência de outra baseline é rejeitada', () => {
  const spec = performanceSpec()
  const input = { ...createPowerBIPerformanceTemplate(spec), baselineId: 'outra-baseline' }
  assert.throws(() => parsePowerBIPerformanceEvidence(input, spec), /outra baseline/)
})

test('durações negativas ou não finitas são rejeitadas', () => {
  const spec = performanceSpec()
  const template = createPowerBIPerformanceTemplate(spec)
  const negative = structuredClone(template)
  negative.observations[0]!.sourceDurationMs = -1
  assert.throws(() => parsePowerBIPerformanceEvidence(negative, spec), /durações em ms/)
  const notFinite = structuredClone(template) as unknown as { observations: { targetDurationMs: number }[] }
  notFinite.observations[0]!.targetDurationMs = Number.NaN
  assert.throws(() => parsePowerBIPerformanceEvidence(notFinite, spec), /durações em ms/)
})

test('visual desconhecido ou repetido é rejeitado', () => {
  const spec = performanceSpec()
  const unknown = { ...createPowerBIPerformanceTemplate(spec), observations: [{ visualId: 'resumo/inexistente', context: 'Teste', sourceDurationMs: 1, targetDurationMs: 1 }] }
  assert.throws(() => parsePowerBIPerformanceEvidence(unknown, spec), /visual desconhecido/)
  const duplicate = createPowerBIPerformanceTemplate(spec)
  duplicate.observations.push(structuredClone(duplicate.observations[0]!))
  assert.throws(() => parsePowerBIPerformanceEvidence(duplicate, spec), /visual repetido/)
})

test('durações omitidas são normalizadas como pendentes', () => {
  const spec = performanceSpec()
  const input = { ...createPowerBIPerformanceTemplate(spec), observations: [{ visualId: POWERBI_REPORT_OPEN_ID, context: 'Sem medição' }] }
  const parsed = parsePowerBIPerformanceEvidence(input, spec)
  const comparison = comparePowerBIPerformance(spec, parsed)
  assert.equal(parsed.observations[0]?.sourceDurationMs, null)
  assert.equal(parsed.observations[0]?.targetDurationMs, null)
  assert.equal(comparison.rows[0]?.status, 'pending')
})
