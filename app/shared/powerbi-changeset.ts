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

const addCard = z.object({
  op: z.literal('add-card'),
  page: pathSegment,
  name: pathSegment,
  measure: z.string().trim().min(3).max(245)
    .regex(/^[^[\]\r\n=]+\[[^[\]\r\n=]+\]$/, 'Use o identificador Tabela[Medida].'),
  position,
  title: optionalText(200),
}).strict()

const operation = z.discriminatedUnion('op', [addMeasure, updateMeasure, addCard])

export const powerBIChangeSetSchema = z.object({
  kind: z.literal('PowerBIChangeSet'),
  version: z.literal(1),
  changesetId: pathSegment,
  baselineId: z.string().trim().min(1).max(128),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/, 'Fingerprint SHA-256 inválido.'),
  operations: z.array(operation).min(1).max(50),
}).strict().superRefine((changeset, context) => {
  const measureOperations = new Set<string>()
  const cardOperations = new Set<string>()
  for (const [index, item] of changeset.operations.entries()) {
    const normalized = item.op === 'add-card'
      ? `${item.page.toLocaleLowerCase()}/${item.name.toLocaleLowerCase()}`
      : `${item.table.toLocaleLowerCase()}[${item.name.toLocaleLowerCase()}]`
    const registry = item.op === 'add-card' ? cardOperations : measureOperations
    if (registry.has(normalized)) {
      context.addIssue({ code: 'custom', path: ['operations', index], message: `Operação duplicada para ${normalized}.` })
    }
    registry.add(normalized)
  }
})

export type PowerBIAddMeasure = z.infer<typeof addMeasure>
export type PowerBIUpdateMeasure = z.infer<typeof updateMeasure>
export type PowerBIAddCard = z.infer<typeof addCard>
export type PowerBIChangeSetOperation = z.infer<typeof operation>
export type PowerBIChangeSet = z.infer<typeof powerBIChangeSetSchema>

export function parsePowerBIChangeSet(input: unknown): PowerBIChangeSet {
  return powerBIChangeSetSchema.parse(input)
}

export function powerBIChangeMeasureId(operation: PowerBIAddMeasure | PowerBIUpdateMeasure) {
  return `${operation.table}[${operation.name}]`
}
