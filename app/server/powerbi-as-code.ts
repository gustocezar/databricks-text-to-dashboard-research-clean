import { createHash } from 'node:crypto'
import { existsSync, type Dirent } from 'node:fs'
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { parsePowerBIChangeSet, powerBIChangeMeasureId, type PowerBIAddCard, type PowerBIAddMeasure, type PowerBIChangeSet, type PowerBIChangeSetOperation, type PowerBIUpdateMeasure } from '../shared/powerbi-changeset'
import type { PowerBIMeasure, PowerBIPage, PowerBIReportSpec, PowerBITable } from '../shared/powerbi'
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

interface MeasureTarget {
  operation: PowerBIAddMeasure | PowerBIUpdateMeasure
  file: string
  table: PowerBITable
}

interface CardTarget {
  operation: PowerBIAddCard
  file: string
  page: PowerBIPage
}

export interface PowerBIAsCodeEvidence {
  kind: 'PowerBIAsCodeEvidence'
  version: 1
  scenarioId: 'P0'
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
    warnings: [...report.warnings, ...model.warnings],
  }
}

function measureReference(reference: string) {
  const match = reference.match(/^([^[\]]+)\[([^[\]]+)\]$/)
  if (!match) throw new Error('Referência de medida inválida; use Tabela[Medida].')
  return { table: match[1]!.trim(), name: match[2]!.trim() }
}

function findTable(snapshot: PowerBIProjectSnapshot, name: string) {
  return snapshot.model.tables.find((table) => normalize(table.name) === normalize(name))
}

function findMeasure(table: PowerBITable | undefined, name: string): PowerBIMeasure | undefined {
  return table?.measures.find((measure) => normalize(measure.name) === normalize(name))
}

async function resolveMeasureTarget(layout: ProjectLayout, operation: PowerBIAddMeasure | PowerBIUpdateMeasure): Promise<MeasureTarget> {
  const tablesRoot = join(layout.semanticRoot, 'definition', 'tables')
  const entries = await readdir(tablesRoot, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink() || !entry.name.endsWith('.tmdl')) continue
    const file = join(tablesRoot, entry.name)
    const parsed = parseTmdlFiles([{ path: `tables/${entry.name}`, content: await readFile(file, 'utf8') }])
    const table = parsed.model.tables.find((candidate) => normalize(candidate.name) === normalize(operation.table))
    if (table) return { operation, file, table }
  }
  throw new Error(`A tabela ${operation.table} não possui um arquivo TMDL legível.`)
}

async function resolveCardTarget(layout: ProjectLayout, operation: PowerBIAddCard): Promise<CardTarget> {
  const pagesRoot = join(layout.reportRoot, 'definition', 'pages')
  const entries = await readdir(pagesRoot, { withFileTypes: true })
  const pageDirectory = entries.find((entry) => entry.isDirectory() && !entry.isSymbolicLink() && normalize(entry.name) === normalize(operation.page))
  if (!pageDirectory) throw new Error(`A página ${operation.page} não existe no relatório.`)
  const pageFile = join(pagesRoot, pageDirectory.name, 'page.json')
  const pageDefinition = JSON.parse(await readFile(pageFile, 'utf8')) as { width?: number; height?: number }
  const page = {
    id: pageDirectory.name,
    name: pageDirectory.name,
    ordinal: 0,
    width: pageDefinition.width || 1280,
    height: pageDefinition.height || 720,
    filters: [], visuals: [],
  }
  const { x, y, width, height } = operation.position
  if (x + width > page.width || y + height > page.height) throw new Error(`O cartão ${operation.name} ultrapassa os limites da página ${operation.page}.`)
  return { operation, file: join(pagesRoot, pageDirectory.name, 'visuals', operation.name, 'visual.json'), page }
}

