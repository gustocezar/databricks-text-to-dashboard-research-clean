import { z } from 'zod'

const artifactName = z.string().trim().min(1).max(120)
  .regex(/^[^[\]\r\n=]+$/, 'Nome contém caracteres não suportados.')
const pathSegment = z.string().trim().min(1).max(120)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use somente letras, números, hífen e sublinhado, sem separadores de caminho.')
const expression = z.string().trim().min(1).max(4_000)
  .refine((value) => !value.includes('\0'), 'Expressão contém caractere nulo.')
const optionalText = (maximum: number) => z.string().trim().max(maximum)
  .refine((value) => !/[\0\r\n]/.test(value), 'Texto contém quebra de linha ou caractere nulo.')
  .optional()

const measureTarget = z.object({
  table: artifactName,
  name: artifactName,
}).strict()

const addMeasure = measureTarget.extend({
  op: z.literal('add-measure'),
  expression,
  formatString: optionalText(200),
  description: optionalText(1_000),
}).strict()

const updateMeasure = measureTarget.extend({
  op: z.literal('update-measure'),
  expectedExpression: expression,
  expression,
}).strict()

const position = z.object({
  x: z.number().finite().min(0).max(100_000),
  y: z.number().finite().min(0).max(100_000),
  z: z.number().int().min(0).max(10_000).optional(),
  width: z.number().finite().positive().max(100_000),
  height: z.number().finite().positive().max(100_000),
}).strict()

const fieldReference = (label: string) => z.string().trim().min(3).max(245)
  .regex(/^[^[\]\r\n=]+\[[^[\]\r\n=]+\]$/, `Use o identificador ${label}.`)
const field = fieldReference('Tabela[Campo]')

const addCard = z.object({
  op: z.literal('add-card'),
  page: pathSegment,
  name: pathSegment,
  measure: fieldReference('Tabela[Medida]'),
  position,
  title: optionalText(200),
}).strict()

// Gráficos e matriz agregam somente por medidas explícitas; colunas numéricas cruas não são somadas implicitamente.
const chart = <T extends 'bar' | 'column' | 'line'>(type: T) => z.object({
  type: z.literal(type),
  category: field,
  series: field.optional(),
  values: z.array(field).min(1).max(10),
}).strict()

const visual = z.discriminatedUnion('type', [
  chart('bar'),
  chart('column'),
  chart('line'),
  z.object({ type: z.literal('table'), fields: z.array(field).min(1).max(20) }).strict(),
  z.object({
    type: z.literal('matrix'),
    rows: z.array(field).min(1).max(5),
    columns: z.array(field).max(5).optional(),
    values: z.array(field).min(1).max(10),
  }).strict(),
  z.object({ type: z.literal('slicer'), field }).strict(),
])

const addVisual = z.object({
  op: z.literal('add-visual'),
  page: pathSegment,
  name: pathSegment,
  visual,
  position,
  title: optionalText(200),
}).strict()

export const powerBIDataTypes = ['text', 'integer', 'decimal', 'date', 'boolean'] as const
const dataType = z.enum(powerBIDataTypes)
export type PowerBIDataType = z.infer<typeof dataType>
export type PowerBICell = string | number | boolean | null

const addColumn = measureTarget.extend({
  op: z.literal('add-column'),
  type: dataType,
  expression: expression.refine((value) => !/[\r\n]/.test(value), 'Use uma expressão de coluna em linha única.'),
  formatString: optionalText(200),
  description: optionalText(1_000),
}).strict()

// O nome também é o nome do arquivo TMDL, por isso é mais restrito e precisa valer no Windows.
const newTableName = z.string().trim().min(1).max(100)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u, 'Use letras, números, espaço, hífen e sublinhado no nome da tabela.')
  .refine((value) => !/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(value), 'Nome de tabela reservado pelo Windows.')

