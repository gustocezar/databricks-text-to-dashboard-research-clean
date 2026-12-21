import type { PowerBIReportSpec } from './powerbi'

export const POWERBI_REPORT_OPEN_ID = 'report:open'

export interface PowerBIPerformanceObservation {
  visualId: string
  context: string
  sourceDurationMs: number | null
  targetDurationMs: number | null
  sourceDaxMs?: number | null
  targetDaxMs?: number | null
  toleranceMs?: number
  relativeTolerance?: number
}

export interface PowerBIPerformanceEvidence {
  kind: 'PowerBIPerformanceEvidence'
  version: 1
  baselineId: string
  sourceLabel: string
  targetLabel: string
  observations: PowerBIPerformanceObservation[]
}

export type PowerBIPerformanceStatus = 'improved' | 'regressed' | 'unchanged' | 'pending'

export interface PowerBIPerformanceRow extends PowerBIPerformanceObservation {
  page: string
  title: string
  visualType: string
  deltaMs: number | null
  improvementPct: number | null
  status: PowerBIPerformanceStatus
}

export interface PowerBIPerformanceComparison {
  kind: 'PowerBIPerformanceComparison'
  version: 1
  baselineId: string
  generatedAt: string
  sourceLabel: string
  targetLabel: string
  summary: {
    improved: number
    regressed: number
    unchanged: number
    pending: number
    compared: number
    sourceComparedMs: number
    targetComparedMs: number
    improvementPct: number | null
  }
  rows: PowerBIPerformanceRow[]
}

const validDuration = (value: unknown) => value === null || value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 86_400_000)

export function createPowerBIPerformanceTemplate(spec: PowerBIReportSpec): PowerBIPerformanceEvidence {
  return {
    kind: 'PowerBIPerformanceEvidence', version: 1, baselineId: spec.assessment.baselineId,
    sourceLabel: 'Power BI · baseline', targetLabel: 'Destino · nova versão',
    observations: [
      { visualId: POWERBI_REPORT_OPEN_ID, context: 'Abertura do relatório', sourceDurationMs: null, targetDurationMs: null, toleranceMs: 20, relativeTolerance: 0.02 },
      ...spec.assessment.visualDescriptions.map((visual) => ({ visualId: visual.id, context: 'Abertura do visual', sourceDurationMs: null, targetDurationMs: null, sourceDaxMs: null, targetDaxMs: null, toleranceMs: 20, relativeTolerance: 0.02 })),
    ],
  }
}

export function parsePowerBIPerformanceEvidence(input: unknown, spec: PowerBIReportSpec): PowerBIPerformanceEvidence {
  if (!input || typeof input !== 'object') throw new Error('A evidência de desempenho deve ser um objeto JSON.')
  const root = input as Record<string, unknown>
  if (root.kind !== 'PowerBIPerformanceEvidence' || root.version !== 1 || !Array.isArray(root.observations)) throw new Error('Use o modelo JSON de desempenho gerado para esta baseline.')
  if (root.baselineId !== spec.assessment.baselineId) throw new Error('A evidência pertence a outra baseline. Gere um novo modelo para esta versão do relatório.')
  const rawObservations: unknown[] = root.observations
  if (rawObservations.length > 1_000) throw new Error('A evidência excede o limite de 1.000 observações de desempenho.')
  const knownVisuals = new Set([POWERBI_REPORT_OPEN_ID, ...spec.assessment.visualDescriptions.map((visual) => visual.id)])
  const seenVisuals = new Set<string>()
  const observations = rawObservations.map((value, index): PowerBIPerformanceObservation => {
    if (!value || typeof value !== 'object') throw new Error(`Observação de desempenho ${index + 1} inválida.`)
    const item = value as Record<string, unknown>
    if (typeof item.visualId !== 'string' || !knownVisuals.has(item.visualId)) throw new Error(`Observação ${index + 1}: visual desconhecido nesta baseline.`)
    if (seenVisuals.has(item.visualId)) throw new Error(`Observação ${index + 1}: visual repetido; consolide as medições em uma única linha.`)
    seenVisuals.add(item.visualId)
    if (!validDuration(item.sourceDurationMs) || !validDuration(item.targetDurationMs) || !validDuration(item.sourceDaxMs) || !validDuration(item.targetDaxMs)) throw new Error(`Observação ${index + 1}: use durações em ms entre 0 e 86.400.000, ou null.`)
    if (item.toleranceMs !== undefined && (typeof item.toleranceMs !== 'number' || !Number.isFinite(item.toleranceMs) || item.toleranceMs < 0 || item.toleranceMs > 86_400_000)) throw new Error(`Observação ${index + 1}: tolerância absoluta inválida.`)
    if (item.relativeTolerance !== undefined && (typeof item.relativeTolerance !== 'number' || !Number.isFinite(item.relativeTolerance) || item.relativeTolerance < 0 || item.relativeTolerance > 1)) throw new Error(`Observação ${index + 1}: tolerância relativa inválida.`)
    return {
      visualId: item.visualId,
      context: typeof item.context === 'string' && item.context.trim() ? item.context.trim().slice(0, 200) : 'Abertura',
      sourceDurationMs: (item.sourceDurationMs ?? null) as number | null,
      targetDurationMs: (item.targetDurationMs ?? null) as number | null,
      sourceDaxMs: (item.sourceDaxMs ?? null) as number | null,
      targetDaxMs: (item.targetDaxMs ?? null) as number | null,
      toleranceMs: item.toleranceMs as number | undefined,
      relativeTolerance: item.relativeTolerance as number | undefined,
    }
  })
  return {
    kind: 'PowerBIPerformanceEvidence', version: 1, baselineId: spec.assessment.baselineId,
    sourceLabel: typeof root.sourceLabel === 'string' && root.sourceLabel.trim() ? root.sourceLabel.trim().slice(0, 120) : 'Power BI · baseline',
    targetLabel: typeof root.targetLabel === 'string' && root.targetLabel.trim() ? root.targetLabel.trim().slice(0, 120) : 'Destino · nova versão',
    observations,
  }
}

