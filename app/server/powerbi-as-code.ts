import { createHash } from 'node:crypto'
import { existsSync, type Dirent } from 'node:fs'
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import {
  parsePowerBIChangeSet, parsePowerBIFieldReference, powerBIChangeMeasureId, powerBIChangeOperationId,
  type PowerBIAddCard, type PowerBIAddRelationship, type PowerBIAddTable, type PowerBIAddVisual, type PowerBIChangeSet, type PowerBIChangeSetOperation,
} from '../shared/powerbi-changeset'
import type { PowerBIMeasure, PowerBIReportSpec, PowerBITable } from '../shared/powerbi'
import { appendRelationship, cardText, pbirVisualType, tableText, tmdlDataType, updateTableText, visualRoles, visualText, type ResolvedField } from './powerbi-as-code-render'
import { parseTmdlFiles } from './powerbi-model'
import { parsePowerBIReport } from './powerbi-report'

const MAX_PROJECT_FILES = 6_000
const MAX_PROJECT_BYTES = 512 * 1024 * 1024
const normalize = (value: string) => value.trim().toLocaleLowerCase('pt-BR')
const portablePath = (value: string) => value.split(sep).join('/')
const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')

export interface PowerBIProjectSnapshot {
  report: PowerBIReportSpec['report']
  model: PowerBIReportSpec['model']
  baselineId: string
  sourceFingerprint: string
  warnings: string[]
}

interface ManifestEntry {
  path: string
  size: number
  sha256: string
}

interface ProjectManifest {
  entries: ManifestEntry[]
  hash: string
}

interface ProjectLayout {
  reportRoot: string
  semanticRoot: string
}

export interface PowerBIAsCodeEvidence {
  kind: 'PowerBIAsCodeEvidence'
  version: 1
  scenarioId: 'P0' | 'P2'
  status: 'passed'
  changesetId: string
  baselineId: string
  sourceFingerprint: string
  sourceRoot: string
  destinationRoot: string
  alreadyApplied: boolean
  sourceHashBefore: string
  sourceHashAfter: string
  targetHashBefore: string
  targetHashAfter: string
  changedFiles: string[]
  operations: string[]
  validation: {
    projectStructure: 'passed'
    sourceFingerprint: 'passed'
    tmdlReadback: 'passed'
    pbirReadback: 'passed'
    surgicalDiff: 'passed'
    sourcePreserved: 'passed'
    desktop: 'not-run'
    daxExecution: 'not-run'
    numericCheck: 'not-run'
    visualCheck: 'not-run'
    rlsCheck: 'not-run'
  }
  warnings: string[]
  limitations: string[]
}

async function buildManifest(root: string): Promise<ProjectManifest> {
  const rootStats = await lstat(root)
  if (rootStats.isSymbolicLink() || !rootStats.isDirectory()) throw new Error('A raiz do projeto precisa ser um diretório real, sem link simbólico.')
  const entries: ManifestEntry[] = []
  let totalBytes = 0
  async function visit(directory: string, prefix = '') {
    const children = await readdir(directory, { withFileTypes: true })
    children.sort((left, right) => left.name.localeCompare(right.name, 'en'))
    for (const child of children) {
      if (child.isSymbolicLink()) throw new Error('Projetos com links simbólicos não são aceitos nesta escrita local.')
      const path = join(directory, child.name)
      const relativePath = prefix ? `${prefix}/${child.name}` : child.name
      if (child.isDirectory()) {
        await visit(path, relativePath)
        continue
      }
      if (!child.isFile()) throw new Error(`Tipo de arquivo não suportado no projeto: ${relativePath}`)
      const bytes = await readFile(path)
      totalBytes += bytes.byteLength
      if (totalBytes > MAX_PROJECT_BYTES) throw new Error('O projeto excede o limite local de 512 MB para esta fatia controlada.')
      entries.push({ path: relativePath, size: bytes.byteLength, sha256: sha256(bytes) })
      if (entries.length > MAX_PROJECT_FILES) throw new Error('O projeto contém arquivos demais para esta fatia controlada.')
    }
  }
  await visit(root)
  return { entries, hash: sha256(JSON.stringify(entries)) }
}

