import type { PowerBIIndicatorBaseline, PowerBIReportSpec } from './powerbi'

export type PowerBIValidationStatus = 'passed' | 'divergent' | 'pending' | 'not-applicable'
export type PowerBIHomologationStatus = 'approved-scope' | 'awaiting-evidence' | 'divergent'

export interface PowerBIValueObservation {
  indicatorId: string
  context: string
  sourceValue: number | null
  targetValue: number | null
  tolerance?: number
  relativeTolerance?: number
}

export interface PowerBIValueEvidence {
  kind: 'PowerBIValueEvidence'
  version: 1
  observations: PowerBIValueObservation[]
}

export interface PowerBIValidationCandidate {
  pages: string[]
  visuals: string[]
  descriptions: string[]
  bigNumbers: string[]
  tables: string[]
  joins: string[]
  indicators: string[]
  rules: string[]
  roles: string[]
  lineage: string[]
}

export interface PowerBIValidationCheck {
  id: string
  category: 'structure' | 'model' | 'governance' | 'values'
  label: string
  status: PowerBIValidationStatus
  expected: string
  actual: string
  diagnosis: string
  correctionAction: string
  indicatorId?: string
}

export interface PowerBIValidationAttempt {
  attempt: number
  executedAt: string
  status: PowerBIHomologationStatus
  structuralApproved: boolean
  summary: Record<PowerBIValidationStatus, number>
  checks: PowerBIValidationCheck[]
  corrections: string[]
}

export interface PowerBIHomologation {
  kind: 'PowerBIHomologation'
  version: 1
  baselineId: string
  generatedAt: string
  status: PowerBIHomologationStatus
  structuralApproved: boolean
  coveredIndicators: number
  totalIndicators: number
  attempts: PowerBIValidationAttempt[]
}

const candidateLabels: Record<keyof PowerBIValidationCandidate, { label: string; category: PowerBIValidationCheck['category'] }> = {
  pages: { label: 'Páginas, nomes, ordem e dimensões', category: 'structure' },
  visuals: { label: 'Visuais, campos, tipos e posições', category: 'structure' },
  descriptions: { label: 'Títulos e descrições dos visuais', category: 'structure' },
  bigNumbers: { label: 'Big numbers e cartões indicadores', category: 'structure' },
  tables: { label: 'Tabelas, colunas e partições', category: 'model' },
  joins: { label: 'Joins, cardinalidade e direção de filtro', category: 'model' },
  indicators: { label: 'Indicadores, expressões DAX e formatos', category: 'model' },
  rules: { label: 'Filtros e regras calculadas', category: 'governance' },
  roles: { label: 'Papéis e regras RLS', category: 'governance' },
  lineage: { label: 'Linhagem e fontes físicas', category: 'model' },
}

function sorted(values: string[]) {
  return [...values].sort((left, right) => left.localeCompare(right))
}

export function powerBICandidateFromSpec(spec: PowerBIReportSpec): PowerBIValidationCandidate {
  const visuals = spec.report.pages.flatMap((page) => page.visuals.map((visual) => ({ page, visual })))
  return {
    pages: spec.report.pages.map((page) => `${page.ordinal}|${page.id}|${page.name}|${page.width}x${page.height}`),
    visuals: visuals.map(({ page, visual }) => `${page.id}/${visual.id}|${visual.type}|${visual.mappedKind || ''}|${visual.position.x},${visual.position.y},${visual.position.width},${visual.position.height}|${visual.fields.map((field) => `${field.table || ''}.${field.name}:${field.role || ''}`).join(';')}`),
    descriptions: visuals.map(({ page, visual }) => `${page.id}/${visual.id}|${visual.title || ''}`),
    bigNumbers: visuals.filter(({ visual }) => visual.mappedKind === 'kpi').map(({ page, visual }) => `${page.id}/${visual.id}|${visual.title || ''}|${visual.fields.map((field) => field.name).join(';')}`),
    tables: spec.model.tables.map((table) => `${table.name}|${table.columns.map((column) => `${column.name}:${column.dataType}:${column.sourceColumn || ''}:${column.expression || ''}`).join(';')}|${table.partitions.map((partition) => `${partition.name}:${partition.mode}:${partition.expression || ''}`).join(';')}`),
    joins: spec.model.relationships.map((relationship) => `${relationship.fromTable}[${relationship.fromColumn}]→${relationship.toTable}[${relationship.toColumn}]|${relationship.fromCardinality || ''}|${relationship.toCardinality || ''}|${relationship.crossFilteringBehavior}|${relationship.isActive}`),
    indicators: spec.assessment.indicators.map((indicator) => `${indicator.id}|${indicator.expression || ''}|${indicator.formatString || ''}`),
    rules: [
      ...spec.report.filters,
      ...spec.report.pages.flatMap((page) => [...page.filters, ...page.visuals.flatMap((visual) => visual.filters)]),
      ...spec.model.tables.flatMap((table) => table.columns.filter((column) => column.expression).map((column) => `${table.name}[${column.name}]=${column.expression}`)),
    ],
    roles: spec.model.roles.map((role) => `${role.name}|${role.permissions.map((permission) => `${permission.table}:${permission.filterExpression}${permission.blocked ? `:bloqueado ${permission.blocked.join(',')}` : ''}`).join(';')}`),
    lineage: spec.model.tables.flatMap((table) => table.sources.map((source) => `${table.name}|${source.connector}|${source.catalog || ''}.${source.schema || ''}.${source.table || ''}`)),
  }
}

