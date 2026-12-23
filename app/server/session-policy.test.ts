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

test('múltiplas réplicas e exigência de store continuam falhando fechado sem provider', () => {
  policyError({ BFF_REPLICAS: '2' }, false, 'SESSION_SHARED_STORE_REQUIRED')
  policyError({ BFF_REPLICAS: '2', ALLOW_SINGLE_INSTANCE_MEMORY_SESSION: 'true' }, true, 'SESSION_SHARED_STORE_REQUIRED')
  policyError({ REQUIRE_SHARED_SESSION_STORE: 'true' }, false, 'SESSION_SHARED_STORE_REQUIRED')
})

test('Redis compartilhado permite réplicas sem aceitar memória como fallback', () => {
  const policy = resolveSessionPolicy({ BFF_REPLICAS: '2', REQUIRE_SHARED_SESSION_STORE: 'true', SESSION_STORE_PROVIDER: 'redis', SESSION_STORE_URL: 'rediss://usuario:segredo@redis.example:6380/0' }, true)
  assert.deepEqual(policy, { store: 'redis', shared: true, persistent: true, replicas: 2, explicitSingleInstanceProduction: false })
  assert.equal(JSON.stringify(policy).includes('segredo'), false)
})

test('Redis remoto exige TLS e loopback explícito pode usar redis apenas em teste local', () => {
  policyError({ SESSION_STORE_URL: 'redis://redis.example:6379' }, true, 'SESSION_STORE_TLS_REQUIRED')
  assert.equal(resolveSessionPolicy({ SESSION_STORE_URL: 'redis://127.0.0.1:6379' }, false).store, 'redis')
  policyError({ SESSION_STORE_URL: 'postgresql://nao-expor-credenciais' }, true, 'SESSION_STORE_PROVIDER_NOT_IMPLEMENTED')
  policyError({ SESSION_STORE_PROVIDER: 'postgres', SESSION_STORE_URL: 'rediss://redis.example' }, true, 'SESSION_STORE_PROVIDER_NOT_IMPLEMENTED')
})

test('provider externo exige URL e prefixo seguros', () => {
  policyError({ SESSION_STORE_EXTERNAL_ENABLED: 'true' }, false, 'SESSION_CONFIGURATION_INVALID')
  policyError({ SESSION_STORE_PROVIDER: 'redis' }, false, 'SESSION_CONFIGURATION_INVALID')
  policyError({ SESSION_STORE_URL: 'not-a-url' }, false, 'SESSION_CONFIGURATION_INVALID')
  policyError({ SESSION_STORE_URL: 'rediss://redis.example', SESSION_STORE_PREFIX: 'prefixo com espaços' }, false, 'SESSION_CONFIGURATION_INVALID')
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
