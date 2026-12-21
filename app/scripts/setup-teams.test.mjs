import test from 'node:test'
import assert from 'node:assert/strict'
import { publicHttpsOrigin, readCliCredentials } from './setup-teams.mjs'

test('assistente Teams exige origem HTTPS pública sem caminho', () => {
  assert.equal(publicHttpsOrigin('https://dashboards.example.com/'), 'https://dashboards.example.com')
  assert.throws(() => publicHttpsOrigin('http://dashboards.example.com'), /HTTPS/)
  assert.throws(() => publicHttpsOrigin('https://localhost:7100'), /URL HTTPS pública/)
  assert.throws(() => publicHttpsOrigin('https://dashboards.example.com/api'), /sem caminho/)
})

test('lê credenciais do CLI sem incluí-las em retorno de log ou manifesto', () => {
  const credentials = readCliCredentials('CLIENT_ID="client-id"\nCLIENT_SECRET="secret-value"\nTENANT_ID="tenant-id"\n')
  assert.deepEqual(credentials, { clientId: 'client-id', clientSecret: 'secret-value', tenantId: 'tenant-id' })
  assert.throws(() => readCliCredentials('CLIENT_ID="somente-id"\n'), /não contém/)
})
