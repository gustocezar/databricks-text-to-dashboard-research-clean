import { BarChart3 } from 'lucide-react'
import type { BrandConfig } from '../../shared/branding'

export function BrandIdentity({ brand, light = false }: { brand: BrandConfig; light?: boolean }) {
  return <div className={`brand${light ? ' brand-light' : ''}`}>
    {brand.logoDataUrl ? <span className="brand-logo"><img src={brand.logoDataUrl} alt={brand.organization ? `Logo ${brand.organization}` : 'Logo da empresa'} /></span> : <span className="brand-mark"><BarChart3 size={20} /></span>}
    <span>{brand.organization || <>TEXT TO<br />DASHBOARD</>}</span>
  </div>
}
