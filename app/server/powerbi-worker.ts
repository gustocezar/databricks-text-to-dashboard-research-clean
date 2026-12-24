import { parentPort, workerData } from 'node:worker_threads'
import { analyzePowerBIArchive, PowerBIImportError } from './powerbi'
import { buildPowerBIProject, zipPowerBIProject } from './powerbi-project'
import type { PowerBIWorkerInput, PowerBIWorkerResult } from './powerbi-analysis'

const { task, input, fileName } = workerData as PowerBIWorkerInput
let result: PowerBIWorkerResult
try {
  if (task === 'project') {
    const project = buildPowerBIProject(input, fileName)
    result = { ok: true, value: { name: project.name, archive: zipPowerBIProject(project) } }
  } else result = { ok: true, value: analyzePowerBIArchive(input, fileName) }
} catch (error) {
  // Somente erros previstos levam a mensagem original; o restante vira falha genérica no BFF.
  result = error instanceof PowerBIImportError
    ? { ok: false, message: error.message, status: error.status, code: error.code }
    : { ok: false }
}
parentPort!.postMessage(result)
