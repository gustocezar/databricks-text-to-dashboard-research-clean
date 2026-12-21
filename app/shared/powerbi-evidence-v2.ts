import { z } from 'zod'

const identifier = z.string().trim().min(1).max(300)
const diagnostic = z.string().trim().min(1).max(2_000)
const finiteNumber = z.number().refine(Number.isFinite, 'O número deve ser finito.')
const nullableFiniteNumber = finiteNumber.nullable()
const isoTimestamp = identifier.max(64).refine((value) => Number.isFinite(Date.parse(value)), 'Timestamp ISO inválido.')
const isoDateTimeOrDate = identifier.max(64).refine((value) => Number.isFinite(Date.parse(value)), 'Data ou timestamp inválido.')

const filterValueSchema = z.union([z.string().max(500), finiteNumber, z.boolean(), z.null()])

export const powerBIEvidenceContextSchema = z.object({
  pageId: identifier,
  visualId: identifier,
  filters: z.array(z.object({
    field: identifier,
    operator: identifier.max(80),
    values: z.array(filterValueSchema).max(100),
  }).strict()).max(200),
  period: z.object({
    start: isoDateTimeOrDate.nullable(),
    end: isoDateTimeOrDate.nullable(),
  }).strict(),
  timeZone: identifier.max(100).refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value })
      return true
    } catch {
      return false
    }
  }, 'Timezone inválida.'),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, 'Use a moeda ISO com três letras maiúsculas.'),
  granularity: identifier.max(100),
  identity: z.object({
    pseudonym: identifier,
    rlsPolicy: identifier,
    olsPolicy: identifier,
  }).strict(),
}).strict()

const acquisitionExecutionSchema = z.object({
  adapterId: identifier,
  executionId: identifier,
  startedAt: isoTimestamp,
  completedAt: isoTimestamp,
  durationMs: finiteNumber.nonnegative(),
  status: z.enum(['completed', 'empty', 'unavailable', 'failed', 'not-run']),
  value: nullableFiniteNumber,
  nullReason: identifier.max(500).nullable(),
  diagnostic,
  provenance: diagnostic,
}).strict().superRefine((execution, context) => {
  if (Date.parse(execution.completedAt) < Date.parse(execution.startedAt)) {
    context.addIssue({ code: 'custom', message: 'A execução não pode terminar antes de começar.' })
  }
  if (execution.status === 'completed' && execution.value === null) {
    context.addIssue({ code: 'custom', message: 'Execução concluída sem valor exige estado empty, unavailable, failed ou not-run.' })
  }
  if (execution.status !== 'completed' && execution.value !== null) {
    context.addIssue({ code: 'custom', message: 'Somente execução completed pode conter valor observado.' })
  }
  if (execution.value === null && execution.nullReason === null) {
    context.addIssue({ code: 'custom', message: 'Todo valor null exige um motivo explícito.' })
  }
  if (execution.value !== null && execution.nullReason !== null) {
    context.addIssue({ code: 'custom', message: 'Valor observado não pode ter motivo de null.' })
  }
})

export const powerBIEvidenceV2Schema = z.object({
  kind: z.literal('PowerBIEvidence'),
  version: z.literal(2),
  baselineId: identifier,
  sourceFingerprint: identifier,
  generatedAt: isoTimestamp,
  observations: z.array(z.object({
    evidenceId: identifier,
    attempt: z.number().int().positive(),
    indicatorId: identifier,
    coverageStatus: z.enum(['covered', 'partial', 'unsupported', 'not-applicable']),
    source: acquisitionExecutionSchema,
    target: acquisitionExecutionSchema,
    sourceContext: powerBIEvidenceContextSchema,
    targetContext: powerBIEvidenceContextSchema,
    tolerance: finiteNumber.nonnegative().optional(),
    relativeTolerance: finiteNumber.min(0).max(1).optional(),
    diagnosis: diagnostic,
    provenanceHash: z.string().regex(/^[a-f0-9]{64}$/, 'Use um hash SHA-256 hexadecimal da proveniência.'),
  }).strict()).max(500),
}).strict()

export const powerBIEvidenceScopePolicySchema = z.object({
  baselineId: identifier,
  sourceFingerprint: identifier,
  indicatorIds: z.array(identifier).min(1).max(500),
  allowedContexts: z.array(powerBIEvidenceContextSchema).max(500).optional(),
  maxObservations: z.number().int().min(1).max(500).optional(),
}).strict()

export type PowerBIEvidenceContext = z.infer<typeof powerBIEvidenceContextSchema>
export type PowerBIAcquisitionExecution = z.infer<typeof acquisitionExecutionSchema>
export type PowerBIEvidenceV2 = z.infer<typeof powerBIEvidenceV2Schema>
export type PowerBIEvidenceObservationV2 = PowerBIEvidenceV2['observations'][number]
export type PowerBIEvidenceScopePolicy = z.infer<typeof powerBIEvidenceScopePolicySchema>

export interface PowerBITargetAcquisitionRequest {
  baselineId: string
  sourceFingerprint: string
  indicatorId: string
  evidenceId: string
  attempt: number
  targetAdapterId: string
  targetExecutionId: string
  context: PowerBIEvidenceContext
}

