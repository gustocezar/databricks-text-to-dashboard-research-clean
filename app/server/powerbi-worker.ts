import { parentPort, workerData } from 'node:worker_threads'
import { analyzePowerBIArchive, PowerBIImportError } from './powerbi'
import type { PowerBIWorkerInput, PowerBIWorkerResult } from './powerbi-analysis'

const { input, fileName } = workerData as PowerBIWorkerInput
let result: PowerBIWorkerResult
try {
  result = { ok: true, spec: analyzePowerBIArchive(input, fileName) }
} catch (error) {
  // Somente erros previstos levam a mensagem original; o restante vira falha genérica no BFF.
  result = error instanceof PowerBIImportError
    ? { ok: false, message: error.message, status: error.status, code: error.code }
    : { ok: false }
}
parentPort!.postMessage(result)
