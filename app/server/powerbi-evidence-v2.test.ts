import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assertPowerBITargetAcquisitionRequestIndependent,
  createPowerBITargetAcquisitionRequest,
  parsePowerBIEvidenceV2,
  reconcilePowerBIEvidenceV2,
  type PowerBIEvidenceContext,
  type PowerBIEvidenceScopePolicy,
  type PowerBIEvidenceV2,
  type PowerBIAcquisitionExecution,
} from '../shared/powerbi-evidence-v2'

const context: PowerBIEvidenceContext = {
  pageId: 'implantacao',
  visualId: 'cartao-pagas',
  filters: [{ field: 'Calendario[Ano]', operator: 'is', values: [2026] }],
  period: { start: '2026-01-01', end: '2026-12-31' },
  timeZone: 'America/Sao_Paulo',
  currency: 'BRL',
  granularity: 'month',
  identity: { pseudonym: 'synthetic-user-1', rlsPolicy: 'synthetic-rls-v1', olsPolicy: 'synthetic-ols-v1' },
}

const scope: PowerBIEvidenceScopePolicy = {
  baselineId: 'synthetic-baseline',
  sourceFingerprint: 'synthetic-fingerprint',
  indicatorIds: ['Vendas[Receita]'],
  allowedContexts: [context],
}

function execution(adapterId: string, executionId: string, value: number | null): PowerBIAcquisitionExecution {
  return {
    adapterId,
    executionId,
    startedAt: '2026-12-20T12:00:00.000Z',
    completedAt: '2026-12-20T12:00:01.000Z',
    durationMs: 1_000,
    status: value === null ? 'empty' : 'completed',
    value,
    nullReason: value === null ? 'synthetic-empty-result' : null,
    diagnostic: 'Fixture sintética de contrato; não é aquisição real.',
    provenance: 'synthetic-contract-test-only',
  }
}

function evidence(): PowerBIEvidenceV2 {
  return {
    kind: 'PowerBIEvidence',
    version: 2,
    baselineId: scope.baselineId,
    sourceFingerprint: scope.sourceFingerprint,
    generatedAt: '2026-12-20T12:00:02.000Z',
    observations: [{
      evidenceId: 'synthetic-evidence-1',
      attempt: 1,
      indicatorId: 'Vendas[Receita]',
      coverageStatus: 'covered',
      source: execution('synthetic-source-adapter', 'synthetic-source-execution', 100),
      target: execution('synthetic-target-adapter', 'synthetic-target-execution', 100),
      sourceContext: structuredClone(context),
      targetContext: structuredClone(context),
      tolerance: 0,
      relativeTolerance: 0,
      diagnosis: 'Valores sintéticos exclusivamente para teste de contrato.',
      provenanceHash: 'a'.repeat(64),
    }],
  }
}

test('contrato V2 reconcilia fixture sintética sem afirmar aquisição real', () => {
  const input = evidence()
  const parsed = parsePowerBIEvidenceV2(input, scope)
  assert.equal(parsed.observations[0]?.source.provenance, 'synthetic-contract-test-only')
  const result = reconcilePowerBIEvidenceV2(input, scope)
  assert.equal(result.status, 'approved-scope')
  assert.equal(result.coveredIndicators, 1)
  assert.equal(result.reconciledIndicators, 1)
})

test('scope policy rejeita baseline, fingerprint e indicador fora do recorte', () => {
  assert.throws(() => parsePowerBIEvidenceV2(evidence(), { ...scope, baselineId: 'outra' }), /outra baseline/)
  assert.throws(() => parsePowerBIEvidenceV2(evidence(), { ...scope, sourceFingerprint: 'outra' }), /outra fingerprint/)
  assert.throws(() => parsePowerBIEvidenceV2(evidence(), { ...scope, indicatorIds: ['Vendas[Outra]'] }), /fora do recorte/)
})

test('scope policy rejeita contexto fora do recorte aprovado', () => {
  const input = evidence()
  input.observations[0]!.sourceContext.currency = 'USD'
  input.observations[0]!.targetContext.currency = 'USD'
  assert.throws(() => parsePowerBIEvidenceV2(input, scope), /Contexto fora do recorte/)
})

test('contextos diferentes são recusados antes da comparação numérica', () => {
  const input = evidence()
  input.observations[0]!.targetContext.timeZone = 'UTC'
  const result = reconcilePowerBIEvidenceV2(input, { ...scope, allowedContexts: [input.observations[0]!.sourceContext, input.observations[0]!.targetContext] })
  assert.equal(result.status, 'divergent')
  assert.equal(result.checks[0]?.difference, null)
  assert.match(result.checks[0]?.diagnosis || '', /contextos.*diferentes/i)
})

test('adaptador ou execução compartilhado viola independência', () => {
  const sameAdapter = evidence()
  sameAdapter.observations[0]!.target.adapterId = sameAdapter.observations[0]!.source.adapterId
  assert.equal(reconcilePowerBIEvidenceV2(sameAdapter, scope).status, 'divergent')
  const sameExecution = evidence()
  sameExecution.observations[0]!.target.executionId = sameExecution.observations[0]!.source.executionId
  assert.match(reconcilePowerBIEvidenceV2(sameExecution, scope).checks[0]?.diagnosis || '', /independentes/)
})

