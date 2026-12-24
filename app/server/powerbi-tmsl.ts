import type { MetadataRow } from './powerbi-datamodel'

type Json = Record<string, unknown>
export interface TmslDatabase { name: string; compatibilityLevel: number; model: Json }

// Valores numéricos das enumerações do Tabular Object Model gravados no catálogo (Microsoft.AnalysisServices.Tabular).
const ENUMS = {
  dataType: { 1: 'automatic', 2: 'string', 6: 'int64', 8: 'double', 9: 'dateTime', 10: 'decimal', 11: 'boolean', 17: 'binary', 19: 'unknown', 20: 'variant' },
  summarizeBy: { 1: 'default', 2: 'none', 3: 'sum', 4: 'min', 5: 'max', 6: 'count', 7: 'average', 8: 'distinctCount' },
  alignment: { 1: 'default', 2: 'left', 3: 'right', 4: 'center' },
  encodingHint: { 0: 'default', 1: 'hash', 2: 'value' },
  mode: { 0: 'import', 1: 'directQuery', 2: 'default', 3: 'push', 4: 'dual', 5: 'directLake' },
  dataView: { 0: 'full', 1: 'sample', 3: 'default' },
  crossFiltering: { 1: 'oneDirection', 2: 'bothDirections', 3: 'automatic' },
  securityFiltering: { 1: 'oneDirection', 2: 'bothDirections', 3: 'none' },
  joinOnDate: { 1: 'dateAndTime', 2: 'datePartOnly' },
  cardinality: { 0: 'none', 1: 'one', 2: 'many' },
  modelPermission: { 1: 'none', 2: 'read', 3: 'readRefresh', 4: 'refresh', 5: 'administrator' },
  metadataPermission: { 0: 'default', 1: 'none', 2: 'read' },
  granularity: { 0: 'day', 1: 'month', 2: 'quarter', 3: 'year' },
  refreshMode: { 0: 'import', 1: 'hybrid' },
  hideMembers: { 0: 'default', 1: 'hideBlankMembers' },
  dataSourceVersion: { 0: 'powerBI_V1', 1: 'powerBI_V2', 2: 'powerBI_V3' },
  directLake: { 0: 'automatic', 1: 'directLakeOnly', 2: 'directQueryOnly' },
  valueFilter: { 0: 'automatic', 1: 'independent', 2: 'coalesced' },
} as const satisfies Record<string, Record<number, string>>

const OBJECT = { model: 1, table: 3, column: 4, partition: 6, relationship: 7, measure: 8, hierarchy: 9, level: 10, kpi: 12, culture: 13, perspective: 29, role: 34, tablePermission: 36, variation: 37, expression: 41, calculationItem: 47, queryGroup: 51 } as const

// Objetos raros que o conversor não escreve. A presença deles vira aviso, nunca é ignorada em silêncio.
const NOT_CONVERTED: Record<string, string> = {
  DataSource: 'fontes de dados legadas (provider/structured)', Function: 'funções DAX definidas pelo usuário', Calendar: 'calendários do modelo',
  AlternateOf: 'agregações (alternateOf)', DataCoverageDefinition: 'definições de cobertura de dados', Set: 'conjuntos nomeados',
}

const text = (value: unknown) => typeof value === 'string' && value !== '' ? value : undefined
const flag = (value: unknown) => value ? true : undefined
const compact = <T extends Json>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && !(Array.isArray(item) && !item.length))) as T
/** Nome da enumeração, omitindo o valor padrão do TOM. */
function option(values: Record<number, string>, value: unknown, standard?: number) {
  return typeof value === 'number' && value !== standard ? values[value] : undefined
}
const json = (value: unknown): unknown => { try { return JSON.parse(String(value)) } catch { return undefined } }

