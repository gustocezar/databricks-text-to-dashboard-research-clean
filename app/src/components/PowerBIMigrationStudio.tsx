import { useMemo, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, Code2, Database, Download, FileJson, FlaskConical, GitBranch, LayoutDashboard, LoaderCircle, Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { DASHBOARD_MODELS, type ModelId } from '../../shared/dashboard'
import { DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'
import type { PowerBIReportSpec } from '../../shared/powerbi'
import {
  allPowerBISelection,
  buildPowerBIMigrationPlan,
  defaultPowerBISyntheticContract,
  POWERBI_ACCESS_LABELS,
  POWERBI_ACCESS_MODES,
  POWERBI_DELIVERY_LABELS,
  POWERBI_MIGRATION_DELIVERIES,
  POWERBI_MIGRATION_STRATEGIES,
  POWERBI_STRATEGY_LABELS,
  powerBIColumnId,
  powerBIMeasureId,
  powerBIVisualId,
  resolvePowerBISelection,
  validatePowerBIEnhancements,
  type PowerBIAccessMode,
  type PowerBIEnhancement,
  type PowerBIMigrationDelivery,
  type PowerBIMigrationPlan,
  type PowerBIMigrationStrategy,
  type PowerBISelectionInput,
  type PowerBISyntheticContract,
} from '../../shared/powerbi-migration'
import { buildPowerBISyntheticDashboard, generatePowerBIDbldatagenScript, generatePowerBISyntheticDataset, type PowerBISyntheticDataset } from '../../shared/powerbi-synthetic'
import type { DashboardSpec } from '../../shared/dashboard'
import { DashboardView } from './DashboardView'

interface Props {
  spec: PowerBIReportSpec
  brand?: BrandConfig
}

function download(content: string, type: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

function downloadJson(value: unknown, fileName: string) {
  download(JSON.stringify(value, null, 2), 'application/json;charset=utf-8', fileName)
}

function slug(value: string) {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'powerbi'
}

export function PowerBIMigrationStudio({ spec, brand = DEFAULT_BRAND }: Props) {
  const [accessMode, setAccessMode] = useState<PowerBIAccessMode>('metadata_only')
  const [strategy, setStrategy] = useState<PowerBIMigrationStrategy>('as_is')
  const [delivery, setDelivery] = useState<PowerBIMigrationDelivery>('react-app')
  const [layoutModelId, setLayoutModelId] = useState<ModelId>('executivo')
  const [selection, setSelection] = useState<PowerBISelectionInput>(() => allPowerBISelection(spec))
  const [enhancements, setEnhancements] = useState<PowerBIEnhancement[]>([])
  const [newKind, setNewKind] = useState<PowerBIEnhancement['kind']>('measure')
  const [newTable, setNewTable] = useState(spec.model.tables[0]?.name || '')
  const [newName, setNewName] = useState('')
  const [newExpression, setNewExpression] = useState('')
  const [newRationale, setNewRationale] = useState('')
  const [synthetic, setSynthetic] = useState<PowerBISyntheticContract>(() => defaultPowerBISyntheticContract(spec))
  const [plan, setPlan] = useState<PowerBIMigrationPlan | null>(null)
  const [dataset, setDataset] = useState<PowerBISyntheticDataset | null>(null)
  const [dashboard, setDashboard] = useState<DashboardSpec | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const effectiveSelection = useMemo(() => {
    try { return resolvePowerBISelection(spec, selection, strategy, strategy === 'enhancement' ? enhancements : []) }
    catch { return null }
  }, [spec, selection, strategy, enhancements])
  const selectionEnabled = strategy === 'selective' || strategy === 'redesign'

  const invalidate = () => {
    setPlan(null)
    setDataset(null)
    setDashboard(null)
    setError('')
  }
  const updateSynthetic = (patch: Partial<PowerBISyntheticContract>) => {
    invalidate()
    setSynthetic((current) => ({ ...current, ...patch }))
  }
  const togglePage = (pageId: string) => {
    invalidate()
    setSelection((current) => {
      const page = spec.report.pages.find((item) => item.id === pageId)
      const pages = new Set(current.pages)
      const visuals = new Set(current.visuals)
      if (pages.has(pageId)) {
        pages.delete(pageId)
        page?.visuals.forEach((visual) => visuals.delete(powerBIVisualId(pageId, visual.id)))
      } else pages.add(pageId)
      return { ...current, pages: [...pages], visuals: [...visuals] }
    })
  }
  const toggleVisual = (pageId: string, visualId: string) => {
    invalidate()
    setSelection((current) => {
      const id = powerBIVisualId(pageId, visualId)
      const pages = new Set(current.pages)
      const visuals = new Set(current.visuals)
      const effective = effectiveSelection?.visuals.includes(id) ?? visuals.has(id)
      if (effective) {
        if (pages.has(pageId)) {
          pages.delete(pageId)
          const page = spec.report.pages.find((item) => item.id === pageId)
          page?.visuals.forEach((visual) => visuals.add(powerBIVisualId(pageId, visual.id)))
        }
        visuals.delete(id)
      } else visuals.add(id)
      return { ...current, pages: [...pages], visuals: [...visuals] }
    })
  }
  const toggleMeasure = (id: string) => {
    invalidate()
    setSelection((current) => ({ ...current, measures: current.measures.includes(id) ? current.measures.filter((item) => item !== id) : [...current.measures, id] }))
  }
  const addEnhancement = () => {
    setError('')
    const id = newKind === 'measure' ? powerBIMeasureId(newTable, newName.trim()) : powerBIColumnId(newTable, newName.trim())
    const enhancement: PowerBIEnhancement = { id, kind: newKind, table: newTable, name: newName.trim(), expression: newExpression.trim(), rationale: newRationale.trim() || 'Novo artefato solicitado na cópia de trabalho.' }
    try {
      const next = [...enhancements, enhancement]
      validatePowerBIEnhancements(spec, next)
      invalidate()
      setEnhancements(next)
      setNewName('')
      setNewExpression('')
      setNewRationale('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível adicionar o campo.')
    }
  }
  const generate = async () => {
    setBusy(true)
    setError('')
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    try {
      const nextPlan = buildPowerBIMigrationPlan(spec, { accessMode, strategy, delivery, layoutModelId, selection, enhancements, synthetic })
      setPlan(nextPlan)
      if (nextPlan.synthetic.enabled) {
        const nextDataset = generatePowerBISyntheticDataset(spec, nextPlan)
        setDataset(nextDataset)
        setDashboard(buildPowerBISyntheticDashboard(spec, nextPlan, nextDataset))
      } else {
        setDataset(null)
        setDashboard(null)
      }
    } catch (reason) {
      setPlan(null)
      setDataset(null)
      setDashboard(null)
      setError(reason instanceof Error ? reason.message : 'Não foi possível montar o plano.')
    } finally { setBusy(false) }
  }

  const fileBase = `${slug(spec.title)}-${spec.assessment.baselineId}`
  const automaticCount = effectiveSelection ? Object.values(effectiveSelection.automatic).reduce((total, items) => total + items.length, 0) : 0

  return <div className="powerbi-migration-studio">
    <section className="migration-intro">
      <div><p className="overline">ENGENHARIA REVERSA + GÊMEO SINTÉTICO</p><h3>Migre mesmo sem acesso às fontes.</h3><p>Planeje o destino, escolha os artefatos e teste com dados reproduzíveis. O Power BI original permanece intacto.</p></div><GitBranch size={30} />
    </section>
    <div className="synthetic-truth" role="note"><FlaskConical size={20} /><div><strong>Estrutura real; números sintéticos até haver evidência externa.</strong><p>A prévia serve para funcionalidade, layout, carga e comparação controlada. Ela não homologa valores reais, RLS de produção nem desempenho real.</p></div></div>

    <section className="migration-step" aria-labelledby="migration-access-title">
      <div className="migration-step-heading"><span>1</span><div><h4 id="migration-access-title">Como você quer acessar os dados?</h4><p>A escolha registra a capacidade do plano; não abre conexões automaticamente.</p></div></div>
      <div className="migration-access-grid">{POWERBI_ACCESS_MODES.map((mode) => <label key={mode} className={accessMode === mode ? 'selected' : ''}><input type="radio" name={`access-${spec.assessment.baselineId}`} checked={accessMode === mode} onChange={() => { invalidate(); setAccessMode(mode) }} /><strong>{POWERBI_ACCESS_LABELS[mode].name}</strong><small>{POWERBI_ACCESS_LABELS[mode].description}</small></label>)}</div>
      {accessMode === 'embedded_data' && <p className="migration-inline-warning"><AlertTriangle size={16} />{spec.source.hasBinaryDataModel ? 'DataModel binário detectado, mas dados Import utilizáveis não estão confirmados. A extração VertiPaq continua pendente.' : 'Nenhum DataModel binário foi detectado. Não há dados embutidos confirmados.'}</p>}
      {accessMode.startsWith('live_') && <p className="migration-inline-warning"><ShieldCheck size={16} />OAuth e o conector online não estão configurados. O plano registrará essa dependência, sem consultar a origem.</p>}
    </section>

    <section className="migration-step" aria-labelledby="migration-strategy-title">
      <div className="migration-step-heading"><span>2</span><div><h4 id="migration-strategy-title">O que migrar e como transformar?</h4><p>Escolha fidelidade, escopo seletivo, aprimoramento ou redesenho.</p></div></div>
      <div className="migration-strategy-grid">{POWERBI_MIGRATION_STRATEGIES.map((item) => <button type="button" key={item} className={strategy === item ? 'selected' : ''} aria-pressed={strategy === item} onClick={() => { invalidate(); setStrategy(item) }}><strong>{POWERBI_STRATEGY_LABELS[item].name}</strong><small>{POWERBI_STRATEGY_LABELS[item].description}</small>{strategy === item && <Check size={16} />}</button>)}</div>
      <label className="migration-delivery">Destino principal<select value={delivery} onChange={(event) => { invalidate(); setDelivery(event.target.value as PowerBIMigrationDelivery) }}>{POWERBI_MIGRATION_DELIVERIES.map((item) => <option key={item} value={item}>{POWERBI_DELIVERY_LABELS[item].name}</option>)}</select><small>{POWERBI_DELIVERY_LABELS[delivery].state}</small></label>
    </section>

    <section className="migration-step" aria-labelledby="migration-selection-title">
      <div className="migration-step-heading"><span>3</span><div><h4 id="migration-selection-title">Artefatos e dependências</h4><p>{selectionEnabled ? 'Marque o escopo desejado. As dependências entram no fechamento antes da geração.' : 'Esta estratégia conserva o escopo legível completo; use Migração seletiva ou Redesenhar para editar.'}</p></div></div>
      {selectionEnabled && <div className="migration-selection-actions"><button className="button secondary" type="button" onClick={() => { invalidate(); setSelection(allPowerBISelection(spec)) }}>Selecionar tudo</button><button className="button secondary" type="button" onClick={() => { invalidate(); setSelection({ pages: [], visuals: [], measures: [] }) }}>Limpar seleção</button></div>}
      <div className="migration-selection-grid">
        <div className="migration-artifact-tree"><h5><LayoutDashboard size={17} />Páginas e visuais</h5>{spec.report.pages.map((page) => <details key={page.id} open={selection.pages.includes(page.id)}><summary><label><input type="checkbox" disabled={!selectionEnabled} checked={selectionEnabled ? selection.pages.includes(page.id) : Boolean(effectiveSelection?.pages.includes(page.id))} onChange={() => togglePage(page.id)} /><span>{page.name}</span></label><small>{page.visuals.length} visuais</small></summary><div>{page.visuals.map((visual) => {
          const id = powerBIVisualId(page.id, visual.id)
          const checked = selectionEnabled ? effectiveSelection?.visuals.includes(id) : Boolean(effectiveSelection?.visuals.includes(id))
          return <label key={id}><input type="checkbox" disabled={!selectionEnabled} checked={Boolean(checked)} onChange={() => toggleVisual(page.id, visual.id)} /><span>{visual.title || visual.type}</span><small>{visual.type}</small></label>
        })}</div></details>)}{!spec.report.pages.length && <p className="field-help">Nenhuma página legível; selecione medidas abaixo quando disponíveis.</p>}</div>
        <div className="migration-artifact-tree"><h5><Database size={17} />Medidas e indicadores</h5>{spec.model.tables.map((table) => <details key={table.name} open={table.measures.length > 0}><summary><span>{table.name}</span><small>{table.measures.length} medidas</small></summary><div>{table.measures.map((measure) => {
          const id = powerBIMeasureId(table.name, measure.name)
          return <label key={id}><input type="checkbox" disabled={!selectionEnabled} checked={selectionEnabled ? selection.measures.includes(id) : Boolean(effectiveSelection?.measures.includes(id))} onChange={() => toggleMeasure(id)} /><span>{measure.name}</span><small>{measure.expression.slice(0, 60)}</small></label>
        })}{!table.measures.length && <p className="field-help">Nenhuma medida explícita.</p>}</div></details>)}{!spec.model.tables.length && <p className="field-help">Modelo semântico não legível neste pacote.</p>}</div>
      </div>
      {effectiveSelection && <div className="dependency-summary"><div><strong>{effectiveSelection.pages.length}</strong><span>páginas</span></div><div><strong>{effectiveSelection.visuals.length}</strong><span>visuais</span></div><div><strong>{effectiveSelection.measures.length}</strong><span>medidas</span></div><div><strong>{effectiveSelection.tables.length}</strong><span>tabelas</span></div><div><strong>{effectiveSelection.relationships.length}</strong><span>joins</span></div><div><strong>{automaticCount}</strong><span>dependências</span></div></div>}
      {effectiveSelection && <details className="dependency-details"><summary><GitBranch size={16} />Ver fechamento de dependências e pendências</summary><div className="dependency-columns"><section><h5>Incluídos automaticamente</h5>{Object.entries(effectiveSelection.automatic).map(([kind, items]) => <div key={kind}><strong>{kind}</strong>{items.length ? <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul> : <p>Nenhum item adicional.</p>}</div>)}</section><section><h5>Revisões necessárias</h5>{effectiveSelection.unresolved.length ? <ul>{effectiveSelection.unresolved.map((item) => <li key={item}>{item}</li>)}</ul> : <p>Nenhuma referência não resolvida.</p>}{effectiveSelection.warnings.map((item) => <p className="migration-warning-text" key={item}>{item}</p>)}</section></div></details>}
    </section>

    {strategy === 'enhancement' && <section className="migration-step" aria-labelledby="migration-enhancement-title">
      <div className="migration-step-heading"><span>+</span><div><h4 id="migration-enhancement-title">Novos campos e indicadores</h4><p>As alterações são declaradas para uma cópia PBIP/TMDL ou para o destino; o PBIX original nunca é regravado.</p></div></div>
      <div className="enhancement-form"><label>Tipo<select value={newKind} onChange={(event) => setNewKind(event.target.value as PowerBIEnhancement['kind'])}><option value="measure">Nova medida</option><option value="calculated-column">Nova coluna calculada</option></select></label><label>Tabela<select value={newTable} onChange={(event) => setNewTable(event.target.value)}>{spec.model.tables.map((table) => <option key={table.name} value={table.name}>{table.name}</option>)}</select></label><label>Nome<input value={newName} maxLength={120} onChange={(event) => setNewName(event.target.value)} placeholder="Ex.: Receita ajustada" /></label><label className="enhancement-expression">Expressão DAX preservada<textarea value={newExpression} maxLength={4000} onChange={(event) => setNewExpression(event.target.value)} placeholder="SUM(Vendas[Valor])" /></label><label className="enhancement-expression">Objetivo do novo artefato<input value={newRationale} maxLength={300} onChange={(event) => setNewRationale(event.target.value)} placeholder="Por que este indicador será acrescentado?" /></label><button className="button secondary" type="button" disabled={!newTable || !newName.trim() || !newExpression.trim()} onClick={addEnhancement}><Plus size={16} />Adicionar à cópia planejada</button></div>
      {enhancements.length > 0 && <div className="enhancement-list">{enhancements.map((item) => <article key={item.id}><div><strong>{item.name}</strong><span>{item.kind === 'measure' ? 'Medida' : 'Coluna calculada'} · {item.id}</span><code>{item.expression}</code><small>{item.rationale}</small></div><button className="icon-button" type="button" aria-label={`Remover ${item.name}`} onClick={() => { invalidate(); setEnhancements((current) => current.filter((candidate) => candidate.id !== item.id)) }}><Trash2 size={16} /></button></article>)}</div>}
    </section>}

    <section className="migration-step" aria-labelledby="migration-layout-title">
      <div className="migration-step-heading"><span>4</span><div><h4 id="migration-layout-title">Modelo visual da prévia</h4><p>Compare os seis formatos antes de gerar. No modo como está, a baseline original continua preservada.</p></div></div>
      <div className="migration-layout-grid">{DASHBOARD_MODELS.map((model) => <button type="button" key={model.id} className={layoutModelId === model.id ? 'selected' : ''} aria-pressed={layoutModelId === model.id} onClick={() => { invalidate(); setLayoutModelId(model.id) }}><span>{model.shortName}</span><strong>{model.purpose}</strong><small>{model.charts}</small></button>)}</div>
    </section>

    <section className="migration-step" aria-labelledby="migration-synthetic-title">
      <div className="migration-step-heading"><span>5</span><div><h4 id="migration-synthetic-title">Carga sintética e isolamento</h4><p>Seed repetível, integridade referencial e volume separado da amostra local.</p></div></div>
      <label className="synthetic-toggle"><input type="checkbox" checked={synthetic.enabled} onChange={(event) => updateSynthetic({ enabled: event.target.checked })} /><span><strong>Gerar gêmeo sintético</strong><small>Prévia local e script dbldatagen; escrita no Unity Catalog sempre desligada neste artefato.</small></span></label>
      {synthetic.enabled && <div className="synthetic-config"><label>Seed reproduzível<input value={synthetic.seed} maxLength={120} onChange={(event) => updateSynthetic({ seed: event.target.value })} /></label><label>Perfil<select value={synthetic.profile} onChange={(event) => { const profile = event.target.value as PowerBISyntheticContract['profile']; updateSynthetic({ profile, rowsPerTable: profile === 'performance' ? 10_000 : 40, localSampleRowsPerTable: profile === 'performance' ? 200 : 40 }) }}><option value="functional">Funcional · 40 linhas</option><option value="performance">Performance · plano de carga</option></select></label><label>Linhas por tabela no plano<input type="number" min={1} max={1_000_000_000} value={synthetic.rowsPerTable} onChange={(event) => { const rows = Number(event.target.value); updateSynthetic({ rowsPerTable: rows, localSampleRowsPerTable: Math.min(200, Math.max(1, Math.round(rows || 1))) }) }} /></label><label>Taxa de nulos<input type="number" min={0} max={0.95} step={0.01} value={synthetic.nullRate} onChange={(event) => updateSynthetic({ nullRate: Number(event.target.value) })} /></label><label>Início do período<input type="date" value={synthetic.dateStart} onChange={(event) => updateSynthetic({ dateStart: event.target.value })} /></label><label>Fim do período<input type="date" value={synthetic.dateEnd} onChange={(event) => updateSynthetic({ dateEnd: event.target.value })} /></label><label className="synthetic-edge"><input type="checkbox" checked={synthetic.includeEdgeCases} onChange={(event) => updateSynthetic({ includeEdgeCases: event.target.checked })} />Incluir zero, negativos, nulos e limites de data</label><details className="synthetic-destination"><summary>Schema sintético isolado</summary><div><label>Catálogo<input value={synthetic.destination.catalog} onChange={(event) => updateSynthetic({ destination: { ...synthetic.destination, catalog: event.target.value } })} /></label><label>Schema<input value={synthetic.destination.schema} onChange={(event) => updateSynthetic({ destination: { ...synthetic.destination, schema: event.target.value } })} /></label><p>Nenhum catálogo, schema ou tabela será criado pelo aplicativo. O script exige ação explícita do operador para gravar.</p></div></details></div>}
    </section>

    {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={() => setError('')}>×</button></div>}
    <div className="migration-generate"><div><Sparkles size={19} /><span>{synthetic.enabled ? 'Gera o plano, a amostra local e a prévia React com opção de HTML.' : 'Gera somente o plano declarativo, sem dados nem prévia.'}</span></div><button className="button primary" type="button" disabled={busy} onClick={generate}>{busy ? <LoaderCircle className="spin" size={18} /> : <Sparkles size={18} />}{busy ? 'Montando plano e amostra…' : synthetic.enabled ? 'Gerar plano e prévia sintética' : 'Gerar plano de migração'}</button></div>

    {plan && <section className="migration-generated" aria-label="Plano de migração gerado">
      <div className="section-heading"><div><p className="overline">PLANO GERADO · {plan.baselineId}</p><h3>{POWERBI_STRATEGY_LABELS[plan.strategy].name} → {POWERBI_DELIVERY_LABELS[plan.delivery].name}</h3></div><span className="migration-plan-status">Original preservado</span></div>
      <div className="synthetic-truth" role="alert"><AlertTriangle size={20} /><div><strong>Dados sintéticos não homologam produção.</strong><p>{plan.access.detail} Números reais, RLS e performance continuam com evidência pendente.</p></div></div>
      <div className="migration-downloads"><button className="button secondary" type="button" onClick={() => downloadJson(plan, `${fileBase}-plano-migracao.json`)}><FileJson size={16} />Plano JSON</button>{plan.synthetic.enabled && <button className="button secondary" type="button" onClick={() => download(generatePowerBIDbldatagenScript(spec, plan), 'text/x-python;charset=utf-8', `${fileBase}-dbldatagen.py`)}><Code2 size={16} />Script dbldatagen</button>}{dataset && <button className="button secondary" type="button" onClick={() => downloadJson(dataset, `${fileBase}-dados-sinteticos.json`)}><Download size={16} />Amostra sintética</button>}</div>
      {plan.warnings.length > 0 && <details className="migration-plan-warnings"><summary>{plan.warnings.length} limite(s) e dependência(s) registrada(s)</summary><ul>{plan.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></details>}
      {dataset && <section className="synthetic-observability"><div><strong>{dataset.tables.length}</strong><span>tabelas geradas</span></div><div><strong>{dataset.tables.reduce((total, table) => total + table.materializedRowCount, 0)}</strong><span>linhas na amostra</span></div><div><strong>{dataset.indicators.filter((indicator) => indicator.status === 'calculated').length}</strong><span>medidas avaliadas</span></div><div><strong>{dataset.indicators.filter((indicator) => indicator.status === 'unsupported').length}</strong><span>DAX para revisão</span></div><div><strong>{dataset.relationships.filter((relationship) => relationship.status === 'verified').length}/{dataset.relationships.length}</strong><span>joins íntegros</span></div></section>}
      {dataset && dataset.relationships.length > 0 && <div className="synthetic-relationships">{dataset.relationships.map((relationship) => <span className={relationship.status} key={relationship.id}>{relationship.status === 'verified' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}<strong>{relationship.id}</strong>{relationship.detail}</span>)}</div>}
    </section>}

    {dashboard && <div className="migration-dashboard-preview"><div className="migration-preview-label"><FlaskConical size={18} /><span>Prévia React interativa · use “Baixar HTML interativo” para levar o mesmo snapshot sintético.</span></div><DashboardView dashboard={dashboard} brand={brand} onSuggestion={() => {}} /></div>}
  </div>
}
