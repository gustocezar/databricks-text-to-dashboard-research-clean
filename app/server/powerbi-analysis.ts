import { Worker } from 'node:worker_threads'
import type { PowerBIReportSpec } from '../shared/powerbi'
import { PowerBIImportError } from './powerbi'

export interface PowerBIProjectArchive { name: string; archive: Uint8Array }
interface PowerBIWorkerOutput { analyze: PowerBIReportSpec; project: PowerBIProjectArchive }
export interface PowerBIWorkerInput { task: keyof PowerBIWorkerOutput; input: Uint8Array; fileName: string }
export type PowerBIWorkerResult<Task extends keyof PowerBIWorkerOutput = keyof PowerBIWorkerOutput> =
  | { ok: true; value: PowerBIWorkerOutput[Task] }
  | { ok: false; message?: string; status?: number; code?: string }

const MAX_CONCURRENT_ANALYSES = 2
const ANALYSIS_TIMEOUT_MS = 60_000
// Abrir a thread lê módulos do disco, o que um antivírus atrasa. Não conta no tempo da análise, que mede o arquivo da pessoa.
const STARTUP_TIMEOUT_MS = 120_000
const WORKER_HEAP_MB = 1_024

let active = 0
const waiting: (() => void)[] = []

async function acquire() {
  if (active < MAX_CONCURRENT_ANALYSES) { active += 1; return }
  await new Promise<void>((resolve) => waiting.push(resolve))
}

function release() {
  const next = waiting.shift()
  if (next) next()
  else active -= 1
}

function runWorker<Task extends keyof PowerBIWorkerOutput>(task: Task, input: Uint8Array, fileName: string, timeoutMs: number): Promise<PowerBIWorkerOutput[Task]> {
  // Buffers pequenos compartilham o pool do Node e não podem ser transferidos; nesse caso, copia.
  const ownsMemory = input.byteOffset === 0 && input.byteLength === input.buffer.byteLength
  const bytes = ownsMemory ? new Uint8Array(input.buffer) : Uint8Array.from(input)
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./powerbi-worker.ts', import.meta.url), {
      workerData: { task, input: bytes, fileName } satisfies PowerBIWorkerInput,
      transferList: [bytes.buffer as ArrayBuffer],
      execArgv: ['--import', 'tsx'],
      resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB },
    })
    let timer = setTimeout(() => finish(() => reject(new Error('A thread de análise do Power BI não iniciou a tempo.'))), STARTUP_TIMEOUT_MS)
    let finished = false
    const finish = (settle: () => void) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      // Libera a vaga somente depois de encerrar a thread, para o limite de concorrência ser real.
      void worker.terminate().then(settle, settle)
    }
    worker.on('message', (message: 'pronta' | PowerBIWorkerResult<Task>) => {
      if (finished) return
      if (message === 'pronta') {
        clearTimeout(timer)
        timer = setTimeout(() => finish(() => reject(new PowerBIImportError('A análise do arquivo demorou demais e foi interrompida. Tente um arquivo menor ou somente o modelo (PBIT).', 422, 'POWERBI_ANALYSIS_TIMEOUT'))), timeoutMs)
        return
      }
      const result = message
      finish(() => {
        if (result.ok) resolve(result.value)
        else if (result.message) reject(new PowerBIImportError(result.message, result.status, result.code))
        else reject(new Error('Falha inesperada na análise do arquivo Power BI.'))
      })
    })
    worker.once('error', (error: NodeJS.ErrnoException) => finish(() => reject(error.code === 'ERR_WORKER_OUT_OF_MEMORY'
      ? new PowerBIImportError('O arquivo exige memória demais para ser analisado com segurança.', 413, 'POWERBI_ARCHIVE_TOO_COMPLEX')
      : error)))
    worker.once('exit', () => finish(() => reject(new Error('A análise do arquivo Power BI terminou sem resultado.'))))
  })
}

/** Analisa o pacote fora da thread principal, para o BFF continuar atendendo. O buffer recebido é consumido. */
export async function analyzePowerBIInWorker(input: Uint8Array, fileName: string, timeoutMs = ANALYSIS_TIMEOUT_MS): Promise<PowerBIReportSpec> {
  await acquire()
  try { return await runWorker('analyze', input, fileName, timeoutMs) } finally { release() }
}

/** Monta o projeto PBIP editável de um PBIX ou PBIT, com os mesmos limites da análise. O buffer recebido é consumido. */
export async function buildPowerBIProjectInWorker(input: Uint8Array, fileName: string, timeoutMs = ANALYSIS_TIMEOUT_MS): Promise<PowerBIProjectArchive> {
  await acquire()
  try { return await runWorker('project', input, fileName, timeoutMs) } finally { release() }
}
