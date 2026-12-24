import {
  parsePowerBIFieldReference,
  type PowerBIAddCard, type PowerBIAddColumn, type PowerBIAddMeasure, type PowerBIAddRelationship, type PowerBIAddTable,
  type PowerBIAddVisual, type PowerBICell, type PowerBIDataType, type PowerBIUpdateMeasure,
} from '../shared/powerbi-changeset'

export interface ResolvedField {
  kind: 'column' | 'measure'
  table: string
  name: string
}

const TMDL_TYPES: Record<PowerBIDataType, string> = { text: 'string', integer: 'int64', decimal: 'double', date: 'dateTime', boolean: 'boolean' }
const M_TYPES: Record<PowerBIDataType, string> = { text: 'text', integer: 'Int64.Type', decimal: 'number', date: 'date', boolean: 'logical' }
const VISUAL_TYPES = { bar: 'clusteredBarChart', column: 'clusteredColumnChart', line: 'lineChart', table: 'tableEx', matrix: 'pivotTable', slicer: 'slicer' } as const

export const tmdlDataType = (type: PowerBIDataType) => TMDL_TYPES[type]
export const pbirVisualType = (operation: PowerBIAddVisual) => VISUAL_TYPES[operation.visual.type]
const newlineOf = (content: string) => content.includes('\r\n') ? '\r\n' : '\n'

// TMDL exige aspas simples em nomes com espaço ou pontuação; o apóstrofo interno é duplicado.
export function tmdlName(name: string) {
  return /^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? name : `'${name.replaceAll("'", "''")}'`
}

// TMDL não aceita a propriedade `description`; a descrição é escrita com `///` antes do objeto.
const descriptionLines = (description: string | undefined, indent: string) => description ? [`${indent}/// ${description}`] : []

function measureLines(operation: PowerBIAddMeasure | PowerBIUpdateMeasure) {
  const lines = operation.expression.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const added = operation.op === 'add-measure' ? operation : undefined
  return [
    ...descriptionLines(added?.description, '\t'),
    `\tmeasure ${tmdlName(operation.name)} =${lines.length === 1 ? ` ${lines[0]}` : ''}`,
    // A expressão multilinha fica um nível abaixo das propriedades da medida.
    ...(lines.length > 1 ? lines.map((line) => `\t\t\t${line}`) : []),
    ...(added?.formatString ? [`\t\tformatString: ${added.formatString}`] : []),
  ]
}

function columnLines(operation: PowerBIAddColumn) {
  return [
    ...descriptionLines(operation.description, '\t'),
    `\tcolumn ${tmdlName(operation.name)} = ${operation.expression}`,
    `\t\tdataType: ${tmdlDataType(operation.type)}`,
    ...(operation.formatString ? [`\t\tformatString: ${operation.formatString}`] : []),
    '\t\tsummarizeBy: none',
  ]
}

export function updateTableText(content: string, operation: PowerBIAddMeasure | PowerBIUpdateMeasure | PowerBIAddColumn) {
  const newline = newlineOf(content)
  const block = (operation.op === 'add-column' ? columnLines(operation) : measureLines(operation)).join(newline)
  if (operation.op === 'update-measure') {
    const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const names = [operation.name, `'${operation.name.replaceAll("'", "''")}'`].map(escapeRegExp).join('|')
    const pattern = new RegExp(`^\\tmeasure\\s+(?:${names})\\s*=\\s*([^\\r\\n]+)$`, 'im')
    const match = pattern.exec(content)
    if (!match) throw new Error(`A medida ${operation.name} não usa uma expressão TMDL de linha única; atualização cirúrgica bloqueada.`)
    if (match[1]!.trim() !== operation.expectedExpression.trim()) throw new Error(`A expressão TMDL atual de ${operation.name} diverge da baseline esperada.`)
    return content.replace(pattern, () => block)
  }
  const partition = /^\tpartition\s/im.exec(content)
  if (partition) return `${content.slice(0, partition.index)}${block}${newline}${content.slice(partition.index)}`
  return `${content.replace(/\s*$/, '')}${newline}${block}${newline}`
}

// Em M, aspas são duplicadas e `#(` inicia uma sequência de escape.
const mText = (value: string) => `"${value.replaceAll('#(', '#(#)(').replaceAll('"', '""').replaceAll('\r', '#(cr)').replaceAll('\n', '#(lf)').replaceAll('\t', '#(tab)')}"`

function mCell(value: PowerBICell, type: PowerBIDataType) {
  if (value === null) return 'null'
  if (type === 'text') return mText(String(value))
  if (type === 'date') return `#date(${String(value).split('-').map(Number).join(', ')})`
  return String(value)
}

