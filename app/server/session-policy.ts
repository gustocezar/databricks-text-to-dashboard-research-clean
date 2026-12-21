export type SessionPolicyErrorCode = 'SESSION_STORE_PROVIDER_NOT_IMPLEMENTED' | 'SESSION_SHARED_STORE_REQUIRED' | 'SESSION_MEMORY_NOT_ALLOWED_IN_PRODUCTION' | 'SESSION_CONFIGURATION_INVALID'

export class SessionPolicyError extends Error {
  readonly code: SessionPolicyErrorCode

  constructor(code: SessionPolicyErrorCode, message: string) {
    super(message)
    this.name = 'SessionPolicyError'
    this.code = code
  }
}

export interface MemorySessionPolicy {
  store: 'memory'
  shared: false
  persistent: false
  replicas: number
  explicitSingleInstanceProduction: boolean
}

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

export function resolveSessionPolicy(env: NodeJS.ProcessEnv, production: boolean): MemorySessionPolicy {
  const replicas = replicaCount(env)
  const sharedStoreRequired = booleanFlag(env, 'REQUIRE_SHARED_SESSION_STORE')
  const externalStoreEnabled = booleanFlag(env, 'SESSION_STORE_EXTERNAL_ENABLED')
  const explicitSingleInstanceProduction = booleanFlag(env, 'ALLOW_SINGLE_INSTANCE_MEMORY_SESSION')
  const externalStoreUrl = env.SESSION_STORE_URL?.trim()

  if (externalStoreEnabled || externalStoreUrl) {
    throw new SessionPolicyError('SESSION_STORE_PROVIDER_NOT_IMPLEMENTED', 'Um store externo foi solicitado, mas nenhum provider está configurado e implementado. Não será usado MemoryStore como fallback.')
  }
  if (sharedStoreRequired || replicas > 1) {
    throw new SessionPolicyError('SESSION_SHARED_STORE_REQUIRED', 'A topologia exige store de sessão compartilhado; a inicialização foi recusada sem fallback para memória.')
  }
  if (production && !explicitSingleInstanceProduction) {
    throw new SessionPolicyError('SESSION_MEMORY_NOT_ALLOWED_IN_PRODUCTION', 'Produção com MemoryStore exige ALLOW_SINGLE_INSTANCE_MEMORY_SESSION=true, uma réplica e aceite explícito da perda de sessão ao reiniciar.')
  }

  return { store: 'memory', shared: false, persistent: false, replicas, explicitSingleInstanceProduction }
}
