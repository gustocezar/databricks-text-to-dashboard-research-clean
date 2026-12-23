import { z } from 'zod'

const identifier = z.string().trim().min(1).max(300)
const sha256 = z.string().regex(/^[a-f0-9]{64}$/)
const cell = z.union([z.string().max(10_000), z.number().refine(Number.isFinite), z.boolean(), z.null()])
const column = z.string().trim().min(1).max(300)

const tableSideSchema = z.object({
  adapterId: identifier,
  executionId: identifier,
  queryHash: sha256,
  contextHash: sha256,
  columns: z.array(column).min(1).max(200),
  rows: z.array(z.array(cell).max(200)).max(50_000),
}).strict()

export const independentTableEvidenceSchema = z.object({
  kind: z.literal('IndependentTableEvidence'),
  version: z.literal(1),
  caseId: identifier,
  generatedAt: identifier.max(64).refine((value) => Number.isFinite(Date.parse(value))),
  orderRequired: z.boolean(),
  keyFields: z.array(column).max(20),
  numericColumns: z.array(column).max(200),
  absoluteTolerance: z.number().min(0).refine(Number.isFinite),
  relativeTolerance: z.number().min(0).max(1).refine(Number.isFinite),
  source: tableSideSchema,
  target: tableSideSchema,
}).strict().superRefine((evidence, context) => {
  for (const [sideName, side] of [['source', evidence.source], ['target', evidence.target]] as const) {
    if (new Set(side.columns).size !== side.columns.length) context.addIssue({ code: 'custom', message: `${sideName}: colunas duplicadas.` })
    side.rows.forEach((row, index) => {
      if (row.length !== side.columns.length) context.addIssue({ code: 'custom', message: `${sideName}: linha ${index} não corresponde ao número de colunas.` })
    })
    for (const field of [...evidence.keyFields, ...evidence.numericColumns]) {
      if (!side.columns.includes(field)) context.addIssue({ code: 'custom', message: `${sideName}: campo de comparação ausente: ${field}` })
    }
  }
  if (new Set(evidence.keyFields).size !== evidence.keyFields.length) context.addIssue({ code: 'custom', message: 'keyFields duplicados.' })
  if (new Set(evidence.numericColumns).size !== evidence.numericColumns.length) context.addIssue({ code: 'custom', message: 'numericColumns duplicados.' })
})

export type IndependentTableEvidence = z.infer<typeof independentTableEvidenceSchema>
type TableSide = IndependentTableEvidence['source']

export interface ReconciliationDifference {
  row: number
  column: number
  kind: 'missing-row' | 'value' | 'null' | 'numeric-invalid' | 'numeric-tolerance'
  difference?: number
  allowedDifference?: number
}

export interface IndependentTableReconciliation {
  kind: 'IndependentTableReconciliation'
  version: 1
  caseId: string
  status: 'passed' | 'divergent'
  sourceRowCount: number
  targetRowCount: number
  checks: {
    independentExecutions: boolean
    sameContext: boolean
    schemaMatch: boolean
    uniqueKeys: boolean | 'not-applicable'
    rowCountMatch: boolean
    valuesMatch: boolean
  }
  differences: ReconciliationDifference[]
  differencesTruncated: boolean
}

function parseEvidence(input: unknown) {
  const parsed = independentTableEvidenceSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error(`Evidência independente inválida: ${issue?.path.join('.') || 'raiz'}: ${issue?.message || 'contrato inválido'}`)
  }
  return parsed.data
}

function canonical(value: unknown): string {
  return JSON.stringify(value)
}

function normalizedRows(side: TableSide, evidence: IndependentTableEvidence) {
  const numericIndexes = new Set(evidence.numericColumns.map((name) => side.columns.indexOf(name)).filter((index) => index >= 0))
  const rows = side.rows.map((row) => row.map((value, index) => {
    if (!numericIndexes.has(index) || value === null || typeof value === 'boolean') return value
    const number = typeof value === 'number' ? value : Number(value)
    return Number.isFinite(number) && String(value).trim() !== '' ? number : value
  }))
  return evidence.orderRequired ? rows : [...rows].sort((left, right) => canonical(left).localeCompare(canonical(right)))
}

