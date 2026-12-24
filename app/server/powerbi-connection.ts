import type { PowerBIPublishedModel } from '../shared/powerbi'
import { asArray, asRecord, parsePowerBIJson, text } from './powerbi-ast'

export interface PublishedModelConnection extends PowerBIPublishedModel { connectionString: string }

/** Separa `Chave=valor;…`, respeitando valores entre aspas. */
function properties(connection: string) {
  return new Map([...connection.matchAll(/([^=;]+)=("(?:[^"]|"")*"|[^;]*)(?:;|$)/g)].map((match) => {
    const value = match[2]!.trim()
    return [match[1]!.trim().toLowerCase(), value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value]
  }))
}

const decode = (value: string) => { try { return decodeURIComponent(value) } catch { return value } }

/** Relatório ligado a um modelo publicado no Power BI/Fabric: o arquivo traz só o endereço, sem tabelas nem medidas. */
function describe(connection: string, modelId = ''): PublishedModelConnection | null {
  const values = properties(connection)
  const source = values.get('data source') || ''
  if (!/^(?:powerbi|pbiazure|pbidedicated):\/\//i.test(source) && !values.has('semanticmodelid')) return null
  const id = values.get('semanticmodelid') || modelId || undefined
  const workspace = /^powerbi:\/\/[^/]+\/v1\.0\/[^/]+\/([^/?]+)/i.exec(source)?.[1]
  // Só o endereço segue para o projeto; usuário e senha, se existirem, nunca são copiados.
  const safe = /(?:^|;)\s*(?:password|pwd|user id|uid)\s*=/i.test(connection)
    ? [`Data Source="${source}"`, `Initial Catalog="${(values.get('initial catalog') || '').replaceAll('"', '""')}"`, 'Integrated Security=ClaimsToken'].join(';')
    : connection.replace(/;+\s*$/, '')
  return {
    id, name: values.get('initial catalog') || undefined, workspace: workspace && decode(workspace),
    connectionString: [safe, ...(values.has('access mode') ? [] : ['Access Mode=readonly']), ...(id && !values.has('semanticmodelid') ? [`semanticmodelid=${id}`] : [])].join(';'),
  }
}

/** Aceita a parte `Connections` de um PBIX/PBIT ou o `definition.pbir` de um PBIP. */
export function readPublishedModel(parts: { path: string; bytes: Uint8Array }[]): PublishedModelConnection | null {
  for (const part of parts) {
    if (!/^Connections$/i.test(part.path) && !/(?:^|\/)definition\.pbir$/i.test(part.path)) continue
    let root: Record<string, unknown>
    try { root = asRecord(parsePowerBIJson(part.bytes)) } catch { continue }
    const entry = asRecord(asArray(root.Connections)[0])
    const connection = text(entry.ConnectionString) || text(asRecord(asRecord(root.datasetReference).byConnection).connectionString)
    const found = connection ? describe(connection, text(asRecord(asArray(root.RemoteArtifacts)[0]).DatasetId) || text(entry.PbiModelDatabaseName)) : null
    if (found) return found
  }
  return null
}

/** Nome do rótulo de confidencialidade gravado nas propriedades do arquivo. */
export function sensitivityLabel(parts: { path: string; bytes: Uint8Array }[]): string | null {
  const properties = parts.find((part) => /^docProps\/custom\.xml$/i.test(part.path))
  if (!properties) return null
  return /name="MSIP_Label_[^"]+_Name"[^>]*>\s*<vt:lpwstr>([^<]{1,200})</i.exec(new TextDecoder().decode(properties.bytes))?.[1] || null
}
