import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Download, FileSliders, Target } from 'lucide-react'
import type { DashboardSpec } from '../../shared/dashboard'
import type { PresentationMode, PresentationSlide, PresentationTone } from '../../shared/dashboard-presentation'
import { createDashboardPresentation, formatPresentationValue, PRESENTATION_MODES, presentationIndicatorOptions } from '../../shared/dashboard-presentation'
import { DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'
import { generatePresentationHtml, presentationFileName } from '../lib/presentation-html'
import { RestrictedMarkdown } from './RestrictedMarkdown'

interface Props {
  dashboard: DashboardSpec
  brand?: BrandConfig
}

function SlideEvidence({ slide }: { slide: PresentationSlide }) {
  const chart = slide.chart
  if (!chart) return null
  const field = chart.yFields[0]
  const valueIndex = chart.columns.indexOf(field)
  const categoryIndex = chart.columns.indexOf(chart.xField || chart.columns[0])
  const rows = chart.rows.slice(0, 8).flatMap((row) => {
    const value = row[valueIndex]
    return typeof value === 'number' && Number.isFinite(value) ? [{ category: String(row[categoryIndex] ?? '—'), value }] : []
  })
  if (!rows.length) return null
  const maximum = Math.max(...rows.map((row) => Math.abs(row.value)), 1)
  return <div className="studio-evidence" role="img" aria-label={`Valores de ${field}; comprimento proporcional ao valor absoluto`}>
    {rows.map((row, index) => <div className="studio-evidence-row" key={`${row.category}-${index}`}>
      <span>{row.category}</span><div><i className={row.value < 0 ? 'negative' : ''} style={{ width: `${Math.max(2, Math.abs(row.value) / maximum * 100)}%` }} /></div><strong>{formatPresentationValue(row.value)}</strong>
    </div>)}
    <small>{field} · valores absolutos determinam o comprimento das barras.</small>
  </div>
}

function SlideTable({ slide }: { slide: PresentationSlide }) {
  if (!slide.table?.columns.length) return null
  return <div className="studio-table-scroll"><table><thead><tr>{slide.table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>
    {slide.table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={`${rowIndex}-${cellIndex}`}>{formatPresentationValue(cell)}</td>)}</tr>)}
  </tbody></table></div>
}

