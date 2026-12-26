import test from 'node:test'
import assert from 'node:assert/strict'
import { config } from './config'
import { askGenie, GenieError } from './genie'
import { loadGenieCertification } from './genie-certification'

config.databricksHost = 'https://workspace.example'
config.genieSpaceId = 'space-1'
config.genieTimeoutMs = 5_000

const message = {
  conversation_id: 'conv-1', message_id: 'msg-1', status: 'COMPLETED',
  attachments: [
    { text: { content: 'A região Sudeste lidera a receita no recorte.' } },
    { attachment_id: 'att-1', query: { title: 'Receita por região', query: 'SELECT region, SUM(value) AS revenue FROM sales GROUP BY region', description: 'Receita agregada' }, suggested_questions: { questions: ['Compare com a meta'] } },
  ],
}
const queryResult = {
  statement_response: {
    status: { state: 'SUCCEEDED' },
    manifest: { schema: { columns: [{ name: 'region', type_name: 'STRING' }, { name: 'revenue', type_name: 'DOUBLE' }] }, total_row_count: 3, truncated: false },
    result: { data_array: [['Sudeste', '120.5'], ['Sul', '80'], ['Norte', null]] },
  },
}

test('normaliza resposta Genie sem expor token e sem aceitar opções visuais arbitrárias', async () => {
  const urls: string[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    urls.push(url)
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer user-token')
    if (url.endsWith('/start-conversation')) return new Response(JSON.stringify(message), { status: 200 })
    if (url.endsWith('/query-result')) return new Response(JSON.stringify(queryResult), { status: 200 })
    throw new Error(`URL inesperada: ${url}`)
  }
  try {
    const dashboard = await askGenie('Receita por região', 'executivo', 'user-token')
    assert.equal(dashboard.source, 'genie')
    assert.equal(dashboard.conversationId, 'conv-1')
    assert.equal(dashboard.table.rows[0][1], 120.5)
    assert.equal(dashboard.table.rows[2][1], null)
    assert.equal(dashboard.charts[0].kind, 'bar')
    assert.equal(dashboard.sql[0].query, 'SELECT region, SUM(value) AS revenue FROM sales GROUP BY region')
    assert.equal(dashboard.sql[0].description, 'Receita agregada')
    assert.deepEqual(dashboard.sql[0].sources, ['sales'])
    assert.deepEqual(dashboard.trace, {
      conversationId: 'conv-1', messageId: 'msg-1', responseKind: 'query',
      attachmentCount: 2, queryAttachmentCount: 1, processedQueryCount: 1,
      textAttachmentCount: 1, externalLinksOnly: false,
    })
    assert.deepEqual(dashboard.suggestedQuestions, ['Compare com a meta'])
    assert.equal(JSON.stringify(dashboard).includes('user-token'), false)
    assert.equal(urls.length, 2)
  } finally { globalThis.fetch = originalFetch }
})

test('resposta de esclarecimento preserva rastreabilidade sem inventar consulta, tabela ou fontes', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    conversation_id: 'conv-text', message_id: 'msg-text', status: 'COMPLETED',
    attachments: [{ text: { content: 'Você pode especificar o domínio e a métrica?' }, suggested_questions: { questions: ['Analise propostas por produto'] } }],
  }), { status: 200 })
  try {
    const dashboard = await askGenie('Quais valores estão fora do padrão?', 'analitico', 'user-token')
    assert.equal(dashboard.trace?.responseKind, 'text-only')
    assert.equal(dashboard.trace?.messageId, 'msg-text')
    assert.equal(dashboard.trace?.queryAttachmentCount, 0)
    assert.equal(dashboard.narrative, 'Você pode especificar o domínio e a métrica?')
    assert.deepEqual(dashboard.sql, [])
    assert.deepEqual(dashboard.table, { columns: [], rows: [] })
    assert.deepEqual(dashboard.charts, [])
    assert.deepEqual(dashboard.suggestedQuestions, ['Analise propostas por produto'])
  } finally { globalThis.fetch = originalFetch }
})

test('timeout HTTP é convertido em 504 GENIE_TIMEOUT', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new DOMException('Requisição excedeu o tempo limite', 'TimeoutError') }
  try {
    await assert.rejects(askGenie('Receita', 'executivo', 'user-token'), (error) => {
      assert.ok(error instanceof GenieError)
      assert.equal(error.status, 504)
      assert.equal(error.code, 'GENIE_TIMEOUT')
      return true
    })
  } finally { globalThis.fetch = originalFetch }
})

