import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveSessionPolicy, SessionPolicyError } from './session-policy'

function policyError(env: NodeJS.ProcessEnv, production: boolean, code: SessionPolicyError['code']) {
  assert.throws(() => resolveSessionPolicy(env, production), (error: unknown) => error instanceof SessionPolicyError && error.code === code)
}

test('desenvolvimento e teste podem usar memória com uma réplica', () => {
  const policy = resolveSessionPolicy({}, false)
  assert.deepEqual(policy, { store: 'memory', shared: false, persistent: false, replicas: 1, explicitSingleInstanceProduction: false })
})

test('produção de instância única exige aceite explícito da memória volátil', () => {
  policyError({}, true, 'SESSION_MEMORY_NOT_ALLOWED_IN_PRODUCTION')
  const policy = resolveSessionPolicy({ ALLOW_SINGLE_INSTANCE_MEMORY_SESSION: 'true' }, true)
  assert.equal(policy.store, 'memory')
  assert.equal(policy.persistent, false)
  assert.equal(policy.explicitSingleInstanceProduction, true)
})

test('múltiplas réplicas falham fechado mesmo sem exigência explícita de store', () => {
  policyError({ BFF_REPLICAS: '2' }, false, 'SESSION_SHARED_STORE_REQUIRED')
  policyError({ BFF_REPLICAS: '2', ALLOW_SINGLE_INSTANCE_MEMORY_SESSION: 'true' }, true, 'SESSION_SHARED_STORE_REQUIRED')
})

test('exigência de store compartilhado nunca cai para memória', () => {
  policyError({ REQUIRE_SHARED_SESSION_STORE: 'true' }, false, 'SESSION_SHARED_STORE_REQUIRED')
  policyError({ REQUIRE_SHARED_SESSION_STORE: 'true', ALLOW_SINGLE_INSTANCE_MEMORY_SESSION: 'true' }, true, 'SESSION_SHARED_STORE_REQUIRED')
})

test('flag ou URL externa não simula provider implementado', () => {
  policyError({ SESSION_STORE_EXTERNAL_ENABLED: 'true' }, false, 'SESSION_STORE_PROVIDER_NOT_IMPLEMENTED')
  policyError({ SESSION_STORE_URL: 'postgresql://nao-expor-credenciais' }, true, 'SESSION_STORE_PROVIDER_NOT_IMPLEMENTED')
})

test('número de réplicas e flags inválidos são rejeitados', () => {
  for (const BFF_REPLICAS of ['0', '-1', '1.5', 'abc', '1001']) policyError({ BFF_REPLICAS }, false, 'SESSION_CONFIGURATION_INVALID')
  policyError({ REQUIRE_SHARED_SESSION_STORE: 'sim' }, false, 'SESSION_CONFIGURATION_INVALID')
  policyError({ ALLOW_SINGLE_INSTANCE_MEMORY_SESSION: '1' }, true, 'SESSION_CONFIGURATION_INVALID')
})

test('flags false explícitas preservam o desenvolvimento sem alterar OAuth/OBO', () => {
  const policy = resolveSessionPolicy({ BFF_REPLICAS: '1', REQUIRE_SHARED_SESSION_STORE: 'false', SESSION_STORE_EXTERNAL_ENABLED: 'false', ALLOW_SINGLE_INSTANCE_MEMORY_SESSION: 'false' }, false)
  assert.equal(policy.store, 'memory')
  assert.equal(policy.shared, false)
})
