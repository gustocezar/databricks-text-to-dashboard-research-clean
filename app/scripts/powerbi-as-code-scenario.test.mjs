import assert from 'node:assert/strict'
import test from 'node:test'
import { resolvePowerBIAsCodeScenario } from './powerbi-as-code-scenario.mjs'

test('Power BI as Code mantém ENV-03 como cenário local padrão', () => {
  assert.equal(resolvePowerBIAsCodeScenario(undefined), 'ENV-03')
  assert.equal(resolvePowerBIAsCodeScenario('  '), 'ENV-03')
})

test('Power BI as Code aceita cenários Windows e Docker explicitamente', () => {
  assert.equal(resolvePowerBIAsCodeScenario(' ENV-01 '), 'ENV-01')
  assert.equal(resolvePowerBIAsCodeScenario('ENV-09'), 'ENV-09')
})

test('Power BI as Code rejeita rótulo de ambiente não suportado', () => {
  assert.throws(() => resolvePowerBIAsCodeScenario('ENV-06'), /Cenário Power BI as Code não suportado: ENV-06/)
  assert.throws(() => resolvePowerBIAsCodeScenario('../../ENV-01'), /Cenário Power BI as Code não suportado/)
})
