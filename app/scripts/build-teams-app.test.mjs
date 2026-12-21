import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { renderTeamsManifest } from './build-teams-app.mjs'

const template = await readFile(new URL('../teams/manifest.template.json', import.meta.url), 'utf8')
const environment = {
  TEAMS_APP_ID: '11111111-1111-4111-8111-111111111111',
  TEAMS_CLIENT_ID: '22222222-2222-4222-8222-222222222222',
  APP_BASE_URL: 'https://dashboards.example.com',
}

test('preenche manifesto Teams sem incluir segredos', () => {
  const manifest = renderTeamsManifest(template, { ...environment, TEAMS_CLIENT_SECRET: 'nao-incluir' })
  assert.equal(manifest.id, environment.TEAMS_APP_ID)
  assert.equal(manifest.bots[0].botId, environment.TEAMS_CLIENT_ID)
  assert.equal(manifest.developer.websiteUrl, 'https://dashboards.example.com/')
  assert.equal(manifest.bots[0].supportsFiles, false)
  assert.doesNotMatch(JSON.stringify(manifest), /nao-incluir|\{\{/)
})

test('recusa IDs e endpoints inválidos no pacote Teams', () => {
  assert.throws(() => renderTeamsManifest(template, { ...environment, TEAMS_APP_ID: 'id-invalido' }), /TEAMS_APP_ID/)
  assert.throws(() => renderTeamsManifest(template, { ...environment, APP_BASE_URL: 'https://localhost:7100' }), /publicamente acessível/)
  assert.throws(() => renderTeamsManifest(template, { ...environment, APP_BASE_URL: 'http://dashboards.example.com' }), /HTTPS/)
})
