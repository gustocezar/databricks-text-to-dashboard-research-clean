import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { readFileSync } from 'node:fs'
import type { NextFunction, Request, Response } from 'express'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { generateOfflineHtml } from '../src/lib/offline-html'

process.env.NODE_ENV = 'test'
process.env.DEMO_MODE = 'true'
process.env.SESSION_SECRET = 'test-only-secret-with-more-than-32-characters'
const { createApp, apiErrorHandler } = await import('./app')
const { config } = await import('./config')
const { OAuthSessionError } = await import('./oauth')
const app = createApp()
const origin = 'http://localhost:7100'

async function demoAgent() {
  const agent = request.agent(app)
  const response = await agent.post('/api/auth/demo').set('Origin', origin).expect(200)
  assert.equal(response.body.authenticated, true)
  assert.equal(response.body.mode, 'demo')
  assert.match(response.headers['set-cookie'][0], /HttpOnly/)
  assert.match(response.headers['set-cookie'][0], /SameSite=Lax/)
  assert.equal(JSON.stringify(response.body).includes('accessToken'), false)
  return agent
}

test('sessão anônima não expõe configuração sensível e bloqueia geração', async () => {
  const session = await request(app).get('/api/auth/session').expect(200)
  assert.equal(session.body.authenticated, false)
  assert.equal('databricksClientSecret' in session.body, false)
  assert.equal(session.body.defaultBrand.colors.primary, '#2563eb')
  assert.equal('accessToken' in session.body, false)
  await request(app).post('/api/dashboards/generate').set('Origin', origin).send({ question: 'Vendas por região', modelId: 'executivo' }).expect(401)
  await request(app).get('/api/dashboards/export-runtime').expect(401)
  await request(app).post('/api/powerbi/import?filename=relatorio.pbit').set('Origin', origin).send('conteudo').expect(401)
  await request(app).post('/api/powerbi/project?filename=relatorio.pbix').set('Origin', origin).send('conteudo').expect(401)
})

test('duas sessões demo são independentes e cookies não compartilham tokens', async () => {
  const first = await demoAgent()
  const second = await demoAgent()
  const firstSession = await first.get('/api/auth/session').expect(200)
  const secondSession = await second.get('/api/auth/session').expect(200)
  assert.equal(firstSession.body.user.id, 'demo-user')
  assert.equal(secondSession.body.user.id, 'demo-user')
  await first.post('/api/auth/logout').set('Origin', origin).expect(204)
  await first.get('/api/auth/session').expect(200).expect((response) => assert.equal(response.body.authenticated, false))
  await second.get('/api/auth/session').expect(200).expect((response) => assert.equal(response.body.authenticated, true))
})

test('origem cruzada é rejeitada em mutações', async () => {
  await request(app).post('/api/auth/demo').set('Origin', 'https://attacker.example').expect(403)
})

test('recomendação retorna três modelos e uma recomendação inicial', async () => {
  const agent = await demoAgent()
  const response = await agent.post('/api/dashboards/recommend').set('Origin', origin).send({ question: 'Mostre despesas, EBITDA e orçamento financeiro' }).expect(200)
  assert.equal(response.body.models.length, 3)
  assert.equal(response.body.models[0].id, 'financeiro')
  assert.equal(response.body.models[0].recommended, true)
})

test('todos os seis modelos produzem DashboardSpec válido e sintético', async () => {
  const agent = await demoAgent()
  for (const modelId of ['executivo', 'comercial', 'operacional', 'analitico', 'financeiro', 'governanca']) {
    const response = await agent.post('/api/dashboards/generate').set('Origin', origin).send({ question: 'Analise o resultado', modelId }).expect(200)
    assert.equal(response.body.kind, 'DashboardSpec')
    assert.equal(response.body.source, 'synthetic')
    assert.equal(response.body.modelId, modelId)
    assert.equal(response.body.charts.length, 3)
    assert.equal(response.body.table.rows.length > 0, true)
    assert.equal(JSON.stringify(response.body).includes('accessToken'), false)
  }
})

test('modelo desconhecido, pergunta curta e conversa arbitrária são bloqueados', async () => {
  const agent = await demoAgent()
  await agent.post('/api/dashboards/generate').set('Origin', origin).send({ question: 'ab', modelId: 'executivo' }).expect(400)
  await agent.post('/api/dashboards/generate').set('Origin', origin).send({ question: 'Vendas por região', modelId: 'qualquer' }).expect(400)
  await agent.post('/api/dashboards/generate').set('Origin', origin).send({ question: 'Continue', modelId: 'executivo', conversationId: 'conversa-de-outro-usuario' }).expect(403)
})


test('fluxo genérico texto → modelos → dashboard → runtime → HTML interativo', async () => {
  const agent = await demoAgent()
  const question = 'Compare orçamento, despesas e EBITDA financeiro'
  const recommendation = await agent.post('/api/dashboards/recommend').set('Origin', origin).send({ question }).expect(200)
  const modelId = recommendation.body.models[0].id
  assert.equal(modelId, 'financeiro')

  const dashboard = await agent.post('/api/dashboards/generate').set('Origin', origin).send({ question, modelId }).expect(200)
  assert.equal(dashboard.body.kind, 'DashboardSpec')
  assert.equal(dashboard.body.charts.length, 3)

  const runtime = await agent.get('/api/dashboards/export-runtime').expect(200)
  assert.match(runtime.body.runtime, /OfflineDashboard/)
  assert.match(runtime.body.license, /Apache License/)
  const html = generateOfflineHtml(dashboard.body, runtime.body.runtime, runtime.body.license)
  assert.match(html, /id="dashboard-data"/)
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /Resultado e variação orçamentária/)
  assert.equal(JSON.stringify(dashboard.body).includes('accessToken'), false)
})


