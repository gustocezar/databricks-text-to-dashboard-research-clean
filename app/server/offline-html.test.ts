import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoDashboard } from './demo'
import { createDashboardVariant } from '../shared/dashboard-variants'
import { dashboardFileName, generateOfflineHtml } from '../src/lib/offline-html'

test('HTML offline serializa dados sem permitir fechamento de script e bloqueia rede', () => {
  const dashboard = createDemoDashboard('Teste de exportação', 'financeiro')
  dashboard.narrative = '</script><script>globalThis.comprometido=true</script>'
  dashboard.table.rows[0][0] = '<img src=https://attacker.example/x>'
  const html = generateOfflineHtml(dashboard, '/* runtime controlado */', 'Apache License 2.0')
  const payload = html.match(/<script id="dashboard-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(payload)
  assert.equal(payload.includes('</script>'), false)
  assert.equal(payload.includes('<script'), false)
  assert.equal(payload.includes('<img'), false)
  assert.ok(payload.includes('\\u003c/script\\u003e'))
  assert.equal(JSON.parse(payload).narrative, dashboard.narrative)
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /default-src 'none'/)
  assert.match(html, /Apache License 2.0/)
  assert.match(html, /\/\* runtime controlado \*\//)
})

test('HTML offline incorpora logo, paleta e regras da marca sem recursos externos', () => {
  const dashboard = createDemoDashboard('Teste da marca', 'comercial')
  const brand = {
    organization: 'Empresa <segura>',
    logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    colors: { primary: '#123456', secondary: '#654321', background: '#FEFEFE', text: '#102030', chart: ['#010203', '#040506', '#070809', '#0A0B0C', '#0D0E0F', '#101112'] as [string, string, string, string, string, string] },
    guidelines: 'Regra <b>sem HTML</b>\nSegunda linha',
  }
  const html = generateOfflineHtml(dashboard, '/* runtime controlado */', 'Apache License 2.0', brand)
  const payload = html.match(/<script id="brand-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(payload)
  assert.equal(JSON.parse(payload).organization, brand.organization)
  assert.equal(JSON.parse(payload).logoDataUrl, brand.logoDataUrl)
  assert.equal(payload.includes('<script'), false)
  assert.equal(payload.includes('<img'), false)
  assert.match(html, /--brand-primary: #123456/)
  assert.match(html, /img-src data:/)
  assert.doesNotMatch(html, /img-src[^;]*https?:/)
})

test('nome do download é legível, limitado e sem caracteres de caminho', () => {
  assert.equal(dashboardFileName('Resultado e variação orçamentária'), 'resultado-e-variacao-orcamentaria.html')
  assert.equal(dashboardFileName('Resultado e variação orçamentária', 'financeiro'), 'resultado-e-variacao-orcamentaria-financeiro.html')
  assert.equal(dashboardFileName('../../..'), 'dashboard.html')
  assert.equal(dashboardFileName('x'.repeat(120)).length, 85)
  assert.equal(dashboardFileName('x'.repeat(120), 'governanca').length, 85)
})

test('HTML da variante conserva os dados canônicos e identifica o modelo escolhido', () => {
  const original = createDemoDashboard('Resultado e variação orçamentária', 'financeiro')
  original.trace = {
    conversationId: 'conversation-123', messageId: 'message-123', responseKind: 'query',
    attachmentCount: 1, queryAttachmentCount: 1, processedQueryCount: 1,
    textAttachmentCount: 0, externalLinksOnly: false,
  }
  const variant = createDashboardVariant(original, 'comercial')
  const html = generateOfflineHtml(variant, '/* runtime controlado */', 'Apache License 2.0')
  const payload = html.match(/<script id="dashboard-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(payload)
  const exported = JSON.parse(payload)
  assert.equal(exported.modelId, 'comercial')
  assert.deepEqual(exported.table, original.table)
  assert.deepEqual(exported.kpis, original.kpis)
  assert.deepEqual(exported.sql, original.sql)
  assert.equal(exported.narrative, original.narrative)
  assert.equal(exported.generatedAt, original.generatedAt)
  assert.equal(exported.conversationId, original.conversationId)
  assert.deepEqual(exported.trace, original.trace)
})
