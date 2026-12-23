import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, Code2, Database, Download, FileJson, FileUp, FlaskConical, GitBranch, LayoutDashboard, LoaderCircle, Plus, Save, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { DASHBOARD_MODELS, type ModelId } from '../../shared/dashboard'
import { DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'
import type { PowerBIReportSpec } from '../../shared/powerbi'
import { createPowerBIGuidedDraft, parsePowerBIGuidedDraft, powerBIGuidedSteps, type PowerBIGuidedStepId } from '../../shared/powerbi-guided-draft'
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

const GUIDED_STEP_LABELS: Record<PowerBIGuidedStepId, string> = {
  access: 'Acesso', strategy: 'Estratégia', scope: 'Escopo', enhancements: 'Aprimorar',
  layout: 'Layout', synthetic: 'Simulação', review: 'Revisão',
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
  const [notice, setNotice] = useState('')
  const [currentStep, setCurrentStep] = useState<PowerBIGuidedStepId>('access')
  const [visitedSteps, setVisitedSteps] = useState<ReadonlySet<PowerBIGuidedStepId>>(() => new Set(['access']))
  const [reviewConfirmed, setReviewConfirmed] = useState(false)
  const draftInputRef = useRef<HTMLInputElement>(null)

  const effectiveSelection = useMemo(() => {
    try { return resolvePowerBISelection(spec, selection, strategy, strategy === 'enhancement' ? enhancements : []) }
    catch { return null }
  }, [spec, selection, strategy, enhancements])
  const selectionEnabled = strategy === 'selective' || strategy === 'redesign'
  const steps = powerBIGuidedSteps(strategy)
  const stepIndex = Math.max(0, steps.indexOf(currentStep))
  const stepNumber = (step: PowerBIGuidedStepId) => steps.indexOf(step) + 1
  const reviewPlan = useMemo(() => {
    try { return buildPowerBIMigrationPlan(spec, { accessMode, strategy, delivery, layoutModelId, selection, enhancements, synthetic }) }
    catch { return null }
  }, [spec, accessMode, strategy, delivery, layoutModelId, selection, enhancements, synthetic])

  const invalidate = () => {
    setPlan(null)
    setDataset(null)
    setDashboard(null)
    setError('')
    setNotice('')
    setReviewConfirmed(false)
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
  const guidedInput = (step = currentStep) => ({ currentStep: step, accessMode, strategy, delivery, layoutModelId, selection, enhancements, synthetic })
  const saveDraft = () => {
    setError(''); setNotice('')
    try {
      const draft = createPowerBIGuidedDraft(spec, guidedInput())
      downloadJson(draft, `${fileBase}-rascunho-guiado.json`)
      setNotice('Rascunho baixado. Ele contém suas escolhas e expressões, mas não o relatório nem os dados de origem. Guarde-o em local autorizado.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar o rascunho.')
    }
  }
  const restoreDraft = async (file: File | null) => {
    if (!file) return
    setError(''); setNotice('')
    try {
      if (file.size > 1_000_000) throw new Error('O rascunho excede o limite de 1 MB.')
      const draft = parsePowerBIGuidedDraft(spec, JSON.parse(await file.text()))
      setAccessMode(draft.accessMode); setStrategy(draft.strategy); setDelivery(draft.delivery)
      setLayoutModelId(draft.layoutModelId); setSelection(draft.selection); setEnhancements(draft.enhancements)
      setSynthetic(draft.synthetic); setCurrentStep(draft.currentStep)
      const restoredSteps = powerBIGuidedSteps(draft.strategy)
      setVisitedSteps(new Set(restoredSteps.slice(0, restoredSteps.indexOf(draft.currentStep) + 1)))
      setPlan(null); setDataset(null); setDashboard(null); setReviewConfirmed(false)
      setNotice(`Rascunho de ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(draft.savedAt))} retomado. Revise as etapas antes de gerar.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível retomar o rascunho.')
    } finally {
      if (draftInputRef.current) draftInputRef.current.value = ''
    }
  }
  const goToStep = (step: PowerBIGuidedStepId) => {
    if (!visitedSteps.has(step)) return
    setError(''); setNotice(''); setCurrentStep(step)
  }
  const nextStep = () => {
    setError(''); setNotice('')
    try {
      if (currentStep === 'scope' && effectiveSelection && !effectiveSelection.pages.length && !effectiveSelection.measures.length) {
        throw new Error('Selecione ao menos uma página, visual ou medida antes de continuar.')
      }
      const next = steps[stepIndex + 1]
      if (!next) return
      if (next === 'review') buildPowerBIMigrationPlan(spec, guidedInput())
      setCurrentStep(next)
      setVisitedSteps((current) => new Set([...current, next]))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Revise esta etapa antes de continuar.')
    }
  }
  const generate = async () => {
    if (!reviewConfirmed) return setError('Confirme que revisou o escopo, os avisos e o uso de dados sintéticos antes de gerar.')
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
      <div><p className="overline">ENGENHARIA REVERSA + GÊMEO SINTÉTICO</p><h3>Planeje uma etapa de cada vez.</h3><p>Revise acesso, escopo, melhorias e evidências antes de gerar. O Power BI original permanece intacto.</p></div><GitBranch size={30} />
    </section>
    <div className="synthetic-truth" role="note"><FlaskConical size={20} /><div><strong>Estrutura real; números sintéticos até haver evidência externa.</strong><p>A prévia serve para funcionalidade, layout, carga e comparação controlada. Ela não homologa valores reais, RLS de produção nem desempenho real.</p></div></div>

    <div className="guided-draft-actions">
      <div><Save size={18} /><span><strong>Salve e retome sem upload automático.</strong><small>O rascunho JSON guarda escolhas e DAX, sem o relatório ou os dados de origem.</small></span></div>
      <div><button className="button secondary" type="button" onClick={saveDraft}><Save size={15} />Baixar rascunho</button><button className="button secondary" type="button" onClick={() => draftInputRef.current?.click()}><FileUp size={15} />Retomar rascunho</button></div>
      <input ref={draftInputRef} id={`guided-draft-${spec.assessment.baselineId}`} type="file" accept=".json,application/json" onChange={(event) => void restoreDraft(event.target.files?.[0] || null)} />
    </div>

    <nav className="guided-flow" aria-label="Etapas do planejamento">
      <div className="guided-flow-summary"><span>Etapa {stepIndex + 1} de {steps.length}</span><strong>{GUIDED_STEP_LABELS[currentStep]}</strong><small>{Math.round((stepIndex + 1) / steps.length * 100)}% do caminho revisado</small></div>
      <div className="guided-progress" aria-hidden="true"><span style={{ width: `${(stepIndex + 1) / steps.length * 100}%` }} /></div>
      <ol>{steps.map((step, index) => <li key={step} className={`${step === currentStep ? 'current' : ''} ${index < stepIndex ? 'complete' : ''}`}>
        <button type="button" disabled={!visitedSteps.has(step)} aria-current={step === currentStep ? 'step' : undefined} onClick={() => goToStep(step)}><span>{index < stepIndex ? <Check size={13} /> : index + 1}</span>{GUIDED_STEP_LABELS[step]}</button>
      </li>)}</ol>
    </nav>
    {notice && <div className="status-banner" role="status"><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={() => setNotice('')}>×</button></div>}

    <section className="migration-step" hidden={currentStep !== 'access'} aria-labelledby="migration-access-title">
      <div className="migration-step-heading"><span>{stepNumber('access')}</span><div><h4 id="migration-access-title">Como você quer acessar os dados?</h4><p>A escolha registra a capacidade do plano; não abre conexões automaticamente.</p></div></div>
      <div className="migration-access-grid">{POWERBI_ACCESS_MODES.map((mode) => <label key={mode} className={accessMode === mode ? 'selected' : ''}><input type="radio" name={`access-${spec.assessment.baselineId}`} checked={accessMode === mode} onChange={() => { invalidate(); setAccessMode(mode) }} /><strong>{POWERBI_ACCESS_LABELS[mode].name}</strong><small>{POWERBI_ACCESS_LABELS[mode].description}</small></label>)}</div>
      {accessMode === 'embedded_data' && <p className="migration-inline-warning"><AlertTriangle size={16} />{spec.source.hasBinaryDataModel ? 'DataModel binário detectado, mas dados Import utilizáveis não estão confirmados. A extração VertiPaq continua pendente.' : 'Nenhum DataModel binário foi detectado. Não há dados embutidos confirmados.'}</p>}
      {accessMode.startsWith('live_') && <p className="migration-inline-warning"><ShieldCheck size={16} />OAuth e o conector online não estão configurados. O plano registrará essa dependência, sem consultar a origem.</p>}
    </section>

    <section className="migration-step" hidden={currentStep !== 'strategy'} aria-labelledby="migration-strategy-title">
      <div className="migration-step-heading"><span>{stepNumber('strategy')}</span><div><h4 id="migration-strategy-title">O que migrar e como transformar?</h4><p>Escolha fidelidade, escopo seletivo, aprimoramento ou redesenho.</p></div></div>
      <div className="migration-strategy-grid">{POWERBI_MIGRATION_STRATEGIES.map((item) => <button type="button" key={item} className={strategy === item ? 'selected' : ''} aria-pressed={strategy === item} onClick={() => { invalidate(); setStrategy(item) }}><strong>{POWERBI_STRATEGY_LABELS[item].name}</strong><small>{POWERBI_STRATEGY_LABELS[item].description}</small>{strategy === item && <Check size={16} />}</button>)}</div>
      <label className="migration-delivery">Destino principal<select value={delivery} onChange={(event) => { invalidate(); setDelivery(event.target.value as PowerBIMigrationDelivery) }}>{POWERBI_MIGRATION_DELIVERIES.map((item) => <option key={item} value={item}>{POWERBI_DELIVERY_LABELS[item].name}</option>)}</select><small>{POWERBI_DELIVERY_LABELS[delivery].state}</small></label>
    </section>

    <section className="migration-step" hidden={currentStep !== 'scope'} aria-labelledby="migration-selection-title">
      <div className="migration-step-heading"><span>{stepNumber('scope')}</span><div><h4 id="migration-selection-title">Artefatos e dependências</h4><p>{selectionEnabled ? 'Marque o escopo desejado. As dependências entram no fechamento antes da geração.' : 'Esta estratégia conserva o escopo legível completo; use Migração seletiva ou Redesenhar para editar.'}</p></div></div>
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

    {strategy === 'enhancement' && <section className="migration-step" hidden={currentStep !== 'enhancements'} aria-labelledby="migration-enhancement-title">
      <div className="migration-step-heading"><span>{stepNumber('enhancements')}</span><div><h4 id="migration-enhancement-title">Novos campos e indicadores</h4><p>As alterações são declaradas para uma cópia PBIP/TMDL ou para o destino; o PBIX original nunca é regravado.</p></div></div>
      <div className="enhancement-form"><label>Tipo<select value={newKind} onChange={(event) => setNewKind(event.target.value as PowerBIEnhancement['kind'])}><option value="measure">Nova medida</option><option value="calculated-column">Nova coluna calculada</option></select></label><label>Tabela<select value={newTable} onChange={(event) => setNewTable(event.target.value)}>{spec.model.tables.map((table) => <option key={table.name} value={table.name}>{table.name}</option>)}</select></label><label>Nome<input value={newName} maxLength={120} onChange={(event) => setNewName(event.target.value)} placeholder="Ex.: Receita ajustada" /></label><label className="enhancement-expression">Expressão DAX preservada<textarea value={newExpression} maxLength={4000} onChange={(event) => setNewExpression(event.target.value)} placeholder="SUM(Vendas[Valor])" /></label><label className="enhancement-expression">Objetivo do novo artefato<input value={newRationale} maxLength={300} onChange={(event) => setNewRationale(event.target.value)} placeholder="Por que este indicador será acrescentado?" /></label><button className="button secondary" type="button" disabled={!newTable || !newName.trim() || !newExpression.trim()} onClick={addEnhancement}><Plus size={16} />Adicionar à cópia planejada</button></div>
      {enhancements.length > 0 && <div className="enhancement-list">{enhancements.map((item) => <article key={item.id}><div><strong>{item.name}</strong><span>{item.kind === 'measure' ? 'Medida' : 'Coluna calculada'} · {item.id}</span><code>{item.expression}</code><small>{item.rationale}</small></div><button className="icon-button" type="button" aria-label={`Remover ${item.name}`} onClick={() => { invalidate(); setEnhancements((current) => current.filter((candidate) => candidate.id !== item.id)) }}><Trash2 size={16} /></button></article>)}</div>}
    </section>}

    <section className="migration-step" hidden={currentStep !== 'layout'} aria-labelledby="migration-layout-title">
      <div className="migration-step-heading"><span>{stepNumber('layout')}</span><div><h4 id="migration-layout-title">Modelo visual da prévia</h4><p>Compare os seis formatos antes de gerar. No modo como está, a baseline original continua preservada.</p></div></div>
      <div className="migration-layout-grid">{DASHBOARD_MODELS.map((model) => <button type="button" key={model.id} className={layoutModelId === model.id ? 'selected' : ''} aria-pressed={layoutModelId === model.id} onClick={() => { invalidate(); setLayoutModelId(model.id) }}><span>{model.shortName}</span><strong>{model.purpose}</strong><small>{model.charts}</small></button>)}</div>
    </section>

    <section className="migration-step" hidden={currentStep !== 'synthetic'} aria-labelledby="migration-synthetic-title">
      <div className="migration-step-heading"><span>{stepNumber('synthetic')}</span><div><h4 id="migration-synthetic-title">Carga sintética e isolamento</h4><p>Seed repetível, integridade referencial e volume separado da amostra local.</p></div></div>
      <label className="synthetic-toggle"><input type="checkbox" checked={synthetic.enabled} onChange={(event) => updateSynthetic({ enabled: event.target.checked })} /><span><strong>Gerar gêmeo sintético</strong><small>Prévia local e script dbldatagen; escrita no Unity Catalog sempre desligada neste artefato.</small></span></label>
      {synthetic.enabled && <div className="synthetic-config"><label>Seed reproduzível<input value={synthetic.seed} maxLength={120} onChange={(event) => updateSynthetic({ seed: event.target.value })} /></label><label>Perfil<select value={synthetic.profile} onChange={(event) => { const profile = event.target.value as PowerBISyntheticContract['profile']; updateSynthetic({ profile, rowsPerTable: profile === 'performance' ? 10_000 : 40, localSampleRowsPerTable: profile === 'performance' ? 200 : 40 }) }}><option value="functional">Funcional · 40 linhas</option><option value="performance">Performance · plano de carga</option></select></label><label>Linhas por tabela no plano<input type="number" min={1} max={1_000_000_000} value={synthetic.rowsPerTable} onChange={(event) => { const rows = Number(event.target.value); updateSynthetic({ rowsPerTable: rows, localSampleRowsPerTable: Math.min(200, Math.max(1, Math.round(rows || 1))) }) }} /></label><label>Taxa de nulos<input type="number" min={0} max={0.95} step={0.01} value={synthetic.nullRate} onChange={(event) => updateSynthetic({ nullRate: Number(event.target.value) })} /></label><label>Início do período<input type="date" value={synthetic.dateStart} onChange={(event) => updateSynthetic({ dateStart: event.target.value })} /></label><label>Fim do período<input type="date" value={synthetic.dateEnd} onChange={(event) => updateSynthetic({ dateEnd: event.target.value })} /></label><label className="synthetic-edge"><input type="checkbox" checked={synthetic.includeEdgeCases} onChange={(event) => updateSynthetic({ includeEdgeCases: event.target.checked })} />Incluir zero, negativos, nulos e limites de data</label><details className="synthetic-destination"><summary>Schema sintético isolado</summary><div><label>Catálogo<input value={synthetic.destination.catalog} onChange={(event) => updateSynthetic({ destination: { ...synthetic.destination, catalog: event.target.value } })} /></label><label>Schema<input value={synthetic.destination.schema} onChange={(event) => updateSynthetic({ destination: { ...synthetic.destination, schema: event.target.value } })} /></label><p>Nenhum catálogo, schema ou tabela será criado pelo aplicativo. O script exige ação explícita do operador para gravar.</p></div></details></div>}
    </section>

    <section className="migration-step guided-review" hidden={currentStep !== 'review'} aria-labelledby="migration-review-title">
      <div className="migration-step-heading"><span>{stepNumber('review')}</span><div><h4 id="migration-review-title">Revise antes de gerar</h4><p>Confirme o escopo e as limitações. Nenhuma conexão, publicação ou escrita no Power BI será executada.</p></div></div>
      {reviewPlan ? <>
        <div className="guided-review-grid">
          <article><h5>Destino e apresentação</h5><dl><div><dt>Acesso</dt><dd>{POWERBI_ACCESS_LABELS[accessMode].name}</dd></div><div><dt>Estratégia</dt><dd>{POWERBI_STRATEGY_LABELS[strategy].name}</dd></div><div><dt>Destino</dt><dd>{POWERBI_DELIVERY_LABELS[delivery].name}</dd></div><div><dt>Layout</dt><dd>{DASHBOARD_MODELS.find((model) => model.id === layoutModelId)?.shortName}</dd></div></dl></article>
          <article><h5>Escopo com dependências</h5><div className="guided-review-counts"><div><strong>{reviewPlan.selection.pages.length}</strong><span>páginas</span></div><div><strong>{reviewPlan.selection.visuals.length}</strong><span>visuais</span></div><div><strong>{reviewPlan.selection.measures.length}</strong><span>medidas</span></div><div><strong>{reviewPlan.selection.tables.length}</strong><span>tabelas</span></div><div><strong>{automaticCount}</strong><span>dependências</span></div></div></article>
        </div>
        <article className="guided-review-enhancements"><h5>Aprimoramentos declarados</h5>{reviewPlan.enhancements.length ? <ul>{reviewPlan.enhancements.map((item) => <li key={item.id}><strong>{item.name}</strong><span>{item.kind === 'measure' ? 'Medida' : 'Coluna calculada'} · {item.table}</span><code>{item.expression}</code></li>)}</ul> : <p>Nenhum campo ou indicador adicional. A estrutura selecionada será mantida no plano.</p>}</article>
        <div className="guided-review-notices">
          <div><ShieldCheck size={18} /><p><strong>O original permanece intacto.</strong> A cópia PBIP/TMDL continua com status <code>{reviewPlan.workingCopy.status}</code>; este passo não regrava PBIX/PBIT.</p></div>
          <div><FlaskConical size={18} /><p><strong>Números sintéticos não homologam produção.</strong> Valores reais, RLS e desempenho exigem evidências externas equivalentes.</p></div>
          <div><AlertTriangle size={18} /><div><strong>Limites e dependências deste plano</strong><ul>{reviewPlan.warnings.map((warning) => <li key={warning}>{warning}</li>)}{reviewPlan.evidence.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul></div></div>
        </div>
        <label className="guided-review-confirm"><input type="checkbox" checked={reviewConfirmed} onChange={(event) => { setError(''); setReviewConfirmed(event.target.checked) }} /><span><strong>Revisei o escopo, os avisos e o uso de dados sintéticos.</strong><small>Esta confirmação é necessária novamente se qualquer escolha for alterada.</small></span></label>
      </> : <p className="migration-inline-warning" role="alert"><AlertTriangle size={16} />O plano ainda contém uma configuração inválida. Volte às etapas anteriores e revise os campos.</p>}
    </section>

    {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={() => setError('')}>×</button></div>}
    <nav className="guided-navigation" aria-label="Navegação do planejamento">
      <button className="button secondary" type="button" disabled={stepIndex === 0 || busy} onClick={() => { const previous = steps[stepIndex - 1]; if (previous) goToStep(previous) }}><ArrowLeft size={17} />Voltar</button>
      {currentStep !== 'review' ? <button className="button primary" type="button" disabled={busy} onClick={nextStep}>Continuar<ArrowRight size={17} /></button> : <span>Última etapa: confirme a revisão para liberar a geração.</span>}
    </nav>
    {currentStep === 'review' && <div className="migration-generate"><div><Sparkles size={19} /><span>{synthetic.enabled ? 'Gera o plano, a amostra local e a prévia React com opção de HTML.' : 'Gera somente o plano declarativo, sem dados nem prévia.'}</span></div><button className="button primary" type="button" disabled={!reviewConfirmed || busy || !reviewPlan} onClick={generate}>{busy ? <LoaderCircle className="spin" size={18} /> : <Sparkles size={18} />}{busy ? 'Montando plano e amostra…' : synthetic.enabled ? 'Gerar plano e prévia sintética' : 'Gerar plano de migração'}</button></div>}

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
