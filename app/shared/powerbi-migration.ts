import type { ModelId } from './dashboard'
import type { PowerBIReportSpec } from './powerbi'

export const POWERBI_ACCESS_MODES = ['metadata_only', 'embedded_data', 'live_readonly', 'live_full'] as const
export const POWERBI_MIGRATION_STRATEGIES = ['as_is', 'selective', 'enhancement', 'redesign'] as const
export const POWERBI_MIGRATION_DELIVERIES = ['react-app', 'react-bff', 'html', 'aibi', 'powerbi-pbip'] as const

export type PowerBIAccessMode = (typeof POWERBI_ACCESS_MODES)[number]
export type PowerBIMigrationStrategy = (typeof POWERBI_MIGRATION_STRATEGIES)[number]
export type PowerBIMigrationDelivery = (typeof POWERBI_MIGRATION_DELIVERIES)[number]
export type PowerBIEvidenceKind = 'real' | 'embedded' | 'synthetic' | 'inferred' | 'unavailable'

export interface PowerBISelectionInput {
  pages: string[]
  visuals: string[]
  measures: string[]
}

export interface PowerBISelectionClosure {
  pages: string[]
  visuals: string[]
  measures: string[]
  tables: string[]
  columns: string[]
  relationships: string[]
  roles: string[]
  filters: string[]
  automatic: {
    visuals: string[]
    measures: string[]
    tables: string[]
    columns: string[]
    relationships: string[]
    roles: string[]
  }
  unresolved: string[]
  warnings: string[]
}

export interface PowerBIEnhancement {
  id: string
  kind: 'measure' | 'calculated-column'
  table: string
  name: string
  expression: string
  rationale: string
}

export interface PowerBISyntheticPersona {
  id: string
  role: string
  purpose: string
}

export interface PowerBISyntheticContract {
  enabled: boolean
  seed: string
  profile: 'functional' | 'performance'
  rowsPerTable: number
  localSampleRowsPerTable: number
  dateStart: string
  dateEnd: string
  locale: 'pt-BR'
  timezone: 'UTC'
  nullRate: number
  includeEdgeCases: boolean
  personas: PowerBISyntheticPersona[]
  destination: {
    catalog: string
    schema: string
    writeToUnityCatalog: false
  }
}

export interface PowerBIMigrationPlan {
  kind: 'PowerBIMigrationPlan'
  version: 1
  baselineId: string
  sourceFingerprint: string
  createdAt: string
  access: {
    mode: PowerBIAccessMode
    availability: 'structural-only' | 'embedded-candidate' | 'connection-required'
    detail: string
  }
  strategy: PowerBIMigrationStrategy
  delivery: PowerBIMigrationDelivery
  layoutModelId: ModelId
  selection: PowerBISelectionClosure
  enhancements: PowerBIEnhancement[]
  synthetic: PowerBISyntheticContract
  evidence: {
    kind: PowerBIEvidenceKind
    syntheticOnly: boolean
    realValueHomologation: 'not-possible-with-current-evidence' | 'requires-external-evidence'
    productionRlsValidation: false
    productionPerformanceComparison: false
    requirements: string[]
  }
  workingCopy: {
    originalPreserved: true
    format: 'pbip-tmdl-plan' | 'destination-only'
    status: 'planned-not-written'
    steps: string[]
  }
  warnings: string[]
}

export const POWERBI_ACCESS_LABELS: Record<PowerBIAccessMode, { name: string; description: string }> = {
  metadata_only: { name: 'Somente arquivos e metadados', description: 'Engenharia reversa do relatório e do modelo; dados reais indisponíveis.' },
  embedded_data: { name: 'Tentar dados Import embutidos', description: 'O pacote pode conter dados, mas a extração precisa ser detectada e autorizada.' },
  live_readonly: { name: 'Origem online somente leitura', description: 'Reconciliação com evidências reais após autenticação; não configurada neste laboratório.' },
  live_full: { name: 'Origem online com escrita controlada', description: 'Plano para leitura e publicação após autorização explícita; nenhuma ação é executada agora.' },
}