test('pedido do destino não contém valor nem execução da origem', () => {
  const first = evidence()
  const second = evidence()
  second.observations[0]!.source.value = 999
  const firstRequest = createPowerBITargetAcquisitionRequest(first, scope, 'synthetic-evidence-1')
  const secondRequest = createPowerBITargetAcquisitionRequest(second, scope, 'synthetic-evidence-1')
  assert.deepEqual(firstRequest, secondRequest)
  assert.equal(JSON.stringify(firstRequest).includes('sourceValue'), false)
  assert.equal(JSON.stringify(firstRequest).includes('synthetic-source-execution'), false)
  assert.throws(() => assertPowerBITargetAcquisitionRequestIndependent({ ...firstRequest, sourceValue: 100 } as never, first.observations[0]!), /campos não permitidos/)
  assert.throws(() => assertPowerBITargetAcquisitionRequestIndependent({ ...firstRequest, context: { ...firstRequest.context, sourceExecutionId: 'synthetic-source-execution' } } as never, first.observations[0]!), /campos não permitidos|sourceExecutionId/)
})

test('zero é valor observado e não é confundido com vazio ou null', () => {
  const zeros = evidence()
  zeros.observations[0]!.source = execution('synthetic-source-adapter', 'synthetic-source-execution', 0)
  zeros.observations[0]!.target = execution('synthetic-target-adapter', 'synthetic-target-execution', 0)
  assert.equal(reconcilePowerBIEvidenceV2(zeros, scope).status, 'approved-scope')
  zeros.observations[0]!.target = execution('synthetic-target-adapter', 'synthetic-target-execution', 1)
  assert.equal(reconcilePowerBIEvidenceV2(zeros, scope).status, 'divergent')
})

test('empty e null permanecem pendentes e exigem motivo explícito', () => {
  const input = evidence()
  input.observations[0]!.source = execution('synthetic-source-adapter', 'synthetic-source-execution', null)
  const result = reconcilePowerBIEvidenceV2(input, scope)
  assert.equal(result.status, 'awaiting-evidence')
  assert.equal(result.checks[0]?.status, 'pending')
  input.observations[0]!.source.nullReason = null
  assert.throws(() => parsePowerBIEvidenceV2(input, scope), /motivo explícito/)
})

test('valores não finitos são rejeitados no contrato', () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    const input = evidence()
    input.observations[0]!.source.value = value
    assert.throws(() => parsePowerBIEvidenceV2(input, scope))
  }
})

test('tolerâncias absoluta e relativa são aplicadas sem arredondar evidência', () => {
  const absolute = evidence()
  absolute.observations[0]!.target.value = 100.05
  absolute.observations[0]!.tolerance = 0.05
  assert.equal(reconcilePowerBIEvidenceV2(absolute, scope).status, 'approved-scope')
  const relative = evidence()
  relative.observations[0]!.target.value = 101
  relative.observations[0]!.relativeTolerance = 0.01
  assert.equal(reconcilePowerBIEvidenceV2(relative, scope).status, 'approved-scope')
  relative.observations[0]!.relativeTolerance = 0.001
  assert.equal(reconcilePowerBIEvidenceV2(relative, scope).status, 'divergent')
})

test('cobertura parcial ou indicador ausente não aprova o escopo', () => {
  const partial = evidence()
  partial.observations[0]!.coverageStatus = 'partial'
  assert.equal(reconcilePowerBIEvidenceV2(partial, scope).status, 'awaiting-evidence')
  const widerScope = { ...scope, indicatorIds: ['Vendas[Receita]', 'Vendas[Lucro]'] }
  const missing = reconcilePowerBIEvidenceV2(evidence(), widerScope)
  assert.equal(missing.status, 'awaiting-evidence')
  assert.deepEqual(missing.missingIndicators, ['Vendas[Lucro]'])
})

test('evidência duplicada e limite do recorte são rejeitados', () => {
  const duplicated = evidence()
  duplicated.observations.push(structuredClone(duplicated.observations[0]!))
  assert.throws(() => parsePowerBIEvidenceV2(duplicated, scope), /evidenceId duplicado/)
  assert.throws(() => parsePowerBIEvidenceV2(duplicated, { ...scope, maxObservations: 1 }), /limite de observações/)
})

test('timestamps, duração e proveniência fazem parte do contrato obrigatório', () => {
  const input = evidence()
  input.observations[0]!.source.completedAt = '2026-12-20T11:59:59.000Z'
  assert.throws(() => parsePowerBIEvidenceV2(input, scope), /terminar antes/)
  const invalid = evidence() as unknown as Record<string, unknown>
  delete invalid.generatedAt
  assert.throws(() => parsePowerBIEvidenceV2(invalid, scope), /generatedAt/)
})
