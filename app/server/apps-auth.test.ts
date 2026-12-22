import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'

process.env.NODE_ENV = 'test'
process.env.DATABRICKS_APPS_MODE = 'true'
process.env.DATABRICKS_APP_URL = 'https://app.example'
process.env.DATABRICKS_HOST = 'https://workspace.example'
process.env.DATABRICKS_GENIE_SPACE_ID = 'space-1'
process.env.DEMO_MODE = 'false'
process.env.DATABRICKS_STARTER_QUESTIONS = JSON.stringify([
  'Quais são os cinco produtos com maior receita de vendas?',
  'Quais são as cinco franquias com maior receita de vendas?',
  'Quais são os cinco clientes que geraram maior receita em compras?',
  'Qual é a receita total de vendas por trimestre para os produtos?',
])
process.env.SESSION_SECRET = 'test-only-secret-with-more-than-32-characters'

const { createApp } = await import('./app')
const app = createApp()
const origin = 'https://app.example'
const forwardedIdentity = {
  'x-forwarded-access-token': 'apps-user-token',
  'x-forwarded-user': 'user-123',
  'x-forwarded-preferred-username': 'analista@example.com',
  'x-forwarded-email': 'analista@example.com',
}

test('modo Apps sem headers da plataforma permanece anônimo', async () => {
  const response = await request(app).get('/api/auth/session').expect(200)
  assert.equal(response.body.authenticated, false)
  assert.equal(response.body.appsMode, true)
  assert.equal(response.body.databricksConfigured, true)
  assert.equal(JSON.stringify(response.body).includes('apps-user-token'), false)
})

test('headers do Apps autenticam a requisição sem expor o token', async () => {
  const response = await request(app).get('/api/auth/session').set(forwardedIdentity).expect(200)
  assert.equal(response.body.authenticated, true)
  assert.equal(response.body.appsMode, true)
  assert.equal(response.body.mode, 'databricks')
  assert.equal(response.body.user.id, 'user-123')
  assert.equal(response.body.user.email, 'analista@example.com')
  assert.equal(response.body.starterQuestions.length, 4)
  assert.match(response.body.starterQuestions[0], /produtos/)
  assert.equal('accessToken' in response.body, false)
  assert.equal(JSON.stringify(response.body).includes('apps-user-token'), false)
})

test('runtime de exportação aceita a identidade encaminhada e não devolve o token', async () => {
  const response = await request(app).get('/api/dashboards/export-runtime').set(forwardedIdentity).expect(200)
  assert.match(response.body.runtime, /OfflineDashboard/)
  assert.equal(JSON.stringify(response.body).includes('apps-user-token'), false)
})

test('login OAuth local é desativado no modo Apps', async () => {
  const response = await request(app).get('/api/auth/login').expect(409)
  assert.equal(response.body.code, 'APPS_MANAGED_AUTH')
})

test('Genie recebe o token por requisição e a sessão não o persiste', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  let requestedUrl = ''
  let authorization = ''
  globalThis.fetch = async (input, init) => {
    requestedUrl = String(input)
    authorization = new Headers(init?.headers).get('authorization') || ''
    return Response.json({
      conversation_id: 'conversation-1',
      message_id: 'message-1',
      status: 'COMPLETED',
      attachments: [{ text: { content: 'Resultado simulado sem acessar um workspace.' } }],
    })
  }

  const agent = request.agent(app)
  const dashboard = await agent.post('/api/dashboards/generate')
    .set('Origin', origin)
    .set(forwardedIdentity)
    .send({ question: 'Mostre o resultado por região', modelId: 'executivo' })
    .expect(200)

  assert.equal(requestedUrl, 'https://workspace.example/api/2.0/genie/spaces/space-1/start-conversation')
  assert.equal(authorization, 'Bearer apps-user-token')
  assert.equal(dashboard.body.source, 'genie')
  assert.equal(dashboard.body.conversationId, 'conversation-1')
  assert.equal(JSON.stringify(dashboard.body).includes('apps-user-token'), false)

  const withoutHeaders = await agent.get('/api/auth/session').expect(200)
  assert.equal(withoutHeaders.body.authenticated, false)
  assert.equal(JSON.stringify(withoutHeaders.body).includes('apps-user-token'), false)

  const previousUrl = requestedUrl
  const switchedIdentity = await agent.post('/api/dashboards/generate')
    .set('Origin', origin)
    .set({ ...forwardedIdentity, 'x-forwarded-user': 'user-456' })
    .send({ question: 'Continue a análise', modelId: 'executivo', conversationId: 'conversation-1' })
    .expect(403)
  assert.equal(switchedIdentity.body.code, 'CONVERSATION_FORBIDDEN')
  assert.equal(requestedUrl, previousUrl)
})