function validCell(value: PowerBICell, type: PowerBIDataType) {
  if (value === null) return true
  if (type === 'text') return typeof value === 'string' && value.length <= 1_000 && !value.includes('\0')
  if (type === 'integer') return typeof value === 'number' && Number.isSafeInteger(value)
  if (type === 'decimal') return typeof value === 'number' && Number.isFinite(value)
  if (type === 'boolean') return typeof value === 'boolean'
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

const addTable = z.object({
  op: z.literal('add-table'),
  name: newTableName,
  description: optionalText(1_000),
  columns: z.array(z.object({ name: artifactName, type: dataType, formatString: optionalText(200) }).strict()).min(1).max(30),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).min(1).max(500),
}).strict()

const addRelationship = z.object({
  op: z.literal('add-relationship'),
  name: pathSegment,
  // Muitos para um: `from` é o lado com repetição e `to` é a chave única.
  from: field,
  to: field,
}).strict()

const operation = z.discriminatedUnion('op', [addMeasure, updateMeasure, addCard, addVisual, addColumn, addTable, addRelationship])

function operationKey(item: z.infer<typeof operation>) {
  switch (item.op) {
    case 'add-card':
    case 'add-visual': return `${item.page}/${item.name}`
    case 'add-table': return `tabela ${item.name}`
    case 'add-relationship': return `relacionamento ${item.name}`
    default: return `${item.table}[${item.name}]`
  }
}

export const powerBIChangeSetSchema = z.object({
  kind: z.literal('PowerBIChangeSet'),
  version: z.literal(1),
  changesetId: pathSegment,
  baselineId: z.string().trim().min(1).max(128),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/, 'Fingerprint SHA-256 inválido.'),
  operations: z.array(operation).min(1).max(50),
}).strict().superRefine((changeset, context) => {
  const registry = new Set<string>()
  for (const [index, item] of changeset.operations.entries()) {
    const issue = (message: string) => context.addIssue({ code: 'custom', path: ['operations', index], message })
    const key = operationKey(item).toLocaleLowerCase()
    if (registry.has(key)) issue(`Operação duplicada para ${key}.`)
    registry.add(key)
    if (item.op === 'add-table') {
      if (new Set(item.columns.map((column) => column.name.toLocaleLowerCase())).size !== item.columns.length) issue(`A tabela ${item.name} repete nomes de colunas.`)
      item.rows.forEach((row, rowIndex) => {
        if (row.length !== item.columns.length) issue(`A linha ${rowIndex + 1} de ${item.name} deve ter ${item.columns.length} valores.`)
        else item.columns.forEach((column, columnIndex) => {
          if (!validCell(row[columnIndex]!, column.type)) issue(`A linha ${rowIndex + 1} de ${item.name} tem valor incompatível com ${column.name} (${column.type}).`)
        })
      })
    }
    if (item.op === 'add-visual' && 'series' in item.visual && item.visual.series && item.visual.values.length > 1) {
      issue(`O visual ${item.name} não pode combinar legenda com mais de uma medida.`)
    }
  }
})

export type PowerBIAddMeasure = z.infer<typeof addMeasure>
export type PowerBIUpdateMeasure = z.infer<typeof updateMeasure>
export type PowerBIAddCard = z.infer<typeof addCard>
export type PowerBIAddVisual = z.infer<typeof addVisual>
export type PowerBIAddColumn = z.infer<typeof addColumn>
export type PowerBIAddTable = z.infer<typeof addTable>
export type PowerBIAddRelationship = z.infer<typeof addRelationship>
export type PowerBIChangeSetOperation = z.infer<typeof operation>
export type PowerBIChangeSet = z.infer<typeof powerBIChangeSetSchema>

export function parsePowerBIChangeSet(input: unknown): PowerBIChangeSet {
  return powerBIChangeSetSchema.parse(input)
}

export function powerBIChangeOperationId(operation: PowerBIChangeSetOperation) {
  return `${operation.op}:${operation.op === 'add-table' || operation.op === 'add-relationship' ? operation.name : operationKey(operation)}`
}

export function parsePowerBIFieldReference(reference: string) {
  const match = reference.match(/^([^[\]]+)\[([^[\]]+)\]$/)
  if (!match) throw new Error('Referência de campo inválida; use Tabela[Campo].')
  return { table: match[1]!.trim(), name: match[2]!.trim() }
}

export function powerBIChangeMeasureId(operation: PowerBIAddMeasure | PowerBIUpdateMeasure) {
  return `${operation.table}[${operation.name}]`
}