function improvementPct(source: number, target: number): number | null {
  return source === 0 ? null : (source - target) / source * 100
}

export function comparePowerBIPerformance(spec: PowerBIReportSpec, evidence: PowerBIPerformanceEvidence, generatedAt = new Date().toISOString()): PowerBIPerformanceComparison {
  const descriptions = new Map(spec.assessment.visualDescriptions.map((visual) => [visual.id, visual]))
  const rows = evidence.observations.map((observation): PowerBIPerformanceRow => {
    const description = descriptions.get(observation.visualId)
    const base = {
      ...observation,
      page: observation.visualId === POWERBI_REPORT_OPEN_ID ? 'Relatório' : description?.page || 'Desconhecido',
      title: observation.visualId === POWERBI_REPORT_OPEN_ID ? 'Abertura do relatório' : description?.title || description?.visualType || observation.visualId,
      visualType: observation.visualId === POWERBI_REPORT_OPEN_ID ? 'report-open' : description?.visualType || 'unknown',
    }
    if (observation.sourceDurationMs === null || observation.targetDurationMs === null) return { ...base, deltaMs: null, improvementPct: null, status: 'pending' }
    const source = observation.sourceDurationMs
    const target = observation.targetDurationMs
    const deltaMs = source - target
    const allowed = Math.max(observation.toleranceMs ?? 20, Math.max(source, target) * (observation.relativeTolerance ?? 0.02))
    return {
      ...base, deltaMs, improvementPct: improvementPct(source, target),
      status: deltaMs > allowed ? 'improved' : deltaMs < -allowed ? 'regressed' : 'unchanged',
    }
  })
  const compared = rows.filter((row) => row.status !== 'pending')
  const sourceComparedMs = compared.reduce((total, row) => total + row.sourceDurationMs!, 0)
  const targetComparedMs = compared.reduce((total, row) => total + row.targetDurationMs!, 0)
  return {
    kind: 'PowerBIPerformanceComparison', version: 1, baselineId: spec.assessment.baselineId, generatedAt,
    sourceLabel: evidence.sourceLabel, targetLabel: evidence.targetLabel,
    summary: {
      improved: rows.filter((row) => row.status === 'improved').length,
      regressed: rows.filter((row) => row.status === 'regressed').length,
      unchanged: rows.filter((row) => row.status === 'unchanged').length,
      pending: rows.filter((row) => row.status === 'pending').length,
      compared: compared.length, sourceComparedMs, targetComparedMs,
      improvementPct: sourceComparedMs > 0 ? improvementPct(sourceComparedMs, targetComparedMs) : null,
    },
    rows,
  }
}
