import { AlertTriangle, Download, Files, GitBranch, LayoutDashboard, ShieldCheck } from 'lucide-react'
import type { PowerBIReportSpec } from '../../shared/powerbi'
import { powerBIReportFamily, type PowerBIBatchResult } from '../lib/powerbi-batch'

interface Props {
  batch: PowerBIBatchResult
  onSelect: (spec: PowerBIReportSpec) => void
  onReset: () => void
}

function downloadBatch(batch: PowerBIBatchResult) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(batch, null, 2)], { type: 'application/json;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `powerbi-inventario-${new Date().toISOString().slice(0, 10)}.json`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export function PowerBIBatchOverview({ batch, onSelect, onReset }: Props) {
  const families = new Map<string, number>()
  batch.items.forEach((item) => families.set(powerBIReportFamily(item.spec), (families.get(powerBIReportFamily(item.spec)) || 0) + 1))
  const totals = batch.items.reduce((result, item) => {
    const metrics = item.spec.assessment.metrics
    for (const key of Object.keys(result) as (keyof typeof result)[]) result[key] += metrics[key]
    return result
  }, { pages: 0, visuals: 0, tables: 0, indicators: 0, bigNumbers: 0, joins: 0, rules: 0, roles: 0 })
  const duplicateGroups = [...families.values()].filter((count) => count > 1).length
  const cards = [
    ['Relatórios', batch.items.length], ['Páginas', totals.pages], ['Visuais', totals.visuals], ['Tabelas', totals.tables],
    ['Indicadores', totals.indicators], ['Big numbers', totals.bigNumbers], ['Joins', totals.joins], ['Regras', totals.rules],
  ] as const

  return <section className="powerbi-batch-result" aria-label="Inventário e observabilidade do lote Power BI">
    <div className="result-heading"><div><span className="source-badge synthetic"><Files size={14} />Lote estrutural · sem dados</span><h2>Inventário da migração</h2><p>{batch.items.length} baseline(s) criada(s) · {duplicateGroups} grupo(s) com possíveis versões · {batch.failures.length} falha(s)</p></div><div className="result-actions"><button className="button secondary" type="button" onClick={() => downloadBatch(batch)}><Download size={17} />Baixar inventário</button><button className="button primary" type="button" onClick={onReset}>Analisar outro lote</button></div></div>
    <div className="powerbi-disclaimer" role="note"><AlertTriangle size={20} /><div><strong>Assessment criado antes da reconstrução.</strong><p>As contagens orientam esforço e homologação. DataModel binário presente indica pacote com modelo incorporado, mas nenhum dado ou valor foi carregado.</p></div></div>
    <div className="powerbi-metrics powerbi-batch-metrics">{cards.map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>

    <section className="powerbi-batch-inventory"><div className="section-heading"><div><p className="overline">BASELINES E VERSÕES</p><h3>Relatórios reconhecidos</h3></div><p>Abra cada item para revisar a matriz de homologação.</p></div><div className="table-scroll"><table><thead><tr><th>Relatório / origem</th><th>Versão</th><th>Escopo</th><th>Baseline</th><th>Dados</th><th>Ação</th></tr></thead><tbody>{batch.items.map((item) => {
      const spec = item.spec
      const familyCount = families.get(powerBIReportFamily(spec)) || 1
      return <tr key={item.id}><td><strong>{spec.title}</strong><small>{spec.source.fileName} · {spec.source.inputKind.toUpperCase()} · {(spec.source.fileSize / 1024 / 1024).toFixed(2)} MB</small></td><td><span className={familyCount > 1 ? 'powerbi-version-badge multiple' : 'powerbi-version-badge'}><GitBranch size={13} />{familyCount > 1 ? `${familyCount} arquivos no grupo` : 'Única neste lote'}</span></td><td>{spec.summary.pages} páginas · {spec.summary.visuals} visuais<br /><small>{spec.assessment.metrics.indicators} indicadores · {spec.assessment.metrics.joins} joins · {spec.assessment.metrics.rules} regras</small></td><td><code>{spec.assessment.baselineId}</code></td><td>{spec.source.hasBinaryDataModel ? 'DataModel presente; não lido' : 'Não carregados'}</td><td><button className="button secondary" type="button" onClick={() => onSelect(spec)}><LayoutDashboard size={15} />Abrir assessment</button></td></tr>
    })}</tbody></table></div></section>

    {batch.failures.length > 0 && <section className="powerbi-warnings"><h3>Itens que exigem revisão</h3><ul>{batch.failures.map((failure, index) => <li key={`${failure.fileName}-${index}`}><strong>{failure.fileName}:</strong> {failure.error}</li>)}</ul></section>}
    {batch.ignored.length > 0 && <details className="powerbi-batch-ignored"><summary>{batch.ignored.length} arquivo(s) auxiliares ignorados</summary><p>Somente definições compatíveis entram na análise. Caches e arquivos locais não são necessários.</p><ul>{batch.ignored.slice(0, 30).map((path) => <li key={path}><code>{path}</code></li>)}</ul>{batch.ignored.length > 30 && <p>Lista resumida para os primeiros 30 itens.</p>}</details>}
    <div className="powerbi-batch-assurance"><ShieldCheck size={18} /><span>Os arquivos foram processados em memória. O inventário baixado contém estrutura e expressões, não dados do relatório.</span></div>
  </section>
}
