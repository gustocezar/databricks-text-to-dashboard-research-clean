import { POWERBI_MAX_FILE_BYTES } from './powerbi'

export const POWERBI_MAX_BATCH_REPORTS = 12
export const POWERBI_MAX_BATCH_FILES = 6_000
export const POWERBI_MAX_BATCH_BYTES = 300 * 1024 * 1024

export interface PowerBIBatchSource {
  name: string
  path: string
  size: number
}

export interface PowerBIBatchPlanItem {
  key: string
  fileName: string
  kind: 'archive' | 'pbip-folder'
  sourcePaths: string[]
  size: number
}

export interface PowerBIBatchPlan {
  items: PowerBIBatchPlanItem[]
  ignored: string[]
  errors: string[]
  totalBytes: number
}

function normalizedPath(path: string) {
  return path.replace(/\\/g, '/').replace(/^\.\//, '')
}

function projectIdentity(path: string) {
  const match = path.match(/^(.*?)([^/]+)\.(?:Report|SemanticModel)(?:\/|$)/i) || path.match(/^(.*?)([^/]+)\.pbip$/i)
  if (!match) return null
  return { key: `${match[1]}${match[2]}`.toLocaleLowerCase(), name: match[2] }
}

export function selectedPowerBIProjectDefinition(path: string) {
  return /(?:^|\/)DataModelSchema$/i.test(path)
    || /(?:^|\/)model\.bim$/i.test(path)
    || /\.tmdl$/i.test(path)
    || /(?:^|\/)Report\/Layout$/i.test(path)
    || /(?:^|\/)definition\/pages\/pages\.json$/i.test(path)
    || /(?:^|\/)definition\/pages\/[^/]+\/page\.json$/i.test(path)
    || /(?:^|\/)definition\/pages\/[^/]+\/visuals\/[^/]+\/visual\.json$/i.test(path)
    || /(?:^|\/)definition\/report\.json$/i.test(path)
    || (/\.json$/i.test(path) && /(?:theme|RegisteredResources|StaticResources)/i.test(path))
}

export function planPowerBIBatch(input: PowerBIBatchSource[]): PowerBIBatchPlan {
  const files = input.map((file) => ({ ...file, path: normalizedPath(file.path || file.name) }))
  const items: PowerBIBatchPlanItem[] = []
  const ignored: string[] = []
  const errors: string[] = []
  const projects = new Map<string, { name: string; files: PowerBIBatchSource[] }>()
  let totalBytes = 0

  if (files.length > POWERBI_MAX_BATCH_FILES) errors.push(`A seleção contém ${files.length} arquivos; o limite é ${POWERBI_MAX_BATCH_FILES}.`)
  for (const file of files.slice(0, POWERBI_MAX_BATCH_FILES)) {
    totalBytes += file.size
    if (/\.(?:pbix|pbit|zip)$/i.test(file.name)) {
      if (file.size > POWERBI_MAX_FILE_BYTES) errors.push(`${file.path}: excede o limite individual de 100 MB e será ignorado.`)
      else items.push({ key: file.path.toLocaleLowerCase(), fileName: file.name, kind: 'archive', sourcePaths: [file.path], size: file.size })
      continue
    }
    const identity = projectIdentity(file.path)
    if (identity) {
      const project = projects.get(identity.key) || { name: identity.name, files: [] }
      project.files.push(file)
      projects.set(identity.key, project)
      if (!/\.pbip$/i.test(file.path) && !selectedPowerBIProjectDefinition(file.path)) ignored.push(file.path)
      continue
    }
    ignored.push(file.path)
  }

  for (const [key, project] of projects) {
    const definitions = project.files.filter((file) => selectedPowerBIProjectDefinition(file.path))
    if (!definitions.length) {
      errors.push(`${project.name}.pbip: nenhuma definição .Report ou .SemanticModel compatível foi encontrada.`)
      continue
    }
    const size = definitions.reduce((total, file) => total + file.size, 0)
    items.push({ key, fileName: `${project.name}-pbip.zip`, kind: 'pbip-folder', sourcePaths: definitions.map((file) => file.path), size })
  }

  if (totalBytes > POWERBI_MAX_BATCH_BYTES) errors.push('A seleção excede o limite total de 300 MB; divida a pasta em lotes menores.')
  if (items.length > POWERBI_MAX_BATCH_REPORTS) errors.push(`Foram reconhecidos ${items.length} relatórios/projetos; o limite por lote é ${POWERBI_MAX_BATCH_REPORTS}.`)
  return { items, ignored, errors, totalBytes }
}
