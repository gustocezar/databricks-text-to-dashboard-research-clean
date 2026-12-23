export type SessionPolicyErrorCode = 'SESSION_STORE_PROVIDER_NOT_IMPLEMENTED' | 'SESSION_SHARED_STORE_REQUIRED' | 'SESSION_MEMORY_NOT_ALLOWED_IN_PRODUCTION' | 'SESSION_STORE_TLS_REQUIRED' | 'SESSION_STORE_UNAVAILABLE' | 'SESSION_CONFIGURATION_INVALID'

export class SessionPolicyError extends Error {
  readonly code: SessionPolicyErrorCode

  constructor(code: SessionPolicyErrorCode, message: string) {
    super(message)
    this.name = 'SessionPolicyError'
    this.code = code
  }
}

interface BaseSessionPolicy {
  shared: boolean
  persistent: boolean
  replicas: number
  explicitSingleInstanceProduction: boolean
}

export interface MemorySessionPolicy extends BaseSessionPolicy {
  store: 'memory'
  shared: false
  persistent: false
}

export interface RedisSessionPolicy extends BaseSessionPolicy {
  store: 'redis'
  shared: true
  persistent: true
}

export type SessionPolicy = MemorySessionPolicy | RedisSessionPolicy

function booleanFlag(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name]
  if (value === undefined || value === '') return false
  if (value === 'true') return true
  if (value === 'false') return false
  throw new SessionPolicyError('SESSION_CONFIGURATION_INVALID', `${name} precisa ser true ou false.`)
}

function replicaCount(env: NodeJS.ProcessEnv) {
  const value = env.BFF_REPLICAS || '1'
  if (!/^[1-9]\d*$/.test(value) || Number(value) > 1_000) {
    throw new SessionPolicyError('SESSION_CONFIGURATION_INVALID', 'BFF_REPLICAS precisa ser um inteiro entre 1 e 1000.')
  }
  return Number(value)
}

function redisPolicy(env: NodeJS.ProcessEnv, replicas: number): RedisSessionPolicy {
  const value = env.SESSION_STORE_URL?.trim()
  if (!value) throw new SessionPolicyError('SESSION_CONFIGURATION_INVALID', 'SESSION_STORE_URL é obrigatória para o provider Redis.')
  let url: URL
  try { url = new URL(value) } catch {
    throw new SessionPolicyError('SESSION_CONFIGURATION_INVALID', 'SESSION_STORE_URL precisa ser uma URL Redis válida.')
  }
  if (!['redis:', 'rediss:'].includes(url.protocol)) {
    throw new SessionPolicyError('SESSION_STORE_PROVIDER_NOT_IMPLEMENTED', 'Somente o provider Redis foi implementado para sessões externas.')
  }
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  if (url.protocol !== 'rediss:' && !loopback) {
    throw new SessionPolicyError('SESSION_STORE_TLS_REQUIRED', 'Sessões Redis fora de loopback exigem rediss:// com TLS.')
  }
  const prefix = env.SESSION_STORE_PREFIX || 'dtd:sess:'
  if (!/^[A-Za-z0-9:_-]{1,64}$/.test(prefix)) {
    throw new SessionPolicyError('SESSION_CONFIGURATION_INVALID', 'SESSION_STORE_PREFIX aceita até 64 caracteres alfanuméricos, dois-pontos, sublinhado ou hífen.')
  }
  return { store: 'redis', shared: true, persistent: true, replicas, explicitSingleInstanceProduction: false }
}

export function resolveSessionPolicy(env: NodeJS.ProcessEnv, production: boolean): SessionPolicy {
  const replicas = replicaCount(env)
  const sharedStoreRequired = booleanFlag(env, 'REQUIRE_SHARED_SESSION_STORE')
  const externalStoreEnabled = booleanFlag(env, 'SESSION_STORE_EXTERNAL_ENABLED')
  const explicitSingleInstanceProduction = booleanFlag(env, 'ALLOW_SINGLE_INSTANCE_MEMORY_SESSION')
  const externalStoreUrl = env.SESSION_STORE_URL?.trim()
  const requestedProvider = env.SESSION_STORE_PROVIDER?.trim().toLowerCase()
  const externalRequested = externalStoreEnabled || Boolean(externalStoreUrl) || Boolean(requestedProvider)

  if (externalRequested) {
    if (requestedProvider && requestedProvider !== 'redis') {
      throw new SessionPolicyError('SESSION_STORE_PROVIDER_NOT_IMPLEMENTED', 'Somente o provider Redis foi implementado para sessões externas.')
    }
    return redisPolicy(env, replicas)
  }
  if (sharedStoreRequired || replicas > 1) {
    throw new SessionPolicyError('SESSION_SHARED_STORE_REQUIRED', 'A topologia exige store de sessão compartilhado; a inicialização foi recusada sem fallback para memória.')
  }
  if (production && !explicitSingleInstanceProduction) {
    throw new SessionPolicyError('SESSION_MEMORY_NOT_ALLOWED_IN_PRODUCTION', 'Produção com MemoryStore exige ALLOW_SINGLE_INSTANCE_MEMORY_SESSION=true, uma réplica e aceite explícito da perda de sessão ao reiniciar.')
  }

  return { store: 'memory', shared: false, persistent: false, replicas, explicitSingleInstanceProduction }
}
