import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const workflow = (name) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n')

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

test('ENV-01 exige runner Windows real e preserva evidência da fixture sintética', () => {
  const source = workflow('powerbi-windows.yml')
  assert.match(source, /runs-on: windows-latest/)
  assert.match(source, /working-directory: app/)
  assert.match(source, /shell: pwsh/)
  assert.match(source, /permissions:\s*\n\s*contents: read/)
  assert.match(source, /POWERBI_AS_CODE_SCENARIO: ENV-01/)
  for (const command of ['npm ci', 'npm test', 'npm run lint', 'npm run build', 'npm audit', 'npm run test:powerbi:as-code']) {
    assert.match(source, new RegExp(`run: ${command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\n|$)`))
  }
  assert.match(source, /evidence\.scenarioId !== 'ENV-01'/)
  assert.match(source, /evidence\.platform !== 'win32'/)
  assert.match(source, /evidence\.status !== 'passed'/)
  assert.match(source, /if: always\(\)/)
  assert.match(source, /uses: actions\/upload-artifact@v4/)
  assert.match(source, /path: artifacts\/powerbi-as-code\//)
  assert.doesNotMatch(source, /PowerBI_Desktop|powerbi-modeling-mcp|pbix-mcp/i)
})

test('os testes do Windows e do kit também rodam quando algo chega à main, com os mesmos caminhos do PR', () => {
  for (const name of ['powerbi-windows.yml', 'kit-databricks.yml']) {
    const source = workflow(name), paths = (event) => new RegExp(`\\n  ${event}:\\n(?:    branches: \\[main\\]\\n)?    paths:\\n((?:      - .+\\n)+)`).exec(source)?.[1]
    assert.match(source, /\n  push:\n    branches: \[main\]\n/, name)
    assert.ok(paths('push'), name)
    assert.equal(paths('push'), paths('pull_request'), name)
  }
})
