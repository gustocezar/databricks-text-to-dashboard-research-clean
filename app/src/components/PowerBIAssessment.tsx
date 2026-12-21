import { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock3, Download, FileUp, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import type { PowerBIReportSpec } from '../../shared/powerbi'
import { createPowerBIValueEvidenceTemplate, parsePowerBIValueEvidence, runPowerBIHomologation, type PowerBIValidationStatus, type PowerBIValueObservation } from '../../shared/powerbi-validation'
import { PowerBIRecommendations } from './PowerBIRecommendations'
import { PowerBIPerformance } from './PowerBIPerformance'

interface Props {
  spec: PowerBIReportSpec
}

const statusLabels: Record<PowerBIValidationStatus, string> = {
  passed: 'Aprovado', divergent: 'Divergente', pending: 'Pendente', 'not-applicable': 'Não aplicável',
}
const categoryLabels = { structure: 'Estrutura', model: 'Modelo', governance: 'Governança', values: 'Valores' } as const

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

function valueText(value: number | null | undefined) {
  return value === null || value === undefined ? 'Não informado' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 12 }).format(value)
}

function StatusIcon({ status }: { status: PowerBIValidationStatus }) {
  if (status === 'passed') return <CheckCircle2 size={16} />
  if (status === 'divergent') return <XCircle size={16} />
  if (status === 'pending') return <Clock3 size={16} />
  return <ShieldCheck size={16} />
}

