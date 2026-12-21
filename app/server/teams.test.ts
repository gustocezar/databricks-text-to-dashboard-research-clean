import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDashboardRequestCard, buildDashboardRequestUrl, normalizeTeamsQuestion } from './teams'

test('remove menção do bot e normaliza a pergunta recebida do Teams', () => {
  assert.equal(normalizeTeamsQuestion('<at>Dashboard</at>  Compare\n vendas   por região'), 'Compare vendas por região')
  assert.equal(normalizeTeamsQuestion(undefined), '')
})

test('gera deep link com pergunta codificada e origem Teams', () => {
  const url = new URL(buildDashboardRequestUrl('https://dashboards.example.com', 'Compare vendas & meta?'))
  assert.equal(url.origin, 'https://dashboards.example.com')
  assert.equal(url.searchParams.get('question'), 'Compare vendas & meta?')
  assert.equal(url.searchParams.get('source'), 'teams')
})

test('aceita HTTP somente para desenvolvimento em loopback', () => {
  assert.match(buildDashboardRequestUrl('http://localhost:7100', 'vendas por região'), /^http:\/\/localhost:7100\/\?/)
  assert.throws(() => buildDashboardRequestUrl('http://dashboards.example.com', 'vendas por região'), /HTTPS/)
  assert.throws(() => buildDashboardRequestUrl('https://dashboards.example.com/caminho', 'vendas'), /somente a origem/)
  assert.throws(() => buildDashboardRequestUrl('https://dashboards.example.com', 'x'), /entre 3 e 4.000/)
})

test('Adaptive Card contém link de revisão e não declara dashboard já gerado', () => {
  const card = buildDashboardRequestCard('https://dashboards.example.com', 'Vendas por região')
  assert.equal(card.version, '1.5')
  assert.equal(card.body[0].type, 'TextBlock')
  assert.equal(card.actions?.[0].type, 'Action.OpenUrl')
  assert.equal(card.actions?.[0].title, 'Revisar e gerar dashboard')
  assert.match(card.actions?.[0].url || '', /question=Vendas/)
  const serialized = JSON.stringify(card)
  assert.doesNotMatch(serialized, /<html|<script/i)
  assert.doesNotMatch(serialized, /dashboard gerado/i)
})