function uniqueKeys(side: TableSide, keyFields: string[]) {
  if (!keyFields.length) return true
  const indexes = keyFields.map((field) => side.columns.indexOf(field))
  const keys = side.rows.map((row) => canonical(indexes.map((index) => row[index])))
  return new Set(keys).size === keys.length
}

export function reconcileIndependentTable(input: unknown): IndependentTableReconciliation {
  const evidence = parseEvidence(input)
  const independentExecutions = evidence.source.adapterId !== evidence.target.adapterId && evidence.source.executionId !== evidence.target.executionId
  const sameContext = evidence.source.contextHash === evidence.target.contextHash
  const schemaMatch = canonical(evidence.source.columns) === canonical(evidence.target.columns)
  const sourceKeysUnique = uniqueKeys(evidence.source, evidence.keyFields)
  const targetKeysUnique = uniqueKeys(evidence.target, evidence.keyFields)
  const uniqueKeysCheck = evidence.keyFields.length ? sourceKeysUnique && targetKeysUnique : 'not-applicable'
  const rowCountMatch = evidence.source.rows.length === evidence.target.rows.length
  const differences: ReconciliationDifference[] = []
  let differencesTruncated = false

  if (schemaMatch) {
    const sourceRows = normalizedRows(evidence.source, evidence)
    const targetRows = normalizedRows(evidence.target, evidence)
    const numericIndexes = new Set(evidence.numericColumns.map((name) => evidence.source.columns.indexOf(name)))
    const rowCount = Math.max(sourceRows.length, targetRows.length)
    const add = (difference: ReconciliationDifference) => {
      if (differences.length < 100) differences.push(difference)
      else differencesTruncated = true
    }
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      const sourceRow = sourceRows[rowIndex]
      const targetRow = targetRows[rowIndex]
      if (!sourceRow || !targetRow) {
        add({ row: rowIndex, column: -1, kind: 'missing-row' })
        continue
      }
      for (let columnIndex = 0; columnIndex < evidence.source.columns.length; columnIndex += 1) {
        const sourceValue = sourceRow[columnIndex]
        const targetValue = targetRow[columnIndex]
        if (sourceValue === null || targetValue === null) {
          if (sourceValue !== targetValue) add({ row: rowIndex, column: columnIndex, kind: 'null' })
          continue
        }
        if (numericIndexes.has(columnIndex)) {
          if (typeof sourceValue !== 'number' || typeof targetValue !== 'number' || !Number.isFinite(sourceValue) || !Number.isFinite(targetValue)) {
            add({ row: rowIndex, column: columnIndex, kind: 'numeric-invalid' })
            continue
          }
          const difference = Math.abs(targetValue - sourceValue)
          const allowedDifference = Math.max(evidence.absoluteTolerance, Math.max(Math.abs(sourceValue), Math.abs(targetValue)) * evidence.relativeTolerance)
          if (difference > allowedDifference) add({ row: rowIndex, column: columnIndex, kind: 'numeric-tolerance', difference, allowedDifference })
          continue
        }
        if (canonical(sourceValue) !== canonical(targetValue)) add({ row: rowIndex, column: columnIndex, kind: 'value' })
      }
    }
  } else {
    differences.push({ row: -1, column: -1, kind: 'value' })
  }

  const valuesMatch = schemaMatch && rowCountMatch && differences.length === 0 && !differencesTruncated
  const checks: IndependentTableReconciliation['checks'] = {
    independentExecutions,
    sameContext,
    schemaMatch,
    uniqueKeys: uniqueKeysCheck,
    rowCountMatch,
    valuesMatch,
  }
  const passed = independentExecutions && sameContext && schemaMatch && uniqueKeysCheck !== false && valuesMatch
  return {
    kind: 'IndependentTableReconciliation',
    version: 1,
    caseId: evidence.caseId,
    status: passed ? 'passed' : 'divergent',
    sourceRowCount: evidence.source.rows.length,
    targetRowCount: evidence.target.rows.length,
    checks,
    differences,
    differencesTruncated,
  }
}
