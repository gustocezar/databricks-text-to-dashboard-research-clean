import test from 'node:test'
import assert from 'node:assert/strict'
import { config } from './config'
import { askGenie } from './genie'

config.databricksHost = 'https://workspace.example'
config.genieSpaceId = 'space-1'
config.genieTimeoutMs = 5_000

async function generateRows(rowCount: number, manifestTruncated = false, more: { total?: number; result?: Record<string, unknown> } = {}) {
  const originalFetch = globalThis.fetch
  const rows = Array.from({ length: rowCount }, (_, index) => [`Região ${index + 1}`, index + 1])
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.endsWith('/start-conversation')) return new Response(JSON.stringify({
      conversation_id: 'conv-limits', message_id: 'msg-limits', status: 'COMPLETED',
      attachments: [{ attachment_id: 'att-limits', query: { title: 'Receita por região', query: 'SELECT region, SUM(value) AS revenue FROM sales GROUP BY region', description: 'Receita agregada' } }],
    }), { status: 200 })
    if (url.endsWith('/query-result')) return new Response(JSON.stringify({
      statement_response: {
        status: { state: 'SUCCEEDED' },
        manifest: { schema: { columns: [{ name: 'region', type_name: 'STRING' }, { name: 'revenue', type_name: 'DOUBLE' }] }, total_row_count: more.total ?? rowCount, truncated: manifestTruncated },
        result: { data_array: rows, ...more.result },
      },
    }), { status: 200 })
    throw new Error(`URL inesperada: ${url}`)
  }
  try {
    return await askGenie('Receita por região', 'comercial', 'user-token')
  } finally {
    globalThis.fetch = originalFetch
  }
}

test('limites de 200 e 1.000 linhas truncam e identificam o recorte incorporado', async () => {
  const originalLimit = config.maxResultRows
  try {
    for (const limit of [200, 1_000]) {
      config.maxResultRows = limit
      const dashboard = await generateRows(limit + 1)
      assert.equal(dashboard.table.rows.length, limit)
      assert.equal(dashboard.rowCount, limit + 1)
      assert.equal(dashboard.truncated, true)
      assert.match(dashboard.kpis[0]?.delta || '', /resultado truncado/)
      assert.match(dashboard.kpis[0]?.delta || '', new RegExp(`${limit} valores incorporados`))
    }
  } finally {
    config.maxResultRows = originalLimit
  }
})

test('resultado que chega em partes não passa por completo', async () => {
  for (const more of [{ result: { next_chunk_index: 1 } }, { total: 5 }]) for (const rows of [1, 2]) {
    const dashboard = await generateRows(rows, false, more)
    assert.equal(dashboard.truncated, true)
    assert.match(dashboard.kpis[0]!.delta!, /resultado truncado/)
  }
  // As linhas ficaram em links externos: não é o mesmo que não haver linhas.
  const linked = await generateRows(0, false, { total: 5, result: { external_links: [{}] } })
  assert.equal(linked.kpis[0]!.delta, 'As linhas não foram incorporadas')
  const whole = await generateRows(2)
  assert.equal(whole.truncated, false)
  assert.doesNotMatch(whole.kpis[0]!.delta!, /truncado/)
})

test('truncamento informado pela origem é preservado mesmo abaixo do limite local', async () => {
  const originalLimit = config.maxResultRows
  try {
    config.maxResultRows = 200
    const dashboard = await generateRows(2, true)
    assert.equal(dashboard.table.rows.length, 2)
    assert.equal(dashboard.truncated, true)
    assert.match(dashboard.kpis[0]?.delta || '', /resultado truncado/)
  } finally {
    config.maxResultRows = originalLimit
  }
})
