import test from 'node:test'
import assert from 'node:assert/strict'
import type { AuthSession } from './types'

process.env.NODE_ENV = 'test'
process.env.SESSION_SECRET = 'test-only-secret-with-more-than-32-characters'
const { OAuthSessionError, validAccessToken } = await import('./oauth')

function expiredAuth(): AuthSession {
  return {
    mode: 'databricks', user: { id: 'user-1', name: 'Usuário teste', email: 'user@example.invalid' },
    accessToken: 'old-access-token', refreshToken: 'old-refresh-token', expiresAt: Date.now() - 1_000,
  }
}

test('refresh concorrente da mesma sessão executa uma única concessão e atualiza todas as cópias', async () => {
  const first = expiredAuth()
  const second = expiredAuth()
  let calls = 0
  let resolveGrant!: (tokens: never) => void
  const pending = new Promise<never>((resolve) => { resolveGrant = resolve })
  const grant = async () => {
    calls += 1
    return pending
  }
  const firstToken = validAccessToken(first, 'session-1', grant)
  const secondToken = validAccessToken(second, 'session-1', grant)
  assert.equal(calls, 1)
  resolveGrant({ access_token: 'new-access-token', refresh_token: 'new-refresh-token', expiresIn: () => 3_600 } as never)
  assert.deepEqual(await Promise.all([firstToken, secondToken]), ['new-access-token', 'new-access-token'])
  for (const auth of [first, second]) {
    assert.equal(auth.accessToken, 'new-access-token')
    assert.equal(auth.refreshToken, 'new-refresh-token')
    assert.ok(auth.expiresAt > Date.now())
  }
  assert.equal(await validAccessToken(first, 'session-1', grant), 'new-access-token')
  assert.equal(calls, 1)
})

test('falha de refresh tem erro de sessão tipado', async () => {
  const grant = async () => { throw new Error('invalid_grant') }
  await assert.rejects(validAccessToken(expiredAuth(), 'session-1', grant), OAuthSessionError)
})