export type PowerBIEvidenceCheckStatus = 'passed' | 'divergent' | 'pending' | 'not-applicable'

export interface PowerBIEvidenceCheckV2 {
  evidenceId: string
  indicatorId: string
  status: PowerBIEvidenceCheckStatus
  difference: number | null
  allowedDifference: number | null
  diagnosis: string
}

export interface PowerBIEvidenceReconciliationV2 {
  kind: 'PowerBIEvidenceReconciliation'
  version: 2
  baselineId: string
  sourceFingerprint: string
  status: 'approved-scope' | 'awaiting-evidence' | 'divergent'
  coveredIndicators: number
  reconciledIndicators: number
  totalIndicators: number
  missingIndicators: string[]
  checks: PowerBIEvidenceCheckV2[]
}

function validationMessage(error: z.ZodError) {
  const issue = error.issues[0]
  const path = issue?.path.length ? `${issue.path.join('.')}: ` : ''
  return `${path}${issue?.message || 'Contrato inválido.'}`
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right))
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function sameContext(left: PowerBIEvidenceContext, right: PowerBIEvidenceContext) {
  return canonical(left) === canonical(right)
}

function parseScopePolicy(policy: PowerBIEvidenceScopePolicy): PowerBIEvidenceScopePolicy {
  const parsed = powerBIEvidenceScopePolicySchema.safeParse(policy)
  if (!parsed.success) throw new Error(`Escopo de evidências inválido: ${validationMessage(parsed.error)}`)
  if (new Set(parsed.data.indicatorIds.map((id) => id.toLocaleLowerCase())).size !== parsed.data.indicatorIds.length) {
    throw new Error('Escopo de evidências inválido: indicadores duplicados.')
  }
  return parsed.data
}

function validateScope(evidence: PowerBIEvidenceV2, policy: PowerBIEvidenceScopePolicy) {
  if (evidence.baselineId !== policy.baselineId) throw new Error('A evidência pertence a outra baseline.')
  if (evidence.sourceFingerprint !== policy.sourceFingerprint) throw new Error('A evidência pertence a outra fingerprint de origem.')
  if (evidence.observations.length > (policy.maxObservations ?? 500)) throw new Error('A evidência excede o limite de observações do recorte.')
  const allowedIndicators = new Set(policy.indicatorIds.map((id) => id.toLocaleLowerCase()))
  const evidenceIds = new Set<string>()
  for (const observation of evidence.observations) {
    if (!allowedIndicators.has(observation.indicatorId.toLocaleLowerCase())) throw new Error(`Indicador fora do recorte: ${observation.indicatorId}`)
    if (evidenceIds.has(observation.evidenceId)) throw new Error(`evidenceId duplicado: ${observation.evidenceId}`)
    evidenceIds.add(observation.evidenceId)
    if (policy.allowedContexts && (!policy.allowedContexts.some((context) => sameContext(context, observation.sourceContext)) || !policy.allowedContexts.some((context) => sameContext(context, observation.targetContext)))) {
      throw new Error(`Contexto fora do recorte na evidência ${observation.evidenceId}.`)
    }
  }
}

export function parsePowerBIEvidenceV2(input: unknown, scopePolicy: PowerBIEvidenceScopePolicy): PowerBIEvidenceV2 {
  const policy = parseScopePolicy(scopePolicy)
  const parsed = powerBIEvidenceV2Schema.safeParse(input)
  if (!parsed.success) throw new Error(`Evidência V2 inválida: ${validationMessage(parsed.error)}`)
  validateScope(parsed.data, policy)
  return parsed.data
}

function independentExecutions(observation: PowerBIEvidenceObservationV2) {
  return observation.source.adapterId !== observation.target.adapterId && observation.source.executionId !== observation.target.executionId
}

function reconcileObservation(observation: PowerBIEvidenceObservationV2): PowerBIEvidenceCheckV2 {
  const base = { evidenceId: observation.evidenceId, indicatorId: observation.indicatorId, difference: null, allowedDifference: null }
  if (!independentExecutions(observation)) return { ...base, status: 'divergent', diagnosis: 'Origem e destino precisam usar adaptadores e execuções independentes.' }
  if (!sameContext(observation.sourceContext, observation.targetContext)) return { ...base, status: 'divergent', diagnosis: 'Os contextos de origem e destino são diferentes; a comparação foi recusada.' }
  if (observation.coverageStatus === 'not-applicable') return { ...base, status: 'not-applicable', diagnosis: 'Observação marcada como não aplicável no recorte; ela não conta como cobertura.' }
  if (observation.coverageStatus === 'unsupported') return { ...base, status: 'pending', diagnosis: 'A capacidade não é suportada neste recorte; ausência de suporte não vira zero.' }
  if (observation.source.value === null || observation.target.value === null) return { ...base, status: 'pending', diagnosis: 'Ainda não existem dois valores observáveis; null e resultado vazio não são zero.' }

  const source = observation.source.value
  const target = observation.target.value
  const difference = Math.abs(target - source)
  const allowedDifference = Math.max(observation.tolerance ?? 0.01, Math.max(Math.abs(source), Math.abs(target)) * (observation.relativeTolerance ?? 0.0001))
  return {
    ...base,
    difference,
    allowedDifference,
    status: difference <= allowedDifference ? 'passed' : 'divergent',
    diagnosis: difference <= allowedDifference ? 'Valores dentro da tolerância no mesmo contexto e em execuções independentes.' : 'Valores divergentes; corrija o destino e execute uma nova aquisição independente.',
  }
}

