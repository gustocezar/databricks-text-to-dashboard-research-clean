import type { ModelId } from './dashboard'
import type { PowerBIReportSpec } from './powerbi'
import {
  POWERBI_ACCESS_MODES,
  POWERBI_MIGRATION_DELIVERIES,
  POWERBI_MIGRATION_STRATEGIES,
  allPowerBISelection,
  buildPowerBIMigrationPlan,
  powerBIColumnId,
  powerBIMeasureId,
  type PowerBIAccessMode,
  type PowerBIEnhancement,
  type PowerBIMigrationDelivery,
  type PowerBIMigrationStrategy,
  type PowerBISelectionInput,
  type PowerBISyntheticContract,
} from './powerbi-migration'
import { DASHBOARD_MODELS } from './dashboard'

export const POWERBI_GUIDED_DRAFT_KIND = 'PowerBIGuidedDraft' as const
export const POWERBI_GUIDED_STEPS = ['access', 'strategy', 'scope', 'enhancements', 'layout', 'synthetic', 'review'] as const

export type PowerBIGuidedStepId = (typeof POWERBI_GUIDED_STEPS)[number]

export interface PowerBIGuidedDraftInput {
  currentStep: PowerBIGuidedStepId
  accessMode: PowerBIAccessMode
  strategy: PowerBIMigrationStrategy
  delivery: PowerBIMigrationDelivery
  layoutModelId: ModelId
  selection: PowerBISelectionInput
  enhancements: PowerBIEnhancement[]
  synthetic: PowerBISyntheticContract
}

export interface PowerBIGuidedDraft extends PowerBIGuidedDraftInput {
  kind: typeof POWERBI_GUIDED_DRAFT_KIND
  version: 1
  baselineId: string
  sourceFingerprint: string
  savedAt: string
}

export function powerBIGuidedSteps(strategy: PowerBIMigrationStrategy): PowerBIGuidedStepId[] {
  return POWERBI_GUIDED_STEPS.filter((step) => step !== 'enhancements' || strategy === 'enhancement')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringArray(value: unknown, label: string) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) throw new Error(`${label} deve ser uma lista de textos.`)
  return value as string[]
}

function validateSelection(spec: PowerBIReportSpec, selection: PowerBISelectionInput) {
  const allowed = allPowerBISelection(spec)
  const sets = { pages: new Set(allowed.pages), visuals: new Set(allowed.visuals), measures: new Set(allowed.measures) }
  for (const key of ['pages', 'visuals', 'measures'] as const) {
    if (selection[key].some((id) => !sets[key].has(id))) throw new Error(`O rascunho contém uma referência desconhecida em ${key}.`)
  }
}

function parseEnhancements(value: unknown): PowerBIEnhancement[] {
  if (!Array.isArray(value)) throw new Error('Aprimoramentos devem ser uma lista.')
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`O aprimoramento ${index + 1} não é um objeto válido.`)
    if (item.kind !== 'measure' && item.kind !== 'calculated-column') throw new Error(`O tipo do aprimoramento ${index + 1} é inválido.`)
    const fields = ['id', 'table', 'name', 'expression', 'rationale'] as const
    for (const field of fields) {
      if (typeof item[field] !== 'string') throw new Error(`O campo ${field} do aprimoramento ${index + 1} deve ser um texto.`)
    }
    const enhancement = item as unknown as PowerBIEnhancement
    if (enhancement.rationale.length > 300) throw new Error(`O objetivo do aprimoramento ${index + 1} excede 300 caracteres.`)
    return {
      id: enhancement.id,
      kind: enhancement.kind,
      table: enhancement.table,
      name: enhancement.name,
      expression: enhancement.expression,
      rationale: enhancement.rationale,
    }
  })
}

