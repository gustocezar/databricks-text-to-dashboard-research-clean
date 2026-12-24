import test from 'node:test'
import assert from 'node:assert/strict'
import { brandColorsAreValid, contrastingText, DEFAULT_BRAND, MAX_LOGO_DATA_URL_LENGTH, normalizeBrandConfig, parseDefaultBrand } from '../shared/branding'
import { optionFor } from '../src/charts/options'
import { createDemoDashboard } from './demo'

test('marca padrão aceita configuração pública parcial e normaliza cores', () => {
  const brand = parseDefaultBrand(JSON.stringify({ organization: '  Empresa teste  ', colors: { primary: '#a1b2c3' }, guidelines: '  Regras públicas  ' }))
  assert.equal(brand.organization, 'Empresa teste')
  assert.equal(brand.colors.primary, '#A1B2C3')
  assert.equal(brand.colors.secondary, DEFAULT_BRAND.colors.secondary)
  assert.deepEqual(brand.colors.chart, DEFAULT_BRAND.colors.chart)
  assert.equal(brand.guidelines, 'Regras públicas')
})

test('marca rejeita logo remoto, SVG, cores inválidas e conteúdo excedente', () => {
  const brand = normalizeBrandConfig({
    organization: 'x'.repeat(100),
    logoDataUrl: 'https://attacker.example/logo.svg',
    colors: { primary: 'red; background:url(https://attacker.example)', chart: ['#123456', '#xyz'] },
    guidelines: 'y'.repeat(2_100),
  })
  assert.equal(brand.logoDataUrl, undefined)
  assert.equal(brand.organization.length, 80)
  assert.equal(brand.guidelines.length, 2_000)
  assert.equal(brand.colors.primary, DEFAULT_BRAND.colors.primary)
  assert.equal(brand.colors.chart[0], '#123456')
  assert.equal(brand.colors.chart[1], DEFAULT_BRAND.colors.chart[1])
  assert.equal(normalizeBrandConfig({ logoDataUrl: `data:image/png;base64,${'A'.repeat(MAX_LOGO_DATA_URL_LENGTH)}` }).logoDataUrl, undefined)
  assert.equal(normalizeBrandConfig({ logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }).logoDataUrl, undefined)
})

test('logo rasterizado incorporado é aceito e JSON inválido volta ao padrão', () => {
  const logoDataUrl = 'data:image/png;base64,iVBORw0KGgo='
  assert.equal(normalizeBrandConfig({ logoDataUrl }).logoDataUrl, logoDataUrl)
  assert.deepEqual(parseDefaultBrand('{inválido'), DEFAULT_BRAND)
  assert.equal(brandColorsAreValid(DEFAULT_BRAND), true)
  assert.equal(contrastingText('#FFFFFF'), '#172b4d')
  assert.equal(contrastingText('#172B4D'), '#ffffff')
})

test('paleta corporativa chega às opções ECharts sem alterar o ChartSpec', () => {
  const dashboard = createDemoDashboard('Teste da paleta', 'executivo')
  const brand = normalizeBrandConfig({ colors: { chart: ['#010203', '#040506', '#070809', '#0A0B0C', '#0D0E0F', '#101112'] } })
  const options = optionFor(dashboard.charts[0], brand)
  assert.deepEqual(options.color, brand.colors.chart)
  assert.equal(options.textStyle?.color, DEFAULT_BRAND.colors.text)
  assert.equal('brand' in dashboard.charts[0], false)
})

test('logo padrão é herdado quando ausente e continua removido quando a pessoa o apaga', () => {
  const logoDataUrl = 'data:image/png;base64,iVBORw0KGgo='
  const fallback = { ...DEFAULT_BRAND, logoDataUrl }
  assert.equal(normalizeBrandConfig({ organization: 'Empresa' }, fallback).logoDataUrl, logoDataUrl)
  assert.equal(normalizeBrandConfig({ logoDataUrl: null }, fallback).logoDataUrl, undefined)
  assert.equal(normalizeBrandConfig({ logoDataUrl: 'https://attacker.example/logo.png' }, fallback).logoDataUrl, undefined)
})
