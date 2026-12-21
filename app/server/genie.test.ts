import test from 'node:test'
import assert from 'node:assert/strict'
import { config } from './config'
import { askGenie } from './genie'

config.databricksHost = 'https://workspace.example'
config.genieSpaceId = 'space-1'
config.genieTimeoutMs = 5_000

const message = {
  conversation_id: 'conv-1', message_id: 'msg-1', status: 'COMPLETED',
  attachments: [
    { text: { content: 'A região Sudeste lidera a receita no recorte.' } },
    { attachment_id: 'att-1', query: { title: 'Receita por região', query: 'SELECT region, revenue FROM sales', description: 'Receita agregada' }, suggested_questions: { questions: ['Compare com a meta'] } },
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
    assert.equal(dashboard.sql[0].query, 'SELECT region, revenue FROM sales')
    assert.deepEqual(dashboard.suggestedQuestions, ['Compare com a meta'])
    assert.equal(JSON.stringify(dashboard).includes('user-token'), false)
    assert.equal(urls.length, 2)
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
