import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import type { createClient } from 'redis'
import { createRedisSessionStore } from './session-store'
import { SessionPolicyError } from './session-policy'

process.env.NODE_ENV = 'test'
process.env.DEMO_MODE = 'true'
process.env.SESSION_SECRET = 'test-only-secret-with-more-than-32-characters'
const { createApp } = await import('./app')

interface Entry { value: string; expiresAt: number }
type Backend = Map<string, Entry>

class FakeRedisClient {
  private open = false
  private ready = false
  private readonly backend: Backend
  private readonly fail: boolean
  constructor(backend: Backend, fail = false) {
    this.backend = backend
    this.fail = fail
  }
  get isOpen() { return this.open }
  get isReady() { return this.ready }
  on() { return this }
  async connect() {
    if (this.fail) throw new Error('rediss://usuario:segredo@redis.example')
    this.open = true
    this.ready = true
  }
  async close() { this.open = false; this.ready = false }
  async get(key: string) {
    const entry = this.backend.get(key)
    if (!entry || entry.expiresAt <= Date.now()) {
      this.backend.delete(key)
      return null
    }
    return entry.value
  }
  async set(key: string, value: string, options?: { expiration?: { type: 'EX'; value: number } }) {
    const seconds = options?.expiration?.value || 86_400
    this.backend.set(key, { value, expiresAt: Date.now() + seconds * 1_000 })
  }
  async expire(key: string, seconds: number) {
    const entry = this.backend.get(key)
    if (entry) entry.expiresAt = Date.now() + seconds * 1_000
  }
  async del(keys: string[]) { for (const key of keys) this.backend.delete(key) }
}

const env = { SESSION_STORE_URL: 'rediss://usuario:segredo@redis.example:6380/0', SESSION_STORE_PREFIX: 'test:sess:' }
const factoryFor = (backend: Backend, fail = false) => (() => new FakeRedisClient(backend, fail)) as unknown as typeof createClient

function cookieFrom(response: request.Response) {
  return response.headers['set-cookie'][0].split(';')[0] as string
}

test('duas instâncias compartilham sessão, preservam reinício e revogam logout', async () => {
  const backend: Backend = new Map()
  const firstStore = await createRedisSessionStore(env, factoryFor(backend))
  const secondStore = await createRedisSessionStore(env, factoryFor(backend))
  const firstApp = createApp(undefined, { sessionStore: firstStore.store, sessionStoreReady: firstStore.isReady })
  const secondApp = createApp(undefined, { sessionStore: secondStore.store, sessionStoreReady: secondStore.isReady })
  try {
    const login = await request(firstApp).post('/api/auth/demo').set('Origin', 'http://localhost:7100').expect(200)
    const cookie = cookieFrom(login)
    assert.equal(JSON.stringify(login.body).includes('accessToken'), false)

    const secondSession = await request(secondApp).get('/api/auth/session').set('Cookie', cookie).expect(200)
    assert.equal(secondSession.body.authenticated, true)
    assert.equal(secondSession.body.user.id, 'demo-user')
    assert.equal([...backend.values()].some((entry) => entry.expiresAt <= Date.now() || entry.expiresAt > Date.now() + 8 * 60 * 60 * 1_000 + 1_000), false)

    await firstStore.close()
    const restartedStore = await createRedisSessionStore(env, factoryFor(backend))
    const restartedApp = createApp(undefined, { sessionStore: restartedStore.store })
    const afterRestart = await request(restartedApp).get('/api/auth/session').set('Cookie', cookie).expect(200)
    assert.equal(afterRestart.body.authenticated, true)

    await request(secondApp).post('/api/auth/logout').set('Origin', 'http://localhost:7100').set('Cookie', cookie).expect(204)
    const afterLogout = await request(restartedApp).get('/api/auth/session').set('Cookie', cookie).expect(200)
    assert.equal(afterLogout.body.authenticated, false)
    await restartedStore.close()
  } finally {
    await Promise.all([firstStore.close(), secondStore.close()])
  }
})

test('health degrada sem expor URL quando o store perde disponibilidade', async () => {
  const backend: Backend = new Map()
  const managed = await createRedisSessionStore(env, factoryFor(backend))
  let ready = true
  const app = createApp(undefined, { sessionStore: managed.store, sessionStoreReady: () => ready && managed.isReady() })
  try {
    ready = false
    const unavailable = await request(app).get('/api/health').expect(503)
    assert.deepEqual(unavailable.body, { status: 'unavailable', code: 'SESSION_STORE_UNAVAILABLE' })
    assert.equal(JSON.stringify(unavailable.body).includes('redis.example'), false)
    ready = true
    await request(app).get('/api/health').expect(200, { status: 'ok' })
  } finally { await managed.close() }
})

test('falha de conexão falha fechado, limita tentativas iniciais e não propaga credenciais', async () => {
  let reconnectStrategy: ((retries: number) => number | Error) | undefined
  const factory = ((options: { socket: { reconnectStrategy: (retries: number) => number | Error } }) => {
    reconnectStrategy = options.socket.reconnectStrategy
    return new FakeRedisClient(new Map(), true)
  }) as unknown as typeof createClient
  await assert.rejects(createRedisSessionStore(env, factory), (error) => {
    assert.ok(error instanceof SessionPolicyError)
    assert.equal(error.code, 'SESSION_STORE_UNAVAILABLE')
    assert.doesNotMatch(error.message, /segredo|redis\.example|usuario/)
    return true
  })
  assert.ok(reconnectStrategy)
  assert.ok(reconnectStrategy!(3) instanceof Error)
  assert.equal(typeof reconnectStrategy!(2), 'number')
})
