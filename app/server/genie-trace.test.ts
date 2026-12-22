import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoDashboard } from './demo'
import { createDashboardEvalEvidence, dashboardEvalFileName, emptyStateForDashboard, extractSqlSources } from '../shared/genie-trace'

test('referências SQL incluem tabelas e views qualificadas e excluem CTEs, funções, comentários e literais', () => {
  const sql = `
    WITH recentes AS (SELECT * FROM raw.events),
    resumo AS (SELECT * FROM recentes JOIN \`catalog\`.\`sales\`.\`orders\` o ON o.id = recentes.id)
    SELECT * FROM resumo
    JOIN analytics.curated.metrics m ON m.id = resumo.id
    JOIN UNNEST(resumo.items) item ON true
    -- JOIN ignored.comment_table ON true
    /* FROM ignored.block_table */
    WHERE note = 'FROM ignored.string_table'
  `
  assert.deepEqual(extractSqlSources(sql), ['raw.events', 'catalog.sales.orders', 'analytics.curated.metrics'])
  assert.deepEqual(extractSqlSources('SELECT * FROM IDENTIFIER(:name)'), [])
})

test('resposta somente textual não promete tabela e consulta tabular mantém orientação adequada', () => {
  const dashboard = createDemoDashboard('Pergunta ampla', 'analitico')
  const textual = {
    ...dashboard,
    source: 'genie' as const,
    narrative: 'Qual domínio você quer analisar?',
    charts: [], table: { columns: [], rows: [] }, sql: [],
    trace: {
      conversationId: 'conv', messageId: 'msg', responseKind: 'text-only' as const,
      attachmentCount: 1, queryAttachmentCount: 0, processedQueryCount: 0,
      textAttachmentCount: 1, externalLinksOnly: false,
    },
  }
  const empty = emptyStateForDashboard(textual)
  assert.equal(empty.title, 'O Genie respondeu sem consultar dados')
  assert.doesNotMatch(empty.description, /Consulte a tabela abaixo/)
  assert.match(empty.description, /não trouxe consulta SQL, tabela ou gráfico/)

  const tabular = { ...textual, rowCount: 1, trace: { ...textual.trace, responseKind: 'query' as const }, table: { columns: ['Categoria'], rows: [['A']] } }
  assert.equal(emptyStateForDashboard(tabular).title, 'Resultado tabular')
  assert.match(emptyStateForDashboard(tabular).description, /Consulte a tabela e o SQL gerado/)

  const queryEmpty = { ...tabular, rowCount: 0, table: { columns: ['Categoria'], rows: [] } }
  const queryEmptyState = emptyStateForDashboard(queryEmpty)
  assert.equal(queryEmptyState.title, 'Consulta concluída sem linhas')
  assert.match(queryEmptyState.description, /zero linhas/)
  assert.match(queryEmptyState.description, /não equivale a valor zero/)
  assert.doesNotMatch(queryEmptyState.description, /retornou dados/)
  assert.deepEqual(createDashboardEvalEvidence(queryEmpty).result.emptyState, queryEmptyState)
})

test('evidência de eval preserva rastreabilidade e SQL mas não copia linhas ou valores de KPIs', () => {
  const dashboard = createDemoDashboard('Resultado confidencial', 'executivo')
  const evidence = createDashboardEvalEvidence({
    ...dashboard,
    source: 'genie', conversationId: 'conv',
    trace: {
      conversationId: 'conv', messageId: 'msg', responseKind: 'query',
      attachmentCount: 1, queryAttachmentCount: 1, processedQueryCount: 1,
      textAttachmentCount: 0, externalLinksOnly: false,
    },
    sql: [{ title: 'Consulta', query: 'SELECT * FROM catalog.schema.table', sources: ['catalog.schema.table'] }],
  }, '2026-12-21T20:00:00.000Z')
  const serialized = JSON.stringify(evidence)
  assert.equal(evidence.exportedAt, '2026-12-21T20:00:00.000Z')
  assert.equal(evidence.result.trace?.messageId, 'msg')
  assert.equal(evidence.result.table.incorporatedRowCount, dashboard.table.rows.length)
  assert.equal(evidence.assessment.status, 'pending')
  assert.match(serialized, /catalog\.schema\.table/)
  assert.equal(serialized.includes(JSON.stringify(dashboard.table.rows)), false)
  assert.equal('kpis' in evidence.result, false)
  assert.match(evidence.privacyNotice, /Não contém as linhas da tabela/)
})

test('nome da evidência é legível e seguro para download', () => {
  assert.equal(dashboardEvalFileName('Análise de outliers'), 'analise-de-outliers.eval.json')
  assert.equal(dashboardEvalFileName('../../..'), 'dashboard.eval.json')
})