export function reconcilePowerBIEvidenceV2(input: unknown, scopePolicy: PowerBIEvidenceScopePolicy): PowerBIEvidenceReconciliationV2 {
  const policy = parseScopePolicy(scopePolicy)
  const evidence = parsePowerBIEvidenceV2(input, policy)
  const checks = evidence.observations.map(reconcileObservation)
  const indicatorById = new Map(policy.indicatorIds.map((id) => [id.toLocaleLowerCase(), id]))
  const covered = new Set(checks.filter((check) => check.status === 'passed' || check.status === 'divergent').filter((check) => {
    const observation = evidence.observations.find((item) => item.evidenceId === check.evidenceId)!
    return observation.source.value !== null && observation.target.value !== null && sameContext(observation.sourceContext, observation.targetContext) && independentExecutions(observation)
  }).map((check) => check.indicatorId.toLocaleLowerCase()))
  const reconciled = new Set(checks.filter((check) => check.status === 'passed').map((check) => check.indicatorId.toLocaleLowerCase()))
  const missingIndicators = [...indicatorById.entries()].filter(([id]) => !reconciled.has(id)).map(([, id]) => id)
  const partialCoverage = evidence.observations.some((observation) => observation.coverageStatus === 'partial' || observation.coverageStatus === 'unsupported')
  const divergent = checks.some((check) => check.status === 'divergent')
  const pending = checks.some((check) => check.status === 'pending') || missingIndicators.length > 0 || partialCoverage
  return {
    kind: 'PowerBIEvidenceReconciliation',
    version: 2,
    baselineId: evidence.baselineId,
    sourceFingerprint: evidence.sourceFingerprint,
    status: divergent ? 'divergent' : pending ? 'awaiting-evidence' : 'approved-scope',
    coveredIndicators: covered.size,
    reconciledIndicators: reconciled.size,
    totalIndicators: policy.indicatorIds.length,
    missingIndicators,
    checks,
  }
}

const requestKeys = ['baselineId', 'sourceFingerprint', 'indicatorId', 'evidenceId', 'attempt', 'targetAdapterId', 'targetExecutionId', 'context']
const forbiddenRequestKeys = new Set(['source', 'sourceValue', 'sourceExecution', 'sourceExecutionId', 'sourceAdapterId', 'sourceResult', 'originalValue', 'originalExecution', 'originalExecutionId', 'originalAdapterId', 'expectedValue'])

function inspectRequestKeys(value: unknown) {
  if (Array.isArray(value)) {
    value.forEach(inspectRequestKeys)
    return
  }
  if (!value || typeof value !== 'object') return
  for (const [key, entry] of Object.entries(value)) {
    if (forbiddenRequestKeys.has(key)) throw new Error(`O pedido do destino não pode conter ${key}.`)
    inspectRequestKeys(entry)
  }
}

export function assertPowerBITargetAcquisitionRequestIndependent(request: PowerBITargetAcquisitionRequest, observation: PowerBIEvidenceObservationV2) {
  const root = request as unknown as Record<string, unknown>
  const keys = Object.keys(root)
  if (keys.length !== requestKeys.length || keys.some((key) => !requestKeys.includes(key))) throw new Error('O pedido do destino contém campos não permitidos.')
  inspectRequestKeys(request)
  if (request.targetAdapterId !== observation.target.adapterId || request.targetExecutionId !== observation.target.executionId) throw new Error('O pedido não corresponde ao adaptador e à execução de destino.')
  if (!independentExecutions(observation)) throw new Error('A execução de destino não é independente da origem.')
  if (!sameContext(request.context, observation.targetContext)) throw new Error('O contexto do pedido de destino diverge da evidência.')
}

export function createPowerBITargetAcquisitionRequest(input: unknown, scopePolicy: PowerBIEvidenceScopePolicy, evidenceId: string): PowerBITargetAcquisitionRequest {
  const evidence = parsePowerBIEvidenceV2(input, scopePolicy)
  const observation = evidence.observations.find((item) => item.evidenceId === evidenceId)
  if (!observation) throw new Error('Evidência não encontrada no recorte.')
  const request: PowerBITargetAcquisitionRequest = {
    baselineId: evidence.baselineId,
    sourceFingerprint: evidence.sourceFingerprint,
    indicatorId: observation.indicatorId,
    evidenceId: observation.evidenceId,
    attempt: observation.attempt,
    targetAdapterId: observation.target.adapterId,
    targetExecutionId: observation.target.executionId,
    context: structuredClone(observation.targetContext),
  }
  assertPowerBITargetAcquisitionRequestIndependent(request, observation)
  return request
}
