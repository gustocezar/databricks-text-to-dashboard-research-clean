import { RedisStore } from 'connect-redis'
import { createClient } from 'redis'
import type { Store } from 'express-session'
import { SessionPolicyError, type SessionPolicy } from './session-policy'

export interface ManagedSessionStore {
  store: Store
  isReady: () => boolean
  close: () => Promise<void>
}

export async function createRedisSessionStore(
  env: NodeJS.ProcessEnv,
  clientFactory: typeof createClient = createClient,
): Promise<ManagedSessionStore> {
  const url = env.SESSION_STORE_URL
  if (!url) throw new SessionPolicyError('SESSION_CONFIGURATION_INVALID', 'SESSION_STORE_URL é obrigatória para o provider Redis.')
  let connectedOnce = false
  const client = clientFactory({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5_000,
      reconnectStrategy: (retries: number) => {
        if (!connectedOnce && retries >= 3) return new Error('Conexão inicial com o Redis esgotou as tentativas.')
        return Math.min(100 * (2 ** retries), 2_000)
      },
    },
  })
  client.on('error', () => {
    console.error('Session store: falha de conexão com o Redis; detalhes de conexão foram omitidos.')
  })
  try {
    await client.connect()
    connectedOnce = true
  } catch {
    if (client.isOpen) await client.close().catch(() => undefined)
    throw new SessionPolicyError('SESSION_STORE_UNAVAILABLE', 'Não foi possível conectar ao store Redis de sessões. A inicialização foi recusada sem fallback para memória.')
  }

  return {
    store: new RedisStore({ client, prefix: env.SESSION_STORE_PREFIX || 'dtd:sess:', ttl: 8 * 60 * 60 }),
    isReady: () => client.isReady,
    close: async () => {
      if (client.isOpen) await client.close()
    },
  }
}

export function createConfiguredSessionStore(
  policy: SessionPolicy,
  env: NodeJS.ProcessEnv,
  clientFactory?: typeof createClient,
): Promise<ManagedSessionStore | undefined> {
  if (policy.store === 'memory') return Promise.resolve(undefined)
  return createRedisSessionStore(env, clientFactory)
}
