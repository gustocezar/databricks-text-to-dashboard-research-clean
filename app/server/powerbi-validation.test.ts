import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { analyzePowerBIArchive } from './powerbi'
import { createPowerBIValueEvidenceTemplate, parsePowerBIValueEvidence, powerBICandidateFromSpec, runPowerBIHomologation } from '../shared/powerbi-validation'

const json = (value: unknown) => strToU8(JSON.stringify(value))

function fixture() {
  return zipSync({
    'DataModelSchema': json({ model: { name: 'Baseline vendas', tables: [{ name: 'Vendas', columns: [{ name: 'Valor', dataType: 'decimal' }], measures: [{ name: 'Receita', expression: 'SUM(Vendas[Valor])', formatString: 'R$ #,0.00' }], partitions: [] }], relationships: [{ name: 'Vendas_Regioes', fromTable: 'Vendas', fromColumn: 'RegiaoId', toTable: 'Regioes', toColumn: 'Id', isActive: true }] } }),
    'Report/definition/pages/resumo/page.json': json({ name: 'resumo', displayName: 'Resumo', width: 1280, height: 720 }),
    'Report/definition/pages/resumo/visuals/cartao/visual.json': json({ name: 'cartao', position: { x: 10, y: 20, z: 1, width: 250, height: 120 }, visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ nativeQueryRef: 'Receita', displayName: 'Receita' }] } } }, visualContainerObjects: { title: [{ properties: { text: { expr: { Literal: { Value: "'Receita total'" } } } } }] } } }),
  })
}

const makeSpec = () => analyzePowerBIArchive(fixture(), 'vendas.pbit')
const matchingEvidence = [{ indicatorId: 'Vendas[Receita]', context: 'Geral', sourceValue: 100, targetValue: 100, tolerance: 0, relativeTolerance: 0 }]

test('baseline é determinística e registra big numbers, joins e regras sem valores', () => {
  const first = makeSpec()
  const second = analyzePowerBIArchive(fixture(), 'outra-versao.pbit')
  assert.equal(first.assessment.baselineId, second.assessment.baselineId)
  assert.equal(first.assessment.sourceFingerprint, second.assessment.sourceFingerprint)
  assert.equal(first.assessment.metrics.bigNumbers, 1)
  assert.equal(first.assessment.metrics.indicators, 1)
  assert.equal(first.assessment.metrics.joins, 1)
  assert.equal(first.assessment.indicators[0]?.name, 'Receita')
  assert.equal(first.containsData, false)
})

test('homologação estrutural não aprova valores sem evidência', () => {
  const spec = makeSpec()
  const result = runPowerBIHomologation(spec)
  assert.equal(result.structuralApproved, true)
  assert.equal(result.status, 'awaiting-evidence')
  assert.equal(result.coveredIndicators, 0)
  assert.equal(result.totalIndicators, 1)
  assert.equal(result.attempts[0]?.checks.find((check) => check.id === 'values-coverage')?.status, 'pending')
  const template = createPowerBIValueEvidenceTemplate(spec)
  assert.equal(template.observations[0]?.sourceValue, null)
  assert.equal(runPowerBIHomologation(spec, { evidence: template.observations }).status, 'awaiting-evidence')
})

test('valores reconciliados aprovam somente o escopo evidenciado', () => {
  const result = runPowerBIHomologation(makeSpec(), { evidence: matchingEvidence })
  assert.equal(result.status, 'approved-scope')
  assert.equal(result.structuralApproved, true)
  assert.equal(result.coveredIndicators, 1)
  assert.equal(result.attempts[0]?.checks.find((check) => check.id === 'value-1')?.status, 'passed')
})

test('divergência de valor explica causa provável e exige nova execução do destino', () => {
  const result = runPowerBIHomologation(makeSpec(), { evidence: [{ ...matchingEvidence[0]!, targetValue: 50 }] })
  const check = result.attempts[0]?.checks.find((item) => item.id === 'value-1')
  assert.equal(result.status, 'divergent')
  assert.equal(check?.status, 'divergent')
  assert.match(check?.diagnosis || '', /perda de registros|filtro mais restritivo|relacionamento ausente/)
  assert.match(check?.correctionAction || '', /Não substitua o valor observado/)
  const scale = runPowerBIHomologation(makeSpec(), { evidence: [{ ...matchingEvidence[0]!, sourceValue: 1, targetValue: 100 }] })
  assert.match(scale.attempts[0]?.checks.find((item) => item.id === 'value-1')?.diagnosis || '', /escala/)
})

test('ciclo autônomo reconstrói estrutura e repete a matriz sem mascarar números', () => {
  const spec = makeSpec()
  const candidate = powerBICandidateFromSpec(spec)
  candidate.pages = []
  candidate.tables = []
  const result = runPowerBIHomologation(spec, { candidate, evidence: matchingEvidence })
  assert.equal(result.attempts.length, 2)
  assert.equal(result.attempts[0]?.structuralApproved, false)
  assert.equal(result.attempts[1]?.structuralApproved, true)
  assert.equal(result.status, 'approved-scope')
  assert.match(result.attempts[0]?.corrections.join(' '), /nova tentativa foi executada automaticamente/)
})

test('evidência valida contrato e identificador desconhecido não é aprovado', () => {
  const spec = makeSpec()
  const parsed = parsePowerBIValueEvidence({ kind: 'PowerBIValueEvidence', version: 1, observations: matchingEvidence })
  assert.equal(parsed.observations.length, 1)
  assert.throws(() => parsePowerBIValueEvidence({ kind: 'PowerBIValueEvidence', version: 1, observations: [{ indicatorId: 'x', sourceValue: '100', targetValue: 100 }] }), /números finitos/)
  const unknown = runPowerBIHomologation(spec, { evidence: [{ ...matchingEvidence[0]!, indicatorId: 'Vendas[Inexistente]' }] })
  assert.equal(unknown.status, 'divergent')
  assert.match(unknown.attempts[0]?.checks.find((check) => check.id === 'value-1')?.diagnosis || '', /não existe nesta versão/)
})