export function tableText(operation: PowerBIAddTable) {
  const name = tmdlName(operation.name)
  const types = operation.columns.map((column) => `#${mText(column.name)} = ${M_TYPES[column.type]}`).join(', ')
  const rows = operation.rows.map((row) => `{${row.map((cell, index) => mCell(cell, operation.columns[index]!.type)).join(', ')}}`)
  return `${[
    ...descriptionLines(operation.description, ''),
    `table ${name}`,
    ...operation.columns.flatMap((column) => [
      `\tcolumn ${tmdlName(column.name)}`,
      `\t\tdataType: ${tmdlDataType(column.type)}`,
      ...(column.formatString ? [`\t\tformatString: ${column.formatString}`] : []),
      '\t\tsummarizeBy: none',
      `\t\tsourceColumn: ${column.name}`,
    ]),
    `\tpartition ${name} = m`,
    '\t\tmode: import',
    '\t\tsource =',
    '\t\t\tlet',
    `\t\t\t\tSource = #table(type table [${types}], {`,
    ...rows.map((row, index) => `\t\t\t\t\t${row}${index < rows.length - 1 ? ',' : ''}`),
    '\t\t\t\t})',
    '\t\t\tin',
    '\t\t\t\tSource',
  ].join('\n')}\n`
}

export function appendRelationship(content: string, operation: PowerBIAddRelationship, from: ResolvedField, to: ResolvedField) {
  const newline = newlineOf(content)
  const block = [
    `relationship ${tmdlName(operation.name)}`,
    `\tfromColumn: ${tmdlName(from.table)}.${tmdlName(from.name)}`,
    `\ttoColumn: ${tmdlName(to.table)}.${tmdlName(to.name)}`,
  ].join(newline)
  const existing = content.replace(/\s*$/, '')
  return `${existing}${existing ? newline + newline : ''}${block}${newline}`
}

function container(operation: PowerBIAddCard | PowerBIAddVisual, visualType: string, queryState: Record<string, unknown>) {
  return `${JSON.stringify({
    $schema: 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/1.0.0/schema.json',
    name: operation.name,
    position: { ...operation.position, z: operation.position.z ?? 0 },
    visual: {
      visualType,
      query: { queryState },
      ...(operation.title ? { visualContainerObjects: { title: [{ properties: { text: { expr: { Literal: { Value: `'${operation.title.replace(/'/g, "''")}'` } } } } }] } } : {}),
    },
  }, null, 2)}\n`
}

export function cardText(operation: PowerBIAddCard) {
  const reference = parsePowerBIFieldReference(operation.measure)
  return container(operation, 'card', { Values: { projections: [{
    field: { Measure: { Expression: { SourceRef: { Entity: reference.table } }, Property: reference.name } },
    queryRef: `${reference.table}.${reference.name}`,
    nativeQueryRef: reference.name,
    displayName: reference.name,
  }] } })
}

// Papéis de cada visual no PBIR e se aceitam coluna, medida ou ambos.
export function visualRoles({ visual }: PowerBIAddVisual): { role: string; accepts: 'column' | 'measure' | 'any'; fields: string[] }[] {
  switch (visual.type) {
    case 'table': return [{ role: 'Values', accepts: 'any', fields: visual.fields }]
    case 'slicer': return [{ role: 'Values', accepts: 'column', fields: [visual.field] }]
    case 'matrix': return [
      { role: 'Rows', accepts: 'column', fields: visual.rows },
      ...(visual.columns?.length ? [{ role: 'Columns', accepts: 'column' as const, fields: visual.columns }] : []),
      { role: 'Values', accepts: 'measure', fields: visual.values },
    ]
    default: return [
      { role: 'Category', accepts: 'column', fields: [visual.category] },
      ...(visual.series ? [{ role: 'Series', accepts: 'column' as const, fields: [visual.series] }] : []),
      { role: 'Y', accepts: 'measure', fields: visual.values },
    ]
  }
}

export function visualText(operation: PowerBIAddVisual, resolveField: (reference: string) => ResolvedField) {
  const nativeNames = new Map<string, number>()
  const nativeName = (name: string) => {
    const count = nativeNames.get(name) || 0
    nativeNames.set(name, count + 1)
    return count ? `${name}${count}` : name
  }
  const queryState: Record<string, unknown> = {}
  for (const { role, fields } of visualRoles(operation)) {
    queryState[role] = { projections: fields.map((reference, index) => {
      const field = resolveField(reference)
      const expression = { Expression: { SourceRef: { Entity: field.table } }, Property: field.name }
      return {
        field: field.kind === 'measure' ? { Measure: expression } : { Column: expression },
        queryRef: `${field.table}.${field.name}`,
        nativeQueryRef: nativeName(field.name),
        // Marca o nível exibido nos eixos que aceitam hierarquia.
        ...(index === 0 && ['Category', 'Rows', 'Columns'].includes(role) ? { active: true } : {}),
      }
    }) }
  }
  return container(operation, pbirVisualType(operation), queryState)
}
