import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRuntimeHost } from './runtime-host'

test('normaliza o host sem protocolo fornecido pelo Databricks Apps', () => {
  assert.equal(
    normalizeRuntimeHost('dbc-00000000-0000.cloud.databricks.com', true),
    'https://dbc-00000000-0000.cloud.databricks.com',
  )
})

test('preserva hosts HTTPS válidos e remove somente a barra final', () => {
  assert.equal(
    normalizeRuntimeHost('https://dbc-00000000-0000.cloud.databricks.com/', false),
    'https://dbc-00000000-0000.cloud.databricks.com',
  )
  assert.equal(normalizeRuntimeHost(undefined, true), undefined)
})

test('continua rejeitando protocolos, caminhos e credenciais inseguros', () => {
  for (const host of [
    'dbc-00000000-0000.cloud.databricks.com',
    'http://dbc-00000000-0000.cloud.databricks.com',
    'https://dbc-00000000-0000.cloud.databricks.com/genie',
    'https://dbc-00000000-0000.cloud.databricks.com/?o=123',
    'https://user@dbc-00000000-0000.cloud.databricks.com',
  ]) {
    assert.throws(() => normalizeRuntimeHost(host, false), /DATABRICKS_HOST/)
  }
  assert.throws(
    () => normalizeRuntimeHost('dbc-00000000-0000.cloud.databricks.com/genie', true),
    /DATABRICKS_HOST/,
  )
})