export function PresentationStudio({ dashboard, brand = DEFAULT_BRAND }: Props) {
  const indicatorOptions = useMemo(() => presentationIndicatorOptions(dashboard), [dashboard])
  const [mode, setMode] = useState<PresentationMode>('executiva')
  const [tone, setTone] = useState<PresentationTone>('destaque')
  const [indicatorId, setIndicatorId] = useState(indicatorOptions[0]?.id || '')
  const [slideIndex, setSlideIndex] = useState(0)
  const presentation = useMemo(() => createDashboardPresentation(dashboard, { mode, tone, indicatorId }), [dashboard, mode, tone, indicatorId])
  const currentSlide = presentation.slides[Math.min(slideIndex, presentation.slides.length - 1)]

  const chooseMode = (nextMode: PresentationMode) => { setMode(nextMode); setSlideIndex(0) }
  const chooseTone = (nextTone: PresentationTone) => { setTone(nextTone); setSlideIndex(0) }
  const download = () => {
    const html = generatePresentationHtml(presentation, brand)
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = presentationFileName(presentation.title, presentation.mode, presentation.tone)
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  return <details className="presentation-studio">
    <summary>
      <span className="studio-summary-icon"><FileSliders size={20} aria-hidden="true" /></span>
      <span><strong>Criar apresentação com estes números</strong><small>Cinco narrativas, outliers e defesa de indicador · sem nova consulta</small></span>
      <span className="studio-summary-action">Abrir estúdio</span>
    </summary>
    <div className="studio-body">
      <div className="studio-section-heading"><div><p className="overline">NARRATIVA DA ENTREGA</p><h3>Escolha a história que a evidência precisa apoiar</h3></div><Target size={21} aria-hidden="true" /></div>
      <div className="presentation-mode-grid" role="group" aria-label="Modelos de apresentação">
        {PRESENTATION_MODES.map((item) => <button type="button" key={item.id} className={`presentation-mode ${mode === item.id ? 'selected' : ''}`} aria-pressed={mode === item.id} onClick={() => chooseMode(item.id)}>
          <strong>{item.shortName}</strong><small>{item.purpose}</small>
        </button>)}
      </div>

      {mode === 'indicador' && <div className="indicator-controls">
        <label>Indicador para defender
          <select value={indicatorId} onChange={(event) => { setIndicatorId(event.target.value); setSlideIndex(0) }}>
            {indicatorOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <div role="group" aria-label="Ênfase da defesa de indicador">
          <button type="button" className={tone === 'destaque' ? 'selected' : ''} aria-pressed={tone === 'destaque'} onClick={() => chooseTone('destaque')}>Exaltar avanço</button>
          <button type="button" className={tone === 'risco' ? 'selected risk' : ''} aria-pressed={tone === 'risco'} onClick={() => chooseTone('risco')}>Sinalizar risco</button>
        </div>
      </div>}

      <aside className={`outlier-panel ${presentation.outliers.length ? 'has-outliers' : ''}`} aria-label="Outliers detectados">
        <AlertTriangle size={19} aria-hidden="true" />
        <div><strong>{presentation.outliers.length ? `${presentation.outliers.length} outlier(s) para investigar` : 'Nenhum outlier IQR nos gráficos elegíveis'}</strong>
          <p>{presentation.outliers.length ? presentation.outliers.map((item) => `${item.field} em ${item.category}: ${formatPresentationValue(item.value)} (${item.direction})`).join(' · ') : 'Isso não significa ausência de risco ou de desvio da meta. Como exemplo, escolha Defesa de indicador e selecione avanço ou risco.'}</p>
          <small>Critério 1,5 × IQR, mínimo de quatro valores. Um outlier não comprova erro, causa ou impacto.</small>
        </div>
        {mode !== 'indicador' && <button type="button" onClick={() => chooseMode('indicador')}>Defender um indicador</button>}
      </aside>

      <div className="studio-preview-heading"><div><span>Prévia da lâmina {slideIndex + 1} de {presentation.slides.length}</span><strong>{presentation.title}</strong></div><button className="button secondary" type="button" onClick={download}><Download size={16} />Baixar apresentação HTML</button></div>
      <article className={`studio-slide ${currentSlide.tone ? `tone-${currentSlide.tone}` : ''}`} aria-live="polite" aria-label={`Lâmina ${slideIndex + 1}: ${currentSlide.title}`}>
        <p className="studio-slide-kicker">{currentSlide.kicker}</p>
        {presentation.notices.length > 0 && <p className="studio-slide-notices">{presentation.notices.join(' · ')}</p>}
        <h3>{currentSlide.title}</h3>
        {currentSlide.paragraphs.map((paragraph) => <p className="studio-slide-paragraph" key={paragraph}><RestrictedMarkdown text={paragraph} /></p>)}
        {currentSlide.kpis.length > 0 && <div className="studio-kpis">{currentSlide.kpis.map((kpi) => <div key={kpi.label}><span>{kpi.label}</span><strong>{formatPresentationValue(kpi.value)}</strong>{kpi.delta && <small>{kpi.delta}</small>}</div>)}</div>}
        <SlideEvidence slide={currentSlide} />
        {currentSlide.bullets.length > 0 && <ul>{currentSlide.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>}
        <SlideTable slide={currentSlide} />
        {currentSlide.sql?.map((query, index) => <pre key={`${index}-${query.slice(0, 30)}`}><code>{query}</code></pre>)}
      </article>
      <div className="studio-navigation">
        <button className="button secondary" type="button" disabled={slideIndex === 0} onClick={() => setSlideIndex((index) => Math.max(0, index - 1))}><ChevronLeft size={17} />Anterior</button>
        <div role="group" aria-label="Escolher lâmina">{presentation.slides.map((slide, index) => <button type="button" key={slide.id} className={index === slideIndex ? 'selected' : ''} aria-label={`Abrir lâmina ${index + 1}: ${slide.title}`} aria-pressed={index === slideIndex} onClick={() => setSlideIndex(index)}>{index + 1}</button>)}</div>
        <button className="button secondary" type="button" disabled={slideIndex >= presentation.slides.length - 1} onClick={() => setSlideIndex((index) => Math.min(presentation.slides.length - 1, index + 1))}>Próxima<ChevronRight size={17} /></button>
      </div>
      <p className="studio-export-note">O arquivo abre sem rede, tem navegação por teclado e inclui <strong>Imprimir / salvar PDF</strong>. Não é um arquivo PPTX. Revise interpretações e metas antes de apresentar.</p>
    </div>
  </details>
}