test('importação Power BI exige sessão, preserva origem e retorna contrato estrutural', async () => {
  const agent = await demoAgent()
  const archive = zipSync({
    'DataModelSchema': strToU8(JSON.stringify({ model: { name: 'Modelo API', tables: [{ name: 'Vendas', columns: [], measures: [], partitions: [] }] } })),
    'Report/definition/pages/p1/page.json': strToU8(JSON.stringify({ name: 'p1', displayName: 'Resumo', width: 1280, height: 720 })),
  })
  const response = await agent.post('/api/powerbi/import?filename=relatorio.pbit')
    .set('Origin', origin).set('Content-Type', 'application/octet-stream').send(Buffer.from(archive)).expect(200)
  assert.equal(response.body.kind, 'PowerBIReportSpec')
  assert.equal(response.body.containsData, false)
  assert.equal(response.body.summary.pages, 1)
  assert.equal(response.body.summary.tables, 1)
  assert.equal(response.body.assessment.kind, 'PowerBIMigrationAssessment')
  assert.equal(response.body.assessment.baselineId.length, 16)
  assert.equal(JSON.stringify(response.body).includes('accessToken'), false)
})

test('PBIX enviado volta como projeto PBIP editável', async () => {
  const agent = await demoAgent()
  const pbix = readFileSync(new URL('../fixtures/powerbi-pbix/LojaFicticia.pbix', import.meta.url))
  const response = await agent.post('/api/powerbi/project?filename=LojaFicticia.pbix').set('Origin', origin).set('Content-Type', 'application/octet-stream')
    .send(pbix).buffer(true).parse((res, done) => { const chunks: Buffer[] = []; res.on('data', (chunk: Buffer) => chunks.push(chunk)); res.on('end', () => done(null, Buffer.concat(chunks))) }).expect(200)
  assert.match(response.headers['content-disposition'], /LojaFicticia - replica\.zip/)
  assert.ok('LojaFicticia - replica.pbip' in unzipSync(new Uint8Array(response.body)))
  const refused = await agent.post('/api/powerbi/project?filename=notas.txt').set('Origin', origin).set('Content-Type', 'application/octet-stream').send(pbix).expect(415)
  assert.equal(refused.body.code, 'POWERBI_EXTENSION_INVALID')
})

test('link Power BI valida destino e não finge autenticação Microsoft', async () => {
  const agent = await demoAgent()
  await agent.post('/api/powerbi/online').set('Origin', origin).send({ url: 'https://example.com/relatorio' }).expect(400)
  const response = await agent.post('/api/powerbi/online').set('Origin', origin).send({ url: 'https://app.powerbi.com/groups/me/reports/example' }).expect(501)
  assert.equal(response.body.code, 'POWERBI_ONLINE_NOT_CONFIGURED')
  assert.match(response.body.error, /OAuth Microsoft/)
})


test('JSON acima de 16 KB não é confundido com arquivo Power BI acima de 100 MB', async () => {
  const agent = await demoAgent()
  const response = await agent.post('/api/dashboards/generate').set('Origin', origin)
    .send({ question: 'a'.repeat(17 * 1024), modelId: 'executivo' }).expect(413)
  assert.equal(response.body.code, 'REQUEST_BODY_TOO_LARGE')
  assert.match(response.body.error, /16 KB/)
})

test('falha tipada de refresh OAuth retorna 401 SESSION_EXPIRED', () => {
  let status = 0
  let payload: Record<string, unknown> = {}
  const req = { method: 'POST', path: '/api/dashboards/generate' } as Request
  const res = {
    status(code: number) { status = code; return this },
    json(body: Record<string, unknown>) { payload = body; return this },
  } as unknown as Response
  apiErrorHandler(new OAuthSessionError(), req, res, (() => {}) as NextFunction)
  assert.equal(status, 401)
  assert.equal(payload.code, 'SESSION_EXPIRED')
})

test('erro 500 em produção gera log sanitizado sem mensagem, corpo ou headers', () => {
  const previousProduction = config.production
  const previousConsoleError = console.error
  const logs: string[] = []
  config.production = true
  console.error = (...values: unknown[]) => { logs.push(values.join(' ')) }
  let status = 0
  let payload: Record<string, unknown> = {}
  const req = { method: 'POST', path: '/api/exemplo' } as Request
  const res = {
    status(code: number) { status = code; return this },
    json(body: Record<string, unknown>) { payload = body; return this },
  } as unknown as Response
  try {
    apiErrorHandler(new Error('detalhe interno que não deve ir ao log'), req, res, (() => {}) as NextFunction)
  } finally {
    config.production = previousProduction
    console.error = previousConsoleError
  }
  assert.equal(status, 500)
  assert.equal(payload.code, 'INTERNAL_ERROR')
  assert.equal(logs.length, 1)
  assert.match(logs[0]!, /POST \/api\/exemplo \| Error/)
  assert.doesNotMatch(logs[0]!, /detalhe interno|Authorization|question/)
})

test('AF-05: recomendação não impõe o modelo e a escolha humana é preservada', async () => {
  const agent = await demoAgent()
  const question = 'Compare realizado versus orçamento e margem EBITDA'
  const recommendation = await agent.post('/api/dashboards/recommend').set('Origin', origin).send({ question }).expect(200)
  assert.equal(recommendation.body.models[0].id, 'financeiro')
  const dashboard = await agent.post('/api/dashboards/generate').set('Origin', origin).send({ question, modelId: 'governanca' }).expect(200)
  assert.equal(dashboard.body.modelId, 'governanca')
  assert.equal(dashboard.body.question, question)
})
