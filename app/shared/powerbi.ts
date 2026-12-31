export const POWERBI_MAX_FILE_BYTES = 100 * 1024 * 1024

export type PowerBIInputKind = 'pbix' | 'pbit' | 'pbip'
export type PowerBICoverageStatus = 'extracted' | 'partial' | 'unavailable' | 'requires-api'
export type PowerBITarget = 'powerbi' | 'aibi' | 'aibi-embedded' | 'react' | 'html' | 'genie' | 'hybrid'

export interface PowerBIField {
  name: string
  table?: string
  role?: string
}

export interface PowerBIVisual {
  id: string
  type: string
  title?: string
  position: { x: number; y: number; z: number; width: number; height: number }
  fields: PowerBIField[]
  filters: string[]
  mappedKind?: string
}

export type PowerBIFilterScope = 'report' | 'page' | 'visual' | 'slicer'

/** Filtro ativo no relatório original. `dax` só existe quando a condição foi traduzida sem perda. */
export interface PowerBIFilter {
  scope: PowerBIFilterScope
  page?: string
  visual?: string
  field: string
  description: string
  dax: string[]
  translated: boolean
  /** Filtro que depende de um resultado já agregado: a consulta de cada visual calcula o resultado antes e só então escolhe os itens. */
  after?: PowerBIAggregateFilter
}

export type PowerBIAggregateFilter =
  | { kind: 'top'; count: number; direction: 'ASC' | 'DESC'; column: string; by: string }
  /** `values` são as medidas, que a condição cita como [f1], [f2]… */
  | { kind: 'measure'; values: string[]; condition: string; /** A condição aceita um resultado vazio. */ blank?: true }

export interface PowerBIPage {
  id: string
  name: string
  ordinal: number
  width: number
  height: number
  filters: string[]
  visuals: PowerBIVisual[]
}

export interface PowerBIColumn {
  name: string
  dataType: string
  sourceColumn?: string
  /** Coluna que define a ordem de exibição desta. */
  sortByColumn?: string
  expression?: string
  formatString?: string
  isHidden: boolean
}

export interface PowerBIMeasure {
  name: string
  expression: string
  formatString?: string
  displayFolder?: string
}

export interface PowerBIPartition {
  name: string
  mode: string
  sourceType: string
  expression?: string
}

export interface PowerBISourceTable {
  connector: string
  catalog?: string
  schema?: string
  table?: string
}

export interface PowerBITable {
  name: string
  isHidden: boolean
  columns: PowerBIColumn[]
  measures: PowerBIMeasure[]
  partitions: PowerBIPartition[]
  /** Consulta da atualização incremental; nesse caso as partições não trazem a origem. */
  refreshExpression?: string
  sources: PowerBISourceTable[]
}

export interface PowerBIRelationship {
  name: string
  fromTable: string
  fromColumn: string
  toTable: string
  toColumn: string
  fromCardinality?: string
  toCardinality?: string
  crossFilteringBehavior: string
  /** Só aparece quando não é o padrão (oneDirection). */
  securityFilteringBehavior?: string
  isActive: boolean
}

export interface PowerBIRole {
  name: string
  /** `blocked`: a tabela inteira ('*') ou as colunas que o papel não pode ver (segurança por objeto). */
  permissions: { table: string; filterExpression: string; blocked?: string[] }[]
  /** Só aparece quando o papel não pode ler o modelo. */
  noRead?: true
  memberCount?: number
}

export interface PowerBICoverage {
  component: 'report' | 'visuals' | 'formatting' | 'filters' | 'model' | 'dax' | 'relationships' | 'rls' | 'lineage' | 'data'
  status: PowerBICoverageStatus
  detail: string
}

export interface PowerBITargetPlan {
  target: PowerBITarget
  name: string
  fit: 'recommended' | 'conditional' | 'limited'
  readiness: 'source-optimization' | 'native-path' | 'integration-plan' | 'structural-preview' | 'structural-download' | 'semantic-plan' | 'transition-plan'
  visualCoveragePct: number
  supportedVisuals: number
  reviewVisuals: number
  pros: string[]
  cons: string[]
  requirements: string[]
  steps: string[]
}

