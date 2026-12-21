import { zipSync } from 'fflate'
import type { PowerBIReportSpec } from '../../shared/powerbi'
import { POWERBI_MAX_BATCH_BYTES, POWERBI_MAX_BATCH_REPORTS, planPowerBIBatch } from '../../shared/powerbi-batch'
import { api } from './api'

export interface PowerBIBatchItem {
  id: string
  spec: PowerBIReportSpec
  sourcePaths: string[]
}

export interface PowerBIBatchFailure {
  fileName: string
  error: string
}

export interface PowerBIBatchResult {
  kind: 'PowerBIBatchResult'
  version: 1
  createdAt: string
  items: PowerBIBatchItem[]
  failures: PowerBIBatchFailure[]
  ignored: string[]
}

export function powerBIFilePath(file: File) {
  return (file.webkitRelativePath || file.name).replace(/\\/g, '/')
}

export function powerBIReportFamily(spec: PowerBIReportSpec) {
  return spec.title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/\.(?:pbix|pbit|zip)$/i, '').replace(/[^a-z0-9]+/g, ' ').trim() || spec.assessment.baselineId
}

export async function analyzePowerBIBatch(selection: File[], onProgress?: (completed: number, total: number, fileName: string) => void): Promise<PowerBIBatchResult> {
  const fileMap = new Map(selection.map((file) => [powerBIFilePath(file), file]))
  const sources = selection.map((file) => ({ name: file.name, path: powerBIFilePath(file), size: file.size }))
  const plan = planPowerBIBatch(sources)
  if (plan.totalBytes > POWERBI_MAX_BATCH_BYTES || plan.items.length > POWERBI_MAX_BATCH_REPORTS || selection.length > 6_000) throw new Error(plan.errors.join(' '))
  if (!plan.items.length) throw new Error(plan.errors.join(' ') || 'Nenhum PBIX, PBIT, ZIP ou projeto PBIP compatível foi encontrado nesta seleção.')

  const items: PowerBIBatchItem[] = []
  const failures: PowerBIBatchFailure[] = plan.errors.map((error) => ({ fileName: 'Seleção', error }))
  for (const [index, item] of plan.items.entries()) {
    onProgress?.(index, plan.items.length, item.fileName)
    try {
      let payload: Uint8Array
      if (item.kind === 'archive') {
        const file = fileMap.get(item.sourcePaths[0]!)
        if (!file) throw new Error('O arquivo selecionado não está mais disponível.')
        payload = new Uint8Array(await file.arrayBuffer())
      } else {
        const entries: Record<string, Uint8Array> = {}
        for (const path of item.sourcePaths) {
          const file = fileMap.get(path)
          if (!file) throw new Error(`A definição ${path} não está mais disponível.`)
          entries[path] = new Uint8Array(await file.arrayBuffer())
        }
        payload = zipSync(entries, { level: 0 })
      }
      const spec = await api<PowerBIReportSpec>(`/api/powerbi/import?filename=${encodeURIComponent(item.fileName)}`, {
        method: 'POST', body: payload as BodyInit, headers: { 'Content-Type': 'application/octet-stream' },
      })
      items.push({ id: `${spec.assessment.baselineId}-${index}`, spec, sourcePaths: item.sourcePaths })
    } catch (reason) {
      failures.push({ fileName: item.fileName, error: reason instanceof Error ? reason.message : 'Falha desconhecida na análise.' })
    }
  }
  onProgress?.(plan.items.length, plan.items.length, 'Lote concluído')
  return { kind: 'PowerBIBatchResult', version: 1, createdAt: new Date().toISOString(), items, failures, ignored: plan.ignored }
}
