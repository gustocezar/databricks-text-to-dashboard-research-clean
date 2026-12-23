import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyPowerBIChangeSet, readPowerBIProject, rollbackPowerBIWorkingCopy } from '../server/powerbi-as-code.ts'
import { resolvePowerBIAsCodeScenario } from './powerbi-as-code-scenario.mjs'

const appRoot = fileURLToPath(new URL('../', import.meta.url))
const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url))
const fixture = join(appRoot, 'fixtures/powerbi-as-code')
const artifacts = join(repositoryRoot, 'artifacts/powerbi-as-code')
await mkdir(artifacts, { recursive: true })
const runRoot = await mkdtemp(join(artifacts, 'p0-'))
const destination = join(runRoot, 'working-copy')
const source = await readPowerBIProject(fixture)
const changeset = {
  kind: 'PowerBIChangeSet', version: 1, changesetId: 'p0-synthetic',
  baselineId: source.baselineId, sourceFingerprint: source.sourceFingerprint,
  operations: [
    {
      op: 'add-measure', table: 'Sales', name: 'Total Sales', expression: 'SUM(Sales[Amount])',
      formatString: '#,0.00', description: 'Synthetic total for the controlled P0 fixture.',
    },
    {
      op: 'add-card', page: 'Overview', name: 'totalSalesCard', measure: 'Sales[Total Sales]',
      position: { x: 420, y: 24, width: 280, height: 120 }, title: 'Total Sales',
    },
  ],
}
const evidence = await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset })
const repeated = await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: destination, changeset })
const rollbackEvidence = await applyPowerBIChangeSet({ sourceRoot: fixture, destinationRoot: join(runRoot, 'rollback-copy'), changeset })
const rollback = await rollbackPowerBIWorkingCopy(rollbackEvidence)
const result = {
  runId: `P0-${new Date().toISOString()}`,
  scenarioId: resolvePowerBIAsCodeScenario(),
  tool: 'local PowerBIChangeSet writer',
  runtime: process.version,
  platform: process.platform,
  mcp: 'not-used',
  desktop: 'not-run',
  fixtureAlias: 'synthetic-p0',
  changesetId: changeset.changesetId,
  apply: evidence,
  repeatedRun: { alreadyApplied: repeated.alreadyApplied, targetHashUnchanged: repeated.targetHashAfter === evidence.targetHashAfter },
  rollback,
  status: repeated.alreadyApplied && rollback.status === 'passed' ? 'passed' : 'failed',
  limitations: evidence.limitations,
}
await writeFile(join(runRoot, 'changeset.json'), `${JSON.stringify(changeset, null, 2)}\n`)
await writeFile(join(runRoot, 'evidence.json'), `${JSON.stringify(result, null, 2)}\n`)
await writeFile(join(artifacts, 'latest.json'), `${JSON.stringify(result, null, 2)}\n`)
console.log(JSON.stringify({ status: result.status, scenarioId: result.scenarioId, projectStructure: evidence.validation.projectStructure, changedFiles: evidence.changedFiles, idempotent: result.repeatedRun.alreadyApplied, rollback: rollback.status, daxExecution: evidence.validation.daxExecution, desktop: evidence.validation.desktop }, null, 2))