export interface PowerBIIndicatorBaseline {
  id: string
  name: string
  table?: string
  kind: 'measure' | 'big-number'
  expression?: string
  formatString?: string
  visuals: string[]
}

export type PowerBIRecommendationCategory = 'performance' | 'governance' | 'ontology' | 'security'

export interface PowerBIRecommendation {
  id: string
  category: PowerBIRecommendationCategory
  priority: 'high' | 'medium' | 'low'
  title: string
  rationale: string
  action: string
  evidence: string[]
  reference?: { label: string; url: string }
}

export interface PowerBIDatabricksLineage {
  id: string
  powerBITable: string
  connector: 'Databricks'
  catalog?: string
  schema?: string
  table?: string
  fullyQualifiedName: string | null
  mappingStatus: 'complete' | 'incomplete'
  unityCatalogStatus: 'not-verified'
  verificationDetail: string
}

export interface PowerBIAssessment {
  kind: 'PowerBIMigrationAssessment'
  version: 2
  baselineId: string
  sourceFingerprint: string
  createdAt: string
  analysisDurationMs: number
  metrics: {
    pages: number
    visuals: number
    mappedVisuals: number
    unmappedVisuals: number
    tables: number
    columns: number
    calculatedColumns: number
    indicators: number
    bigNumbers: number
    joins: number
    activeJoins: number
    inactiveJoins: number
    filters: number
    rules: number
    roles: number
    rlsRules: number
    partitions: number
    sources: number
    databricksSources: number
    databricksTables: number
  }
  indicators: PowerBIIndicatorBaseline[]
  visualDescriptions: { id: string; page: string; title: string; visualType: string }[]
  databricksLineage: PowerBIDatabricksLineage[]
  recommendations: PowerBIRecommendation[]
  limitations: string[]
}

/** Modelo publicado no serviço ao qual o relatório está ligado; tabelas e medidas não vêm no arquivo. */
export interface PowerBIPublishedModel { id?: string; name?: string; workspace?: string }

export interface PowerBIReportSpec {
  kind: 'PowerBIReportSpec'
  version: 1
  title: string
  source: {
    fileName: string
    inputKind: PowerBIInputKind
    fileSize: number
    reportFormat: 'pbir' | 'legacy' | 'mixed' | 'not-found'
    hasBinaryDataModel: boolean
    hasReadableModel: boolean
    publishedModel?: PowerBIPublishedModel
    sensitivityLabel?: string
  }
  generatedAt: string
  analysisMode: 'structural'
  containsData: false
  report: {
    pages: PowerBIPage[]
    filters: string[]
    theme: { name?: string; colors: string[] }
  }
  model: {
    name?: string
    culture?: string
    tables: PowerBITable[]
    relationships: PowerBIRelationship[]
    roles: PowerBIRole[]
    /** Parâmetros e consultas do Power Query que não viram tabela, mas podem dizer de onde uma tabela vem. */
    expressions?: { name: string; expression: string }[]
    /** Partes que podem conter regra de acesso e não foram lidas por inteiro. Com alguma aqui, nenhuma visão pode ser gerada. */
    unreadSecurity?: string[]
  }
  filterContext?: PowerBIFilter[]
  coverage: PowerBICoverage[]
  targets: PowerBITargetPlan[]
  warnings: string[]
  assessment: PowerBIAssessment
  summary: {
    pages: number
    visuals: number
    tables: number
    columns: number
    measures: number
    relationships: number
    roles: number
    filters: number
  }
}

export const POWERBI_STATUS_LABELS: Record<PowerBICoverageStatus, string> = {
  extracted: 'Extraído',
  partial: 'Parcial',
  unavailable: 'Indisponível',
  'requires-api': 'Exige API/conector',
}

export const POWERBI_COMPONENT_LABELS: Record<PowerBICoverage['component'], string> = {
  report: 'Relatório e páginas',
  visuals: 'Visuais e posições',
  formatting: 'Formatação',
  filters: 'Filtros',
  model: 'Modelo semântico',
  dax: 'Medidas e DAX',
  relationships: 'Relacionamentos',
  rls: 'RLS e permissões',
  lineage: 'Linhagem',
  data: 'Dados e valores',
}
