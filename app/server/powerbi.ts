import { unzipSync } from 'fflate'
import { performance } from 'node:perf_hooks'
import { POWERBI_MAX_FILE_BYTES, type PowerBICoverage, type PowerBIInputKind, type PowerBIReportSpec } from '../shared/powerbi'
import { decodePowerBIText, parsePowerBIJson, safeFileName, uniqueStrings } from './powerbi-ast'
import { mergeModelResults, parseDataModelSchema, parseTmdlFiles, type PowerBIModelResult } from './powerbi-model'
import { filterCount, parsePowerBIReport } from './powerbi-report'
import { buildPowerBITargetPlans } from './powerbi-plans'
import { buildPowerBIAssessment } from './powerbi-assessment'

const MAX_ARCHIVE_ENTRIES = 6_000
const MAX_SELECTED_PART_BYTES = 12 * 1024 * 1024
const MAX_TOTAL_TEXT_BYTES = 48 * 1024 * 1024

export class PowerBIImportError extends Error {
  status: number
  code: string

  constructor(message: string, status = 400, code = 'POWERBI_IMPORT_INVALID') {
    super(message)
    this.name = 'PowerBIImportError'
    this.status = status
    this.code = code
  }
}

function selectedDefinitionPart(path: string): boolean {
  return /(?:^|\/)Report\/Layout$/i.test(path)
    || /(?:^|\/)DataModelSchema$/i.test(path)
    || /(?:^|\/)model\.bim$/i.test(path)
    || /\.tmdl$/i.test(path)
    || /(?:^|\/)definition\/pages\/pages\.json$/i.test(path)
    || /(?:^|\/)definition\/pages\/[^/]+\/page\.json$/i.test(path)
    || /(?:^|\/)definition\/pages\/[^/]+\/visuals\/[^/]+\/visual\.json$/i.test(path)
    || /(?:^|\/)definition\/report\.json$/i.test(path)
    || (/\.json$/i.test(path) && /(?:theme|RegisteredResources|StaticResources)/i.test(path))
}

function coverageFor(spec: Omit<PowerBIReportSpec, 'coverage' | 'targets' | 'summary' | 'assessment'>): PowerBICoverage[] {
  const pages = spec.report.pages.length
  const visuals = spec.report.pages.reduce((total, page) => total + page.visuals.length, 0)
  const measures = spec.model.tables.reduce((total, table) => total + table.measures.length, 0)
  const sources = spec.model.tables.reduce((total, table) => total + table.sources.length, 0)
  const modelUnavailable = spec.source.hasBinaryDataModel && !spec.source.hasReadableModel
  return [
    { component: 'report', status: pages ? 'extracted' : 'unavailable', detail: pages ? `${pages} página(s) recuperada(s) da definição do relatório.` : 'Nenhuma página legível foi recuperada.' },
    { component: 'visuals', status: visuals ? 'extracted' : 'unavailable', detail: visuals ? `${visuals} visual(is) com tipo e posição; equivalência de renderização ainda precisa de aceite.` : 'Nenhum visual legível foi recuperado.' },
    { component: 'formatting', status: pages ? 'partial' : 'unavailable', detail: spec.report.theme.colors.length ? `Tema com ${spec.report.theme.colors.length} cor(es); formatação condicional e objetos visuais exigem revisão.` : 'Layout básico recuperado quando disponível; formatação detalhada exige revisão.' },
    { component: 'filters', status: pages ? 'partial' : 'unavailable', detail: 'Filtros encontrados permanecem no contrato; escopo, interações e medidas de filtro ainda não são executados.' },
    { component: 'model', status: spec.source.hasReadableModel ? 'extracted' : modelUnavailable ? 'unavailable' : 'partial', detail: spec.source.hasReadableModel ? `${spec.model.tables.length} tabela(s) lida(s) de DataModelSchema, model.bim ou TMDL.` : modelUnavailable ? 'O DataModel binário do PBIX não foi decodificado. Exporte PBIT/PBIP ou use pbixray para ampliar a extração.' : 'Nenhum modelo semântico legível foi localizado no pacote.' },
    { component: 'dax', status: measures ? 'extracted' : spec.source.hasReadableModel ? 'partial' : 'unavailable', detail: measures ? `${measures} medida(s) preservada(s) como expressão; nenhuma foi convertida ou avaliada.` : 'Nenhuma medida explícita recuperada; consultas implícitas e DAX podem exigir outra fonte ou API.' },
    { component: 'relationships', status: spec.model.relationships.length ? 'extracted' : spec.source.hasReadableModel ? 'partial' : 'unavailable', detail: spec.model.relationships.length ? `${spec.model.relationships.length} relacionamento(s) recuperado(s); cardinalidade e propagação precisam de testes.` : 'Nenhum relacionamento explícito foi recuperado.' },
    { component: 'rls', status: spec.model.roles.length ? 'extracted' : spec.source.hasReadableModel ? 'partial' : 'unavailable', detail: spec.model.roles.length ? `${spec.model.roles.length} papel(is) recuperado(s); associação de identidades e equivalência no destino não foram aplicadas.` : 'Nenhum papel explícito recuperado; ausência no arquivo não comprova ausência de segurança no serviço.' },
    { component: 'lineage', status: sources ? 'extracted' : spec.source.hasReadableModel ? 'partial' : 'unavailable', detail: sources ? 'Conectores e caminhos de tabelas recuperados de partições; credenciais e endpoints não entram na prévia.' : 'A linhagem física não ficou legível neste pacote.' },
    { component: 'data', status: 'requires-api', detail: 'Nenhum dado ou valor foi carregado. A conexão e a reconciliação dependem de consultas governadas e autorização.' },
  ]
}