export const POWERBI_STRATEGY_LABELS: Record<PowerBIMigrationStrategy, { name: string; description: string }> = {
  as_is: { name: 'Migrar como está', description: 'Todo o escopo legível, preservando páginas, visuais e semântica como baseline.' },
  selective: { name: 'Migração seletiva', description: 'Escolha páginas, visuais e medidas; dependências necessárias entram automaticamente.' },
  enhancement: { name: 'Migrar e aprimorar', description: 'Mantém o original e acrescenta campos ou medidas em uma cópia de trabalho planejada.' },
  redesign: { name: 'Redesenhar com modelos', description: 'Seleciona o conteúdo útil e aplica um dos seis layouts da biblioteca.' },
}

export const POWERBI_DELIVERY_LABELS: Record<PowerBIMigrationDelivery, { name: string; state: string }> = {
  'react-app': { name: 'React no Databricks Apps', state: 'Prévia React sintética; deploy separado' },
  'react-bff': { name: 'React + BFF local/externo', state: 'Prévia React sintética; publicação separada' },
  html: { name: 'HTML interativo offline', state: 'Download sintético disponível após gerar' },
  aibi: { name: 'Databricks AI/BI', state: 'Plano declarativo; publicação não implementada' },
  'powerbi-pbip': { name: 'Cópia Power BI em PBIP/TMDL', state: 'Plano de alterações; PBIX binário não é editado' },
}

const normalize = (value: string) => value.trim().toLocaleLowerCase('pt-BR')
const unique = (values: string[]) => [...new Set(values)]
const sorted = (values: string[]) => unique(values).sort((left, right) => left.localeCompare(right, 'pt-BR'))

