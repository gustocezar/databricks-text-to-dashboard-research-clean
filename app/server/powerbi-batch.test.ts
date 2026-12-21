import test from 'node:test'
import assert from 'node:assert/strict'
import { planPowerBIBatch, POWERBI_MAX_BATCH_REPORTS } from '../shared/powerbi-batch'
import { POWERBI_MAX_FILE_BYTES } from '../shared/powerbi'

test('pasta mista reconhece versões PBIX/PBIT e empacota somente definições PBIP', () => {
  const plan = planPowerBIBatch([
    { name: 'vendas.pbix', path: 'lote/vendas.pbix', size: 100 },
    { name: 'vendas.pbit', path: 'lote/vendas.pbit', size: 200 },
    { name: 'Vendas.pbip', path: 'lote/PBIP/Vendas.pbip', size: 10 },
    { name: 'page.json', path: 'lote/PBIP/Vendas.Report/definition/pages/p1/page.json', size: 50 },
    { name: 'Vendas.tmdl', path: 'lote/PBIP/Vendas.SemanticModel/definition/tables/Vendas.tmdl', size: 60 },
    { name: 'localSettings.json', path: 'lote/PBIP/Vendas.SemanticModel/localSettings.json', size: 20 },
    { name: 'cache.abf', path: 'lote/PBIP/Vendas.SemanticModel/cache.abf', size: 999 },
    { name: 'README.md', path: 'lote/README.md', size: 5 },
  ])
  assert.equal(plan.items.length, 3)
  const project = plan.items.find((item) => item.kind === 'pbip-folder')
  assert.equal(project?.fileName, 'Vendas-pbip.zip')
  assert.deepEqual(project?.sourcePaths, [
    'lote/PBIP/Vendas.Report/definition/pages/p1/page.json',
    'lote/PBIP/Vendas.SemanticModel/definition/tables/Vendas.tmdl',
  ])
  assert.equal(plan.ignored.length, 3)
  assert.equal(plan.ignored.some((path) => path.endsWith('cache.abf')), true)
  assert.equal(plan.errors.length, 0)
})

test('falha de um arquivo não remove os demais itens elegíveis do plano', () => {
  const plan = planPowerBIBatch([
    { name: 'grande.pbix', path: 'grande.pbix', size: POWERBI_MAX_FILE_BYTES + 1 },
    { name: 'valido.pbit', path: 'valido.pbit', size: 100 },
    { name: 'Vazio.pbip', path: 'Vazio.pbip', size: 10 },
  ])
  assert.equal(plan.items.length, 1)
  assert.equal(plan.items[0]?.fileName, 'valido.pbit')
  assert.equal(plan.errors.length, 2)
  assert.match(plan.errors.join(' '), /100 MB/)
  assert.match(plan.errors.join(' '), /nenhuma definição/)
})

test('lote informa limites antes de iniciar o processamento', () => {
  const files = Array.from({ length: POWERBI_MAX_BATCH_REPORTS + 1 }, (_, index) => ({ name: `r${index}.pbit`, path: `r${index}.pbit`, size: 1 }))
  const plan = planPowerBIBatch(files)
  assert.equal(plan.items.length, POWERBI_MAX_BATCH_REPORTS + 1)
  assert.match(plan.errors.join(' '), /limite por lote/)
})
