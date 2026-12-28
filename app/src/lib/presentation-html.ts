import { parseRestrictedMarkdown } from '../offline/markdown'
import type { Cell } from '../../shared/dashboard'
import type { DashboardPresentation, PresentationSlide } from '../../shared/dashboard-presentation'
import { formatPresentationValue } from '../../shared/dashboard-presentation'
import { contrastingText, DEFAULT_BRAND, normalizeBrandConfig, type BrandConfig } from '../../shared/branding'

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] || character))

const safeJson = (value: unknown) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => ({
  '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029',
}[character] || character))

export function presentationFileName(title: string, mode: string, tone?: string) {
  const suffix = `-${mode}${tone && mode === 'indicador' ? `-${tone}` : ''}`
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80 - suffix.length - 'apresentacao-'.length)
  return `apresentacao-${slug || 'dashboard'}${suffix}.html`
}

function renderKpis(slide: PresentationSlide) {
  if (!slide.kpis.length) return ''
  return `<div class="slide-kpis">${slide.kpis.map((kpi) => `<div class="slide-kpi"><span>${escapeHtml(kpi.label)}</span><strong>${escapeHtml(formatPresentationValue(kpi.value))}</strong>${kpi.delta ? `<small>${escapeHtml(kpi.delta)}</small>` : ''}</div>`).join('')}</div>`
}

function renderEvidence(slide: PresentationSlide) {
  const chart = slide.chart
  if (!chart) return ''
  const field = chart.yFields[0]
  const valueIndex = chart.columns.indexOf(field)
  const categoryIndex = chart.columns.indexOf(chart.xField || chart.columns[0])
  const rows = chart.rows.slice(0, 8).flatMap((row) => {
    const value = row[valueIndex]
    return typeof value === 'number' && Number.isFinite(value) ? [{ category: String(row[categoryIndex] ?? '—'), value }] : []
  })
  if (!rows.length) return ''
  const maximum = Math.max(...rows.map((row) => Math.abs(row.value)), 1)
  return `<div class="evidence-bars" role="img" aria-label="Valores de ${escapeHtml(field)}; comprimento proporcional ao valor absoluto">${rows.map((row) => `<div class="evidence-row"><span>${escapeHtml(row.category)}</span><div class="evidence-track"><i class="${row.value < 0 ? 'negative' : ''}" style="width:${Math.max(2, Math.abs(row.value) / maximum * 100)}%"></i></div><strong>${escapeHtml(formatPresentationValue(row.value))}</strong></div>`).join('')}</div><p class="evidence-caption">${escapeHtml(field)} · valores absolutos determinam o comprimento das barras.</p>`
}

