import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcileIndependentTable, type IndependentTableEvidence } from '../shared/independent-reconciliation'

const hashA = 'a'.repeat(64)
const hashB = 'b'.repeat(64)
const contextHash = 'c'.repeat(64)

function evidence(): IndependentTableEvidence {
  return {
    kind: 'IndependentTableEvidence', version: 1, caseId: 'P1-GEN-15', generatedAt: '2026-12-22T00:00:00Z',
    orderRequired: true, keyFields: [], numericColumns: ['revenue'], absoluteTolerance: 0.01, relativeTolerance: 0.0001,
    source: {
      adapterId: 'independent-sql', executionId: 'source-execution', queryHash: hashA, contextHash,
      columns: ['region', 'product', 'revenue'], rows: [['Sul', 'A', '10'], ['Sul', 'A', '20'], ['Norte', 'B', 5]],
    },
    target: {
      adapterId: 'dashboard-export', executionId: 'target-execution', queryHash: hashB, contextHash,
      columns: ['region', 'product', 'revenue'], rows: [['Sul', 'A', 10], ['Sul', 'A', 20], ['Norte', 'B', 5.001]],
    },
  }
}

test('reconcilia execuções independentes, duplicatas legítimas e tolerância sem expor valores', () => {
  const result = reconcileIndependentTable(evidence())
  assert.equal(result.status, 'passed')
  assert.equal(result.sourceRowCount, 3)
  assert.equal(result.checks.independentExecutions, true)
  assert.equal(result.checks.uniqueKeys, 'not-applicable')
  assert.equal(JSON.stringify(result).includes('Sul'), false)
  assert.equal(JSON.stringify(result).includes('10'), false)
})

test('modo não ordenado preserva multiset e não descarta linhas repetidas', () => {
  const input = evidence()
  input.orderRequired = false
  input.target.rows = [input.target.rows[2], input.target.rows[0], input.target.rows[1]]
  const result = reconcileIndependentTable(input)
  assert.equal(result.status, 'passed')
  assert.equal(result.sourceRowCount, 3)
})

test('mesmo adaptador ou mesma execução não comprova independência', () => {
  const input = evidence()
  input.source.executionId = input.target.executionId
  const result = reconcileIndependentTable(input)
  assert.equal(result.status, 'divergent')
  assert.equal(result.checks.independentExecutions, false)
})

test('contexto diferente bloqueia aprovação mesmo com valores iguais', () => {
  const input = evidence()
  input.target.contextHash = 'd'.repeat(64)
  const result = reconcileIndependentTable(input)
  assert.equal(result.status, 'divergent')
  assert.equal(result.checks.sameContext, false)
})

test('divergência numérica informa posição e diferença, sem copiar valores ao relatório', () => {
  const input = evidence()
  input.target.rows[1][2] = 99
  const result = reconcileIndependentTable(input)
  assert.equal(result.status, 'divergent')
  assert.equal(result.differences.length, 1)
  assert.deepEqual(Object.keys(result.differences[0]).sort(), ['allowedDifference', 'column', 'difference', 'kind', 'row'])
  assert.equal(result.differences[0].row, 1)
  assert.equal(result.differences[0].column, 2)
  assert.equal(JSON.stringify(result).includes('Norte'), false)
})

test('chaves duplicadas são detectadas somente quando o recorte exige unicidade', () => {
  const input = evidence()
  input.keyFields = ['region', 'product']
  const result = reconcileIndependentTable(input)
  assert.equal(result.status, 'divergent')
  assert.equal(result.checks.uniqueKeys, false)
})

test('null não vira zero e schema divergente não é aprovado', () => {
  const withNull = evidence()
  withNull.target.rows[0][2] = null
  assert.equal(reconcileIndependentTable(withNull).differences[0].kind, 'null')
  const withSchemaChange = evidence()
  withSchemaChange.target.columns = ['product', 'region', 'revenue']
  const result = reconcileIndependentTable(withSchemaChange)
  assert.equal(result.status, 'divergent')
  assert.equal(result.checks.schemaMatch, false)
})

test('contrato rejeita linhas fora do schema e campos de comparação desconhecidos', () => {
  const wrongRow = evidence()
  wrongRow.target.rows[0] = ['incompleta']
  assert.throws(() => reconcileIndependentTable(wrongRow), /número de colunas/)
  const wrongField = evidence()
  wrongField.numericColumns = ['missing']
  assert.throws(() => reconcileIndependentTable(wrongField), /campo de comparação ausente/)
})
