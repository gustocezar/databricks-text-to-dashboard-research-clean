import { tmdlName } from './powerbi-as-code-render'
import type { TmslDatabase } from './powerbi-tmsl'

type Json = Record<string, unknown>
const list = (value: unknown) => Array.isArray(value) ? value as Json[] : []
const joined = (value: unknown) => Array.isArray(value) ? value.join('\n') : String(value ?? '')
const reference = (...names: unknown[]) => names.map((name) => tmdlName(String(name))).join('.')

/** Escreve TMDL a partir da definição TMSL. O formato segue o TmdlSerializer oficial, conferido nos testes de desenvolvimento. */
class Writer {
  private readonly lines: string[] = []
  private blank() { if (this.lines.length && this.lines.at(-1) !== '') this.lines.push('') }

  object(level: number, header: string, item: Json, write: () => void, value?: string) {
    this.blank()
    for (const line of item.description ? String(item.description).split(/\r?\n/) : []) this.lines.push(`${'\t'.repeat(level)}/// ${line}`)
    if (value === undefined) this.lines.push('\t'.repeat(level) + header)
    else this.expression(level, header, value)
    write()
  }

  /** Expressão de uma ou várias linhas. Espaços nas pontas não têm significado em DAX nem em M. */
  expression(level: number, header: string, value: unknown) {
    const content = joined(value).replace(/\r\n?/g, '\n').trim()
    const indent = '\t'.repeat(level)
    if (!content.includes('\n')) this.lines.push(`${indent}${header} =${content ? ` ${content}` : ''}`)
    else this.lines.push(`${indent}${header} =`, ...content.split('\n').map((line) => `${indent}\t\t${line.trimEnd()}`))
  }

  properties(level: number, item: Json, names: string[]) {
    for (const name of names) {
      const value = item[name]
      if (value === undefined || value === null || value === '') continue
      this.lines.push(`${'\t'.repeat(level)}${name}${value === true ? '' : `: ${String(value).replace(/\r?\n/g, ' ')}`}`)
    }
  }

  definition(level: number, header: string, value: unknown) {
    if (!value) return
    this.blank()
    this.expression(level, header, (value as Json).expression)
  }

  extras(level: number, item: Json) {
    for (const property of list(item.extendedProperties)) {
      this.blank()
      this.expression(level, `extendedProperty ${tmdlName(String(property.name))}`, property.type === 'json' ? JSON.stringify(property.value, null, 2) : property.value)
    }
    for (const change of list(item.changedProperties)) {
      this.blank()
      this.lines.push(`${'\t'.repeat(level)}changedProperty = ${String(change.property)}`)
    }
    for (const annotation of list(item.annotations)) {
      this.blank()
      this.expression(level, `annotation ${tmdlName(String(annotation.name))}`, annotation.value)
    }
  }

  line(level: number, value: string) { this.lines.push('\t'.repeat(level) + value) }
  gap() { this.blank() }
  toString() { return `${this.lines.join('\n').trimEnd()}\n` }
}

function writeColumn(out: Writer, column: Json) {
  out.object(1, `column ${tmdlName(String(column.name))}`, column, () => {
    out.properties(2, column, ['dataType', 'isHidden', 'isUnique', 'isKey', 'isNullable', 'alignment', 'tableDetailPosition', 'isDefaultLabel', 'isDefaultImage', 'formatString', 'isAvailableInMdx', 'keepUniqueRows', 'dataCategory', 'sourceProviderType', 'displayFolder', 'encodingHint', 'lineageTag', 'sourceLineageTag', 'summarizeBy', 'isNameInferred', 'isDataTypeInferred', 'sourceColumn'])
    if (column.sortByColumn) out.line(2, `sortByColumn: ${reference(column.sortByColumn)}`)
    const groups = list((column.relatedColumnDetails as Json | undefined)?.groupByColumns)
    if (groups.length) { out.gap(); out.line(2, 'relatedColumnDetails'); for (const group of groups) out.line(3, `groupByColumn: ${reference(group.groupingColumn)}`) }
    for (const variation of list(column.variations)) out.object(2, `variation ${tmdlName(String(variation.name))}`, variation, () => {
      out.properties(3, variation, ['isDefault'])
      if (variation.relationship) out.line(3, `relationship: ${reference(variation.relationship)}`)
      const hierarchy = variation.defaultHierarchy as Json | undefined, target = variation.defaultColumn as Json | undefined
      if (hierarchy) out.line(3, `defaultHierarchy: ${reference(hierarchy.table, hierarchy.hierarchy)}`)
      if (target) out.line(3, `defaultColumn: ${reference(target.table, target.column)}`)
      out.extras(3, variation)
    })
    out.extras(2, column)
  }, column.type === 'calculated' ? joined(column.expression) : undefined)
}