export function PowerBIAssessment({ spec }: Props) {
  const [evidence, setEvidence] = useState<PowerBIValueObservation[]>([])
  const [homologation, setHomologation] = useState(() => runPowerBIHomologation(spec))
  const [error, setError] = useState('')
  const evidenceInputRef = useRef<HTMLInputElement>(null)
  const latest = homologation.attempts.at(-1)!
  const observations = new Map(evidence.map((observation) => [observation.indicatorId.toLocaleLowerCase(), observation]))
  const valueChecks = new Map(latest.checks.filter((check) => check.indicatorId).map((check) => [check.indicatorId!.toLocaleLowerCase(), check]))
  const metrics = spec.assessment.metrics
  const cards = [
    ['Páginas', metrics.pages, `${metrics.visuals} visuais · ${metrics.unmappedVisuals} para revisão`],
    ['Tabelas', metrics.tables, `${metrics.columns} colunas · ${metrics.calculatedColumns} calculadas`],
    ['Joins', metrics.joins, `${metrics.activeJoins} ativos · ${metrics.inactiveJoins} inativos`],
    ['Indicadores', metrics.indicators, `${metrics.bigNumbers} big numbers identificados`],
    ['Regras', metrics.rules, `${metrics.filters} filtros · ${metrics.rlsRules} regras RLS`],
    ['Papéis RLS', metrics.roles, 'Associação de usuários ainda não migrada'],
    ['Partições', metrics.partitions, `${metrics.sources} fonte(s) de linhagem`],
    ['Databricks', metrics.databricksSources, `${metrics.databricksTables} objeto(s) com nome triplo · UC não verificado`],
  ] as const

  const rerun = (nextEvidence = evidence) => {
    setError('')
    setHomologation((current) => runPowerBIHomologation(spec, { evidence: nextEvidence, previousAttempts: current.attempts }))
  }

  const importEvidence = async (file: File | null) => {
    if (!file) return
    setError('')
    try {
      const parsed = parsePowerBIValueEvidence(JSON.parse(await file.text()))
      setEvidence(parsed.observations)
      rerun(parsed.observations)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível ler a evidência.')
    } finally {
      if (evidenceInputRef.current) evidenceInputRef.current.value = ''
    }
  }

  return <div className="powerbi-assessment">
    <section className="powerbi-baseline-heading"><div><p className="overline">ASSESSMENT · BASELINE {spec.assessment.baselineId}</p><h3>O original antes da migração</h3><p>Inventário criado em {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(spec.assessment.createdAt))} · impressão digital {spec.assessment.sourceFingerprint.slice(0, 12)}…</p></div><ClipboardCheck size={30} /></section>
    <div className="powerbi-assessment-grid">{cards.map(([label, value, detail]) => <article key={label}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>)}</div>

    <PowerBIRecommendations spec={spec} />

    <section className="powerbi-indicators"><div className="section-heading"><div><p className="overline">BIG NUMBERS E INDICADORES</p><h3>Baseline para reconciliação</h3></div><p>{homologation.coveredIndicators} de {homologation.totalIndicators} com valores de origem e destino.</p></div>
      {spec.assessment.indicators.length ? <div className="table-scroll"><table><thead><tr><th>Indicador</th><th>Origem / tipo</th><th>Formato</th><th>Power BI</th><th>Destino</th><th>Situação</th></tr></thead><tbody>{spec.assessment.indicators.map((indicator) => {
        const observation = observations.get(indicator.id.toLocaleLowerCase())
        const check = valueChecks.get(indicator.id.toLocaleLowerCase())
        const status = check?.status || 'pending'
        return <tr key={indicator.id}><td><strong>{indicator.name}</strong><small>{indicator.id}</small></td><td>{indicator.table || 'Visual do relatório'}<small>{indicator.kind === 'measure' ? 'Medida DAX' : 'Big number visual'} · {indicator.visuals.length} uso(s)</small></td><td>{indicator.formatString || 'Não recuperado'}</td><td>{valueText(observation?.sourceValue)}</td><td>{valueText(observation?.targetValue)}</td><td><span className={`validation-status status-${status}`}><StatusIcon status={status} />{statusLabels[status]}</span></td></tr>
      })}</tbody></table></div> : <div className="powerbi-empty">Nenhuma medida ou big number foi identificado na definição legível. A homologação numérica depende de outra fonte de evidência.</div>}
    </section>

    <PowerBIPerformance spec={spec} />

    <section className="powerbi-homologation"><div className="section-heading"><div><p className="overline">HOMOLOGAÇÃO AGÊNTICA</p><h3>Validar, diagnosticar e reexecutar</h3></div><div className={`homologation-badge status-${latest.status}`}><strong>{latest.status === 'approved-scope' ? 'Escopo homologado' : latest.status === 'divergent' ? 'Divergências encontradas' : 'Aguardando evidências'}</strong><span>{latest.structuralApproved ? 'Estrutura sem divergências' : 'Estrutura divergente'}</span></div></div>
      <div className="powerbi-validation-notice" role="note"><AlertTriangle size={19} /><div><strong>A aprovação é limitada às evidências disponíveis.</strong><p>A estrutura é comparada automaticamente. Para valores, baixe o modelo, preencha os números observados no Power BI e no destino no mesmo contexto e importe o JSON. Valores ausentes nunca são tratados como zero ou aprovados.</p></div></div>
      <div className="powerbi-validation-actions">
        <input ref={evidenceInputRef} id={`evidence-${spec.assessment.baselineId}`} type="file" accept=".json,application/json" onChange={(event) => importEvidence(event.target.files?.[0] || null)} />
        <button className="button primary" type="button" onClick={() => rerun()}><RefreshCw size={16} />Revalidar e reconciliar</button>
        <button className="button secondary" type="button" onClick={() => downloadJson(createPowerBIValueEvidenceTemplate(spec), `powerbi-evidencias-${spec.assessment.baselineId}.json`)}><Download size={16} />Baixar modelo de valores</button>
        <button className="button secondary" type="button" onClick={() => evidenceInputRef.current?.click()}><FileUp size={16} />Importar evidências</button>
        <button className="button secondary" type="button" onClick={() => downloadJson({ assessment: spec.assessment, homologation, evidence: { kind: 'PowerBIValueEvidence', version: 1, observations: evidence } }, `powerbi-homologacao-${spec.assessment.baselineId}.json`)}><Download size={16} />Baixar matriz</button>
      </div>
      {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={() => setError('')}>×</button></div>}

      <div className="powerbi-validation-summary"><span className="passed">{latest.summary.passed} aprovados</span><span className="divergent">{latest.summary.divergent} divergentes</span><span className="pending">{latest.summary.pending} pendentes</span><span>{latest.summary['not-applicable']} não aplicáveis</span><span>Tentativa {latest.attempt}</span></div>
      <div className="table-scroll powerbi-validation-matrix"><table><thead><tr><th>Situação</th><th>Categoria / validação</th><th>Baseline</th><th>Resultado</th><th>Diagnóstico e próxima ação</th></tr></thead><tbody>{latest.checks.map((check) => <tr key={check.id} className={`validation-row status-${check.status}`}><td><span className={`validation-status status-${check.status}`}><StatusIcon status={check.status} />{statusLabels[check.status]}</span></td><td><strong>{check.label}</strong><small>{categoryLabels[check.category]}</small></td><td>{check.expected}</td><td>{check.actual}</td><td>{check.diagnosis}<small>{check.correctionAction}</small></td></tr>)}</tbody></table></div>
      {latest.corrections.length > 0 && <div className="powerbi-corrections"><h4>Correções e informações para o próximo ciclo</h4><ol>{latest.corrections.map((correction, index) => <li key={`${index}-${correction}`}>{correction}</li>)}</ol></div>}
    </section>

    <section className="powerbi-attempts"><div className="section-heading"><div><p className="overline">OBSERVABILIDADE</p><h3>Histórico de tentativas</h3></div><p>As últimas 20 execuções ficam no pacote de homologação baixado.</p></div><div className="table-scroll"><table><thead><tr><th>Tentativa</th><th>Data</th><th>Estado</th><th>Aprovados</th><th>Divergentes</th><th>Pendentes</th></tr></thead><tbody>{[...homologation.attempts].reverse().map((attempt) => <tr key={attempt.attempt}><td>#{attempt.attempt}</td><td>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(attempt.executedAt))}</td><td>{attempt.status === 'approved-scope' ? 'Escopo homologado' : attempt.status === 'divergent' ? 'Divergente' : 'Aguardando evidências'}</td><td>{attempt.summary.passed}</td><td>{attempt.summary.divergent}</td><td>{attempt.summary.pending}</td></tr>)}</tbody></table></div></section>
    <section className="powerbi-warnings"><h3>Limites registrados na baseline</h3><ul>{spec.assessment.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul></section>
  </div>
}
