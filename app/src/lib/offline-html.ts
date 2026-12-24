import type { DashboardSpec, ModelId } from '../../shared/dashboard'
import { contrastingText, DEFAULT_BRAND, normalizeBrandConfig, type BrandConfig } from '../../shared/branding'

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] || character))

const safeJson = (value: unknown) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => ({
  '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029',
}[character] || character))

export function dashboardFileName(title: string, modelId?: ModelId) {
  const suffix = modelId ? `-${modelId}` : ''
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80 - suffix.length)
  return `${slug || 'dashboard'}${suffix}.html`
}

export function generateOfflineHtml(dashboard: DashboardSpec, runtime: string, license: string, brand: BrandConfig = DEFAULT_BRAND) {
  const safeRuntime = runtime.replace(/<\/script/gi, '<\\/script')
  const safeLicense = license.replace(/--/g, '—')
  const safeBrand = normalizeBrandConfig(brand)
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
  <meta name="referrer" content="no-referrer">
  <title>${escapeHtml(dashboard.title)} · Dashboard offline</title>
  <style>
    * { box-sizing: border-box; }
    :root { --brand-primary: ${safeBrand.colors.primary}; --brand-secondary: ${safeBrand.colors.secondary}; --brand-background: ${safeBrand.colors.background}; --brand-text: ${safeBrand.colors.text}; --brand-on-primary: ${contrastingText(safeBrand.colors.primary)}; }
    body { margin: 0; background: var(--brand-background); color: var(--brand-text); font-family: "Avenir Next", "Segoe UI", sans-serif; font-size: 16px; line-height: 1.6; }
    button, input, select { font: inherit; }
    input, select { min-height: 44px; border: 1px solid #d9e2ec; border-radius: 8px; background: #fff; color: var(--brand-text); }
    input:focus-visible, select:focus-visible, summary:focus-visible { outline: 3px solid var(--brand-secondary); outline-offset: 2px; }
    .offline-shell { width: min(100%, 1280px); margin: 0 auto; padding: 32px; }
    .offline-brand { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; font-size: 13px; font-weight: 800; letter-spacing: 0.04em; }
    .offline-brand img { display: block; width: auto; max-width: 180px; height: 44px; object-fit: contain; object-position: left center; }
    .offline-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 32px; margin-bottom: 24px; }
    .offline-header h1 { margin: 10px 0 6px; font-size: clamp(28px, 4vw, 44px); line-height: 1.15; letter-spacing: -0.035em; overflow-wrap: anywhere; }
    .offline-header p { max-width: 75ch; margin: 0; color: #475569; }
    .offline-badge { display: inline-block; padding: 5px 9px; border-radius: 6px; background: color-mix(in srgb, var(--brand-primary) 10%, white); color: var(--brand-primary); font-size: 12px; font-weight: 700; }
    .offline-seal { display: inline-block; margin: 6px 0 0; padding: 4px 9px; border: 1px solid currentColor; border-radius: 6px; background: #fff; font-size: 12px; font-weight: 700; }
    .offline-badge:has(+ .offline-seal) { margin-right: 8px; }
    .offline-seal.homologated { color: #17603c; }
    .offline-seal.certified-measures { color: #73520c; }
    .offline-seal.outside { color: #9b2c1f; }
    .offline-seal-reason { max-width: 75ch; font-size: 13px; }
    .offline-badge.synthetic { background: #fff3d6; color: #73520c; }
    .offline-date { color: #64748b; font-size: 12px; white-space: nowrap; }
    .offline-note { margin-bottom: 16px; padding: 12px 16px; border: 1px solid #c9d8ee; border-radius: 9px; background: #eaf1fb; color: #29466d; font-size: 14px; }
    .offline-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin-bottom: 16px; border: 1px solid #d9e2ec; border-radius: 12px; background: #fff; }
    .offline-kpi { min-width: 0; padding: 20px; border-right: 1px solid #d9e2ec; }
    .offline-kpi:last-child { border: 0; }
    .offline-kpi span, .offline-kpi small { display: block; color: #64748b; font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
    .offline-kpi strong { display: block; margin: 6px 0; font-size: clamp(23px, 3vw, 31px); line-height: 1.2; overflow-wrap: anywhere; }
    .offline-kpi small { color: var(--brand-secondary); }
    .offline-charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .offline-chart-card { min-width: 0; padding: 18px; border: 1px solid #d9e2ec; border-radius: 12px; background: #fff; }
    .offline-chart-card:first-child { grid-column: 1 / -1; }
    .offline-card-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 8px; }
    .offline-card-heading > div { min-width: 0; }
    .offline-card-heading h2 { margin: 0; font-size: 16px; line-height: 1.35; overflow-wrap: anywhere; }
    .offline-card-heading span { color: #64748b; font-size: 10px; text-transform: uppercase; overflow-wrap: anywhere; }
    .offline-filter { display: grid; gap: 4px; margin-bottom: 8px; color: #475569; font-size: 12px; }
    .offline-filter select { width: 100%; padding: 6px 10px; }
    .offline-chart { width: 100%; height: 300px; }
    .offline-empty { margin: 20px 0; color: #64748b; text-align: center; }
    .offline-empty-state { margin-top: 16px; padding: 28px; border: 1px dashed #d9e2ec; border-radius: 12px; background: #fff; text-align: center; }
    .offline-empty-state h2 { margin: 0 0 8px; font-size: 17px; }
    .offline-empty-state p { margin: 0; color: #475569; }
    .offline-narrative, .offline-brand-rules, .offline-table { margin-top: 16px; padding: 22px; border: 1px solid #d9e2ec; border-radius: 12px; background: #fff; }
    .offline-narrative { background: color-mix(in srgb, var(--brand-primary) 7%, white); }
    .offline-brand-rules { border-left: 4px solid var(--brand-primary); }
    .offline-brand-rules h2 { margin: 0 0 8px; font-size: 16px; }
    .offline-brand-rules p { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
    .offline-narrative h2, .offline-table h2 { margin: 0 0 8px; font-size: 17px; }
    .offline-narrative p { margin: 0; color: #334155; overflow-wrap: anywhere; }
    .offline-narrative a { color: var(--brand-primary); text-decoration: underline; }
    .offline-narrative code { padding: 2px 5px; border-radius: 4px; background: #e2e8f0; font-size: 0.9em; overflow-wrap: anywhere; }
    .offline-table-heading { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; margin-bottom: 14px; }
    .offline-search { display: grid; gap: 4px; min-width: min(100%, 280px); color: #475569; font-size: 12px; }
    .offline-search input { width: 100%; padding: 8px 12px; }
    .offline-table-scroll { max-width: 100%; max-height: 480px; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { position: sticky; top: 0; padding: 10px 12px; background: #fff; border-bottom: 1px solid #d9e2ec; color: #64748b; font-size: 10px; text-align: left; text-transform: uppercase; white-space: nowrap; }
    td { padding: 11px 12px; border-bottom: 1px solid #edf2f7; color: #334155; overflow-wrap: anywhere; }
    .offline-row-count { color: #64748b; font-size: 12px; }
    .offline-sql { margin-top: 16px; }
    .offline-sql details { margin-bottom: 8px; border: 1px solid #d9e2ec; border-radius: 9px; background: #fff; }
    .offline-sql summary { min-height: 44px; padding: 12px 16px; cursor: pointer; font-size: 13px; font-weight: 700; }
    .offline-sql pre { margin: 0; padding: 18px; overflow: auto; background: var(--brand-text); color: ${contrastingText(safeBrand.colors.text)}; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
    .offline-traceability { margin-top: 16px; border: 1px solid #d9e2ec; border-radius: 12px; background: #fff; }
    .offline-traceability > summary { min-height: 58px; padding: 13px 18px; cursor: pointer; }
    .offline-traceability > summary span { display: inline-grid; gap: 3px; margin-left: 8px; }
    .offline-traceability > summary strong { font-size: 14px; }
    .offline-traceability > summary small { color: #64748b; font-size: 11px; }
    .offline-traceability-body { padding: 16px 18px 18px; border-top: 1px solid #d9e2ec; color: #475569; font-size: 12px; }
    .offline-traceability-metadata { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 20px; margin: 0 0 16px; padding: 14px; border-radius: 9px; background: #f5f7fa; }
    .offline-traceability-metadata dt { color: #64748b; font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .offline-traceability-metadata dd { margin: 3px 0 0; overflow-wrap: anywhere; }
    .offline-traceability-query { margin-top: 12px; padding: 16px; border: 1px solid #d9e2ec; border-radius: 9px; }
    .offline-traceability-query h3 { margin: 0 0 7px; color: var(--brand-text); font-size: 14px; }
    .offline-traceability-query h4 { margin: 14px 0 7px; color: #64748b; font-size: 10px; text-transform: uppercase; }
    .offline-traceability-sources { display: flex; flex-wrap: wrap; gap: 7px; margin: 0; padding: 0; list-style: none; }
    .offline-traceability-sources code { display: block; padding: 6px 8px; border-radius: 6px; background: #f5f7fa; overflow-wrap: anywhere; }
    .offline-traceability-sql { margin-top: 14px; }
    .offline-traceability-sql summary { min-height: 44px; padding: 10px 0; cursor: pointer; font-weight: 700; }
    .offline-traceability-sql pre { margin: 0; padding: 18px; overflow: auto; border-radius: 8px; background: var(--brand-text); color: ${contrastingText(safeBrand.colors.text)}; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
    .offline-questions { margin-top: 22px; }
    .offline-questions h2 { font-size: 16px; }
    .offline-questions li { margin: 6px 0; color: #475569; }
    .offline-footer { margin-top: 28px; padding-top: 18px; border-top: 1px solid #d9e2ec; color: #64748b; font-size: 12px; }
    @media (max-width: 700px) {
      .offline-shell { padding: 20px 16px; }
      .offline-header, .offline-table-heading { flex-direction: column; gap: 10px; }
      .offline-date { white-space: normal; }
      .offline-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .offline-kpi:nth-child(2) { border-right: 0; }
      .offline-kpi:nth-child(-n+2) { border-bottom: 1px solid #d9e2ec; }
      .offline-charts { grid-template-columns: 1fr; }
      .offline-chart-card:first-child { grid-column: auto; }
      .offline-search { width: 100%; }
    }
    @media (max-width: 420px) {
      .offline-kpis { grid-template-columns: 1fr; }
      .offline-kpi { border-right: 0; border-bottom: 1px solid #d9e2ec; }
      .offline-kpi:last-child { border-bottom: 0; }
      .offline-chart-card, .offline-narrative, .offline-brand-rules, .offline-table { padding: 15px; }
      .offline-traceability-metadata { grid-template-columns: 1fr; }
      .offline-traceability-body { padding: 14px; }
    }
  </style>
</head>
<body>
  <main id="app"><p style="padding:32px">Carregando dashboard offline…</p></main>
  <script id="dashboard-data" type="application/json">${safeJson(dashboard)}</script>
  <script id="brand-data" type="application/json">${safeJson(safeBrand)}</script>
  <script>${safeRuntime}</script>
  <script>
    try {
      const dashboard = JSON.parse(document.getElementById('dashboard-data').textContent)
      const brand = JSON.parse(document.getElementById('brand-data').textContent)
      window.OfflineDashboard.render(document.getElementById('app'), dashboard, brand)
    } catch (error) {
      document.getElementById('app').textContent = 'Não foi possível renderizar este dashboard offline.'
      console.error(error)
    }
  </script>
  <!--
${safeLicense}
  -->
</body>
</html>`
}