function summarize(checks: PowerBIValidationCheck[]): PowerBIValidationAttempt['summary'] {
  return {
    passed: checks.filter((check) => check.status === 'passed').length,
    divergent: checks.filter((check) => check.status === 'divergent').length,
    pending: checks.filter((check) => check.status === 'pending').length,
    'not-applicable': checks.filter((check) => check.status === 'not-applicable').length,
  }
}

function homologationStatus(checks: PowerBIValidationCheck[]): PowerBIHomologationStatus {
  if (checks.some((check) => check.status === 'divergent')) return 'divergent'
  if (checks.some((check) => check.status === 'pending')) return 'awaiting-evidence'
  return 'approved-scope'
}

function structuralApproved(checks: PowerBIValidationCheck[]) {
  return checks.filter((check) => check.category !== 'values').every((check) => check.status !== 'divergent')
}

function numberText(value: number | null) {
  return value === null ? 'não informado' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 12 }).format(value)
}

function numericDiagnosis(source: number, target: number) {
  if (source === 0 && target !== 0) return 'O original é zero e o destino trouxe valor: verifique filtro ausente, registros extras ou join ampliado.'
  if (target === 0) return 'O destino é zero: verifique consulta vazia, filtro restritivo, relacionamento ausente ou medida não avaliada.'
  if (Math.sign(source) !== Math.sign(target)) return 'Os sinais divergem: revise a regra de negócio, o sinal da medida e o tratamento de estornos.'
  const ratio = target / source
  if (Math.abs(ratio - 100) < 1 || Math.abs(ratio - 0.01) < 0.0001) return 'A proporção sugere diferença de escala, como proporção versus percentual ou formato da medida.'
  if (target > source) return 'O destino está acima do original: investigue duplicidade de join, filtro mais amplo ou agregação divergente.'
  return 'O destino está abaixo do original: investigue perda de registros, filtro mais restritivo ou relacionamento ausente.'
}

function valueCheck(observation: PowerBIValueObservation, index: number, indicator?: PowerBIIndicatorBaseline): PowerBIValidationCheck {
  const base = {
    id: `value-${index + 1}`,
    category: 'values' as const,
    label: `Valor · ${indicator?.name || observation.indicatorId} · ${observation.context}`,
    indicatorId: observation.indicatorId,
  }
  if (!indicator) return { ...base, status: 'divergent', expected: 'Indicador presente na baseline', actual: 'Identificador não reconhecido', diagnosis: 'A evidência aponta para um indicador que não existe nesta versão da baseline.', correctionAction: 'Revise o identificador ou gere uma nova baseline para a versão correspondente.' }
  if (observation.sourceValue === null || observation.targetValue === null) return { ...base, status: 'pending', expected: 'Par de valores Power BI e destino', actual: `Original: ${numberText(observation.sourceValue)} · destino: ${numberText(observation.targetValue)}`, diagnosis: 'Ainda não existem dois valores observáveis para comparar.', correctionAction: 'Preencha os dois valores no mesmo contexto de filtro, período, moeda e identidade.' }
  const source = observation.sourceValue
  const target = observation.targetValue
  const tolerance = observation.tolerance ?? 0.01
  const relativeTolerance = observation.relativeTolerance ?? 0.0001
  const difference = Math.abs(target - source)
  const allowed = Math.max(tolerance, Math.max(Math.abs(source), Math.abs(target)) * relativeTolerance)
  if (difference <= allowed) return { ...base, status: 'passed', expected: numberText(source), actual: numberText(target), diagnosis: `Diferença absoluta ${numberText(difference)} dentro da tolerância ${numberText(allowed)}.`, correctionAction: 'Nenhuma correção necessária para esta observação.' }
  return { ...base, status: 'divergent', expected: numberText(source), actual: numberText(target), diagnosis: `${numericDiagnosis(source, target)} Diferença absoluta ${numberText(difference)}; tolerância ${numberText(allowed)}.`, correctionAction: 'Corrija a consulta ou regra do destino e gere uma nova evidência. Não substitua o valor observado pelo original sem reexecutar o destino.' }
}

