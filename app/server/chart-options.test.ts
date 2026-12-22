import test from 'node:test'
import assert from 'node:assert/strict'
import { optionFor } from '../src/charts/options'
import type { ChartSpec } from '../shared/dashboard'

test('barras horizontais preservam alinhamento e valores de categorias duplicadas', () => {
  const chart: ChartSpec = {
    id: 'duplicadas', title: 'Receita', kind: 'bar-horizontal', columns: ['Categoria', 'Valor'],
    rows: [['A', 10], ['A', 20], ['B', 5]], xField: 'Categoria', yFields: ['Valor'],
  }
  const option = optionFor(chart)
  assert.deepEqual((option.yAxis as { data: string[] }).data, ['A', 'A', 'B'])
  assert.deepEqual((option.series as { data: number[] }[])[0]!.data, [10, 20, 5])
})

test('linhas e barras não descartam pontos duplicados da mesma categoria', () => {
  const chart: ChartSpec = {
    id: 'pontos-duplicados', title: 'Medições', kind: 'line', columns: ['Período', 'Valor'],
    rows: [['Jan', 10], ['Jan', 20], ['Fev', 5]], xField: 'Período', yFields: ['Valor'],
  }
  const option = optionFor(chart)
  assert.deepEqual((option.series as { data: unknown[] }[])[0]!.data, [['Jan', 10], ['Jan', 20], ['Fev', 5]])
})

test('heatmap resolve dimensões e medida pelos campos, não pela posição das colunas', () => {
  const chart: ChartSpec = {
    id: 'matriz-reordenada', title: 'Incidentes', kind: 'heatmap', columns: ['Incidentes', 'Turno', 'Dia'],
    rows: [[2, 'Manhã', 'Seg'], [3, 'Tarde', 'Seg'], [4, 'Manhã', 'Ter']], xField: 'Dia', yFields: ['Incidentes'],
  }
  const option = optionFor(chart)
  assert.deepEqual((option.xAxis as { data: string[] }).data, ['Seg', 'Ter'])
  assert.deepEqual((option.yAxis as { data: string[] }).data, ['Manhã', 'Tarde'])
  assert.deepEqual((option.series as { data: unknown[] }[])[0]!.data, [[0, 0, 2], [0, 1, 3], [1, 0, 4]])
})
