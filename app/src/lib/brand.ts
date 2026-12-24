import type { BrandConfig } from '../../shared/branding'
import { DEFAULT_BRAND, normalizeBrandConfig } from '../../shared/branding'

export const BRAND_STORAGE_KEY = 'dtd.brand.v1'

export function loadStoredBrand(defaultBrand: BrandConfig = DEFAULT_BRAND): BrandConfig {
  try {
    const saved = localStorage.getItem(BRAND_STORAGE_KEY)
    return saved ? normalizeBrandConfig(JSON.parse(saved), defaultBrand) : normalizeBrandConfig(defaultBrand)
  } catch {
    return normalizeBrandConfig(defaultBrand)
  }
}

export function storeBrand(brand: BrandConfig): boolean {
  try {
    localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify({ ...brand, logoDataUrl: brand.logoDataUrl ?? null }))
    return true
  } catch {
    return false
  }
}

export function applyBrandToDocument(brand: BrandConfig) {
  const style = document.documentElement.style
  style.setProperty('--action-primary', brand.colors.primary)
  style.setProperty('--teal-600', brand.colors.secondary)
  style.setProperty('--surface-page', brand.colors.background)
  style.setProperty('--text-primary', brand.colors.text)
  style.setProperty('--ink-950', brand.colors.text)
  style.setProperty('--blue-100', `color-mix(in srgb, ${brand.colors.primary} 9%, white)`)
}