export function validatePowerBICandidate(spec: PowerBIReportSpec, candidate: PowerBIValidationCandidate, evidence: PowerBIValueObservation[], attempt: number, executedAt = new Date().toISOString()): PowerBIValidationAttempt {
  const baseline = powerBICandidateFromSpec(spec)
  const checks: PowerBIValidationCheck[] = []
  for (const key of Object.keys(candidateLabels) as (keyof PowerBIValidationCandidate)[]) {
    const expectedValues = sorted(baseline[key])
    const actualValues = sorted(candidate[key])
    const equal = JSON.stringify(expectedValues) === JSON.stringify(actualValues)
    const empty = expectedValues.length === 0 && actualValues.length === 0
    checks.push({
      id: `structural-${key}`,
      category: candidateLabels[key].category,
      label: candidateLabels[key].label,
      status: equal ? empty ? 'not-applicable' : 'passed' : 'divergent',
      expected: `${expectedValues.length} item(ns) na baseline`,
      actual: `${actualValues.length} item(ns) no candidato`,
      diagnosis: equal ? empty ? 'Nenhum item legível nesta categoria; ausência não comprova ausência no serviço Power BI.' : 'Conteúdo canônico idêntico ao da baseline.' : 'Há diferença de quantidade, identificador, ordem ou conteúdo nesta categoria.',
      correctionAction: equal ? 'Nenhuma correção estrutural necessária.' : 'Reconstruir esta categoria a partir da baseline e repetir toda a matriz.',
    })
  }

  const indicators = spec.assessment.indicators
  const indicatorMap = new Map(indicators.map((indicator) => [indicator.id.toLocaleLowerCase(), indicator]))
  const covered = new Set(evidence.filter((observation) => observation.sourceValue !== null && observation.targetValue !== null && indicatorMap.has(observation.indicatorId.toLocaleLowerCase())).map((observation) => indicatorMap.get(observation.indicatorId.toLocaleLowerCase())!.id))
  checks.push({
    id: 'values-coverage', category: 'values', label: 'Cobertura da reconciliação de valores',
    status: indicators.length === 0 ? 'not-applicable' : covered.size === indicators.length ? 'passed' : 'pending',
    expected: `${indicators.length} indicador(es) com pares de valores`, actual: `${covered.size} indicador(es) cobertos`,
    diagnosis: indicators.length === 0 ? 'Nenhum indicador ou big number foi identificado na definição legível.' : covered.size === indicators.length ? 'Todos os indicadores identificados possuem evidências de origem e destino.' : 'A comparação numérica está incompleta; estrutura aprovada não significa valores homologados.',
    correctionAction: covered.size === indicators.length ? 'Nenhuma ação de cobertura pendente.' : 'Exporte ou capture os valores do Power BI e do destino no mesmo contexto e importe a evidência.',
  })
  evidence.slice(0, 500).forEach((observation, index) => checks.push(valueCheck(observation, index, indicatorMap.get(observation.indicatorId.toLocaleLowerCase()))))

  return {
    attempt,
    executedAt,
    status: homologationStatus(checks),
    structuralApproved: structuralApproved(checks),
    summary: summarize(checks),
    checks,
    corrections: checks.filter((check) => check.status === 'divergent').map((check) => `${check.label}: ${check.correctionAction}`),
  }
}

