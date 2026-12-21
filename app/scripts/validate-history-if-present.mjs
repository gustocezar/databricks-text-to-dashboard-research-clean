import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const recordsUrl = new URL('../../melhoria-continua/registros.json', import.meta.url)

if (!existsSync(recordsUrl)) {
  console.log('Histórico fora do pacote autônomo do Apps; validação de pré-build ignorada.')
} else {
  const script = fileURLToPath(new URL('./improvement-history.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script, 'validate'], { stdio: 'inherit' })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}