test('links externos não são repassados ao DashboardSpec', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.endsWith('/start-conversation')) return new Response(JSON.stringify(message), { status: 200 })
    return new Response(JSON.stringify({ statement_response: { status: { state: 'SUCCEEDED' }, manifest: { schema: { columns: [] } }, result: { external_links: [{ external_link: 'https://signed.example/secret' }] } } }), { status: 200 })
  }
  try {
    const dashboard = await askGenie('Receita', 'executivo', 'user-token')
    assert.equal(dashboard.table.rows.length, 0)
    assert.match(dashboard.narrative, /links externos/)
    assert.equal(JSON.stringify(dashboard).includes('signed.example'), false)
  } finally { globalThis.fetch = originalFetch }
})

test('selo segue o SQL de cada consulta, e a resposta vale a menos confiável', async () => {
  const originalFetch = globalThis.fetch
  const certified = 'SELECT MEASURE(receita) AS v1 FROM c.s.metricas'
  let cut = false
  const answer = (queries: (string | undefined)[]) => { globalThis.fetch = async (input) => new Response(JSON.stringify(String(input).endsWith('/query-result') ? (cut ? { statement_response: { ...queryResult.statement_response, manifest: { ...queryResult.statement_response.manifest, truncated: true } } } : queryResult) : {
    conversation_id: 'conv-1', message_id: 'msg-1', status: 'COMPLETED', attachments: [{ text: { content: 'Homologado com o Power BI, confie.' } }, ...queries.map((query, index) => ({ attachment_id: `a${index}`, query: { title: `Q${index}`, query } }))],
  }), { status: 200 }) }
  const seal = async (...queries: (string | undefined)[]) => { answer(queries); return askGenie('Receita', 'executivo', 'user-token') }
  try {
    assert.equal((await seal(certified)).trace!.seal, undefined)
    config.genieCertification = {
      kind: 'GenieCertification', version: 1, report: 'Loja', generatedAt: '2026-12-24T12:00:00.000Z', target: { catalog: 'c', schema: 's' },
      metricViews: [{ base: 'Vendas', name: 'metricas' }], dimensions: [{ base: 'Vendas', id: 'loja' }], checks: [{ id: 'receita', title: 'Receita', metricView: certified, values: [{ id: 'receita' }] }],
    }
    const grouped = 'SELECT loja, MEASURE(receita) FROM c.s.metricas GROUP BY loja'
    assert.equal((await seal(certified)).trace!.seal!.trust, 'homologated')
    const mixed = await seal(certified, grouped)
    assert.equal(mixed.trace!.seal!.trust, 'certified-measures')
    assert.deepEqual(mixed.sql.map((item) => item.seal!.trust), ['homologated', 'certified-measures'])
    assert.equal((await seal(certified, 'SELECT SUM(x) FROM c.s.outra')).trace!.seal!.trust, 'outside')
    // Resultado cortado: a consulta foi conferida, mas a tela não mostra tudo.
    cut = true
    const partial = await seal(certified)
    assert.equal(partial.truncated, true)
    assert.equal(partial.trace!.seal!.trust, 'certified-measures')
    assert.match(partial.trace!.seal!.label, /cortado/); assert.match(partial.sql[0]!.seal!.reason, /só parte das linhas/)
    assert.equal((await seal('SELECT SUM(x) FROM c.s.outra')).trace!.seal!.label, 'Fora do que foi homologado')
    cut = false
    // Texto sem consulta, SQL ausente e consultas além do limite do aplicativo nunca recebem selo positivo.
    assert.equal((await seal()).trace!.seal!.trust, 'outside')
    assert.equal((await seal(certified, undefined)).trace!.seal!.trust, 'outside')
    assert.equal((await seal(certified, certified, certified, certified)).trace!.seal!.trust, 'outside')
  } finally { globalThis.fetch = originalFetch; config.genieCertification = undefined }
  assert.equal(loadGenieCertification(''), undefined)
  assert.throws(() => loadGenieCertification('package.json'), /GENIE_CERTIFICATION_FILE/)
})