export function runPowerBIHomologation(spec: PowerBIReportSpec, options: { evidence?: PowerBIValueObservation[]; previousAttempts?: PowerBIValidationAttempt[]; candidate?: PowerBIValidationCandidate; maxAttempts?: number } = {}): PowerBIHomologation {
  const evidence = options.evidence || []
  const canonical = powerBICandidateFromSpec(spec)
  let candidate = options.candidate || canonical
  const previousAttempts = options.previousAttempts || []
  const firstAttempt = (previousAttempts.at(-1)?.attempt || 0) + 1
  const maxAttempts = Math.max(1, Math.min(3, options.maxAttempts || 3))
  const attempts: PowerBIValidationAttempt[] = []

  for (let index = 0; index < maxAttempts; index += 1) {
    const result = validatePowerBICandidate(spec, candidate, evidence, firstAttempt + index)
    attempts.push(result)
    const repairable = result.checks.filter((check) => check.category !== 'values' && check.status === 'divergent')
    if (!repairable.length || index === maxAttempts - 1) break
    result.corrections.push(`Ciclo ${firstAttempt + index}: ${repairable.length} categoria(s) estrutural(is) reconstruída(s) a partir da baseline; uma nova tentativa foi executada automaticamente.`)
    candidate = canonical
  }

  const allAttempts = [...previousAttempts, ...attempts].slice(-20)
  const latest = attempts.at(-1)!
  const indicatorIds = new Set(spec.assessment.indicators.map((indicator) => indicator.id.toLocaleLowerCase()))
  const coveredIndicators = new Set(evidence.filter((observation) => observation.sourceValue !== null && observation.targetValue !== null && indicatorIds.has(observation.indicatorId.toLocaleLowerCase())).map((observation) => observation.indicatorId.toLocaleLowerCase())).size
  return {
    kind: 'PowerBIHomologation', version: 1, baselineId: spec.assessment.baselineId,
    generatedAt: latest.executedAt, status: latest.status, structuralApproved: latest.structuralApproved,
    coveredIndicators, totalIndicators: spec.assessment.indicators.length, attempts: allAttempts,
  }
}

export function createPowerBIValueEvidenceTemplate(spec: PowerBIReportSpec): PowerBIValueEvidence {
  return {
    kind: 'PowerBIValueEvidence', version: 1,
    observations: spec.assessment.indicators.map((indicator) => ({ indicatorId: indicator.id, context: 'Geral', sourceValue: null, targetValue: null, tolerance: 0.01, relativeTolerance: 0.0001 })),
  }
}

export function parsePowerBIValueEvidence(input: unknown): PowerBIValueEvidence {
  if (!input || typeof input !== 'object') throw new Error('A evidência deve ser um objeto JSON.')
  const root = input as Record<string, unknown>
  if (root.kind !== 'PowerBIValueEvidence' || root.version !== 1 || !Array.isArray(root.observations)) throw new Error('Use o modelo JSON de evidências gerado para esta baseline.')
  if (root.observations.length > 500) throw new Error('A evidência excede o limite de 500 observações.')
  const observations = root.observations.map((value, index): PowerBIValueObservation => {
    if (!value || typeof value !== 'object') throw new Error(`Observação ${index + 1} inválida.`)
    const item = value as Record<string, unknown>
    const validNumber = (entry: unknown) => entry === null || (typeof entry === 'number' && Number.isFinite(entry))
    if (typeof item.indicatorId !== 'string' || !item.indicatorId.trim() || item.indicatorId.length > 300) throw new Error(`Observação ${index + 1}: indicador inválido.`)
    if (!validNumber(item.sourceValue) || !validNumber(item.targetValue)) throw new Error(`Observação ${index + 1}: informe números finitos ou null nos dois valores.`)
    if (item.tolerance !== undefined && (typeof item.tolerance !== 'number' || !Number.isFinite(item.tolerance) || item.tolerance < 0)) throw new Error(`Observação ${index + 1}: tolerância absoluta inválida.`)
    if (item.relativeTolerance !== undefined && (typeof item.relativeTolerance !== 'number' || !Number.isFinite(item.relativeTolerance) || item.relativeTolerance < 0 || item.relativeTolerance > 1)) throw new Error(`Observação ${index + 1}: tolerância relativa inválida.`)
    return {
      indicatorId: item.indicatorId.trim(), context: typeof item.context === 'string' && item.context.trim() ? item.context.trim().slice(0, 200) : 'Geral',
      sourceValue: item.sourceValue as number | null, targetValue: item.targetValue as number | null,
      tolerance: item.tolerance as number | undefined, relativeTolerance: item.relativeTolerance as number | undefined,
    }
  })
  return { kind: 'PowerBIValueEvidence', version: 1, observations }
}