function cleanFieldName(value: string) {
  const trimmed = value.trim()
  const nested = trimmed.match(/(?:\(|^)(?:'[^']+'|[\w ]+)\.([\w ]+)\)?$/)
  return (nested?.[1] || trimmed).trim()
}

export function powerBIVisualId(pageId: string, visualId: string) {
  return `${pageId}/${visualId}`
}

export function powerBIMeasureId(table: string, measure: string) {
  return `${table}[${measure}]`
}

export function powerBIColumnId(table: string, column: string) {
  return `${table}[${column}]`
}

export function allPowerBISelection(spec: PowerBIReportSpec): PowerBISelectionInput {
  return {
    pages: spec.report.pages.map((page) => page.id),
    visuals: spec.report.pages.flatMap((page) => page.visuals.map((visual) => powerBIVisualId(page.id, visual.id))),
    measures: spec.model.tables.flatMap((table) => table.measures.map((measure) => powerBIMeasureId(table.name, measure.name))),
  }
}

export function defaultPowerBISyntheticContract(spec: PowerBIReportSpec): PowerBISyntheticContract {
  return {
    enabled: true,
    seed: `baseline-${spec.assessment.baselineId}`,
    profile: 'functional',
    rowsPerTable: 40,
    localSampleRowsPerTable: 40,
    dateStart: '2024-01-01',
    dateEnd: '2026-12-31',
    locale: 'pt-BR',
    timezone: 'UTC',
    nullRate: 0.02,
    includeEdgeCases: true,
    personas: spec.model.roles.map((role, index) => ({ id: `persona-${index + 1}`, role: role.name, purpose: 'Teste sintético de filtro RLS; não representa usuário ou membro real.' })),
    destination: {
      catalog: 'main',
      schema: `synthetic_${spec.assessment.baselineId.slice(0, 10)}`,
      writeToUnityCatalog: false,
    },
  }
}

function validateSyntheticContract(contract: PowerBISyntheticContract): PowerBISyntheticContract {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(contract.dateStart) || !/^\d{4}-\d{2}-\d{2}$/.test(contract.dateEnd) || contract.dateStart > contract.dateEnd) {
    throw new Error('Informe um período sintético válido, com data inicial anterior ou igual à final.')
  }
  if (!contract.seed.trim()) throw new Error('Informe uma seed para tornar a geração reproduzível.')
  const rowsPerTable = Math.round(contract.rowsPerTable)
  if (rowsPerTable < 1 || rowsPerTable > 1_000_000_000) throw new Error('A quantidade por tabela deve estar entre 1 e 1 bilhão no plano.')
  const nullRate = Number(contract.nullRate)
  if (!Number.isFinite(nullRate) || nullRate < 0 || nullRate > 0.95) throw new Error('A taxa de nulos deve estar entre 0 e 0,95.')
  const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/
  if (!identifier.test(contract.destination.catalog) || !identifier.test(contract.destination.schema)) {
    throw new Error('Catálogo e schema sintéticos devem usar somente letras, números e sublinhado, sem começar por número.')
  }
  return {
    ...contract,
    seed: contract.seed.trim().slice(0, 120),
    rowsPerTable,
    localSampleRowsPerTable: Math.max(1, Math.min(200, Math.round(contract.localSampleRowsPerTable))),
    nullRate,
    destination: { ...contract.destination, writeToUnityCatalog: false },
  }
}

interface MeasureDefinition {
  id: string
  table: string
  name: string
  expression: string
  original: boolean
}

export function resolvePowerBISelection(
  spec: PowerBIReportSpec,
  selection: PowerBISelectionInput,
  strategy: PowerBIMigrationStrategy,
  enhancements: PowerBIEnhancement[] = [],
): PowerBISelectionClosure {
  const selected = strategy === 'as_is' || strategy === 'enhancement' ? allPowerBISelection(spec) : selection
  const pageMap = new Map(spec.report.pages.map((page) => [page.id, page]))
  const visualMap = new Map(spec.report.pages.flatMap((page) => page.visuals.map((visual) => [powerBIVisualId(page.id, visual.id), { page, visual }])))
  const measures: MeasureDefinition[] = spec.model.tables.flatMap((table) => table.measures.map((measure) => ({
    id: powerBIMeasureId(table.name, measure.name), table: table.name, name: measure.name, expression: measure.expression, original: true,
  })))
  for (const enhancement of enhancements.filter((item) => item.kind === 'measure')) {
    measures.push({ id: enhancement.id, table: enhancement.table, name: enhancement.name, expression: enhancement.expression, original: false })
  }
  const measureMap = new Map(measures.map((measure) => [normalize(measure.id), measure]))
  const tableMap = new Map(spec.model.tables.map((table) => [normalize(table.name), table]))
  const pages = new Set<string>()
  const visuals = new Set<string>()
  const selectedMeasures = new Set<string>()
  const tables = new Set<string>()
  const columns = new Set<string>()
  const relationships = new Set<string>()
  const roles = new Set<string>()
  const filters = new Set<string>()
  const unresolved = new Set<string>()
  const warnings = new Set<string>()
  const automatic = { visuals: new Set<string>(), measures: new Set<string>(), tables: new Set<string>(), columns: new Set<string>(), relationships: new Set<string>(), roles: new Set<string>() }

  const addTable = (name: string, isAutomatic = true) => {
    const table = tableMap.get(normalize(name))
    if (!table) {
      unresolved.add(`Tabela não resolvida: ${name}`)
      return
    }
    if (!tables.has(table.name) && isAutomatic) automatic.tables.add(table.name)
    tables.add(table.name)
  }
  const addColumn = (tableName: string, columnName: string, isAutomatic = true) => {
    const table = tableMap.get(normalize(tableName))
    const column = table?.columns.find((item) => normalize(item.name) === normalize(columnName))
    if (!table || !column) return false
    addTable(table.name, isAutomatic)
    const id = powerBIColumnId(table.name, column.name)
    if (!columns.has(id) && isAutomatic) automatic.columns.add(id)
    columns.add(id)
    return true
  }
  const measureQueue: MeasureDefinition[] = []
  const addMeasure = (measure: MeasureDefinition, isAutomatic = true) => {
    if (selectedMeasures.has(measure.id)) return
    if (isAutomatic) automatic.measures.add(measure.id)
    selectedMeasures.add(measure.id)
    addTable(measure.table, isAutomatic)
    measureQueue.push(measure)
  }
  const resolveReference = (tableName: string | undefined, reference: string) => {
    const cleanReference = reference.trim()
    if (tableName) {
      const measure = measures.find((item) => normalize(item.table) === normalize(tableName) && normalize(item.name) === normalize(cleanReference))
      if (measure) return addMeasure(measure)
      if (!addColumn(tableName, cleanReference)) unresolved.add(`Referência não resolvida: ${tableName}[${cleanReference}]`)
      return
    }
    const matchingMeasures = measures.filter((item) => normalize(item.name) === normalize(cleanReference))
    if (matchingMeasures.length === 1) return addMeasure(matchingMeasures[0]!)
    if (matchingMeasures.length > 1) {
      unresolved.add(`Medida ambígua sem tabela: [${cleanReference}]`)
      return
    }
    const matchingColumns = spec.model.tables.flatMap((table) => table.columns.filter((column) => normalize(column.name) === normalize(cleanReference)).map((column) => ({ table, column })))
    if (matchingColumns.length === 1) addColumn(matchingColumns[0]!.table.name, matchingColumns[0]!.column.name)
    else if (matchingColumns.length > 1) unresolved.add(`Coluna ambígua sem tabela: [${cleanReference}]`)
    else unresolved.add(`Referência não resolvida: [${cleanReference}]`)
  }
  const parseReferences = (expression: string) => {
    for (const match of expression.matchAll(/(?:'([^']+)'|([A-Za-z_][\w]*))?\s*\[([^\]]+)\]/g)) {
      resolveReference(match[1] || match[2], match[3] || '')
    }
  }
  const resolveVisualField = (field: { name: string; table?: string }) => {
    const name = cleanFieldName(field.name)
    if (field.table) {
      const measure = measures.find((item) => normalize(item.table) === normalize(field.table!) && normalize(item.name) === normalize(name))
      if (measure) return addMeasure(measure)
      if (addColumn(field.table, name)) return
    }
    const matchingMeasures = measures.filter((item) => normalize(item.name) === normalize(name))
    if (matchingMeasures.length === 1) return addMeasure(matchingMeasures[0]!)
    const matchingColumns = spec.model.tables.flatMap((table) => table.columns.filter((column) => normalize(column.name) === normalize(name)).map((column) => ({ table, column })))
    if (matchingColumns.length === 1) addColumn(matchingColumns[0]!.table.name, matchingColumns[0]!.column.name)
    else if (!matchingMeasures.length && !matchingColumns.length) unresolved.add(`Campo visual não resolvido: ${field.name}`)
    else unresolved.add(`Campo visual ambíguo: ${field.name}`)
  }

  for (const pageId of selected.pages) {
    const page = pageMap.get(pageId)
    if (!page) {
      unresolved.add(`Página desconhecida: ${pageId}`)
      continue
    }
    pages.add(page.id)
    page.filters.forEach((filter) => filters.add(filter))
    for (const visual of page.visuals) {
      const id = powerBIVisualId(page.id, visual.id)
      if (!visuals.has(id)) automatic.visuals.add(id)
      visuals.add(id)
    }
  }
  for (const visualId of selected.visuals) {
    const item = visualMap.get(visualId)
    if (!item) {
      unresolved.add(`Visual desconhecido: ${visualId}`)
      continue
    }
    visuals.add(visualId)
    pages.add(item.page.id)
  }
  for (const measureId of selected.measures) {
    const measure = measureMap.get(normalize(measureId))
    if (measure) addMeasure(measure, false)
    else unresolved.add(`Medida desconhecida: ${measureId}`)
  }
  for (const enhancement of enhancements) {
    addTable(enhancement.table, false)
    if (enhancement.kind === 'measure') {
      const measure = measureMap.get(normalize(enhancement.id))
      if (measure) addMeasure(measure, false)
    } else {
      columns.add(enhancement.id)
    }
  }

  for (const visualId of visuals) {
    const item = visualMap.get(visualId)
    if (!item) continue
    item.visual.fields.forEach(resolveVisualField)
    item.visual.filters.forEach((filter) => filters.add(filter))
    item.page.filters.forEach((filter) => filters.add(filter))
    for (const indicator of spec.assessment.indicators) {
      if (indicator.kind === 'measure' && indicator.visuals.includes(visualId)) {
        const measure = measureMap.get(normalize(indicator.id))
        if (measure) addMeasure(measure)
      }
    }
  }
  if (pages.size) spec.report.filters.forEach((filter) => filters.add(filter))

  let cursor = 0
  filters.forEach(parseReferences)
  while (cursor < measureQueue.length) {
    const measure = measureQueue[cursor]!
    cursor += 1
    parseReferences(measure.expression)
  }

  // Novas colunas calculadas e RLS também podem revelar tabelas necessárias aos joins.
  for (const enhancement of enhancements.filter((item) => item.kind === 'calculated-column')) parseReferences(enhancement.expression)
  for (const role of spec.model.roles) {
    const applicable = role.permissions.filter((permission) => tables.has(permission.table))
    if (!applicable.length) continue
    roles.add(role.name)
    automatic.roles.add(role.name)
    applicable.forEach((permission) => parseReferences(permission.filterExpression))
  }
  for (const relationship of spec.model.relationships) {
    if (!tables.has(relationship.fromTable) || !tables.has(relationship.toTable)) continue
    relationships.add(relationship.name)
    automatic.relationships.add(relationship.name)
    addColumn(relationship.fromTable, relationship.fromColumn)
    addColumn(relationship.toTable, relationship.toColumn)
  }

  if (!pages.size && !selectedMeasures.size) warnings.add('Nenhuma página, visual ou medida válida foi selecionada.')
  if (unresolved.size) warnings.add('Há referências não resolvidas; o plano preserva o aviso e exige revisão antes da execução.')
  if (spec.model.relationships.some((relationship) => tables.has(relationship.fromTable) !== tables.has(relationship.toTable))) {
    warnings.add('Relacionamentos para tabelas fora do escopo não foram incluídos automaticamente; revise filtros e medidas que dependam deles.')
  }

  return {
    pages: spec.report.pages.map((page) => page.id).filter((id) => pages.has(id)),
    visuals: spec.report.pages.flatMap((page) => page.visuals.map((visual) => powerBIVisualId(page.id, visual.id))).filter((id) => visuals.has(id)),
    measures: measures.map((measure) => measure.id).filter((id) => selectedMeasures.has(id)),
    tables: spec.model.tables.map((table) => table.name).filter((name) => tables.has(name)),
    columns: sorted([...columns]),
    relationships: spec.model.relationships.map((relationship) => relationship.name).filter((name) => relationships.has(name)),
    roles: spec.model.roles.map((role) => role.name).filter((name) => roles.has(name)),
    filters: sorted([...filters]),
    automatic: {
      visuals: sorted([...automatic.visuals].filter((id) => !selected.visuals.includes(id))),
      measures: sorted([...automatic.measures].filter((id) => !selected.measures.some((selectedId) => normalize(selectedId) === normalize(id)))),
      tables: sorted([...automatic.tables]),
      columns: sorted([...automatic.columns]),
      relationships: sorted([...automatic.relationships]),
      roles: sorted([...automatic.roles]),
    },
    unresolved: sorted([...unresolved]),
    warnings: sorted([...warnings]),
  }
}

export function validatePowerBIEnhancements(spec: PowerBIReportSpec, enhancements: PowerBIEnhancement[]) {
  const occupied = new Set(spec.model.tables.flatMap((table) => [
    ...table.measures.map((measure) => normalize(powerBIMeasureId(table.name, measure.name))),
    ...table.columns.map((column) => normalize(powerBIColumnId(table.name, column.name))),
  ]))
  const tableNames = new Set(spec.model.tables.map((table) => normalize(table.name)))
  for (const enhancement of enhancements) {
    if (!tableNames.has(normalize(enhancement.table))) throw new Error(`A tabela ${enhancement.table} não existe no modelo legível.`)
    if (!enhancement.name.trim() || enhancement.name.length > 120 || enhancement.name.includes('[') || enhancement.name.includes(']')) throw new Error('Informe um nome de campo válido, sem colchetes e com até 120 caracteres.')
    if (!enhancement.expression.trim() || enhancement.expression.length > 4_000) throw new Error('A expressão deve ter entre 1 e 4.000 caracteres.')
    if (occupied.has(normalize(enhancement.id))) throw new Error(`Já existe um campo com o identificador ${enhancement.id}.`)
    occupied.add(normalize(enhancement.id))
  }
}

function accessFor(spec: PowerBIReportSpec, mode: PowerBIAccessMode): PowerBIMigrationPlan['access'] {
  if (mode === 'metadata_only') return { mode, availability: 'structural-only', detail: 'Somente definições recuperadas do arquivo foram usadas. Nenhuma origem foi consultada.' }
  if (mode === 'embedded_data') return {
    mode,
    availability: 'embedded-candidate',
    detail: spec.source.hasBinaryDataModel
      ? 'Há DataModel binário, o que não comprova dados Import utilizáveis. A extração VertiPaq ainda não está implementada; a prévia continua sintética.'
      : 'Nenhum DataModel binário foi detectado. Não há dados embutidos confirmados; a prévia continua sintética.',
  }
  return { mode, availability: 'connection-required', detail: 'Este modo exige OAuth, consentimento, permissões e conector online ainda não configurado. Nenhuma conexão foi aberta.' }
}

export function buildPowerBIMigrationPlan(
  spec: PowerBIReportSpec,
  input: {
    accessMode: PowerBIAccessMode
    strategy: PowerBIMigrationStrategy
    delivery: PowerBIMigrationDelivery
    layoutModelId: ModelId
    selection: PowerBISelectionInput
    enhancements?: PowerBIEnhancement[]
    synthetic?: PowerBISyntheticContract
    createdAt?: string
  },
): PowerBIMigrationPlan {
  if (!POWERBI_ACCESS_MODES.includes(input.accessMode) || !POWERBI_MIGRATION_STRATEGIES.includes(input.strategy) || !POWERBI_MIGRATION_DELIVERIES.includes(input.delivery)) {
    throw new Error('Modo, estratégia ou entrega de migração inválido.')
  }
  const enhancements = input.strategy === 'enhancement' ? (input.enhancements || []) : []
  validatePowerBIEnhancements(spec, enhancements)
  const selection = resolvePowerBISelection(spec, input.selection, input.strategy, enhancements)
  if (!selection.pages.length && !selection.measures.length) throw new Error('Selecione ao menos uma página, visual ou medida para montar a migração.')
  const synthetic = validateSyntheticContract(input.synthetic || defaultPowerBISyntheticContract(spec))
  const access = accessFor(spec, input.accessMode)
  const warnings = [...selection.warnings, access.detail]
  if (spec.source.hasBinaryDataModel && !spec.source.hasReadableModel) warnings.push('O modelo binário não está legível; a seleção e a geração sintética ficam limitadas aos artefatos recuperados.')
  if (input.delivery === 'powerbi-pbip' && spec.source.inputKind !== 'pbip') warnings.push('Para obter uma cópia Power BI editável, exporte o original como PBIP. Este plano não regrava PBIX/PBIT binário.')
  if (input.delivery === 'aibi') warnings.push('AI/BI requer publicação e revisão no Databricks; este incremento gera somente o plano, não o dashboard nativo.')
  if (synthetic.profile === 'performance') warnings.push('O perfil de performance mede somente uma massa sintética controlada; não comprova ganho sobre a produção sem baseline real equivalente.')

  return {
    kind: 'PowerBIMigrationPlan', version: 1,
    baselineId: spec.assessment.baselineId,
    sourceFingerprint: spec.assessment.sourceFingerprint,
    createdAt: input.createdAt || new Date().toISOString(),
    access,
    strategy: input.strategy,
    delivery: input.delivery,
    layoutModelId: input.layoutModelId,
    selection,
    enhancements,
    synthetic,
    evidence: {
      kind: synthetic.enabled ? 'synthetic' : 'unavailable',
      syntheticOnly: true,
      realValueHomologation: input.accessMode === 'metadata_only' || input.accessMode === 'embedded_data' ? 'not-possible-with-current-evidence' : 'requires-external-evidence',
      productionRlsValidation: false,
      productionPerformanceComparison: false,
      requirements: [
        'Para reconciliar números, capture o original e o destino no mesmo filtro, período, moeda e identidade; nunca use a massa sintética como valor de origem.',
        'Para homologar RLS/OLS, teste papéis e identidades reais autorizadas no serviço e no destino.',
        'Para comparar performance de produção, meça original e destino com dados, consultas, cache e contexto equivalentes.',
      ],
    },
    workingCopy: {
      originalPreserved: true,
      format: input.delivery === 'powerbi-pbip' ? 'pbip-tmdl-plan' : 'destination-only',
      status: 'planned-not-written',
      steps: input.delivery === 'powerbi-pbip'
        ? ['Exportar/abrir uma cópia PBIP versionada.', 'Aplicar as alterações declaradas em TMDL/PBIR com ferramenta validada.', 'Abrir no Power BI Desktop e revisar medidas, visuais e RLS.', 'Executar homologação antes de publicar; o arquivo original permanece intacto.']
        : ['Gerar o artefato de destino a partir da seleção.', 'Conectar dados reais somente por adaptador governado ou manter a etiqueta sintética.', 'Reconciliar estrutura, números, segurança e performance antes da publicação.'],
    },
    warnings: sorted(warnings),
  }
}
