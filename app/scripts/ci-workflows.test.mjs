import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const workflow = (name) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8')

test('workflow do Graph Engine separa executável e argumento do validador JSON Schema', () => {
  const source = workflow('experimentos-graph-engine.yml')
  assert.match(source, /run: \|\s*\n\s*"\$RUNNER_TEMP\/graph-engine-ci\/bin\/python" experimentos\/graphify-vs-whyloom\/scripts\/validar_schemas\.py/)
  assert.doesNotMatch(source, /run: "\$RUNNER_TEMP\/graph-engine-ci\/bin\/python experimentos/)
})

test('aplicativo tem CI própria com instalação reproduzível e todos os gates', () => {
  const source = workflow('app.yml')
  assert.match(source, /- "app\/\*\*"/)
  assert.match(source, /- "melhoria-continua\/registros\.json"/)
  assert.match(source, /working-directory: app/)
  for (const command of ['npm ci', 'npm test', 'npm run lint', 'npm run build', 'npm audit']) {
    assert.match(source, new RegExp(`run: ${command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\n|$)`))
  }
})
