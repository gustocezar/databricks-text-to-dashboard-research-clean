import { parentPort, workerData } from 'node:worker_threads'
import { analyzePowerBIArchive, PowerBIImportError } from './powerbi'
import { buildPowerBIProject, zipPowerBIProject } from './powerbi-project'
import type { PowerBIWorkerInput, PowerBIWorkerResult } from './powerbi-analysis'

const { task, input, fileName } = workerData as PowerBIWorkerInput

function run(): PowerBIWorkerResult {
  try {
    if (task === 'project') {
      const project = buildPowerBIProject(input, fileName)
      return { ok: true, value: { name: project.name, archive: zipPowerBIProject(project) } }
    }
    return { ok: true, value: analyzePowerBIArchive(input, fileName) }
  } catch (error) {
    // Somente erros previstos levam a mensagem original; o restante vira falha genérica no BFF.
    return error instanceof PowerBIImportError
      ? { ok: false, message: error.message, status: error.status, code: error.code }
      : { ok: false }
  }
}

// Interromper a thread enquanto um módulo carrega derruba o processo inteiro do Node. Por isso o aviso que inicia o prazo,
// e a análise, só vêm no ciclo seguinte, com a carga terminada.
setImmediate(() => {
  parentPort!.postMessage('pronta')
  parentPort!.postMessage(run())
})