function writeMeasure(out: Writer, measure: Json) {
  out.object(1, `measure ${tmdlName(String(measure.name))}`, measure, () => {
    out.properties(2, measure, ['formatString', 'isHidden', 'displayFolder', 'lineageTag', 'sourceLineageTag', 'dataCategory'])
    const kpi = measure.kpi as Json | undefined
    if (kpi) out.object(2, 'kpi', kpi, () => {
      out.properties(3, kpi, ['targetDescription', 'targetFormatString', 'statusGraphic', 'statusDescription', 'trendGraphic', 'trendDescription'])
      for (const name of ['targetExpression', 'statusExpression', 'trendExpression']) if (kpi[name]) out.expression(3, name, kpi[name])
      out.extras(3, kpi)
    })
    out.definition(2, 'detailRowsDefinition', measure.detailRowsDefinition)
    out.definition(2, 'formatStringDefinition', measure.formatStringDefinition)
    out.extras(2, measure)
  }, joined(measure.expression))
}

function writePartition(out: Writer, partition: Json) {
  const source = partition.source as Json | undefined
  if (!source) return
  out.object(1, `partition ${tmdlName(String(partition.name))} = ${String(source.type)}`, partition, () => {
    out.properties(2, partition, ['mode', 'dataView', 'queryGroup'])
    if (source.type === 'm' || source.type === 'calculated') out.expression(2, 'source', source.expression)
    if (source.type === 'entity') {
      out.line(2, 'source')
      out.properties(3, source, ['entityName', 'schemaName'])
      if (source.expressionSource) out.line(3, `expressionSource: ${reference(source.expressionSource)}`)
    }
    out.extras(2, partition)
  })
}

function tableText(table: Json) {
  const out = new Writer()
  out.object(0, `table ${tmdlName(String(table.name))}`, table, () => {
    out.properties(1, table, ['isHidden', 'showAsVariationsOnly', 'isPrivate', 'excludeFromModelRefresh', 'excludeFromAutomaticAggregations', 'alternateSourcePrecedence', 'lineageTag', 'sourceLineageTag', 'dataCategory'])
    out.definition(1, 'defaultDetailRowsDefinition', table.defaultDetailRowsDefinition)
    const policy = table.refreshPolicy as Json | undefined
    if (policy) {
      out.gap(); out.line(1, 'refreshPolicy')
      out.properties(2, policy, ['policyType', 'mode', 'rollingWindowGranularity', 'rollingWindowPeriods', 'incrementalGranularity', 'incrementalPeriods', 'incrementalPeriodsOffset'])
      for (const name of ['pollingExpression', 'sourceExpression']) if (policy[name]) out.expression(2, name, policy[name])
    }
    const group = table.calculationGroup as Json | undefined
    if (group) out.object(1, 'calculationGroup', group, () => {
      out.properties(2, group, ['precedence'])
      for (const name of ['multipleOrEmptySelectionExpression', 'noSelectionExpression']) {
        const selection = group[name] as Json | undefined
        if (!selection) continue
        out.definition(2, name, selection)
        out.definition(3, 'formatStringDefinition', selection.formatStringDefinition)
      }
      const items = list(group.calculationItems).map((item, index) => ({ item, order: typeof item.ordinal === 'number' ? item.ordinal : index })).sort((a, b) => a.order - b.order)
      for (const { item } of items) out.object(2, `calculationItem ${tmdlName(String(item.name))}`, item, () => out.definition(3, 'formatStringDefinition', item.formatStringDefinition), joined(item.expression))
    })
    for (const measure of list(table.measures)) writeMeasure(out, measure)
    for (const column of list(table.columns)) writeColumn(out, column)
    for (const hierarchy of list(table.hierarchies)) out.object(1, `hierarchy ${tmdlName(String(hierarchy.name))}`, hierarchy, () => {
      out.properties(2, hierarchy, ['isHidden', 'displayFolder', 'hideMembers', 'lineageTag', 'sourceLineageTag'])
      for (const level of list(hierarchy.levels)) out.object(2, `level ${tmdlName(String(level.name))}`, level, () => {
        out.properties(3, level, ['lineageTag', 'sourceLineageTag'])
        out.line(3, `column: ${reference(level.column)}`)
        out.extras(3, level)
      })
      out.extras(2, hierarchy)
    })
    for (const partition of list(table.partitions)) writePartition(out, partition)
    out.extras(1, table)
  })
  return out.toString()
}

