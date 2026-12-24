import test from 'node:test'
import assert from 'node:assert/strict'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { formatCell } from '../shared/cell-format.ts'
import { DEFAULT_BRAND } from '../shared/branding.ts'
import { createDashboardPresentation } from '../shared/dashboard-presentation.ts'
import { loadStoredBrand, storeBrand } from '../src/lib/brand.ts'
import { generatePresentationHtml } from '../src/lib/presentation-html.ts'
import { createDemoDashboard } from '../server/demo.ts'

// Fora do Vite, o tsx compila JSX para React.createElement e espera React no escopo global.
globalThis.React = React
const { DashboardView } = await import('../src/components/DashboardView.tsx')
const { createElement } = React

const dashboard = {
  ...createDemoDashboard('Vendas por ano', 'executivo'),
  narrative: 'O **Sul** lidera.\nVeja [detalhes](https://example.com/a) <img src=x onerror=alert(1)>',
  rowCount: 1,
  table: { columns: ['ano', 'customerID', 'receita', 'taxa', 'obs'], rows: [[2026, 1234567, 1234567.891, 0.00034, null]] },
}

test('tela React mostra a narrativa formatada, sem marcadores nem HTML arbitrário', () => {
  const html = renderToStaticMarkup(createElement(DashboardView, { dashboard, onSuggestion() {} }))
  assert.match(html, /O <strong>Sul<\/strong> lidera\.<br\/>/)
  assert.match(html, /<a href="https:\/\/example\.com\/a" target="_blank" rel="noopener noreferrer nofollow">detalhes<\/a>/)
  assert.doesNotMatch(html, /\*\*|<img src/)
})

test('tabela React usa o formato brasileiro e preserva anos e IDs', () => {
  const html = renderToStaticMarkup(createElement(DashboardView, { dashboard, onSuggestion() {} }))
  assert.match(html, /<td>2026<\/td><td>1234567<\/td><td>1\.234\.567,89<\/td><td>0,00034<\/td><td>—<\/td>/)
  assert.equal(formatCell(0), '0')
  assert.equal(formatCell(-0.5), '-0,5')
})

test('apresentação exportada formata a narrativa e continua sem links', () => {
  const html = generatePresentationHtml(createDashboardPresentation(dashboard, { mode: 'tecnica' }))
  assert.match(html, /O <strong>Sul<\/strong> lidera\.<br>Veja detalhes &lt;img/)
  // O bloco JSON incorporado conserva o texto original; só a parte visível é formatada.
  assert.doesNotMatch(html.replace(/<script id="presentation-data".*?<\/script>/s, ''), /\*\*Sul/)
})

test('logo apagado pela pessoa não volta ao recarregar a página', (t) => {
  const logoDataUrl = 'data:image/png;base64,iVBORw0KGgo='
  const values = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } })
  t.after(() => original ? Object.defineProperty(globalThis, 'localStorage', original) : Reflect.deleteProperty(globalThis, 'localStorage'))
  const padrao = { ...DEFAULT_BRAND, logoDataUrl }
  assert.equal(loadStoredBrand(padrao).logoDataUrl, logoDataUrl)
  storeBrand({ ...padrao, logoDataUrl: undefined })
  assert.equal(loadStoredBrand(padrao).logoDataUrl, undefined)
})
