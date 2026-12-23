import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { reconcileIndependentTable } from '../shared/independent-reconciliation.ts'

const args = process.argv.slice(2)
const valueFor = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const inputPath = valueFor('--evidence')
const outputPath = valueFor('--output')
if (!inputPath || !outputPath || args.includes('--help')) {
  console.log('Uso: npm run reconcile:table -- --evidence <arquivo.json> --output <resultado.json>')
  process.exit(args.includes('--help') ? 0 : 1)
}

try {
  const evidence = JSON.parse(await readFile(inputPath, 'utf8'))
  const result = reconcileIndependentTable(evidence)
  const destination = path.resolve(outputPath)
  await mkdir(path.dirname(destination), { recursive: true })
  await writeFile(destination, `${JSON.stringify(result, null, 2)}\n`, { flag: 'w' })
  console.log(JSON.stringify({ caseId: result.caseId, status: result.status, differences: result.differences.length, output: destination }))
  process.exitCode = result.status === 'passed' ? 0 : 1
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Falha desconhecida na reconciliação.')
  process.exitCode = 1
}