const TRANSLATED = [['translatedCaption', 'caption'], ['translatedDescription', 'description'], ['translatedDisplayFolder', 'displayFolder']] as const
function writeTranslation(out: Writer, level: number, kind: string, item: Json) {
  out.line(level, `${kind} ${tmdlName(String(item.name))}`)
  for (const [source, target] of TRANSLATED) if (item[source]) out.line(level + 1, `${target}: ${String(item[source]).replace(/\r?\n/g, ' ')}`)
  for (const [key, child] of [['tables', 'table'], ['columns', 'column'], ['measures', 'measure'], ['hierarchies', 'hierarchy'], ['levels', 'level']] as const) {
    for (const nested of list(item[key])) writeTranslation(out, level + 1, child, nested)
  }
}

function cultureText(culture: Json) {
  const out = new Writer()
  out.line(0, `cultureInfo ${tmdlName(String(culture.name))}`)
  const translations = culture.translations as Json | undefined
  if (translations?.model) { out.line(1, 'translations'); writeTranslation(out, 2, 'model', translations.model as Json) }
  const linguistic = culture.linguisticMetadata as Json | undefined
  if (linguistic) {
    out.gap()
    out.expression(1, 'linguisticMetadata', typeof linguistic.content === 'string' ? linguistic.content : JSON.stringify(linguistic.content, null, 2))
    out.properties(2, linguistic, ['contentType'])
  }
  out.extras(1, culture)
  return out.toString()
}

function roleText(role: Json) {
  const out = new Writer()
  out.object(0, `role ${tmdlName(String(role.name))}`, role, () => {
    out.properties(1, role, ['modelPermission'])
    for (const permission of list(role.tablePermissions)) out.object(1, `tablePermission ${tmdlName(String(permission.name))}`, permission, () => {
      out.properties(2, permission, ['metadataPermission'])
      for (const column of list(permission.columnPermissions)) { out.gap(); out.line(2, `columnPermission ${tmdlName(String(column.name))} = ${String(column.metadataPermission)}`) }
      out.extras(2, permission)
    }, permission.filterExpression ? joined(permission.filterExpression) : undefined)
    out.extras(1, role)
  })
  return out.toString()
}

function perspectiveText(perspective: Json) {
  const out = new Writer()
  out.object(0, `perspective ${tmdlName(String(perspective.name))}`, perspective, () => {
    for (const table of list(perspective.tables)) out.object(1, `perspectiveTable ${tmdlName(String(table.name))}`, table, () => {
      out.properties(2, table, ['includeAll'])
      for (const [key, kind] of [['measures', 'perspectiveMeasure'], ['columns', 'perspectiveColumn'], ['hierarchies', 'perspectiveHierarchy']] as const) {
        for (const item of list(table[key])) { out.gap(); out.line(2, `${kind} ${tmdlName(String(item.name))}`) }
      }
    })
    out.extras(1, perspective)
  })
  return out.toString()
}

