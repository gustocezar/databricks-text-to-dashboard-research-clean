import { lazy, Suspense, useState } from 'react'
import { Check, Database, Download, FlaskConical, LayoutTemplate, LoaderCircle, Palette, ShieldCheck, TableProperties } from 'lucide-react'
import { api } from '../lib/api'
import { dashboardFileName, generateOfflineHtml } from '../lib/offline-html'
import { DASHBOARD_MODELS, type DashboardSpec, type ModelId } from '../../shared/dashboard'
import { createDashboardEvalEvidence, dashboardEvalFileName, emptyStateForDashboard, sealDescription } from '../../shared/genie-trace'
import { DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'
import { formatCell } from '../../shared/cell-format'
import { PresentationStudio } from './PresentationStudio'
import { RestrictedMarkdown } from './RestrictedMarkdown'

const DashboardChart = lazy(() => import('./DashboardChart').then((module) => ({ default: module.DashboardChart })))

interface Props {
  dashboard: DashboardSpec
  brand?: BrandConfig
  onSuggestion: (question: string) => void
  onVariantChange?: (modelId: ModelId) => void
}

export function DashboardView({ dashboard, brand = DEFAULT_BRAND, onSuggestion, onVariantChange }: Props) {
  const visibleRows = dashboard.table.rows.slice(0, 12)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const activeModel = DASHBOARD_MODELS.find((model) => model.id === dashboard.modelId) || DASHBOARD_MODELS[0]
  const emptyState = emptyStateForDashboard(dashboard)

  const exportOffline = async () => {
    setExporting(true)
    setExportError('')
    try {
      const { runtime, license } = await api<{ runtime: string; license: string }>('/api/dashboards/export-runtime')
      const html = generateOfflineHtml(dashboard, runtime, license, brand)
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = dashboardFileName(dashboard.title, dashboard.modelId)
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
    } catch (reason) {
      setExportError(reason instanceof Error ? reason.message : 'Não foi possível gerar o HTML offline.')
    } finally {
      setExporting(false)
    }
  }

  const exportEval = () => {
    const evidence = createDashboardEvalEvidence(dashboard)
    const url = URL.createObjectURL(new Blob([JSON.stringify(evidence, null, 2)], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = dashboardEvalFileName(dashboard.title)
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  return (
    <section className="dashboard-result" aria-live="polite" aria-label="Dashboard gerado">
      <div className="result-heading">
        <div>
          <div className={`source-badge ${dashboard.source}`}>
            {dashboard.source === 'genie' ? <Database size={14} /> : <FlaskConical size={14} />}
            {dashboard.source === 'genie' ? 'Dados Databricks · Genie' : 'Dados sintéticos · demonstração'}
          </div>
          {dashboard.trace?.seal && <span className={`genie-seal ${dashboard.trace.seal.trust}`}>{dashboard.trace.seal.label}</span>}
          <h2>{dashboard.title}</h2>
          <p>{dashboard.question}</p>
          {dashboard.trace?.seal && <p className="genie-seal-reason">{sealDescription(dashboard.trace.seal)}</p>}
        </div>
        <div className="result-actions">
          <span className="generated-at">{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(dashboard.generatedAt))}</span>
          <button className="button secondary export-button" type="button" onClick={exportOffline} disabled={exporting}>
            {exporting ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />}
            {exporting ? 'Gerando HTML…' : 'Baixar HTML interativo'}
          </button>
        </div>
      </div>

      {exportError && <div className="error-banner" role="alert">{exportError}</div>}

      {onVariantChange && <section className="report-variants" aria-labelledby="report-variants-title">
        <div className="variant-heading">
          <div><p className="overline">VERSÕES DO RELATÓRIO</p><h3 id="report-variants-title">Escolha como explorar o mesmo resultado</h3><p>Os gráficos se adaptam aos campos disponíveis. Nenhuma nova consulta é executada.</p></div>
          <LayoutTemplate size={22} aria-hidden="true" />
        </div>
        <div className="variant-grid" role="group" aria-label="Modelos de apresentação do relatório">
          {DASHBOARD_MODELS.map((model) => <button type="button" key={model.id} className={`variant-option ${dashboard.modelId === model.id ? 'selected' : ''}`} aria-pressed={dashboard.modelId === model.id} onClick={() => onVariantChange(model.id)}>
            <span className="variant-name">{dashboard.modelId === model.id && <Check size={15} aria-hidden="true" />}<strong>{model.shortName}</strong></span>
            <small>{model.charts}</small>
          </button>)}
        </div>
        <p className="variant-status" role="status">Exibindo <strong>{activeModel.name}</strong>. Dados, KPIs, narrativa e SQL permanecem inalterados.</p>
      </section>}

      {onVariantChange && <PresentationStudio key={dashboard.generatedAt} dashboard={dashboard} brand={brand} />}

      {dashboard.truncated && <div className="truncation-note" role="note">{dashboard.source === 'synthetic' ? 'A prévia local usa uma amostra limitada; o plano dbldatagen conserva o volume solicitado separadamente.' : 'O resultado foi limitado pelo BFF; KPIs e gráficos representam somente as linhas incorporadas, não o total da fonte. Refine a pergunta para uma análise mais específica.'}</div>}

      {brand.guidelines && <section className="brand-guidelines" aria-labelledby="brand-guidelines-title"><Palette size={19} /><div><h3 id="brand-guidelines-title">Diretrizes da marca{brand.organization ? ` · ${brand.organization}` : ''}</h3><p>{brand.guidelines}</p></div></section>}

      {dashboard.kpis.length > 0 && <div className="kpi-grid">
        {dashboard.kpis.map((item) => <article className="kpi" key={item.label}>
          <span>{item.label}</span>
          <strong>{formatCell(item.value)}</strong>
          {item.delta && <small>{item.delta}</small>}
        </article>)}
      </div>}

      {dashboard.charts.length > 0 ? <div className="charts-grid">
        {dashboard.charts.map((chart) => <article className="chart-card" key={chart.id}>
          <div className="chart-title"><h3>{chart.title}</h3><span>{chart.kind}</span></div>
          {chart.note && <p className="table-note">{chart.note}</p>}
          <Suspense fallback={<div className="chart-loading" role="status">Carregando visualização…</div>}><DashboardChart chart={chart} brand={brand} /></Suspense>
        </article>)}
      </div> : <div className="empty-chart"><TableProperties size={24} /><h3>{emptyState.title}</h3><p>{emptyState.description}</p></div>}

      <article className="narrative-card">
        <div className="narrative-icon"><ShieldCheck size={20} /></div>
        <div><h3>Leitura do resultado</h3><p><RestrictedMarkdown text={dashboard.narrative} /></p><small>{dashboard.source === 'genie' ? 'Resposta gerada pelo Genie; valide os números e o SQL antes de tomar decisões críticas.' : 'Conteúdo ilustrativo, sem consulta a um workspace.'}</small></div>
      </article>

      {dashboard.table.columns.length > 0 && <article className="table-card">
        <div className="section-title"><div><h3>Dados do resultado</h3><p>{dashboard.rowCount} linha(s) no conjunto retornado</p></div><TableProperties size={20} /></div>
        <div className="table-scroll"><table><thead><tr>{dashboard.table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
          <tbody>{visibleRows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={`${rowIndex}-${cellIndex}`}>{formatCell(cell, dashboard.table.columns[cellIndex])}</td>)}</tr>)}</tbody>
        </table></div>
        {dashboard.table.rows.length > visibleRows.length && <p className="table-note">Exibindo as primeiras {visibleRows.length} linhas recebidas.</p>}
      </article>}

      {dashboard.source === 'genie' && <details className="traceability-card">
        <summary><Database size={18} /><span><strong>Fontes e rastreabilidade</strong><small>{dashboard.sql.length ? `${dashboard.sql.length} consulta(s) SQL · referências e detalhes técnicos` : 'Nenhuma consulta SQL nesta resposta · ver detalhes'}</small></span></summary>
        <div className="traceability-body">
          <p className="traceability-intro">Veja o que o Genie retornou e de onde o SQL gerado referencia os dados. As referências são extraídas do SQL e não substituem a linhagem oficial do Unity Catalog.</p>
          {dashboard.trace && <dl className="traceability-metadata">
            <div><dt>Tipo de resposta</dt><dd>{dashboard.trace.responseKind === 'query' ? 'Consulta de dados' : dashboard.trace.responseKind === 'text-only' ? 'Somente texto' : 'Vazia'}</dd></div>
            <div><dt>Anexos / consultas</dt><dd>{dashboard.trace.attachmentCount} / {dashboard.trace.queryAttachmentCount}</dd></div>
            <div><dt>Conversa</dt><dd>{dashboard.trace.conversationId}</dd></div>
            <div><dt>Mensagem</dt><dd>{dashboard.trace.messageId}</dd></div>
          </dl>}
          {!dashboard.sql.length && <p className="traceability-empty">{dashboard.trace?.responseKind === 'query' ? 'Houve um anexo de consulta, mas o SQL não foi disponibilizado nesta resposta.' : 'Nenhuma consulta SQL foi retornada. Esta resposta não trouxe dados de tabela ou view; detalhe a pergunta para continuar.'}</p>}
          {dashboard.sql.map((item, index) => <section className="traceability-query" key={`${item.title}-${index}`}>
            <h4>{item.title}</h4>
            {item.seal && <p><span className={`genie-seal ${item.seal.trust}`}>{item.seal.label}</span> {sealDescription(item.seal)}</p>}
            {item.description && <div className="traceability-description">
              <strong>Descrição original do Genie — não validada</strong>
              <p className="table-note">Este metadado pode divergir da pergunta, do SQL e dos dados; use-o somente para diagnóstico.</p>
              <p>{item.description}</p>
            </div>}
            <h5>Referências detectadas no SQL</h5>
            {item.sources?.length ? <ul className="traceability-sources">{item.sources.map((source) => <li key={source}><code>{source}</code></li>)}</ul> : <p>Não foi possível identificar referências automaticamente. Confira o SQL completo.</p>}
            <details className="traceability-sql"><summary>Ver SQL gerado</summary><pre><code>{item.query}</code></pre></details>
          </section>)}
          <div className="eval-export">
            <div><strong>Evidência local para avaliação</strong><p>O JSON inclui pergunta, narrativa, nomes de colunas, SQL e IDs técnicos, mas não copia as linhas da tabela. Guarde somente em local aprovado.</p></div>
            <button className="button secondary" type="button" onClick={exportEval}><Download size={16} />Baixar eval JSON</button>
          </div>
        </div>
      </details>}

      {dashboard.suggestedQuestions.length > 0 && <div className="followup-section">
        <h3>Continue a análise</h3>
        <div className="suggestion-list">{dashboard.suggestedQuestions.map((question) => <button type="button" key={question} onClick={() => onSuggestion(question)}>{question}</button>)}</div>
      </div>}
    </section>
  )
}
