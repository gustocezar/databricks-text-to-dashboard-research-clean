import { strToU8, unzipSync, zipSync } from 'fflate'
import { POWERBI_MAX_FILE_BYTES, type PowerBIReportSpec } from '../shared/powerbi'
import { asArray, asRecord, parsePowerBIJson, safeFileName, text } from './powerbi-ast'
import { analyzePowerBIArchive, PowerBIImportError, powerBITitle, readPbixModel } from './powerbi'
import { readPublishedModel } from './powerbi-connection'
import { PowerBIDataModelError } from './powerbi-datamodel'
import { writeTmdl } from './powerbi-tmdl'
import type { TmslDatabase } from './powerbi-tmsl'

const SCHEMA = 'https://developer.microsoft.com/json-schemas/fabric'
const MAX_REPORT_BYTES = 300 * 1024 * 1024
const json = (value: unknown) => strToU8(`${JSON.stringify(value, null, 2)}\n`)

export interface PowerBIProject {
  name: string
  files: Map<string, Uint8Array>
  spec: PowerBIReportSpec
  reportFormat: 'pbir' | 'legacy'
  warnings: string[]
}

/** Partes do relatório que são copiadas como estão: definição, tema, imagens e visuais personalizados. */
function reportParts(input: Uint8Array, maxModelBytes: number) {
  let bytes = 0
  const entries = unzipSync(input, {
    filter: (entry) => {
      const path = entry.name.replace(/\\/g, '/')
      const selected = /^Report\/(?:Layout$|definition\/|StaticResources\/|CustomVisuals\/)/i.test(path) || /^(?:DataModel|DataModelSchema|Connections)$/i.test(path)
      if (!selected || path.endsWith('/')) return false
      if (path.split('/').some((segment) => segment === '..' || segment === '.' || /[<>:"|?*]/.test(segment))) throw new PowerBIImportError('O pacote contém um caminho de arquivo inválido.', 400, 'POWERBI_ARCHIVE_INVALID')
      // Aberto, o modelo não pode passar do limite do próprio arquivo: um ZIP pequeno poderia pedir memória sem fim.
      if (/^DataModel$/i.test(path) && entry.originalSize > maxModelBytes) throw new PowerBIImportError('O modelo dentro do arquivo é grande demais para ser lido aqui. Use um PBIT, que não leva os dados.', 413, 'POWERBI_PART_TOO_LARGE')
      if (/^Report\//i.test(path)) bytes += entry.originalSize
      if (bytes > MAX_REPORT_BYTES) throw new PowerBIImportError('O relatório excede o limite de 300 MB de um projeto Power BI.', 413, 'POWERBI_DEFINITIONS_TOO_LARGE')
      return true
    },
  })
  return new Map(Object.entries(entries).map(([path, content]) => [path.replace(/\\/g, '/'), content]))
}

function readModel(parts: Map<string, Uint8Array>, name: string): { database: TmslDatabase; warnings: string[] } {
  const schema = parts.get('DataModelSchema')
  if (schema) {
    const root = asRecord(parsePowerBIJson(schema))
    const model = asRecord(root.model)
    const legacy = asArray(model.dataSources).length ? ['O modelo usa fontes de dados legadas, que não foram levadas para o projeto; recrie a conexão antes de atualizar.'] : []
    // O modelo de um PBIT antigo pode vir sem a versão; sem ela o Desktop abre o projeto, mas não atualiza os dados.
    return { database: { name, compatibilityLevel: Math.max(1600, Number(root.compatibilityLevel) || 0), model: { defaultPowerBIDataSourceVersion: 'powerBI_V3', ...model } }, warnings: legacy }
  }
  const dataModel = parts.get('DataModel')
  if (!dataModel) throw new PowerBIImportError('Este arquivo não contém o modelo de dados. A conexão dele também não aponta para um modelo publicado no Power BI ou Fabric.', 422, 'POWERBI_MODEL_NOT_FOUND')
  try { return readPbixModel(dataModel, name) } catch (error) {
    if (error instanceof PowerBIDataModelError) throw new PowerBIImportError(`${error.message} Exporte um PBIT ou salve como PBIP no Power BI Desktop.`, 422, 'POWERBI_MODEL_UNREADABLE')
    throw error
  }
}

const projectName = (value: string) => [...value.normalize('NFC')].map((character) => character.charCodeAt(0) < 32 || '<>:"/\\|?*%#'.includes(character) ? '_' : character).join('').replace(/[. ]+$/, '').slice(0, 80) || 'Relatorio'

/**
 * Transforma um PBIX ou PBIT em um projeto PBIP editável. O relatório é copiado como está, então páginas, posições, cores,
 * filtros e interações são os do original; o modelo é escrito em TMDL. O arquivo recebido nunca é alterado.
 */
export function buildPowerBIProject(input: Uint8Array, requestedFileName: string, maxFileBytes = POWERBI_MAX_FILE_BYTES): PowerBIProject {
  const fileName = safeFileName(requestedFileName)
  if (!/\.(?:pbix|pbit)$/i.test(fileName)) throw new PowerBIImportError('Envie um PBIX ou PBIT. Um projeto PBIP já está no formato editável.', 415, 'POWERBI_EXTENSION_INVALID')
  const spec = analyzePowerBIArchive(input, fileName, maxFileBytes)
  const parts = reportParts(input, maxFileBytes)
  // O sufixo separa a réplica do original quando os dois estão abertos no Power BI Desktop.
  const name = `${projectName(powerBITitle(fileName))} - replica`
  const published = parts.has('DataModel') || parts.has('DataModelSchema') ? null : readPublishedModel([...parts].map(([path, bytes]) => ({ path, bytes })))
  const model = published ? null : readModel(parts, name)
  const warnings = model ? model.warnings : []
  const report = `${name}.Report`, semantic = `${name}.SemanticModel`
  const files = new Map<string, Uint8Array>()

  const pbir = [...parts.keys()].some((path) => /^Report\/definition\/pages\/[^/]+\/page\.json$/i.test(path))
  const layout = [...parts].find(([path]) => /^Report\/Layout$/i.test(path))?.[1]
  if (!pbir && !layout) throw new PowerBIImportError('O arquivo não contém a definição do relatório.', 422, 'POWERBI_DEFINITION_NOT_FOUND')
  for (const [path, content] of parts) {
    if (/^Report\/(?:StaticResources|CustomVisuals)\//i.test(path) || (pbir && /^Report\/definition\//i.test(path))) files.set(`${report}/${path.slice('Report/'.length)}`, content)
  }
  if (!pbir) {
    files.set(`${report}/report.json`, json(parsePowerBIJson(layout!)))
    warnings.push('O relatório está no formato antigo. O layout foi mantido, mas para acrescentar gráficos por código abra o projeto no Power BI Desktop, edite e salve uma vez: ele converte para o formato novo (PBIR).')
  }
  files.set(`${name}.pbip`, json({ $schema: `${SCHEMA}/pbip/pbipProperties/1.0.0/schema.json`, version: '1.0', artifacts: [{ report: { path: report } }], settings: { enableAutoRecovery: true } }))
  files.set(`${report}/definition.pbir`, json({ $schema: `${SCHEMA}/item/report/definitionProperties/2.0.0/schema.json`, version: '4.0', datasetReference: published ? { byConnection: { connectionString: published.connectionString } } : { byPath: { path: `../${semantic}` } } }))
  if (spec.source.sensitivityLabel) warnings.push(`O original tem o rótulo de confidencialidade "${spec.source.sensitivityLabel}". O projeto não leva o rótulo: aplique-o de novo e siga a mesma regra de compartilhamento.`)
  if (!model) {
    warnings.push('A réplica usa o mesmo modelo publicado do original, então os números vêm da mesma fonte. É preciso entrar no Power BI com uma conta que tenha acesso a ele. Medidas e tabelas não podem ser alteradas por este projeto.')
    return { name, files, spec, reportFormat: pbir ? 'pbir' : 'legacy', warnings }
  }
  const { database } = model
  files.set(`${semantic}/definition.pbism`, json({ $schema: `${SCHEMA}/item/semanticModel/definitionProperties/1.0.0/schema.json`, version: '4.0', settings: {} }))
  for (const [path, content] of writeTmdl(database)) files.set(`${semantic}/definition/${path}`, strToU8(content))

  if (text(asRecord(database.model).defaultPowerBIDataSourceVersion) !== 'powerBI_V3') warnings.push('O modelo não usa metadados aprimorados; abra o original no Power BI Desktop, atualize e salve antes de recriar.')
  warnings.push('Os dados não são copiados: abra o projeto no Power BI Desktop e atualize, com acesso às mesmas fontes do original.')
  return { name, files, spec, reportFormat: pbir ? 'pbir' : 'legacy', warnings }
}

export function zipPowerBIProject(project: PowerBIProject): Uint8Array {
  return zipSync(Object.fromEntries(project.files))
}