function modelText(model: Json) {
  const out = new Writer()
  out.object(0, 'model Model', model, () => {
    out.properties(1, model, ['culture', 'collation', 'defaultMode', 'defaultPowerBIDataSourceVersion', 'discourageImplicitMeasures', 'sourceQueryCulture', 'directLakeBehavior', 'valueFilterBehavior'])
    const access = model.dataAccessOptions as Json | undefined
    if (access && Object.keys(access).length) { out.line(1, 'dataAccessOptions'); out.properties(2, access, ['fastCombine', 'legacyRedirects', 'returnErrorValuesAsNull']) }
  })
  for (const group of list(model.queryGroups)) out.object(0, `queryGroup ${tmdlName(String(group.folder))}`, group, () => out.extras(1, group))
  out.extras(0, model)
  for (const [key, kind] of [['tables', 'table'], ['roles', 'role'], ['perspectives', 'perspective'], ['cultures', 'cultureInfo']] as const) {
    if (list(model[key]).length) out.gap()
    for (const item of list(model[key])) out.line(0, `ref ${kind} ${tmdlName(String(item.name))}`)
  }
  return out.toString()
}

/** Nome de arquivo aceito também no Windows. O nome verdadeiro do objeto fica dentro do TMDL. */
function fileNames() {
  const used = new Set<string>()
  return (name: string) => {
    const clean = [...name.normalize('NFC')].map((character) => character.charCodeAt(0) < 32 || '<>:"/\\|?*%'.includes(character) ? '_' : character).join('').replace(/[. ]+$/, '').slice(0, 100) || 'objeto'
    const base = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `${clean}_` : clean
    let candidate = base
    for (let index = 2; used.has(candidate.toLowerCase()); index += 1) candidate = `${base}_${index}`
    used.add(candidate.toLowerCase())
    return candidate
  }
}

/** Arquivos da pasta `definition` do SemanticModel, com caminhos relativos e separador `/`. */
export function writeTmdl(database: TmslDatabase): Map<string, string> {
  const { model } = database
  const files = new Map<string, string>()
  files.set('database.tmdl', `database ${tmdlName(database.name)}\n\tcompatibilityLevel: ${database.compatibilityLevel}\n`)
  files.set('model.tmdl', modelText(model))
  if (list(model.expressions).length) {
    const out = new Writer()
    for (const expression of list(model.expressions)) out.object(0, `expression ${tmdlName(String(expression.name))}`, expression, () => {
      out.properties(1, expression, ['lineageTag', 'sourceLineageTag', 'remoteParameterName', 'queryGroup'])
      out.extras(1, expression)
    }, joined(expression.expression))
    files.set('expressions.tmdl', out.toString())
  }
  if (list(model.relationships).length) {
    const out = new Writer()
    for (const relationship of list(model.relationships)) out.object(0, `relationship ${tmdlName(String(relationship.name))}`, relationship, () => {
      out.properties(1, relationship, ['isActive', 'crossFilteringBehavior', 'joinOnDateBehavior', 'relyOnReferentialIntegrity', 'securityFilteringBehavior', 'fromCardinality', 'toCardinality'])
      out.line(1, `fromColumn: ${reference(relationship.fromTable, relationship.fromColumn)}`)
      out.line(1, `toColumn: ${reference(relationship.toTable, relationship.toColumn)}`)
      out.extras(1, relationship)
    })
    files.set('relationships.tmdl', out.toString())
  }
  for (const [folder, items, write] of [['tables', model.tables, tableText], ['roles', model.roles, roleText], ['perspectives', model.perspectives, perspectiveText], ['cultures', model.cultures, cultureText]] as const) {
    const fileName = fileNames()
    for (const item of list(items)) files.set(`${folder}/${fileName(String(item.name))}.tmdl`, write(item))
  }
  return files
}