async function resolveProjectLayout(root: string): Promise<ProjectLayout> {
  const entries = await readdir(root, { withFileTypes: true })
  const reports = entries.filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && entry.name.endsWith('.Report'))
  const models = entries.filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && entry.name.endsWith('.SemanticModel'))
  if (reports.length !== 1 || models.length !== 1) {
    throw new Error('A raiz deve conter exatamente um projeto .Report e um projeto .SemanticModel.')
  }
  return { reportRoot: join(root, reports[0]!.name), semanticRoot: join(root, models[0]!.name) }
}

type JsonObject = Record<string, unknown>

async function readJsonObject(file: string, label: string): Promise<JsonObject> {
  try {
    const value: unknown = JSON.parse(await readFile(file, 'utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('objeto JSON esperado')
    return value as JsonObject
  } catch {
    throw new Error(`Estrutura PBIP inválida: ${label} deve existir e conter um objeto JSON.`)
  }
}

function requiredString(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Estrutura PBIP inválida: ${label} é obrigatório.`)
  return value
}

async function validateProjectStructure(root: string, layout: ProjectLayout, entries: Dirent[]) {
  const reportDefinition = await readJsonObject(join(layout.reportRoot, 'definition.pbir'), 'definition.pbir')
  requiredString(reportDefinition.$schema, 'definition.pbir/$schema')
  requiredString(reportDefinition.version, 'definition.pbir/version')
  const datasetReference = reportDefinition.datasetReference
  const byPath = datasetReference && typeof datasetReference === 'object' && !Array.isArray(datasetReference)
    ? (datasetReference as JsonObject).byPath
    : undefined
  const datasetPath = byPath && typeof byPath === 'object' && !Array.isArray(byPath)
    ? requiredString((byPath as JsonObject).path, 'definition.pbir/datasetReference/byPath/path')
    : ''
  if (!datasetPath || resolve(layout.reportRoot, datasetPath) !== layout.semanticRoot) {
    throw new Error('Estrutura PBIP inválida: definition.pbir deve referenciar porPath o SemanticModel local.')
  }

  const semanticDefinition = await readJsonObject(join(layout.semanticRoot, 'definition.pbism'), 'definition.pbism')
  requiredString(semanticDefinition.$schema, 'definition.pbism/$schema')
  requiredString(semanticDefinition.version, 'definition.pbism/version')
  const reportVersion = await readJsonObject(join(layout.reportRoot, 'definition', 'version.json'), 'definition/version.json')
  requiredString(reportVersion.$schema, 'definition/version.json/$schema')
  const version = requiredString(reportVersion.version, 'definition/version.json/version')
  if (!/^[1-9]\d*\.(0|[1-9]\d*)\.0$/.test(version)) throw new Error('Estrutura PBIP inválida: definition/version.json/version deve usar major.minor.0.')

  for (const shortcut of entries.filter((entry) => entry.isFile() && !entry.isSymbolicLink() && entry.name.endsWith('.pbip'))) {
    const definition = await readJsonObject(join(root, shortcut.name), shortcut.name)
    requiredString(definition.$schema, `${shortcut.name}/$schema`)
    requiredString(definition.version, `${shortcut.name}/version`)
    if (!Array.isArray(definition.artifacts) || !definition.artifacts.length) throw new Error(`Estrutura PBIP inválida: ${shortcut.name}/artifacts é obrigatório.`)
    for (const [index, artifact] of definition.artifacts.entries()) {
      const report = artifact && typeof artifact === 'object' && !Array.isArray(artifact) ? (artifact as JsonObject).report : undefined
      const path = report && typeof report === 'object' && !Array.isArray(report)
        ? requiredString((report as JsonObject).path, `${shortcut.name}/artifacts/${index}/report/path`)
        : ''
      if (!path || resolve(root, path) !== layout.reportRoot) throw new Error(`Estrutura PBIP inválida: ${shortcut.name} deve apontar para o Report local.`)
    }
  }
}

// Sem esta propriedade o Desktop abre o projeto, mas recusa atualizar os dados (visto em ENV-06).
function refreshWarnings(files: { path: string; content: string }[]) {
  const model = files.find((file) => file.path === 'model.tmdl')
  if (model && /^\s+defaultPowerBIDataSourceVersion:\s*powerBI_V3\s*$/m.test(model.content)) return []
  return ['model.tmdl não define defaultPowerBIDataSourceVersion: powerBI_V3; o Power BI Desktop pode abrir o projeto e recusar a atualização dos dados.']
}

export async function readPowerBIProject(rootInput: string): Promise<PowerBIProjectSnapshot> {
  const root = resolve(rootInput)
  const manifest = await buildManifest(root)
  const layout = await resolveProjectLayout(root)
  const rootEntries = await readdir(root, { withFileTypes: true })
  await validateProjectStructure(root, layout, rootEntries)
  const tmdlFiles: { path: string; content: string }[] = []
  const reportParts: { path: string; bytes: Uint8Array }[] = []
  for (const entry of manifest.entries) {
    const absolute = join(root, entry.path)
    if (entry.path.endsWith('.tmdl') && absolute.startsWith(`${layout.semanticRoot}${sep}`)) {
      tmdlFiles.push({ path: portablePath(relative(join(layout.semanticRoot, 'definition'), absolute)), content: await readFile(absolute, 'utf8') })
    }
    if (entry.path.endsWith('.json') && absolute.startsWith(`${layout.reportRoot}${sep}`)) {
      reportParts.push({ path: portablePath(relative(root, absolute)), bytes: await readFile(absolute) })
    }
  }
  const report = parsePowerBIReport(reportParts)
  const model = parseTmdlFiles(tmdlFiles)
  if (!model.readable) throw new Error('O modelo TMDL não pôde ser lido; nenhuma escrita foi realizada.')
  if (!report.report.pages.length) throw new Error('O relatório PBIR não contém páginas legíveis; nenhuma escrita foi realizada.')
  const sourceFingerprint = sha256(JSON.stringify({ report: report.report, model: model.model }))
  return {
    report: report.report,
    model: model.model,
    baselineId: sourceFingerprint.slice(0, 16),
    sourceFingerprint,
    warnings: [...report.warnings, ...model.warnings, ...refreshWarnings(tmdlFiles)],
  }
}

function findTable(snapshot: PowerBIProjectSnapshot, name: string) {
  return snapshot.model.tables.find((table) => normalize(table.name) === normalize(name))
}

function findMeasure(table: PowerBITable | undefined, name: string): PowerBIMeasure | undefined {
  return table?.measures.find((measure) => normalize(measure.name) === normalize(name))
}

type VisualOperation = PowerBIAddCard | PowerBIAddVisual
const isVisual = (operation: PowerBIChangeSetOperation): operation is VisualOperation => operation.op === 'add-card' || operation.op === 'add-visual'

interface CatalogField extends ResolvedField {
  dataType?: string
}

// Campos disponíveis depois do changeset: os da origem mais os que ele acrescenta.
function buildCatalog(snapshot: PowerBIProjectSnapshot, changeset: PowerBIChangeSet) {
  const tables = new Map(snapshot.model.tables.map((table) => [normalize(table.name), table.name]))
  const fields = new Map<string, CatalogField>()
  const measures = new Map<string, string>()
  const add = (field: CatalogField) => {
    const id = `${field.table}[${field.name}]`
    if (fields.has(normalize(id))) throw new Error(`Já existe um campo ${id}.`)
    if (field.kind === 'measure') {
      const owner = measures.get(normalize(field.name))
      if (owner) throw new Error(`Já existe um campo ${owner}[${field.name}]; nomes de medidas são únicos no modelo.`)
      measures.set(normalize(field.name), field.table)
    }
    fields.set(normalize(id), field)
  }
  for (const table of snapshot.model.tables) {
    // A origem é aceita como está; as regras de unicidade valem para o que o changeset acrescenta.
    for (const column of table.columns) fields.set(normalize(`${table.name}[${column.name}]`), { kind: 'column', table: table.name, name: column.name, dataType: column.dataType })
    for (const measure of table.measures) {
      fields.set(normalize(`${table.name}[${measure.name}]`), { kind: 'measure', table: table.name, name: measure.name })
      measures.set(normalize(measure.name), table.name)
    }
  }
  for (const operation of changeset.operations) {
    if (operation.op !== 'add-table') continue
    if (tables.has(normalize(operation.name))) throw new Error(`A tabela ${operation.name} já existe.`)
    tables.set(normalize(operation.name), operation.name)
    for (const column of operation.columns) add({ kind: 'column', table: operation.name, name: column.name, dataType: tmdlDataType(column.type) })
  }
  const tableName = (name: string) => {
    const found = tables.get(normalize(name))
    if (!found) throw new Error(`A tabela ${name} não existe no modelo.`)
    return found
  }
  for (const operation of changeset.operations) {
    if (operation.op === 'add-measure') add({ kind: 'measure', table: tableName(operation.table), name: operation.name })
    if (operation.op === 'add-column') add({ kind: 'column', table: tableName(operation.table), name: operation.name, dataType: tmdlDataType(operation.type) })
  }
  return {
    field(reference: string) {
      const field = fields.get(normalize(reference))
      if (!field) throw new Error(`O campo ${reference} não existe no modelo.`)
      return field
    },
  }
}

type Catalog = ReturnType<typeof buildCatalog>

function validateMeasureUpdates(snapshot: PowerBIProjectSnapshot, changeset: PowerBIChangeSet) {
  for (const operation of changeset.operations) {
    if (operation.op !== 'update-measure') continue
    const existing = findMeasure(findTable(snapshot, operation.table), operation.name)
    if (!existing) throw new Error(`A medida ${powerBIChangeMeasureId(operation)} não existe.`)
    if (existing.expression.trim() !== operation.expectedExpression.trim()) {
      throw new Error(`A expressão atual de ${powerBIChangeMeasureId(operation)} diverge da baseline esperada.`)
    }
  }
}

function validateVisuals(snapshot: PowerBIProjectSnapshot, changeset: PowerBIChangeSet, catalog: Catalog) {
  for (const operation of changeset.operations) {
    if (!isVisual(operation)) continue
    const page = snapshot.report.pages.find((candidate) => normalize(candidate.id) === normalize(operation.page))
    if (!page) throw new Error(`A página ${operation.page} não existe no relatório.`)
    const { x, y, width, height } = operation.position
    if (x + width > page.width || y + height > page.height) throw new Error(`O visual ${operation.name} ultrapassa os limites da página ${operation.page}.`)
    if (page.visuals.some((visual) => normalize(visual.id) === normalize(operation.name))) throw new Error(`O visual ${page.id}/${operation.name} já existe.`)
    const roles = operation.op === 'add-card' ? [{ role: 'Values', accepts: 'measure' as const, fields: [operation.measure] }] : visualRoles(operation)
    for (const { role, accepts, fields } of roles) {
      if (new Set(fields.map(normalize)).size !== fields.length) throw new Error(`O visual ${operation.name} repete um campo em ${role}.`)
      for (const reference of fields) {
        const { kind } = catalog.field(reference)
        if (accepts !== 'any' && kind !== accepts) throw new Error(`O visual ${operation.name} exige ${accepts === 'measure' ? 'uma medida' : 'uma coluna'} em ${role}; ${reference} não serve.`)
      }
    }
  }
}

// Confere a chave da tabela nova; em tabelas existentes os valores não são lidos, e isso vira aviso.
function keyWarning(operation: PowerBIAddRelationship, to: CatalogField, added: PowerBIAddTable[]) {
  const table = added.find((candidate) => normalize(candidate.name) === normalize(to.table))
  if (!table) return `Relacionamento ${operation.name}: os valores de ${operation.to} não foram lidos; confirme que não se repetem.`
  const index = table.columns.findIndex((column) => normalize(column.name) === normalize(to.name))
  const values = table.rows.map((row) => row[index])
  if (index < 0 || values.some((value) => value === null || value === '')) throw new Error(`A chave ${operation.to} do relacionamento ${operation.name} tem valor vazio.`)
  // O modelo compara texto sem diferenciar maiúsculas de minúsculas.
  if (new Set(values.map((value) => String(value).toLowerCase())).size !== values.length) throw new Error(`A chave ${operation.to} do relacionamento ${operation.name} tem valores repetidos.`)
  return undefined
}

function validateRelationships(snapshot: PowerBIProjectSnapshot, changeset: PowerBIChangeSet, catalog: Catalog) {
  const added = changeset.operations.filter((operation) => operation.op === 'add-table')
  const names = new Set(snapshot.model.relationships.map((relationship) => normalize(relationship.name)))
  const links = snapshot.model.relationships.filter((relationship) => relationship.isActive)
    .map((relationship) => [normalize(relationship.fromTable), normalize(relationship.toTable)] as const)
  const connected = (start: string, end: string) => {
    const seen = new Set([start])
    for (const current of seen) {
      for (const [left, right] of links) {
        if (left === current) seen.add(right)
        if (right === current) seen.add(left)
      }
    }
    return seen.has(end)
  }
  const warnings: string[] = []
  for (const operation of changeset.operations) {
    if (operation.op !== 'add-relationship') continue
    if (names.has(normalize(operation.name))) throw new Error(`O relacionamento ${operation.name} já existe.`)
    const from = catalog.field(operation.from)
    const to = catalog.field(operation.to)
    if (from.kind !== 'column' || to.kind !== 'column') throw new Error(`O relacionamento ${operation.name} exige colunas nos dois lados.`)
    if (from.dataType?.toLowerCase() !== to.dataType?.toLowerCase()) throw new Error(`O relacionamento ${operation.name} liga tipos diferentes: ${from.dataType} e ${to.dataType}.`)
    if (connected(normalize(from.table), normalize(to.table))) throw new Error(`O relacionamento ${operation.name} cria um caminho ambíguo entre ${from.table} e ${to.table}.`)
    links.push([normalize(from.table), normalize(to.table)])
    const warning = keyWarning(operation, to, added)
    if (warning) warnings.push(warning)
  }
  return warnings
}

// Calcula o conteúdo final de cada arquivo a partir da origem. A mesma função atende escrita e conferência da cópia.
async function planFiles(sourceRoot: string, layout: ProjectLayout, snapshot: PowerBIProjectSnapshot, changeset: PowerBIChangeSet) {
  const catalog = buildCatalog(snapshot, changeset)
  validateMeasureUpdates(snapshot, changeset)
  validateVisuals(snapshot, changeset, catalog)
  const warnings = validateRelationships(snapshot, changeset, catalog)

  const definitionRoot = join(layout.semanticRoot, 'definition')
  const tablesRoot = join(definitionRoot, 'tables')
  const files = new Map<string, string>()
  const tableFiles = new Map<string, string>()
  const occupied = new Set<string>()
  for (const entry of await readdir(tablesRoot, { withFileTypes: true })) {
    occupied.add(entry.name.toLowerCase())
    if (!entry.isFile() || entry.isSymbolicLink() || !entry.name.endsWith('.tmdl')) continue
    const file = join(tablesRoot, entry.name)
    const parsed = parseTmdlFiles([{ path: `tables/${entry.name}`, content: await readFile(file, 'utf8') }])
    for (const table of parsed.model.tables) tableFiles.set(normalize(table.name), file)
  }
  for (const operation of changeset.operations) {
    if (operation.op !== 'add-table') continue
    const fileName = `${operation.name}.tmdl`
    if (occupied.has(fileName.toLowerCase())) throw new Error(`O arquivo da tabela ${operation.name} já existe.`)
    const file = join(tablesRoot, fileName)
    files.set(file, tableText(operation))
    tableFiles.set(normalize(operation.name), file)
  }
  const pageDirectories = await readdir(join(layout.reportRoot, 'definition', 'pages'), { withFileTypes: true })
  for (const operation of changeset.operations) {
    if (operation.op === 'add-table') continue
    if (isVisual(operation)) {
      const page = pageDirectories.find((entry) => entry.isDirectory() && normalize(entry.name) === normalize(operation.page))
      if (!page) throw new Error(`A página ${operation.page} não existe no relatório.`)
      const file = join(layout.reportRoot, 'definition', 'pages', page.name, 'visuals', operation.name, 'visual.json')
      if (existsSync(file)) throw new Error(`O visual ${operation.page}/${operation.name} já existe.`)
      files.set(file, operation.op === 'add-card' ? cardText(operation) : visualText(operation, catalog.field))
      continue
    }
    if (operation.op === 'add-relationship') {
      const file = join(definitionRoot, 'relationships.tmdl')
      const current = files.get(file) ?? (existsSync(file) ? await readFile(file, 'utf8') : '')
      files.set(file, appendRelationship(current, operation, catalog.field(operation.from), catalog.field(operation.to)))
      continue
    }
    const file = tableFiles.get(normalize(operation.table))
    if (!file) throw new Error(`A tabela ${operation.table} não possui um arquivo TMDL legível.`)
    files.set(file, updateTableText(files.get(file) ?? await readFile(file, 'utf8'), operation))
  }
  return { files: new Map([...files].map(([file, content]) => [relativeFile(sourceRoot, file), content])), warnings }
}

async function writeAtomic(file: string, content: string) {
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.dtd-${process.pid}-${Date.now()}.tmp`
  try {
    await writeFile(temporary, content, 'utf8')
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
}

function changedPaths(before: ProjectManifest, after: ProjectManifest) {
  const left = new Map(before.entries.map((entry) => [entry.path, entry.sha256]))
  const right = new Map(after.entries.map((entry) => [entry.path, entry.sha256]))
  return [...new Set([...left.keys(), ...right.keys()])].filter((path) => left.get(path) !== right.get(path)).sort((a, b) => a.localeCompare(b, 'en'))
}

function relativeFile(root: string, file: string) {
  return portablePath(relative(root, file))
}

async function verifyVisual(layout: ProjectLayout, snapshot: PowerBIProjectSnapshot, operation: VisualOperation) {
  const label = `${operation.page}/${operation.name}`
  const page = snapshot.report.pages.find((candidate) => normalize(candidate.id) === normalize(operation.page))
  const matching = page?.visuals.filter((visual) => normalize(visual.id) === normalize(operation.name)) || []
  const expectedType = operation.op === 'add-card' ? 'card' : pbirVisualType(operation)
  if (!page || matching.length !== 1 || matching[0]!.type !== expectedType) throw new Error(`Leitura de retorno não confirmou o visual ${label}.`)
  const file = join(layout.reportRoot, 'definition', 'pages', page.id, 'visuals', operation.name, 'visual.json')
  const raw = JSON.parse(await readFile(file, 'utf8')) as {
    visual?: { query?: { queryState?: Record<string, { projections?: { queryRef?: string }[] }> } }
  }
  const roles = operation.op === 'add-card' ? [{ role: 'Values', fields: [operation.measure] }] : visualRoles(operation)
  for (const { role, fields } of roles) {
    const actual = (raw.visual?.query?.queryState?.[role]?.projections || []).map((projection) => normalize(projection.queryRef || ''))
    const expected = fields.map((reference) => {
      const { table, name } = parsePowerBIFieldReference(reference)
      const target = findTable(snapshot, table)
      if (!target || ![...target.columns, ...target.measures].some((item) => normalize(item.name) === normalize(name))) {
        throw new Error(`Leitura de retorno não encontrou o campo ${reference} usado por ${label}.`)
      }
      return normalize(`${table}.${name}`)
    })
    if (actual.join('\n') !== expected.join('\n')) throw new Error(`Leitura de retorno não confirmou os campos de ${role} em ${label}.`)
  }
}

function verifyModelOperation(snapshot: PowerBIProjectSnapshot, operation: Exclude<PowerBIChangeSetOperation, VisualOperation>) {
  if (operation.op === 'add-table') {
    const table = findTable(snapshot, operation.name)
    const actual = table?.columns.map((column) => `${column.name}:${column.dataType}`).join('\n')
    const expected = operation.columns.map((column) => `${column.name}:${tmdlDataType(column.type)}`).join('\n')
    if (!table || !actual?.startsWith(expected) || table.partitions.length !== 1) throw new Error(`Leitura de retorno não confirmou a tabela ${operation.name}.`)
    return
  }
  if (operation.op === 'add-relationship') {
    const matching = snapshot.model.relationships.filter((relationship) => normalize(relationship.name) === normalize(operation.name))
    const { fromTable, fromColumn, toTable, toColumn } = matching[0] || {}
    if (matching.length !== 1 || normalize(`${fromTable}[${fromColumn}]`) !== normalize(operation.from) || normalize(`${toTable}[${toColumn}]`) !== normalize(operation.to)) {
      throw new Error(`Leitura de retorno não confirmou o relacionamento ${operation.name}.`)
    }
    return
  }
  const table = findTable(snapshot, operation.table)
  if (operation.op === 'add-column') {
    const matching = table?.columns.filter((column) => normalize(column.name) === normalize(operation.name)) || []
    if (matching.length !== 1 || matching[0]!.expression !== operation.expression || matching[0]!.dataType !== tmdlDataType(operation.type)) {
      throw new Error(`Leitura de retorno não confirmou a coluna ${operation.table}[${operation.name}].`)
    }
    return
  }
  const matching = table?.measures.filter((measure) => normalize(measure.name) === normalize(operation.name)) || []
  if (matching.length !== 1 || matching[0]!.expression.trim() !== operation.expression.trim()) {
    throw new Error(`Leitura de retorno não confirmou a medida ${powerBIChangeMeasureId(operation)}.`)
  }
  if (operation.op === 'add-measure' && operation.formatString && matching[0]!.formatString !== operation.formatString) {
    throw new Error(`Leitura de retorno não confirmou o formato de ${powerBIChangeMeasureId(operation)}.`)
  }
}

async function verifyApplied(root: string, changeset: PowerBIChangeSet) {
  const snapshot = await readPowerBIProject(root)
  const layout = await resolveProjectLayout(root)
  for (const operation of changeset.operations) {
    if (isVisual(operation)) await verifyVisual(layout, snapshot, operation)
    else verifyModelOperation(snapshot, operation)
  }
  return snapshot
}

function evidenceFor(input: {
  changeset: PowerBIChangeSet
  sourceRoot: string
  destinationRoot: string
  sourceBefore: ProjectManifest
  sourceAfter: ProjectManifest
  targetBefore: ProjectManifest
  targetAfter: ProjectManifest
  changedFiles: string[]
  alreadyApplied: boolean
  warnings: string[]
}): PowerBIAsCodeEvidence {
  return {
    kind: 'PowerBIAsCodeEvidence', version: 1, scenarioId: input.changeset.operations.every((operation) => ['add-measure', 'update-measure', 'add-card'].includes(operation.op)) ? 'P0' : 'P2', status: 'passed',
    changesetId: input.changeset.changesetId, baselineId: input.changeset.baselineId, sourceFingerprint: input.changeset.sourceFingerprint,
    sourceRoot: input.sourceRoot, destinationRoot: input.destinationRoot, alreadyApplied: input.alreadyApplied,
    sourceHashBefore: input.sourceBefore.hash, sourceHashAfter: input.sourceAfter.hash,
    targetHashBefore: input.targetBefore.hash, targetHashAfter: input.targetAfter.hash,
    changedFiles: input.changedFiles,
    operations: input.changeset.operations.map(powerBIChangeOperationId),
    validation: {
      projectStructure: 'passed', sourceFingerprint: 'passed', tmdlReadback: 'passed', pbirReadback: 'passed', surgicalDiff: 'passed', sourcePreserved: 'passed',
      desktop: 'not-run', daxExecution: 'not-run', numericCheck: 'not-run', visualCheck: 'not-run', rlsCheck: 'not-run',
    },
    warnings: input.warnings,
    limitations: [
      'Validação estrutural local; o Power BI Desktop não abriu esta cópia.',
      'DAX, números, RLS, refresh, desempenho e aparência não foram executados ou homologados.',
      'A escrita é restrita a PBIP/TMDL/PBIR; PBIX e PBIT binários não são regravados.',
    ],
  }
}

export async function applyPowerBIChangeSet(input: { sourceRoot: string; destinationRoot: string; changeset: unknown }): Promise<PowerBIAsCodeEvidence> {
  const changeset = parsePowerBIChangeSet(input.changeset)
  const sourceRoot = resolve(input.sourceRoot)
  const destinationRoot = resolve(input.destinationRoot)
  if (sourceRoot === destinationRoot || destinationRoot.startsWith(`${sourceRoot}${sep}`)) {
    throw new Error('A cópia de trabalho deve ficar fora da origem; a origem nunca é escrita.')
  }
  const sourceBefore = await buildManifest(sourceRoot)
  const layout = await resolveProjectLayout(sourceRoot)
  const snapshot = await readPowerBIProject(sourceRoot)
  if (snapshot.baselineId !== changeset.baselineId || snapshot.sourceFingerprint !== changeset.sourceFingerprint) {
    throw new Error('Baseline ou fingerprint divergente; nenhuma escrita foi realizada.')
  }
  const plan = await planFiles(sourceRoot, layout, snapshot, changeset)

  if (existsSync(destinationRoot)) {
    const targetBefore = await buildManifest(destinationRoot)
    const changed = changedPaths(sourceBefore, targetBefore)
    if (changed.some((path) => !plan.files.has(path))) throw new Error('A cópia existente contém alterações fora do changeset; conflito bloqueado sem escrita.')
    for (const [path, expected] of plan.files) {
      const file = join(destinationRoot, path)
      if (!existsSync(file) || await readFile(file, 'utf8') !== expected) throw new Error(`A cópia existente diverge do conteúdo esperado em ${path}; conflito bloqueado sem escrita.`)
    }
    const targetSnapshot = await verifyApplied(destinationRoot, changeset)
    const targetAfter = await buildManifest(destinationRoot)
    const sourceAfter = await buildManifest(sourceRoot)
    if (sourceAfter.hash !== sourceBefore.hash) throw new Error('A origem mudou durante a validação; execução bloqueada.')
    return evidenceFor({ changeset, sourceRoot, destinationRoot, sourceBefore, sourceAfter, targetBefore, targetAfter, changedFiles: changed, alreadyApplied: true, warnings: [...targetSnapshot.warnings, ...plan.warnings] })
  }

  const parent = dirname(destinationRoot)
  if (!existsSync(parent)) throw new Error('O diretório pai da cópia precisa existir; nenhum caminho arbitrário foi criado.')
  const staging = await mkdtemp(join(parent, '.dtd-powerbi-'))
  const workingCopy = join(staging, 'project')
  try {
    await cp(sourceRoot, workingCopy, { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true })
    const targetBefore = await buildManifest(workingCopy)
    if (targetBefore.hash !== sourceBefore.hash) throw new Error('A cópia não reproduziu o manifesto da origem.')
    for (const [path, content] of plan.files) await writeAtomic(join(workingCopy, path), content)
    const targetSnapshot = await verifyApplied(workingCopy, changeset)
    const targetAfter = await buildManifest(workingCopy)
    const changed = changedPaths(sourceBefore, targetAfter)
    if (changed.some((path) => !plan.files.has(path))) throw new Error('O diff contém arquivos fora do escopo autorizado; a cópia não será publicada.')
    const sourceAfter = await buildManifest(sourceRoot)
    if (sourceAfter.hash !== sourceBefore.hash) throw new Error('A origem mudou durante a execução; a cópia não será publicada.')
    await rename(workingCopy, destinationRoot)
    return evidenceFor({ changeset, sourceRoot, destinationRoot, sourceBefore, sourceAfter, targetBefore, targetAfter, changedFiles: changed, alreadyApplied: false, warnings: [...targetSnapshot.warnings, ...plan.warnings] })
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

export async function rollbackPowerBIWorkingCopy(evidence: PowerBIAsCodeEvidence) {
  if (evidence.kind !== 'PowerBIAsCodeEvidence' || evidence.version !== 1 || evidence.status !== 'passed') throw new Error('Evidência de rollback inválida.')
  const source = await buildManifest(evidence.sourceRoot)
  if (source.hash !== evidence.sourceHashAfter) throw new Error('Rollback bloqueado: a origem não corresponde mais à evidência.')
  const target = await buildManifest(evidence.destinationRoot)
  if (target.hash !== evidence.targetHashAfter) throw new Error('Rollback bloqueado: a cópia foi modificada após a evidência.')
  await rm(evidence.destinationRoot, { recursive: true, force: false })
  return { status: 'passed' as const, sourcePreserved: true as const, destinationRemoved: true as const }
}
