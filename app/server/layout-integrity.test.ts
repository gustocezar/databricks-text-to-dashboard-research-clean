import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { optionFor } from '../src/charts/options'
import type { ChartSpec } from '../shared/dashboard'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const preview = readFileSync(new URL('../src/components/PowerBIReportPreview.tsx', import.meta.url), 'utf8')

function rule(selector: string) {
  const start = css.indexOf(selector)
  assert.notEqual(start, -1, `Regra CSS ausente: ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

test('rótulos de KPI e títulos estruturais quebram sem reticências', () => {
  for (const selector of ['.kpi > span', '.powerbi-visual-heading strong', '.powerbi-visual small']) {
    const declaration = rule(selector)
    assert.match(declaration, /overflow-wrap:\s*anywhere/)
    assert.doesNotMatch(declaration, /text-overflow:\s*ellipsis/)
    assert.doesNotMatch(declaration, /white-space:\s*nowrap/)
  }
  assert.match(rule('.kpi-grid'), /grid-auto-rows:\s*1fr/)
})

test('prévia React mantém inventário de nomes completos fora do canvas', () => {
  assert.match(preview, /Nomes completos dos visuais/)
  assert.match(preview, /powerbi-visual-name-grid/)
  assert.match(preview, /visual\.title \|\| visual\.type\} · \$\{visual\.type\}/)
  assert.match(preview, /Títulos longos que não couberem em um bloco pequeno permanecem completos/)
})

test('categorias longas usam quebra e barras horizontais reservam espaço', () => {
  const chart: ChartSpec = {
    id: 'long-labels', kind: 'bar', title: 'Indicador com categorias extensas',
    columns: ['Categoria', 'Valor'], rows: [['Categoria de negócio com nome extensamente detalhado', 10]],
    xField: 'Categoria', yFields: ['Valor'],
  }
  const vertical = JSON.stringify(optionFor(chart))
  assert.match(vertical, /"overflow":"break"/)
  assert.match(vertical, /"rotate":20/)

  const horizontal = optionFor({ ...chart, kind: 'bar-horizontal' })
  const grid = horizontal.grid as { left: number }
  const yAxis = horizontal.yAxis as { axisLabel: { overflow: string; rotate: number } }
  assert.equal(grid.left, 180)
  assert.equal(yAxis.axisLabel.overflow, 'break')
  assert.equal(yAxis.axisLabel.rotate, 0)
})