/** Reconstrói a definição do modelo (mesmo formato do `DataModelSchema` de um PBIT) a partir do catálogo do PBIX. */
export function buildTmslFromMetadata(source: { rows(table: string): MetadataRow[] }, name: string): { database: TmslDatabase; warnings: string[] } {
  const cache = new Map<string, MetadataRow[]>()
  const rows = (table: string) => {
    if (!cache.has(table)) cache.set(table, source.rows(table))
    return cache.get(table)!
  }
  const children = (table: string, key: string, id: unknown) => rows(table).filter((row) => row[key] === id)
  const byId = (table: string) => new Map(rows(table).map((row) => [row.ID, row]))
  const owned = (table: string, id: unknown, type: number) => rows(table).filter((row) => row.ObjectID === id && row.ObjectType === type)
  const annotations = (id: unknown, type: number) => owned('Annotation', id, type).map((row) => ({ name: String(row.Name), value: String(row.Value ?? '') }))
  const extended = (id: unknown, type: number) => owned('ExtendedProperty', id, type).map((row) => row.Type === 1
    ? { type: 'json', name: row.Name, value: json(row.Value) ?? {} }
    : { type: 'string', name: row.Name, value: String(row.Value ?? '') })
  const changed = (id: unknown, type: number) => owned('ChangedProperty', id, type).map((row) => ({ property: row.Property }))
  const extras = (id: unknown, type: number) => ({ annotations: annotations(id, type), extendedProperties: extended(id, type), changedProperties: changed(id, type) })
  const definition = (table: string, id: unknown) => { const row = id ? byId(table).get(Number(id)) : undefined; return text(row?.Expression) ? { expression: String(row!.Expression) } : undefined }

  // SystemFlags: o bit 1 marca objeto de sistema; o bit 2 marca o que deriva de tabela calculada e faz parte do modelo.
  const system = (row: MetadataRow) => (Number(row.SystemFlags) & 1) === 1
  const tables = rows('Table').filter((row) => row.ModelID && !system(row))
  const tableById = byId('Table'), columnById = byId('Column'), queryGroupById = byId('QueryGroup'), expressionById = byId('Expression'), hierarchyById = byId('Hierarchy'), relationshipById = byId('Relationship')
  const columnName = (id: unknown) => { const row = columnById.get(Number(id)); return text(row?.ExplicitName) ?? text(row?.InferredName) }
  const tableName = (id: unknown) => text(tableById.get(Number(id))?.Name)
  const queryGroup = (id: unknown) => id ? text(queryGroupById.get(Number(id))?.Folder) : undefined
  const warnings: string[] = []

  const column = (row: MetadataRow): Json => {
    const id = row.ID
    const automatic = row.ExplicitDataType === 1 || row.ExplicitDataType === null
    const related = children('RelatedColumnDetails', 'ColumnID', id).flatMap((detail) => children('GroupByColumn', 'RelatedColumnDetailsID', detail.ID)).map((group) => ({ groupingColumn: columnName(group.GroupingColumnID) }))
    return compact({
      type: row.Type === 2 ? 'calculated' : row.Type === 4 ? 'calculatedTableColumn' : undefined,
      name: columnName(id), dataType: option(ENUMS.dataType, automatic ? row.InferredDataType : row.ExplicitDataType),
      isNameInferred: row.Type === 4 && !text(row.ExplicitName) ? true : undefined,
      isDataTypeInferred: automatic && (row.Type === 2 || row.Type === 4) ? true : undefined,
      description: text(row.Description), isHidden: flag(row.IsHidden), isUnique: flag(row.IsUnique), isKey: flag(row.IsKey), isNullable: row.IsNullable === 0 ? false : undefined,
      alignment: option(ENUMS.alignment, row.Alignment, 1), tableDetailPosition: typeof row.TableDetailPosition === 'number' && row.TableDetailPosition > 0 ? row.TableDetailPosition : undefined,
      isDefaultLabel: flag(row.IsDefaultLabel), isDefaultImage: flag(row.IsDefaultImage), summarizeBy: option(ENUMS.summarizeBy, row.SummarizeBy, 1),
      sourceColumn: row.Type === 2 ? undefined : text(row.SourceColumn), expression: row.Type === 2 ? row.Expression ?? '' : undefined,
      formatString: text(row.FormatString), isAvailableInMdx: row.IsAvailableInMDX === 0 ? false : undefined,
      sortByColumn: row.SortByColumnID ? columnName(row.SortByColumnID) : undefined, keepUniqueRows: flag(row.KeepUniqueRows),
      dataCategory: text(row.DataCategory), sourceProviderType: text(row.SourceProviderType), displayFolder: text(row.DisplayFolder),
      encodingHint: option(ENUMS.encodingHint, row.EncodingHint, 0), lineageTag: text(row.LineageTag), sourceLineageTag: text(row.SourceLineageTag),
      relatedColumnDetails: related.length ? { groupByColumns: related } : undefined,
      variations: children('Variation', 'ColumnID', id).map((variation) => {
        const hierarchy = hierarchyById.get(Number(variation.DefaultHierarchyID))
        const target = columnById.get(Number(variation.DefaultColumnID))
        return compact({
          name: variation.Name, description: text(variation.Description), isDefault: flag(variation.IsDefault), relationship: text(relationshipById.get(Number(variation.RelationshipID))?.Name),
          defaultHierarchy: hierarchy ? { table: tableName(hierarchy.TableID), hierarchy: hierarchy.Name } : undefined,
          defaultColumn: target ? { table: tableName(target.TableID), column: columnName(target.ID) } : undefined,
          annotations: annotations(variation.ID, OBJECT.variation),
        })
      }),
      ...extras(id, OBJECT.column),
    })
  }

  const measure = (row: MetadataRow): Json => {
    const kpi = children('KPI', 'MeasureID', row.ID)[0]
    return compact({
      name: row.Name, description: text(row.Description), expression: row.Expression ?? '', formatString: text(row.FormatString), isHidden: flag(row.IsHidden),
      displayFolder: text(row.DisplayFolder), dataCategory: text(row.DataCategory), lineageTag: text(row.LineageTag), sourceLineageTag: text(row.SourceLineageTag),
      formatStringDefinition: definition('FormatStringDefinition', row.FormatStringDefinitionID), detailRowsDefinition: definition('DetailRowsDefinition', row.DetailRowsDefinitionID),
      kpi: kpi ? compact({
        description: text(kpi.Description), targetDescription: text(kpi.TargetDescription), targetExpression: text(kpi.TargetExpression), targetFormatString: text(kpi.TargetFormatString),
        statusGraphic: text(kpi.StatusGraphic), statusDescription: text(kpi.StatusDescription), statusExpression: text(kpi.StatusExpression),
        trendGraphic: text(kpi.TrendGraphic), trendDescription: text(kpi.TrendDescription), trendExpression: text(kpi.TrendExpression), annotations: annotations(kpi.ID, OBJECT.kpi),
      }) : undefined,
      ...extras(row.ID, OBJECT.measure),
    })
  }

  const partition = (row: MetadataRow, table: string): Json => {
    const query = String(row.QueryDefinition ?? '')
    let origin: Json | undefined
    if (row.Type === 4) origin = { type: 'm', expression: query }
    else if (row.Type === 2) origin = { type: 'calculated', expression: query }
    else if (row.Type === 7) origin = { type: 'calculationGroup' }
    else if (row.Type === 5) origin = compact({ type: 'entity', entityName: query, schemaName: text(row.SchemaName), expressionSource: text(expressionById.get(Number(row.ExpressionSourceID))?.Name) })
    else warnings.push(`A partição ${String(row.Name)} de ${table} usa uma fonte legada que não foi convertida; recrie a consulta antes de atualizar.`)
    return compact({
      name: row.Name, description: text(row.Description), mode: option(ENUMS.mode, row.Mode, 2), dataView: option(ENUMS.dataView, row.DataView, 3), queryGroup: queryGroup(row.QueryGroupID),
      source: origin, annotations: annotations(row.ID, OBJECT.partition),
    })
  }

  const table = (row: MetadataRow): Json => {
    const id = row.ID, name = String(row.Name)
    const group = children('CalculationGroup', 'TableID', id)[0]
    const policy = children('RefreshPolicy', 'TableID', id)[0]
    const groupExpressions = group ? children('CalculationExpression', 'CalculationGroupID', group.ID) : []
    const selection = (mode: number) => {
      const found = groupExpressions.find((item) => item.SelectionMode === mode)
      return found ? compact({ expression: found.Expression ?? '', formatStringDefinition: definition('FormatStringDefinition', found.FormatStringDefinitionID) }) : undefined
    }
    return compact({
      name, description: text(row.Description), isHidden: flag(row.IsHidden), isPrivate: flag(row.IsPrivate), showAsVariationsOnly: flag(row.ShowAsVariationsOnly),
      excludeFromModelRefresh: flag(row.ExcludeFromModelRefresh), excludeFromAutomaticAggregations: flag(row.ExcludeFromAutomaticAggregations),
      alternateSourcePrecedence: row.AlternateSourcePrecedence || undefined, dataCategory: text(row.DataCategory), lineageTag: text(row.LineageTag), sourceLineageTag: text(row.SourceLineageTag),
      calculationGroup: group ? compact({
        description: text(group.Description), precedence: group.Precedence || undefined, multipleOrEmptySelectionExpression: selection(1), noSelectionExpression: selection(2),
        calculationItems: children('CalculationItem', 'CalculationGroupID', group.ID).map((item) => compact({
          name: item.Name, description: text(item.Description), ordinal: typeof item.Ordinal === 'number' && item.Ordinal >= 0 ? item.Ordinal : undefined, expression: item.Expression ?? '',
          formatStringDefinition: definition('FormatStringDefinition', item.FormatStringDefinitionID),
        })),
      }) : undefined,
      columns: children('Column', 'TableID', id).filter((item) => item.Type !== 3).map(column),
      measures: children('Measure', 'TableID', id).map(measure),
      hierarchies: children('Hierarchy', 'TableID', id).map((item) => compact({
        name: item.Name, description: text(item.Description), isHidden: flag(item.IsHidden), displayFolder: text(item.DisplayFolder), hideMembers: option(ENUMS.hideMembers, item.HideMembers, 0),
        lineageTag: text(item.LineageTag), sourceLineageTag: text(item.SourceLineageTag),
        levels: children('Level', 'HierarchyID', item.ID).sort((a, b) => Number(a.Ordinal) - Number(b.Ordinal)).map((level) => compact({
          name: level.Name, ordinal: level.Ordinal, description: text(level.Description), column: columnName(level.ColumnID), lineageTag: text(level.LineageTag), sourceLineageTag: text(level.SourceLineageTag), ...extras(level.ID, OBJECT.level),
        })),
        ...extras(item.ID, OBJECT.hierarchy),
      })),
      partitions: children('Partition', 'TableID', id).filter((item) => !system(item)).map((item) => partition(item, name)),
      defaultDetailRowsDefinition: definition('DetailRowsDefinition', row.DefaultDetailRowsDefinitionID),
      refreshPolicy: policy ? compact({
        policyType: 'basic', mode: option(ENUMS.refreshMode, policy.Mode, 0), rollingWindowGranularity: option(ENUMS.granularity, policy.RollingWindowGranularity), rollingWindowPeriods: policy.RollingWindowPeriods,
        incrementalGranularity: option(ENUMS.granularity, policy.IncrementalGranularity), incrementalPeriods: policy.IncrementalPeriods, incrementalPeriodsOffset: policy.IncrementalPeriodsOffset || undefined,
        pollingExpression: text(policy.PollingExpression), sourceExpression: text(policy.SourceExpression),
      }) : undefined,
      ...extras(id, OBJECT.table),
    })
  }

  const translations = (cultureId: unknown): Json | undefined => {
    const items = children('ObjectTranslation', 'CultureID', cultureId)
    if (!items.length) return undefined
    const properties = ['', 'translatedCaption', 'translatedDescription', 'translatedDisplayFolder']
    const captions = (id: unknown, type: number) => Object.fromEntries(items.filter((item) => item.ObjectID === id && item.ObjectType === type).map((item) => [properties[Number(item.Property)], item.Value]))
    const list = (source: MetadataRow[], type: number, nameOf: (row: MetadataRow) => unknown, nested: (row: MetadataRow) => Json = () => ({})) => source
      .map((row) => compact({ ...captions(row.ID, type), ...nested(row) }) as Json).map((value, index) => ({ name: nameOf(source[index]!), ...value })).filter((value) => Object.keys(value).length > 1)
    const model = rows('Model')[0]
    return { model: compact({
      name: model?.Name, ...captions(model?.ID, OBJECT.model),
      tables: list(tables, OBJECT.table, (row) => row.Name, (row) => ({
        columns: list(children('Column', 'TableID', row.ID), OBJECT.column, (item) => columnName(item.ID)), measures: list(children('Measure', 'TableID', row.ID), OBJECT.measure, (item) => item.Name),
        hierarchies: list(children('Hierarchy', 'TableID', row.ID), OBJECT.hierarchy, (item) => item.Name, (item) => ({ levels: list(children('Level', 'HierarchyID', item.ID), OBJECT.level, (level) => level.Name) })),
      })),
    }) }
  }

  const model = rows('Model')[0] || {}
  const database: TmslDatabase = {
    name, compatibilityLevel: 1600,
    model: compact({
      name: text(model.Name) ?? 'Model', description: text(model.Description), culture: text(model.Culture), collation: text(model.Collation), sourceQueryCulture: text(model.SourceQueryCulture),
      dataAccessOptions: text(model.DataAccessOptions) ? json(model.DataAccessOptions) : undefined, defaultMode: option(ENUMS.mode, model.DefaultMode, 0),
      defaultPowerBIDataSourceVersion: option(ENUMS.dataSourceVersion, model.DefaultPowerBIDataSourceVersion), discourageImplicitMeasures: flag(model.DiscourageImplicitMeasures),
      directLakeBehavior: option(ENUMS.directLake, model.DirectLakeBehavior, 0), valueFilterBehavior: option(ENUMS.valueFilter, model.ValueFilterBehavior, 0),
      queryGroups: rows('QueryGroup').map((row) => compact({ folder: row.Folder, description: text(row.Description), annotations: annotations(row.ID, OBJECT.queryGroup) })),
      tables: tables.map(table),
      relationships: rows('Relationship').filter((row) => tableName(row.FromTableID) && tableName(row.ToTableID)).map((row) => compact({
        name: row.Name, isActive: row.IsActive === 0 ? false : undefined, crossFilteringBehavior: option(ENUMS.crossFiltering, row.CrossFilteringBehavior, 1), joinOnDateBehavior: option(ENUMS.joinOnDate, row.JoinOnDateBehavior, 1),
        relyOnReferentialIntegrity: flag(row.RelyOnReferentialIntegrity), securityFilteringBehavior: option(ENUMS.securityFiltering, row.SecurityFilteringBehavior, 1),
        fromCardinality: option(ENUMS.cardinality, row.FromCardinality, 2), toCardinality: option(ENUMS.cardinality, row.ToCardinality, 1),
        fromTable: tableName(row.FromTableID), fromColumn: columnName(row.FromColumnID), toTable: tableName(row.ToTableID), toColumn: columnName(row.ToColumnID), ...extras(row.ID, OBJECT.relationship),
      })),
      roles: rows('Role').map((row) => compact({
        name: row.Name, description: text(row.Description), modelPermission: option(ENUMS.modelPermission, row.ModelPermission),
        tablePermissions: children('TablePermission', 'RoleID', row.ID).map((permission) => compact({
          name: tableName(permission.TableID), filterExpression: text(permission.FilterExpression), metadataPermission: option(ENUMS.metadataPermission, permission.MetadataPermission, 0),
          columnPermissions: children('ColumnPermission', 'TablePermissionID', permission.ID).map((item) => ({ name: columnName(item.ColumnID), metadataPermission: option(ENUMS.metadataPermission, item.MetadataPermission) ?? 'default' })),
          ...extras(permission.ID, OBJECT.tablePermission),
        })),
        ...extras(row.ID, OBJECT.role),
      })),
      expressions: rows('Expression').map((row) => compact({
        name: row.Name, description: text(row.Description), kind: 'm', expression: row.Expression ?? '', queryGroup: queryGroup(row.QueryGroupID), lineageTag: text(row.LineageTag), sourceLineageTag: text(row.SourceLineageTag),
        remoteParameterName: text(row.RemoteParameterName), ...extras(row.ID, OBJECT.expression),
      })),
      perspectives: rows('Perspective').map((row) => compact({
        name: row.Name, description: text(row.Description),
        tables: children('PerspectiveTable', 'PerspectiveID', row.ID).map((item) => compact({
          name: tableName(item.TableID), includeAll: flag(item.IncludeAll), columns: children('PerspectiveColumn', 'PerspectiveTableID', item.ID).map((child) => ({ name: columnName(child.ColumnID) })),
          measures: children('PerspectiveMeasure', 'PerspectiveTableID', item.ID).map((child) => ({ name: byId('Measure').get(Number(child.MeasureID))?.Name })),
          hierarchies: children('PerspectiveHierarchy', 'PerspectiveTableID', item.ID).map((child) => ({ name: hierarchyById.get(Number(child.HierarchyID))?.Name })),
        })),
        ...extras(row.ID, OBJECT.perspective),
      })),
      cultures: rows('Culture').map((row) => {
        const linguistic = children('LinguisticMetadata', 'CultureID', row.ID)[0]
        const content = linguistic && (linguistic.ContentType === 1 ? json(linguistic.Content) : text(linguistic.Content))
        return compact({ name: row.Name, linguisticMetadata: content ? { content, contentType: linguistic!.ContentType === 1 ? 'json' : 'xml' } : undefined, translations: translations(row.ID), ...extras(row.ID, OBJECT.culture) })
      }),
      ...extras(model.ID, OBJECT.model),
    }),
  }
  // Recursos recentes exigem nível de compatibilidade maior; o catálogo não informa o nível original.
  const level = calculatedLevel(database.model)
  if (level > database.compatibilityLevel) database.compatibilityLevel = level
  for (const [table, label] of Object.entries(NOT_CONVERTED)) {
    const count = rows(table).length
    if (count) warnings.push(`O modelo usa ${label} (${count}); este recurso não foi levado para o projeto gerado.`)
  }
  if (rows('RoleMembership').length) warnings.push('Os membros dos papéis de segurança não são levados para o projeto; associe usuários e grupos no destino.')
  return { database, warnings }
}

function calculatedLevel(model: Json) {
  const groups = (model.tables as Json[] | undefined || []).map((table) => table.calculationGroup as Json | undefined)
  if (model.valueFilterBehavior) return 1606
  if (groups.some((group) => group?.noSelectionExpression || group?.multipleOrEmptySelectionExpression)) return 1605
  if (model.directLakeBehavior) return 1604
  return 1600
}
