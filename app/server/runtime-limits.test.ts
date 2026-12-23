import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveRuntimeLimits } from './runtime-limits'

test('limites padrão preservam 90 segundos, 20 segundos por chamada e 200 linhas', () => {
  assert.deepEqual(resolveRuntimeLimits({}), { genieTimeoutMs: 90_000, genieRequestTimeoutMs: 20_000, maxResultRows: 200 })
})

test('limites configuráveis respeitam tetos de 180 segundos, 60 segundos e 1.000 linhas', () => {
  assert.deepEqual(resolveRuntimeLimits({ GENIE_TIMEOUT_MS: '120000', GENIE_REQUEST_TIMEOUT_MS: '5000', MAX_RESULT_ROWS: '500' }), { genieTimeoutMs: 120_000, genieRequestTimeoutMs: 5_000, maxResultRows: 500 })
  assert.deepEqual(resolveRuntimeLimits({ GENIE_TIMEOUT_MS: '999999', GENIE_REQUEST_TIMEOUT_MS: '999999', MAX_RESULT_ROWS: '9999' }), { genieTimeoutMs: 180_000, genieRequestTimeoutMs: 60_000, maxResultRows: 1_000 })
})

test('limites inválidos não viram NaN, zero ou valores negativos silenciosos', () => {
  for (const env of [
    { GENIE_TIMEOUT_MS: '0' }, { GENIE_TIMEOUT_MS: '-1' }, { GENIE_TIMEOUT_MS: 'abc' }, { GENIE_TIMEOUT_MS: '1.5' },
    { GENIE_REQUEST_TIMEOUT_MS: '0' }, { GENIE_REQUEST_TIMEOUT_MS: '-1' }, { GENIE_REQUEST_TIMEOUT_MS: 'abc' }, { GENIE_REQUEST_TIMEOUT_MS: '1.5' },
    { MAX_RESULT_ROWS: '0' }, { MAX_RESULT_ROWS: '-1' }, { MAX_RESULT_ROWS: 'abc' }, { MAX_RESULT_ROWS: '1.5' },
  ]) assert.throws(() => resolveRuntimeLimits(env), /inteiro positivo/)
})
