import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { RotateCcw, Trash2, Upload, X } from 'lucide-react'
import { brandColorsAreValid, isHexColor, MAX_BRAND_GUIDELINES_LENGTH, MAX_LOGO_BYTES, normalizeBrandConfig, type BrandConfig } from '../../shared/branding'

interface Props {
  brand: BrandConfig
  defaultBrand: BrandConfig
  onClose: () => void
  onSave: (brand: BrandConfig) => void
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="color-field">
    <span>{label}</span>
    <span className="color-inputs">
      <input type="color" aria-label={`${label}: seletor de cor`} value={isHexColor(value) ? value : '#000000'} onChange={(event) => onChange(event.target.value.toUpperCase())} />
      <input type="text" aria-label={`${label}: código hexadecimal`} value={value} maxLength={7} spellCheck={false} onChange={(event) => onChange(event.target.value)} />
    </span>
  </label>
}

export function BrandDialog({ brand, defaultBrand, onClose, onSave }: Props) {
  const [draft, setDraft] = useState(() => normalizeBrandConfig(brand))
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [onClose])

  const updateColor = (field: 'primary' | 'secondary' | 'background' | 'text', value: string) => {
    setDraft((current) => ({ ...current, colors: { ...current.colors, [field]: value } }))
  }
  const updateChartColor = (index: number, value: string) => {
    setDraft((current) => ({ ...current, colors: { ...current.colors, chart: current.colors.chart.map((color, colorIndex) => colorIndex === index ? value : color) as BrandConfig['colors']['chart'] } }))
  }

  const uploadLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Use uma imagem PNG, JPEG ou WebP. SVG não é aceito nesta versão.')
      event.target.value = ''
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError('O logo deve ter no máximo 2 MB.')
      event.target.value = ''
      return
    }
    setUploading(true)
    const reader = new FileReader()
    reader.onerror = () => { setError('Não foi possível ler a imagem. Tente outro arquivo.'); setUploading(false) }
    reader.onload = () => {
      const logoDataUrl = typeof reader.result === 'string' ? reader.result : ''
      const checked = normalizeBrandConfig({ ...draft, logoDataUrl })
      if (checked.logoDataUrl !== logoDataUrl) setError('A imagem não passou na validação. Exporte novamente como PNG, JPEG ou WebP.')
      else setDraft((current) => ({ ...current, logoDataUrl }))
      setUploading(false)
    }
    reader.readAsDataURL(file)
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!brandColorsAreValid(draft)) return setError('Revise as cores: use códigos hexadecimais de seis dígitos, como #2563EB.')
    onSave(normalizeBrandConfig(draft))
  }

  const reset = () => {
    setDraft(normalizeBrandConfig(defaultBrand))
    setError('')
    if (fileRef.current) fileRef.current.value = ''
  }

  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="brand-dialog" role="dialog" aria-modal="true" aria-labelledby="brand-dialog-title" aria-describedby="brand-dialog-description">
      <header className="dialog-heading">
        <div><p className="overline">IDENTIDADE VISUAL</p><h2 id="brand-dialog-title">Personalizar marca</h2><p id="brand-dialog-description">Aplique a identidade da empresa à interface e aos próximos downloads em HTML.</p></div>
        <button ref={closeRef} className="icon-button" type="button" aria-label="Fechar personalização" title="Fechar" onClick={onClose}><X size={19} /></button>
      </header>
      <form onSubmit={save}>
        <div className="brand-dialog-body">
          <section className="brand-form-section" aria-labelledby="brand-logo-title">
            <h3 id="brand-logo-title">Empresa e logo</h3>
            <label className="text-field"><span>Nome da empresa <small>opcional</small></span><input type="text" value={draft.organization} maxLength={80} placeholder="Ex.: Minha empresa" onChange={(event) => setDraft({ ...draft, organization: event.target.value })} /></label>
            <div className="logo-editor">
              <div className="logo-preview">{draft.logoDataUrl ? <img src={draft.logoDataUrl} alt="Prévia do logo" /> : <span>Sem logo</span>}</div>
              <div><label className="button secondary upload-button"><Upload size={16} />{uploading ? 'Lendo imagem…' : 'Enviar logo'}<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={uploadLogo} /></label><p>PNG, JPEG ou WebP, até 2 MB. O arquivo será incorporado ao HTML.</p>{draft.logoDataUrl && <button className="text-button" type="button" onClick={() => { setDraft({ ...draft, logoDataUrl: undefined }); if (fileRef.current) fileRef.current.value = '' }}><Trash2 size={14} />Remover logo</button>}</div>
            </div>
          </section>

          <section className="brand-form-section" aria-labelledby="brand-colors-title">
            <h3 id="brand-colors-title">Cores da interface</h3>
            <div className="color-grid">
              <ColorField label="Cor principal" value={draft.colors.primary} onChange={(value) => updateColor('primary', value)} />
              <ColorField label="Cor secundária" value={draft.colors.secondary} onChange={(value) => updateColor('secondary', value)} />
              <ColorField label="Cor do fundo" value={draft.colors.background} onChange={(value) => updateColor('background', value)} />
              <ColorField label="Cor do texto" value={draft.colors.text} onChange={(value) => updateColor('text', value)} />
            </div>
            <p className="field-help">Confira o contraste entre texto, fundo e botões antes de compartilhar.</p>
          </section>

          <section className="brand-form-section" aria-labelledby="brand-palette-title">
            <h3 id="brand-palette-title">Paleta dos gráficos</h3>
            <div className="color-grid chart-palette-grid">{draft.colors.chart.map((color, index) => <ColorField key={index} label={`Cor ${index + 1}`} value={color} onChange={(value) => updateChartColor(index, value)} />)}</div>
          </section>

          <section className="brand-form-section" aria-labelledby="brand-rules-title">
            <h3 id="brand-rules-title">Regras da marca</h3>
            <label className="text-field"><span>Diretrizes <small>opcional</small></span><textarea value={draft.guidelines} maxLength={MAX_BRAND_GUIDELINES_LENGTH} rows={5} placeholder="Ex.: Usar o logo sem alterar proporções. Priorizar a cor principal nos destaques. Apresentar valores em português do Brasil." onChange={(event) => setDraft({ ...draft, guidelines: event.target.value })} /></label>
            <p className="field-help">Essas regras aparecem como orientação no relatório; elas não alteram os dados nem o SQL. {draft.guidelines.length}/2.000 caracteres.</p>
          </section>
          {error && <div className="error-banner" role="alert">{error}</div>}
          <p className="storage-note">A personalização manual fica somente neste navegador. Ela não é sincronizada com outros dispositivos ou usuários.</p>
        </div>
        <footer className="dialog-actions"><button className="button secondary" type="button" onClick={reset}><RotateCcw size={16} />Restaurar padrão</button><div><button className="button secondary" type="button" onClick={onClose}>Cancelar</button><button className="button primary" type="submit" disabled={uploading}>Aplicar marca</button></div></footer>
      </form>
    </section>
  </div>
}