export function createPowerBIGuidedDraft(
  spec: PowerBIReportSpec,
  input: PowerBIGuidedDraftInput,
  savedAt = new Date().toISOString(),
): PowerBIGuidedDraft {
  if (!powerBIGuidedSteps(input.strategy).includes(input.currentStep)) throw new Error('A etapa do rascunho não pertence à estratégia escolhida.')
  if (!DASHBOARD_MODELS.some((model) => model.id === input.layoutModelId)) throw new Error('O modelo visual do rascunho é inválido.')
  if (!Number.isFinite(Date.parse(savedAt))) throw new Error('A data do rascunho é inválida.')
  validateSelection(spec, input.selection)
  for (const enhancement of input.enhancements) {
    const expectedId = enhancement.kind === 'measure'
      ? powerBIMeasureId(enhancement.table, enhancement.name)
      : powerBIColumnId(enhancement.table, enhancement.name)
    if (enhancement.id !== expectedId) throw new Error(`O identificador do aprimoramento ${enhancement.name} não corresponde ao seu conteúdo.`)
  }
  const plan = buildPowerBIMigrationPlan(spec, { ...input, createdAt: savedAt })
  return {
    kind: POWERBI_GUIDED_DRAFT_KIND,
    version: 1,
    baselineId: spec.assessment.baselineId,
    sourceFingerprint: spec.assessment.sourceFingerprint,
    savedAt,
    currentStep: input.currentStep,
    accessMode: plan.access.mode,
    strategy: plan.strategy,
    delivery: plan.delivery,
    layoutModelId: plan.layoutModelId,
    selection: {
      pages: [...input.selection.pages],
      visuals: [...input.selection.visuals],
      measures: [...input.selection.measures],
    },
    enhancements: plan.enhancements.map((item) => ({ ...item })),
    synthetic: plan.synthetic,
  }
}

export function parsePowerBIGuidedDraft(spec: PowerBIReportSpec, value: unknown): PowerBIGuidedDraft {
  try {
    if (!isRecord(value) || value.kind !== POWERBI_GUIDED_DRAFT_KIND || value.version !== 1) throw new Error('Formato ou versão de rascunho não suportado.')
    if (value.baselineId !== spec.assessment.baselineId || value.sourceFingerprint !== spec.assessment.sourceFingerprint) {
      throw new Error('Este rascunho pertence a outra baseline ou versão do relatório. Reimporte o arquivo correspondente.')
    }
    if (typeof value.savedAt !== 'string' || typeof value.currentStep !== 'string') throw new Error('Data ou etapa do rascunho ausente.')
    if (!POWERBI_GUIDED_STEPS.includes(value.currentStep as PowerBIGuidedStepId)) throw new Error('Etapa do rascunho desconhecida.')
    if (!POWERBI_ACCESS_MODES.includes(value.accessMode as PowerBIAccessMode)) throw new Error('Modo de acesso inválido.')
    if (!POWERBI_MIGRATION_STRATEGIES.includes(value.strategy as PowerBIMigrationStrategy)) throw new Error('Estratégia inválida.')
    if (!POWERBI_MIGRATION_DELIVERIES.includes(value.delivery as PowerBIMigrationDelivery)) throw new Error('Destino inválido.')
    if (!isRecord(value.selection) || !Array.isArray(value.enhancements) || !isRecord(value.synthetic)) throw new Error('Seleção, aprimoramentos ou configuração sintética ausentes.')
    const selection = {
      pages: stringArray(value.selection.pages, 'Páginas'),
      visuals: stringArray(value.selection.visuals, 'Visuais'),
      measures: stringArray(value.selection.measures, 'Medidas'),
    }
    return createPowerBIGuidedDraft(spec, {
      currentStep: value.currentStep as PowerBIGuidedStepId,
      accessMode: value.accessMode as PowerBIAccessMode,
      strategy: value.strategy as PowerBIMigrationStrategy,
      delivery: value.delivery as PowerBIMigrationDelivery,
      layoutModelId: value.layoutModelId as ModelId,
      selection,
      enhancements: parseEnhancements(value.enhancements),
      synthetic: value.synthetic as unknown as PowerBISyntheticContract,
    }, value.savedAt)
  } catch (reason) {
    throw new Error(reason instanceof Error ? reason.message : 'Não foi possível validar o rascunho.')
  }
}
