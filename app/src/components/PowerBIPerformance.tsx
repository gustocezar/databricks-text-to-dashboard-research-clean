import { useRef, useState } from 'react'
import { AlertTriangle, Clock3, Download, FileUp, Gauge, Minus, TrendingDown, TrendingUp } from 'lucide-react'
import type { PowerBIReportSpec } from '../../shared/powerbi'
import { comparePowerBIPerformance, createPowerBIPerformanceTemplate, parsePowerBIPerformanceEvidence, type PowerBIPerformanceStatus } from '../../shared/powerbi-performance'

const statusLabels: Record<PowerBIPerformanceStatus, string> = {
  improved: 'Mais rápido', regressed: 'Mais lento', unchanged: 'Equivalente', pending: 'Pendente',
}

function downloadJson(value: unknown, fileName: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

function milliseconds(value: number | null | undefined) {
  return value === null || value === undefined ? 'Não informado' : `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value)} ms`
}

function percent(value: number | null) {
  if (value === null) return '—'
  return `${value > 0 ? '+' : ''}${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value)}%`
}

function Status({ status }: { status: PowerBIPerformanceStatus }) {
  if (status === 'improved') return <span className="performance-status improved"><TrendingDown size={15} />{statusLabels[status]}</span>
  if (status === 'regressed') return <span className="performance-status regressed"><TrendingUp size={15} />{statusLabels[status]}</span>
  if (status === 'unchanged') return <span className="performance-status unchanged"><Minus size={15} />{statusLabels[status]}</span>
  return <span className="performance-status pending"><Clock3 size={15} />{statusLabels[status]}</span>
}

export function PowerBIPerformance({ spec }: { spec: PowerBIReportSpec }) {
  const [evidence, setEvidence] = useState(() => createPowerBIPerformanceTemplate(spec))
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const comparison = comparePowerBIPerformance(spec, evidence)

  const importEvidence = async (file: File | null) => {
    if (!file) return
    setError('')
    try {
      setEvidence(parsePowerBIPerformanceEvidence(JSON.parse(await file.text()), spec))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível ler os tempos.')
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return <section className="powerbi-performance" aria-labelledby={`performance-${spec.assessment.baselineId}`}>
    <div className="section-heading"><div><p className="overline">PERFORMANCE · BASELINE × DESTINO</p><h3 id={`performance-${spec.assessment.baselineId}`}>Tempo de abertura e ganho por versão</h3></div><Gauge size={27} /></div>
    <div className="powerbi-analysis-timing"><strong>{milliseconds(spec.assessment.analysisDurationMs)}</strong><span>para analisar esta estrutura no BFF. Não é o tempo de abertura do Power BI nem do relatório migrado.</span></div>
    <div className="powerbi-validation-notice" role="note"><AlertTriangle size={19} /><div><strong>O ganho só é calculado com medições reais das duas versões.</strong><p>Use o Performance Analyzer do Power BI e a medição equivalente no destino. Copie os tempos para o modelo JSON, preservando contexto, filtros, dados, identidade e condições de execução. O arquivo exportado pelo Performance Analyzer ainda não é lido diretamente.</p></div></div>
    <div className="powerbi-validation-actions">
      <input ref={inputRef} id={`performance-evidence-${spec.assessment.baselineId}`} type="file" accept=".json,application/json" onChange={(event) => importEvidence(event.target.files?.[0] || null)} />
      <button className="button primary" type="button" onClick={() => downloadJson(evidence, `powerbi-performance-${spec.assessment.baselineId}.json`)}><Download size={16} />Baixar modelo de tempos</button>
      <button className="button secondary" type="button" onClick={() => inputRef.current?.click()}><FileUp size={16} />Importar tempos</button>
      <button className="button secondary" type="button" onClick={() => downloadJson({ evidence, comparison }, `powerbi-comparativo-performance-${spec.assessment.baselineId}.json`)}><Download size={16} />Baixar comparativo</button>
    </div>
    {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" aria-label="Fechar erro de desempenho" onClick={() => setError('')}>×</button></div>}

    <div className="powerbi-performance-summary">
      <article><span>Mais rápidos</span><strong>{comparison.summary.improved}</strong><small>{comparison.sourceLabel} → {comparison.targetLabel}</small></article>
      <article><span>Mais lentos</span><strong>{comparison.summary.regressed}</strong><small>Exigem investigação antes do aceite</small></article>
      <article><span>Equivalentes</span><strong>{comparison.summary.unchanged}</strong><small>Dentro da tolerância configurada</small></article>
      <article><span>Tempo somado comparado</span><strong>{percent(comparison.summary.improvementPct)}</strong><small>{milliseconds(comparison.summary.sourceComparedMs)} → {milliseconds(comparison.summary.targetComparedMs)} · positivo é ganho</small></article>
    </div>
    <p className="field-help">{comparison.summary.compared} par(es) medidos · {comparison.summary.pending} pendente(s). A soma compara somente pares preenchidos e não representa o tempo total de abertura quando visuais executam em paralelo.</p>
    <div className="table-scroll powerbi-performance-table"><table><thead><tr><th>Relatório / visual</th><th>Contexto</th><th>{comparison.sourceLabel}</th><th>{comparison.targetLabel}</th><th>Variação</th><th>DAX origem → destino</th><th>Situação</th></tr></thead><tbody>{comparison.rows.map((row, index) => <tr key={`${row.visualId}-${index}`}><td><strong>{row.title}</strong><small>{row.page} · {row.visualType}</small></td><td>{row.context}</td><td>{milliseconds(row.sourceDurationMs)}</td><td>{milliseconds(row.targetDurationMs)}</td><td>{row.deltaMs === null ? '—' : `${percent(row.improvementPct)} · ${milliseconds(Math.abs(row.deltaMs))}`}</td><td>{milliseconds(row.sourceDaxMs)} → {milliseconds(row.targetDaxMs)}</td><td><Status status={row.status} /></td></tr>)}</tbody></table></div>
  </section>
}