async function resolveTargets(layout: ProjectLayout, changeset: PowerBIChangeSet) {
  const measures: MeasureTarget[] = []
  const cards: CardTarget[] = []
  for (const operation of changeset.operations) {
    if (operation.op === 'add-card') cards.push(await resolveCardTarget(layout, operation))
    else measures.push(await resolveMeasureTarget(layout, operation))
  }
  return { measures, cards }
}

function validateOperations(snapshot: PowerBIProjectSnapshot, measures: MeasureTarget[], cards: CardTarget[]) {
  const availableMeasures = new Set(snapshot.model.tables.flatMap((table) => table.measures.map((measure) => normalize(`${table.name}[${measure.name}]`))))
  for (const target of measures) {
    const { operation, table } = target
    const existing = findMeasure(table, operation.name)
    if (operation.op === 'add-measure') {
      const occupied = table.columns.some((column) => normalize(column.name) === normalize(operation.name)) || Boolean(existing)
      if (occupied) throw new Error(`Já existe um campo ${powerBIChangeMeasureId(operation)}.`)
      availableMeasures.add(normalize(powerBIChangeMeasureId(operation)))
    } else {
      if (!existing) throw new Error(`A medida ${powerBIChangeMeasureId(operation)} não existe.`)
      if (existing.expression.trim() !== operation.expectedExpression.trim()) {
        throw new Error(`A expressão atual de ${powerBIChangeMeasureId(operation)} diverge da baseline esperada.`)
      }
    }
  }
  for (const { operation, page } of cards) {
    if (!availableMeasures.has(normalize(operation.measure))) throw new Error(`A medida ${operation.measure} referenciada pelo cartão não existe.`)
    if (snapshot.report.pages.some((candidate) => normalize(candidate.id) === normalize(page.id)
      && candidate.visuals.some((visual) => normalize(visual.id) === normalize(operation.name)))) {
      throw new Error(`O visual ${page.id}/${operation.name} já existe.`)
    }
  }
}

// TMDL exige aspas simples em nomes com espaço ou pontuação; o apóstrofo interno é duplicado.
function tmdlName(name: string) {
  return /^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? name : `'${name.replaceAll("'", "''")}'`
}

function measureBlock(operation: PowerBIAddMeasure | PowerBIUpdateMeasure, newline: string) {
  const lines = operation.expression.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const first = `\tmeasure ${tmdlName(operation.name)} =${lines.length === 1 ? ` ${lines[0]}` : ''}`
  // A expressão multilinha fica um nível abaixo das propriedades da medida.
  const continuation = lines.length > 1 ? lines.map((line) => `\t\t\t${line}`) : []
  // TMDL não aceita a propriedade `description`; a descrição é escrita com `///` antes do objeto.
  const description = operation.op === 'add-measure' && operation.description
    ? [`\t/// ${operation.description}`]
    : []
  const properties = operation.op === 'add-measure'
    ? [
        ...(operation.formatString ? [`\t\tformatString: ${operation.formatString}`] : []),
      ]
    : []
  return [...description, first, ...continuation, ...properties].join(newline)
}

function updateMeasureText(content: string, operation: PowerBIAddMeasure | PowerBIUpdateMeasure) {
  const newline = content.includes('\r\n') ? '\r\n' : '\n'
  if (operation.op === 'update-measure') {
    const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const names = [operation.name, `'${operation.name.replaceAll("'", "''")}'`].map(escapeRegExp).join('|')
    const pattern = new RegExp(`^\\tmeasure\\s+(?:${names})\\s*=\\s*([^\\r\\n]+)$`, 'im')
    const match = pattern.exec(content)
    if (!match) throw new Error(`A medida ${operation.name} não usa uma expressão TMDL de linha única; atualização cirúrgica bloqueada.`)
    if (match[1]!.trim() !== operation.expectedExpression.trim()) throw new Error(`A expressão TMDL atual de ${operation.name} diverge da baseline esperada.`)
    return content.replace(pattern, () => measureBlock(operation, newline))
  }
  const block = measureBlock(operation, newline)
  const partition = /^\tpartition\s/im.exec(content)
  if (partition?.index !== undefined) {
    return `${content.slice(0, partition.index)}${block}${newline}${content.slice(partition.index)}`
  }
  return `${content.replace(/\s*$/, '')}${newline}${block}${newline}`
}

