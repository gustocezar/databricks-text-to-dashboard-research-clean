import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { Router } from 'express'

process.env.NODE_ENV = 'test'
process.env.DEMO_MODE = 'true'
process.env.SESSION_SECRET = 'test-only-secret-with-more-than-32-characters'
const { createApp } = await import('./app')
const { config } = await import('./config')
const { askGenie } = await import('./genie')

const origin = 'http://localhost:7100'
async function demoAgent(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app)
  await agent.post('/api/auth/demo').set('Origin', origin).expect(200)
  return agent
}

test('P1-OPS-09 local: fixture 500 sanitiza resposta e log operacional', async () => {
  const marker = 'MARCADOR_SECRETO_FICTICIO_OPS09'
  const fixture = Router()
  fixture.get('/failure', (_req, _res, next) => next(new Error(marker)))
  const app = createApp(undefined, { acceptanceFixture: fixture })
  const agent = await demoAgent(app)
  const logs: string[] = []
  const originalConsoleError = console.error
  console.error = (...values: unknown[]) => { logs.push(values.join(' ')) }
  try {
    const response = await agent.get('/api/_acceptance/failure')
      .set('X-Test-Secret', marker)
      .expect(500)
    assert.deepEqual(response.body, { error: 'Não foi possível concluir a operação. Tente novamente.', code: 'INTERNAL_ERROR' })
    assert.equal(JSON.stringify(response.body).includes(marker), false)
    assert.equal('stack' in response.body, false)
    assert.equal(logs.length, 1)
    assert.match(logs[0]!, /^API: GET .* \| Error$/)
    assert.doesNotMatch(logs[0]!, /MARCADOR|X-Test-Secret|Cookie|Authorization|stack/i)
  } finally { console.error = originalConsoleError }
})

test('fixture de aceite não existe quando a aplicação está em produção', async () => {
  const fixture = Router()
  fixture.get('/failure', (_req, _res, next) => next(new Error('não deve executar')))
  const previousProduction = config.production
  config.production = true
  let app: ReturnType<typeof createApp>
  try { app = createApp(undefined, { acceptanceFixture: fixture }) } finally { config.production = previousProduction }
  const response = await request(app).get('/api/_acceptance/failure').expect(404)
  assert.equal(response.body.error, 'Endpoint não encontrado.')
})

test('P1-GEN-18 local: atraso controlado aborta fetch e retorna 504 sem dashboard parcial', async () => {
  const previous = {
    host: config.databricksHost,
    space: config.genieSpaceId,
    timeout: config.genieRequestTimeoutMs,
  }
  config.databricksHost = 'https://workspace.example'
  config.genieSpaceId = 'space-timeout'
  config.genieRequestTimeoutMs = 20
  const fixture = Router()
  fixture.get('/genie-timeout', async (_req, _res, next) => {
    try { await askGenie('Timeout controlado', 'executivo', 'token-ficticio') } catch (error) { next(error) }
  })
  const app = createApp(undefined, { acceptanceFixture: fixture })
  const agent = await demoAgent(app)
  const originalFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = async (_input, init) => {
    requests += 1
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal as AbortSignal
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  }
  try {
    const response = await agent.get('/api/_acceptance/genie-timeout').expect(504)
    assert.equal(response.body.code, 'GENIE_TIMEOUT')
    assert.match(response.body.error, /tempo limite/)
    assert.equal('table' in response.body, false)
    assert.equal('charts' in response.body, false)
    assert.equal('dashboard' in response.body, false)
    assert.equal(requests, 1)
  } finally {
    globalThis.fetch = originalFetch
    config.databricksHost = previous.host
    config.genieSpaceId = previous.space
    config.genieRequestTimeoutMs = previous.timeout
  }
})