function renderTable(table?: { columns: string[]; rows: Cell[][] }) {
  if (!table?.columns.length) return ''
  return `<div class="slide-table-scroll"><table><thead><tr>${table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${table.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(formatPresentationValue(cell))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}

// A apresentação exportada não tem links: o texto do link permanece, sem o endereço.
function paragraphHtml(paragraph: string) {
  const tags = { bold: 'strong', italic: 'em', code: 'code' } as const
  return parseRestrictedMarkdown(paragraph).map((token) => {
    if (token.type === 'break') return '<br>'
    const text = escapeHtml(token.text)
    return token.type === 'text' || token.type === 'link' ? text : `<${tags[token.type]}>${text}</${tags[token.type]}>`
  }).join('')
}

function renderSlide(slide: PresentationSlide, index: number, total: number, notices: string[]) {
  return `<section class="presentation-slide ${slide.tone ? `tone-${slide.tone}` : ''}" data-slide="${index}" ${index === 0 ? '' : 'hidden'} aria-labelledby="slide-title-${index}">
    <div class="slide-content">
      <p class="slide-kicker">${escapeHtml(slide.kicker)}</p>
      ${notices.length ? `<p class="slide-notices">${notices.map(escapeHtml).join(' · ')}</p>` : ''}
      <h2 id="slide-title-${index}">${escapeHtml(slide.title)}</h2>
      ${slide.paragraphs.map((paragraph) => `<p class="slide-paragraph">${paragraphHtml(paragraph)}</p>`).join('')}
      ${renderKpis(slide)}
      ${renderEvidence(slide)}
      ${slide.bullets.length ? `<ul>${slide.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join('')}</ul>` : ''}
      ${renderTable(slide.table)}
      ${slide.sql?.map((query) => `<pre><code>${escapeHtml(query)}</code></pre>`).join('') || ''}
    </div>
    <footer><span>${index + 1} / ${total}</span><span>Apresentação derivada do mesmo recorte · sem nova consulta</span></footer>
  </section>`
}

const renderCaveats = (presentation: DashboardPresentation) => `<ul>${presentation.caveats.map((caveat) => `<li>${escapeHtml(caveat)}</li>`).join('')}</ul><p>Origem: ${presentation.source === 'genie' ? 'Databricks Genie' : 'dados sintéticos'} · gerado em ${escapeHtml(presentation.generatedAt)}.</p>`

export function generatePresentationHtml(presentation: DashboardPresentation, brand: BrandConfig = DEFAULT_BRAND) {
  const safeBrand = normalizeBrandConfig(brand)
  const total = presentation.slides.length
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
  <meta name="referrer" content="no-referrer">
  <title>${escapeHtml(presentation.title)} · Apresentação</title>
  <style>
    * { box-sizing: border-box; }
    :root { --brand-primary: ${safeBrand.colors.primary}; --brand-secondary: ${safeBrand.colors.secondary}; --brand-background: ${safeBrand.colors.background}; --brand-text: ${safeBrand.colors.text}; --brand-on-primary: ${contrastingText(safeBrand.colors.primary)}; }
    body { margin: 0; min-width: 320px; background: var(--brand-background); color: var(--brand-text); font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 16px; line-height: 1.6; }
    button { min-height: 44px; padding: 9px 15px; border: 1px solid #ccd7e3; border-radius: 8px; background: #fff; color: var(--brand-text); cursor: pointer; font: inherit; font-size: 14px; font-weight: 700; }
    button:hover:not(:disabled) { border-color: var(--brand-primary); }
    button:focus-visible { outline: 3px solid var(--brand-secondary); outline-offset: 3px; }
    button:disabled { cursor: not-allowed; opacity: .45; }
    .presentation-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: min(100%, 1120px); margin: 0 auto; padding: 18px 24px; }
    .presentation-brand { display: flex; align-items: center; gap: 10px; min-width: 0; font-size: 12px; font-weight: 800; }
    .presentation-brand img { display: block; width: auto; max-width: 150px; height: 36px; object-fit: contain; }
    .presentation-brand span { overflow-wrap: anywhere; }
    .presentation-actions { display: flex; gap: 8px; }
    .presentation-actions .print { border-color: var(--brand-primary); background: var(--brand-primary); color: var(--brand-on-primary); }
    .presentation-intro { width: min(100%, 1120px); margin: 0 auto; padding: 0 24px 14px; }
    .presentation-intro p { margin: 0; color: #475569; font-size: 13px; overflow-wrap: anywhere; }
    .presentation-stage { width: min(100%, 1120px); margin: 0 auto; padding: 0 24px 24px; }
    .presentation-slide { min-height: 620px; display: flex; flex-direction: column; justify-content: space-between; padding: clamp(28px, 5vw, 64px); border: 1px solid #d7e0e9; border-radius: 18px; background: #fff; box-shadow: 0 16px 50px rgba(31, 50, 72, .08); }
    .presentation-slide[hidden] { display: none; }
    .presentation-slide.tone-destaque { border-top: 5px solid #147d72; }
    .presentation-slide.tone-risco { border-top: 5px solid #b4443c; }
    .slide-content { min-width: 0; }
    .slide-kicker { margin: 0 0 14px; color: var(--brand-primary); font-size: 12px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
    h2 { max-width: 22ch; margin: 0 0 24px; font-size: clamp(30px, 5vw, 52px); line-height: 1.12; letter-spacing: -.035em; overflow-wrap: anywhere; }
    .slide-paragraph { max-width: 75ch; margin: 0 0 14px; color: #334155; font-size: 18px; overflow-wrap: anywhere; }
    .slide-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 28px 0; }
    .slide-kpi { min-width: 0; padding: 18px; border: 1px solid #d7e0e9; border-radius: 12px; background: #f8fafc; }
    .slide-kpi span, .slide-kpi small { display: block; color: #526174; font-size: 12px; overflow-wrap: anywhere; }
    .slide-kpi strong { display: block; margin: 7px 0; font-size: clamp(23px, 3vw, 34px); line-height: 1.15; overflow-wrap: anywhere; }
    ul { max-width: 75ch; margin: 24px 0 0; padding-left: 24px; }
    li { margin: 10px 0; color: #334155; font-size: 17px; }
    .evidence-bars { display: grid; gap: 10px; margin-top: 28px; }
    .evidence-row { display: grid; grid-template-columns: minmax(90px, 1.2fr) minmax(100px, 3fr) minmax(72px, auto); align-items: center; gap: 14px; }
    .evidence-row > span { overflow-wrap: anywhere; font-size: 14px; }
    .evidence-row > strong { text-align: right; font-size: 14px; }
    .evidence-track { height: 15px; border-radius: 4px; background: #e8edf3; overflow: hidden; }
    .evidence-track i { display: block; height: 100%; border-radius: 4px; background: var(--brand-primary); }
    .evidence-track i.negative { background: #b4443c; }
    .evidence-caption { margin: 12px 0 0; color: #64748b; font-size: 11px; }
    .slide-table-scroll { max-width: 100%; margin-top: 24px; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #e4eaf0; text-align: left; overflow-wrap: anywhere; }
    th { color: #526174; font-size: 11px; text-transform: uppercase; }
    pre { max-height: 280px; margin: 20px 0 0; padding: 18px; overflow: auto; border-radius: 10px; background: #172b4d; color: #edf4fb; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
    footer { display: flex; justify-content: space-between; gap: 20px; margin-top: 36px; padding-top: 16px; border-top: 1px solid #e1e7ed; color: #64748b; font-size: 11px; }
    .presentation-navigation { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: min(100%, 1120px); margin: 0 auto; padding: 0 24px 26px; }
    .slide-dots { display: flex; flex-wrap: wrap; justify-content: center; gap: 7px; }
    .slide-dots button { width: 44px; min-height: 44px; padding: 0; border-color: transparent; background: transparent; color: #526174; }
    .slide-dots button[aria-current="true"] { background: var(--brand-primary); color: var(--brand-on-primary); }
    .presentation-caveats { width: min(100%, 1120px); margin: 0 auto; padding: 0 24px 30px; color: #526174; font-size: 11px; }
    .presentation-caveats summary { min-height: 44px; cursor: pointer; font-weight: 700; }
    .presentation-caveats li { margin: 5px 0; font-size: 12px; }
    .presentation-print-caveats { display: none; }
    .slide-notices { margin: 0 0 14px; color: #8a3b12; font-size: 14px; font-weight: 700; }
    @media (max-width: 700px) {
      .presentation-toolbar, .presentation-intro, .presentation-stage, .presentation-navigation, .presentation-caveats { padding-left: 14px; padding-right: 14px; }
      .presentation-toolbar { align-items: flex-start; }
      .presentation-brand span { display: none; }
      .presentation-slide { min-height: 560px; padding: 28px 22px; border-radius: 12px; }
      .slide-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .evidence-row { grid-template-columns: minmax(80px, 1fr) minmax(70px, 1.4fr) minmax(64px, auto); gap: 8px; }
      .presentation-navigation { gap: 8px; }
      .presentation-navigation > button { padding: 8px 11px; }
      footer span:last-child { max-width: 70%; text-align: right; }
    }
    @media print {
      @page { size: 16in 9in; margin: 0; }
      body { background: #fff; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .presentation-toolbar, .presentation-intro, .presentation-navigation, .presentation-caveats { display: none !important; }
      .presentation-stage { width: 100%; margin: 0; padding: 0; }
      .presentation-slide, .presentation-slide[hidden] { display: flex !important; width: 100%; min-height: 9in; padding: .55in; border: 0; border-radius: 0; box-shadow: none; break-after: page; page-break-after: always; }
      .presentation-print-caveats { display: block; padding: .55in; }
      h2 { font-size: 34pt; }
    }
  </style>
</head>
<body>
  <header class="presentation-toolbar">
    <div class="presentation-brand">${safeBrand.logoDataUrl ? `<img src="${escapeHtml(safeBrand.logoDataUrl)}" alt="">` : ''}<span>${escapeHtml(safeBrand.organization)}</span></div>
    <div class="presentation-actions"><button class="print" type="button" data-print>Imprimir / salvar PDF</button></div>
  </header>
  <div class="presentation-intro"><p><strong>${escapeHtml(presentation.title)}</strong> · ${escapeHtml(presentation.subtitle)}</p></div>
  <main class="presentation-stage">${presentation.slides.map((slide, index) => renderSlide(slide, index, total, presentation.notices)).join('')}${presentation.slides.some((slide) => slide.id === 'limites') ? '' : `<section class="presentation-print-caveats"><h2>Limites, método e origem</h2>${renderCaveats(presentation)}</section>`}</main>
  <nav class="presentation-navigation" aria-label="Navegação da apresentação">
    <button type="button" data-previous>Anterior</button>
    <div class="slide-dots">${presentation.slides.map((slide, index) => `<button type="button" data-goto="${index}" aria-label="Abrir lâmina ${index + 1}: ${escapeHtml(slide.title)}" aria-current="${index === 0}">${index + 1}</button>`).join('')}</div>
    <button type="button" data-next>Próxima</button>
  </nav>
  <details class="presentation-caveats"><summary>Limites, método de outliers e origem</summary>${renderCaveats(presentation)}</details>
  <script id="presentation-data" type="application/json">${safeJson(presentation)}</script>
  <script>
    (() => {
      const slides = [...document.querySelectorAll('[data-slide]')]
      const previous = document.querySelector('[data-previous]')
      const next = document.querySelector('[data-next]')
      const dots = [...document.querySelectorAll('[data-goto]')]
      let current = 0
      const show = (index) => {
        current = Math.max(0, Math.min(index, slides.length - 1))
        slides.forEach((slide, position) => { slide.hidden = position !== current })
        dots.forEach((dot, position) => dot.setAttribute('aria-current', String(position === current)))
        previous.disabled = current === 0
        next.disabled = current === slides.length - 1
      }
      previous.addEventListener('click', () => show(current - 1))
      next.addEventListener('click', () => show(current + 1))
      dots.forEach((dot) => dot.addEventListener('click', () => show(Number(dot.dataset.goto))))
      document.querySelector('[data-print]').addEventListener('click', () => window.print())
      document.addEventListener('keydown', (event) => {
        if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'SUMMARY'].includes(document.activeElement?.tagName)) return
        if (event.key === 'ArrowLeft') show(current - 1)
        if (event.key === 'ArrowRight') show(current + 1)
      })
      show(0)
    })()
  </script>
</body>
</html>`
}
