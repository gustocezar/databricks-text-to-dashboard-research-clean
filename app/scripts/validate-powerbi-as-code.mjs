import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyPowerBIChangeSet, readPowerBIProject, rollbackPowerBIWorkingCopy } from '../server/powerbi-as-code.ts'
import { expansionOperations } from './powerbi-expansion-changeset.mjs'
import { resolvePowerBIAsCodeScenario } from './powerbi-as-code-scenario.mjs'

const appRoot = fileURLToPath(new URL('../', import.meta.url))
const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url))
const fixture = join(appRoot, 'fixtures/powerbi-as-code')
const artifacts = join(repositoryRoot, 'artifacts/powerbi-as-code')
await mkdir(artifacts, { recursive: true })
const runRoot = await mkdtemp(join(artifacts, 'p0-'))
const source = await readPowerBIProject(fixture)

async function runScenario(changesetId, copyName, operations) {
  const changeset = {
    kind: 'PowerBIChangeSet', version: 1, changesetId,
    baselineId: source.baselineId, sourceFingerprint: source.sourceFingerprint, operations,
  }
  const input = { sourceRoot: fixture, destinationRoot: join(runRoot, copyName), changeset }
  const apply = await applyPowerBIChangeSet(input)
  const repeated = await applyPowerBIChangeSet(input)
  const rollback = await rollbackPowerBIWorkingCopy(await applyPowerBIChangeSet({ ...input, destinationRoot: join(runRoot, `rollback-${copyName}`) }))
  const repeatedRun = { alreadyApplied: repeated.alreadyApplied, targetHashUnchanged: repeated.targetHashAfter === apply.targetHashAfter }
  const passed = repeatedRun.alreadyApplied && repeatedRun.targetHashUnchanged && rollback.status === 'passed'
  return { changeset, apply, repeatedRun, rollback, status: passed ? 'passed' : 'failed' }
}

const p0 = await runScenario('p0-synthetic', 'working-copy', [
  {
    op: 'add-measure', table: 'Sales', name: 'Total Sales', expression: 'SUM(Sales[Amount])',
    formatString: '#,0.00', description: 'Synthetic total for the controlled P0 fixture.',
  },
  {
    op: 'add-card', page: 'Overview', name: 'totalSalesCard', measure: 'Sales[Total Sales]',
    position: { x: 420, y: 24, width: 280, height: 120 }, title: 'Total Sales',
  },
])
const p2 = await runScenario('p2-synthetic', 'working-copy-p2', expansionOperations)
const result = {
  runId: `P0-${new Date().toISOString()}`,
  scenarioId: resolvePowerBIAsCodeScenario(),
  tool: 'local PowerBIChangeSet writer',
  runtime: process.version,
  platform: process.platform,
  mcp: 'not-used',
  desktop: 'not-run',
  fixtureAlias: 'synthetic-p0',
  changesetId: p0.changeset.changesetId,
  apply: p0.apply,
  repeatedRun: p0.repeatedRun,
  rollback: p0.rollback,
  expansion: { scenarioId: p2.apply.scenarioId, changesetId: p2.changeset.changesetId, apply: p2.apply, repeatedRun: p2.repeatedRun, rollback: p2.rollback, status: p2.status },
  status: p0.status === 'passed' && p2.status === 'passed' ? 'passed' : 'failed',
  limitations: p0.apply.limitations,
}
await writeFile(join(runRoot, 'changeset.json'), `${JSON.stringify(p0.changeset, null, 2)}\n`)
await writeFile(join(runRoot, 'changeset-p2.json'), `${JSON.stringify(p2.changeset, null, 2)}\n`)
await writeFile(join(runRoot, 'evidence.json'), `${JSON.stringify(result, null, 2)}\n`)
await writeFile(join(artifacts, 'latest.json'), `${JSON.stringify(result, null, 2)}\n`)
const summarize = ({ apply, repeatedRun, rollback, status }) => ({
  status, projectStructure: apply.validation.projectStructure, changedFiles: apply.changedFiles, idempotent: repeatedRun.alreadyApplied,
  rollback: rollback.status, daxExecution: apply.validation.daxExecution, desktop: apply.validation.desktop,
})
console.log(JSON.stringify({ scenarioId: result.scenarioId, status: result.status, p0: summarize(p0), p2: summarize(p2) }, null, 2))
if (result.status !== 'passed') process.exitCode = 1
