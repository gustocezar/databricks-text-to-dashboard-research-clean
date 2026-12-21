import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'

process.env.TEAMS_CLIENT_ID = '22222222-2222-4222-8222-222222222222'
process.env.TEAMS_CLIENT_SECRET = 'segredo-sintetico-somente-teste'
process.env.TEAMS_TENANT_ID = '33333333-3333-4333-8333-333333333333'
process.env.TEAMS_DASHBOARD_URL = 'https://dashboards.example.com'

const { createApp } = await import('./app')
const { createTeamsRouter } = await import('./teams')

test('endpoint Teams usa autenticação do SDK sem bloquear as rotas do aplicativo', async () => {
  const teams = await createTeamsRouter()
  const app = createApp(teams)

  const health = await request(app).get('/api/health')
  assert.equal(health.status, 200)

  const unauthenticated = await request(app).post('/api/messages').send({ type: 'message', text: 'Vendas por região' })
  assert.equal(unauthenticated.status, 401)
})
