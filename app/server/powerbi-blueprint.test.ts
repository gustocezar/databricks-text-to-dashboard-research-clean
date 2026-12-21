import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { analyzePowerBIArchive } from './powerbi'
import { generatePowerBIBlueprint, powerBIFileName } from '../src/lib/powerbi-blueprint'

function specification() {
  const archive = zipSync({
    'DataModelSchema': strToU8(JSON.stringify({ model: { name: 'Relatório </script><img src=x>', tables: [{ name: 'Vendas', columns: [], measures: [], partitions: [] }] } })),
    'Report/definition/pages/p1/page.json': strToU8(JSON.stringify({ name: 'p1', displayName: 'Resumo', width: 1280, height: 720 })),
    'Report/definition/pages/p1/visuals/v1/visual.json': strToU8(JSON.stringify({ name: 'v1', position: { x: 0, y: 0, width: 300, height: 200 }, visual: { visualType: 'card', visualContainerObjects: { title: [{ properties: { text: { expr: { Literal: { Value: "'</script><img src=x>'" } } } } }] } } })),
  })
  return analyzePowerBIArchive(archive, 'relatorio.pbit')
}

test('blueprint Power BI é offline, navegável e explicitamente estrutural', () => {
  const html = generatePowerBIBlueprint(specification())
  assert.match(html, /connect-src 'none'/)
  assert.match(html, /Nenhum dado ou medida foi calculado/)
  assert.match(html, /spec\.report\.pages\.forEach/)
  assert.match(html, /id="powerbi-spec"/)
  assert.doesNotMatch(html, /<script[^>]+src=/)
  assert.doesNotMatch(html, /<img src=x/)
  assert.doesNotMatch(html, /https?:\/\//)
})

test('blueprint preserva nomes completos e elimina reticências dos visuais', () => {
  const html = generatePowerBIBlueprint(specification())
  assert.match(html, /Nomes completos dos visuais/)
  assert.match(html, /visual-name-grid/)
  assert.match(html, /item\.title=fullName/)
  assert.match(html, /\.visual strong,\.visual span\{display:block;white-space:normal;overflow-wrap:anywhere\}/)
  assert.doesNotMatch(html, /\.visual strong,\.visual span\{[^}]*text-overflow:ellipsis/)
  assert.doesNotMatch(html, /\}\)\(\)\.catch/)
  assert.match(html, /try\{/)
  assert.match(html, /\}catch\{/)
})

test('nomes de download são estáveis e seguros', () => {
  assert.equal(powerBIFileName('Relatório Comercial / 2026', 'html'), 'relatorio-comercial-2026-blueprint.html')
  assert.equal(powerBIFileName('', 'json'), 'power-bi-blueprint-spec.json')
})