function detectInputKind(fileName: string, paths: string[], hasBinaryDataModel: boolean): PowerBIInputKind {
  if (paths.some((path) => /\.(?:Report|SemanticModel)\//i.test(path))) return 'pbip'
  if (paths.some((path) => /(?:^|\/)DataModelSchema$/i.test(path)) && (!hasBinaryDataModel || /\.pbit$/i.test(fileName))) return 'pbit'
  return 'pbix'
}

export function analyzePowerBIArchive(input: Uint8Array, requestedFileName: string): PowerBIReportSpec {
  const analysisStartedAt = performance.now()
  if (!input.length) throw new PowerBIImportError('O arquivo está vazio.', 400, 'POWERBI_FILE_EMPTY')
  if (input.byteLength > POWERBI_MAX_FILE_BYTES) throw new PowerBIImportError('O arquivo excede o limite de 100 MB.', 413, 'POWERBI_FILE_TOO_LARGE')
  const fileName = safeFileName(requestedFileName)
  if (!/\.(?:pbix|pbit|zip)$/i.test(fileName)) throw new PowerBIImportError('Envie um arquivo PBIX, PBIT ou um ZIP de projeto PBIP.', 415, 'POWERBI_EXTENSION_INVALID')

  let entryCount = 0
  let selectedBytes = 0
  let hasBinaryDataModel = false
  const allPaths: string[] = []
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(input, {
      filter: (entry) => {
        entryCount += 1
        if (entryCount > MAX_ARCHIVE_ENTRIES) throw new PowerBIImportError('O pacote contém entradas demais para uma análise segura.', 413, 'POWERBI_ARCHIVE_TOO_COMPLEX')
        const path = entry.name.replace(/\\/g, '/')
        allPaths.push(path)
        if (/(?:^|\/)DataModel(?:$|\/)/i.test(path)) hasBinaryDataModel = true
        if (!selectedDefinitionPart(path)) return false
        if (entry.originalSize > MAX_SELECTED_PART_BYTES) throw new PowerBIImportError(`A parte ${path} excede o limite de 12 MB para definições.`, 413, 'POWERBI_PART_TOO_LARGE')
        selectedBytes += entry.originalSize
        if (selectedBytes > MAX_TOTAL_TEXT_BYTES) throw new PowerBIImportError('As definições selecionadas excedem o limite de 48 MB.', 413, 'POWERBI_DEFINITIONS_TOO_LARGE')
        return true
      },
    })
  } catch (error) {
    if (error instanceof PowerBIImportError) throw error
    throw new PowerBIImportError('Não foi possível abrir o pacote. Confirme se é um PBIX, PBIT ou ZIP PBIP válido e não criptografado.', 400, 'POWERBI_ARCHIVE_INVALID')
  }

  const parts = Object.entries(files).map(([path, bytes]) => ({ path: path.replace(/\\/g, '/'), bytes }))
  const inputKind = detectInputKind(fileName, allPaths, hasBinaryDataModel)
  const reportResult = parsePowerBIReport(parts)
  const modelResults: PowerBIModelResult[] = []
  const modelWarnings: string[] = []

  for (const part of parts.filter((item) => /(?:^|\/)DataModelSchema$/i.test(item.path) || /(?:^|\/)model\.bim$/i.test(item.path))) {
    try { modelResults.push(parseDataModelSchema(parsePowerBIJson(part.bytes))) }
    catch { modelWarnings.push(`${part.path}: o modelo legível foi encontrado, mas seu JSON não pôde ser interpretado.`) }
  }
  const tmdlFiles = parts.filter((part) => /\.tmdl$/i.test(part.path)).map((part) => ({ path: part.path, content: decodePowerBIText(part.bytes) }))
  if (tmdlFiles.length) modelResults.push(parseTmdlFiles(tmdlFiles))
  const modelResult = mergeModelResults(modelResults)

  const warnings = uniqueStrings([
    ...reportResult.warnings,
    ...modelWarnings,
    ...modelResult.warnings,
    ...(hasBinaryDataModel && !modelResult.readable ? ['Este PBIX contém DataModel binário. Páginas podem ser analisadas, mas DAX, relacionamentos e RLS exigem PBIT/PBIP, pbixray ou APIs Microsoft.'] : []),
    'A análise é estrutural: não avalia DAX, não executa Power Query e não carrega dados do relatório.',
  ], 80)
  const title = modelResult.model.name || fileName.replace(/\.(?:pbix|pbit|zip)$/i, '').replace(/\.Report$/i, '') || 'Relatório Power BI'
  const base: Omit<PowerBIReportSpec, 'coverage' | 'targets' | 'summary' | 'assessment'> = {
    kind: 'PowerBIReportSpec', version: 1, title,
    source: { fileName, inputKind, fileSize: input.byteLength, reportFormat: reportResult.format, hasBinaryDataModel, hasReadableModel: modelResult.readable },
    generatedAt: new Date().toISOString(), analysisMode: 'structural', containsData: false,
    report: reportResult.report, model: modelResult.model, warnings,
  }
  const withCoverage = { ...base, coverage: coverageFor(base) }
  const summary = {
    pages: base.report.pages.length,
    visuals: base.report.pages.reduce((total, page) => total + page.visuals.length, 0),
    tables: base.model.tables.length,
    columns: base.model.tables.reduce((total, table) => total + table.columns.length, 0),
    measures: base.model.tables.reduce((total, table) => total + table.measures.length, 0),
    relationships: base.model.relationships.length,
    roles: base.model.roles.length,
    filters: filterCount(base),
  }
  if (!summary.pages && !summary.tables) throw new PowerBIImportError('O pacote não contém um relatório ou modelo compatível. Para PBIP, compacte a pasta que contém os projetos .Report e .SemanticModel.', 422, 'POWERBI_DEFINITION_NOT_FOUND')
  const complete = { ...withCoverage, targets: buildPowerBITargetPlans(withCoverage), summary }
  const analysisDurationMs = Math.max(0, Math.round(performance.now() - analysisStartedAt))
  return { ...complete, assessment: buildPowerBIAssessment({ ...complete, analysisDurationMs }) }
}