function cardDefinition(target: CardTarget) {
  const { operation } = target
  const reference = measureReference(operation.measure)
  return {
    $schema: 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/1.0.0/schema.json',
    name: operation.name,
    position: { ...operation.position, z: operation.position.z ?? 0 },
    visual: {
      visualType: 'card',
      query: { queryState: { Values: { projections: [{
        field: { Measure: { Expression: { SourceRef: { Entity: reference.table } }, Property: reference.name } },
        queryRef: `${reference.table}.${reference.name}`,
        nativeQueryRef: reference.name,
        displayName: reference.name,
      }] } } },
      ...(operation.title ? { visualContainerObjects: { title: [{ properties: { text: { expr: { Literal: { Value: `'${operation.title.replace(/'/g, "''")}'` } } } } }] } } : {}),
    },
  }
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

async function verifyApplied(root: string, changeset: PowerBIChangeSet) {
  const snapshot = await readPowerBIProject(root)
  const layout = await resolveProjectLayout(root)
  for (const operation of changeset.operations) {
    if (operation.op === 'add-card') {
      const page = snapshot.report.pages.find((candidate) => normalize(candidate.id) === normalize(operation.page))
      const matching = page?.visuals.filter((visual) => normalize(visual.id) === normalize(operation.name)) || []
      if (matching.length !== 1 || matching[0]!.type !== 'card') throw new Error(`Leitura de retorno não confirmou o cartão ${operation.page}/${operation.name}.`)
      const reference = measureReference(operation.measure)
      const target = await resolveCardTarget(layout, operation)
      const raw = JSON.parse(await readFile(target.file, 'utf8')) as {
        visual?: { query?: { queryState?: { Values?: { projections?: { queryRef?: string }[] } } } }
      }
      const projections = raw.visual?.query?.queryState?.Values?.projections || []
      if (!projections.some((projection) => normalize(projection.queryRef || '') === normalize(`${reference.table}.${reference.name}`))) {
        throw new Error(`Leitura de retorno não confirmou a medida ${operation.measure} no JSON PBIR do cartão.`)
      }
      continue
    }
    const table = findTable(snapshot, operation.table)
    const matching = table?.measures.filter((measure) => normalize(measure.name) === normalize(operation.name)) || []
    if (matching.length !== 1 || matching[0]!.expression.trim() !== operation.expression.trim()) {
      throw new Error(`Leitura de retorno não confirmou a medida ${powerBIChangeMeasureId(operation)}.`)
    }
    if (operation.op === 'add-measure' && operation.formatString && matching[0]!.formatString !== operation.formatString) {
      throw new Error(`Leitura de retorno não confirmou o formato de ${powerBIChangeMeasureId(operation)}.`)
    }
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
    kind: 'PowerBIAsCodeEvidence', version: 1, scenarioId: 'P0', status: 'passed',
    changesetId: input.changeset.changesetId, baselineId: input.changeset.baselineId, sourceFingerprint: input.changeset.sourceFingerprint,
    sourceRoot: input.sourceRoot, destinationRoot: input.destinationRoot, alreadyApplied: input.alreadyApplied,
    sourceHashBefore: input.sourceBefore.hash, sourceHashAfter: input.sourceAfter.hash,
    targetHashBefore: input.targetBefore.hash, targetHashAfter: input.targetAfter.hash,
    changedFiles: input.changedFiles,
    operations: input.changeset.operations.map((operation: PowerBIChangeSetOperation) => operation.op === 'add-card' ? `${operation.op}:${operation.page}/${operation.name}` : `${operation.op}:${powerBIChangeMeasureId(operation)}`),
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
  const targets = await resolveTargets(layout, changeset)
  validateOperations(snapshot, targets.measures, targets.cards)
  const expectedFiles = new Set([...targets.measures.map((target) => relativeFile(sourceRoot, target.file)), ...targets.cards.map((target) => relativeFile(sourceRoot, target.file))])

  if (existsSync(destinationRoot)) {
    const targetBefore = await buildManifest(destinationRoot)
    const changed = changedPaths(sourceBefore, targetBefore)
    if (changed.some((path) => !expectedFiles.has(path))) throw new Error('A cópia existente contém alterações fora do changeset; conflito bloqueado sem escrita.')
    for (const target of targets.measures) {
      const relativeTarget = relative(sourceRoot, target.file)
      const expected = updateMeasureText(await readFile(target.file, 'utf8'), target.operation)
      const actual = await readFile(join(destinationRoot, relativeTarget), 'utf8')
      if (actual !== expected) throw new Error(`A cópia existente diverge do conteúdo esperado em ${portablePath(relativeTarget)}; conflito bloqueado sem escrita.`)
    }
    for (const target of targets.cards) {
      const relativeTarget = relative(sourceRoot, target.file)
      const expected = `${JSON.stringify(cardDefinition(target), null, 2)}\n`
      const actual = await readFile(join(destinationRoot, relativeTarget), 'utf8')
      if (actual !== expected) throw new Error(`A cópia existente diverge do conteúdo esperado em ${portablePath(relativeTarget)}; conflito bloqueado sem escrita.`)
    }
    const targetSnapshot = await verifyApplied(destinationRoot, changeset)
    const targetAfter = await buildManifest(destinationRoot)
    const sourceAfter = await buildManifest(sourceRoot)
    if (sourceAfter.hash !== sourceBefore.hash) throw new Error('A origem mudou durante a validação; execução bloqueada.')
    return evidenceFor({ changeset, sourceRoot, destinationRoot, sourceBefore, sourceAfter, targetBefore, targetAfter, changedFiles: changed, alreadyApplied: true, warnings: targetSnapshot.warnings })
  }

  const parent = dirname(destinationRoot)
  if (!existsSync(parent)) throw new Error('O diretório pai da cópia precisa existir; nenhum caminho arbitrário foi criado.')
  const staging = await mkdtemp(join(parent, '.dtd-powerbi-'))
  const workingCopy = join(staging, 'project')
  try {
    await cp(sourceRoot, workingCopy, { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true })
    const targetBefore = await buildManifest(workingCopy)
    if (targetBefore.hash !== sourceBefore.hash) throw new Error('A cópia não reproduziu o manifesto da origem.')
    for (const target of targets.measures) {
      const relativeTarget = relative(sourceRoot, target.file)
      const destinationFile = join(workingCopy, relativeTarget)
      const updated = updateMeasureText(await readFile(destinationFile, 'utf8'), target.operation)
      await writeAtomic(destinationFile, updated)
    }
    for (const target of targets.cards) {
      const relativeTarget = relative(sourceRoot, target.file)
      const destinationFile = join(workingCopy, relativeTarget)
      await writeAtomic(destinationFile, `${JSON.stringify(cardDefinition(target), null, 2)}\n`)
    }
    const targetSnapshot = await verifyApplied(workingCopy, changeset)
    const targetAfter = await buildManifest(workingCopy)
    const changed = changedPaths(sourceBefore, targetAfter)
    if (changed.some((path) => !expectedFiles.has(path))) throw new Error('O diff contém arquivos fora do escopo autorizado; a cópia não será publicada.')
    const sourceAfter = await buildManifest(sourceRoot)
    if (sourceAfter.hash !== sourceBefore.hash) throw new Error('A origem mudou durante a execução; a cópia não será publicada.')
    await rename(workingCopy, destinationRoot)
    return evidenceFor({ changeset, sourceRoot, destinationRoot, sourceBefore, sourceAfter, targetBefore, targetAfter, changedFiles: changed, alreadyApplied: false, warnings: targetSnapshot.warnings })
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
