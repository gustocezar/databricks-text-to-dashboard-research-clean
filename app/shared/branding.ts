export const MAX_LOGO_BYTES = 2 * 1024 * 1024
export const MAX_LOGO_DATA_URL_LENGTH = Math.ceil(MAX_LOGO_BYTES / 3) * 4 + 64
export const MAX_BRAND_GUIDELINES_LENGTH = 2_000

export type ChartPalette = [string, string, string, string, string, string]

export interface BrandConfig {
  organization: string
  logoDataUrl?: string
  colors: {
    primary: string
    secondary: string
    background: string
    text: string
    chart: ChartPalette
  }
  guidelines: string
}

export const DEFAULT_BRAND: BrandConfig = {
  organization: '',
  colors: {
    primary: '#2563eb',
    secondary: '#0f9f9a',
    background: '#f4f7fb',
    text: '#172b4d',
    chart: ['#2563eb', '#0f9f9a', '#f59e0b', '#e25c47', '#6d7db3', '#54a8d8'],
  },
  guidelines: '',
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
}

function validLogo(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_LOGO_DATA_URL_LENGTH) return undefined
  return /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(value) ? value : undefined
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

export function normalizeBrandConfig(value: unknown, fallback: BrandConfig = DEFAULT_BRAND): BrandConfig {
  const input = record(value)
  const colors = record(input.colors)
  const chart = Array.isArray(colors.chart) ? colors.chart : []
  return {
    organization: typeof input.organization === 'string' ? input.organization.trim().slice(0, 80) : fallback.organization,
    // Ausente herda o padrão; null ou inválido significa sem logo.
    logoDataUrl: validLogo('logoDataUrl' in input ? input.logoDataUrl : fallback.logoDataUrl),
    colors: {
      primary: isHexColor(colors.primary) ? colors.primary.toUpperCase() : fallback.colors.primary,
      secondary: isHexColor(colors.secondary) ? colors.secondary.toUpperCase() : fallback.colors.secondary,
      background: isHexColor(colors.background) ? colors.background.toUpperCase() : fallback.colors.background,
      text: isHexColor(colors.text) ? colors.text.toUpperCase() : fallback.colors.text,
      chart: fallback.colors.chart.map((color, index) => isHexColor(chart[index]) ? chart[index].toUpperCase() : color) as ChartPalette,
    },
    guidelines: typeof input.guidelines === 'string' ? input.guidelines.trim().slice(0, MAX_BRAND_GUIDELINES_LENGTH) : fallback.guidelines,
  }
}

export function parseDefaultBrand(serialized: string | undefined): BrandConfig {
  if (!serialized?.trim()) return DEFAULT_BRAND
  try { return normalizeBrandConfig(JSON.parse(serialized)) } catch { return DEFAULT_BRAND }
}

export function brandColorsAreValid(brand: BrandConfig): boolean {
  const { colors } = brand
  return [colors.primary, colors.secondary, colors.background, colors.text, ...colors.chart].every(isHexColor)
}

function luminance(hex: string) {
  const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

export function contrastingText(background: string): string {
  if (!isHexColor(background)) return '#ffffff'
  const lightRatio = (1.05) / (luminance(background) + 0.05)
  const darkRatio = (luminance(background) + 0.05) / (luminance('#172b4d') + 0.05)
  return lightRatio >= darkRatio ? '#ffffff' : '#172b4d'
}
