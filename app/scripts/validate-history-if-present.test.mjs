import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./validate-history-if-present.mjs', import.meta.url))

test('pré-build valida o histórico quando o repositório completo está presente', () => {
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Histórico validado:/)
})

test('pré-build do pacote autônomo não exige arquivos externos ao app', () => {
  const temporary = mkdtempSync(path.join(tmpdir(), 'history-package-'))
  try {
    const packagedScript = path.join(temporary, 'app', 'scripts', 'validate-history-if-present.mjs')
    mkdirSync(path.dirname(packagedScript), { recursive: true })
    cpSync(script, packagedScript)
    const result = spawnSync(process.execPath, [packagedScript], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /pacote autônomo do Apps/)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
})
