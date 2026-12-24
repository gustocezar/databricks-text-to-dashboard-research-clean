import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, BarChart3, Check, CircleHelp, Database, FileArchive, LoaderCircle, LogOut, MessageSquareText, Palette, Plus, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import { DASHBOARD_MODELS, type DashboardModel, type DashboardSpec, type ModelId, type SessionResponse } from '../../shared/dashboard'
import { contrastingText, DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'
import { applyBrandToDocument, loadStoredBrand, storeBrand } from '../lib/brand'
import { createDashboardVariant } from '../../shared/dashboard-variants'
import { BrandDialog } from '../components/BrandDialog'
import { BrandIdentity } from '../components/BrandIdentity'
import { DashboardView } from '../components/DashboardView'
import { PowerBIImport } from '../components/PowerBIImport'
import { PowerBIReportPreview } from '../components/PowerBIReportPreview'
import { PowerBIBatchOverview } from '../components/PowerBIBatchOverview'
import type { PowerBIReportSpec } from '../../shared/powerbi'
import type { PowerBIBatchResult } from '../lib/powerbi-batch'

const initialSession: SessionResponse = { authenticated: false, demoAvailable: false, databricksConfigured: false, starterQuestions: [], defaultBrand: DEFAULT_BRAND }
type RecommendedModel = DashboardModel & { recommended: boolean }

function initialQuestion() {
  const fromUrl = new URLSearchParams(window.location.search).get('question')
  if (fromUrl) return fromUrl.slice(0, 4_000)
  try { return sessionStorage.getItem('dtd.pendingQuestion') || '' } catch { return '' }
}

export default function Home() {
  const [session, setSession] = useState<SessionResponse>(initialSession)
  const [loadingSession, setLoadingSession] = useState(true)
  const [question, setQuestion] = useState(initialQuestion)
  const [models, setModels] = useState<RecommendedModel[]>([])
  const [selectedModel, setSelectedModel] = useState<ModelId | null>(null)
  const [dashboard, setDashboard] = useState<DashboardSpec | null>(null)
  const [factoryMode, setFactoryMode] = useState<'question' | 'powerbi'>('question')
  const [powerBISpec, setPowerBISpec] = useState<PowerBIReportSpec | null>(null)
  const [powerBIFile, setPowerBIFile] = useState<File | null>(null)
  const [powerBIBatch, setPowerBIBatch] = useState<PowerBIBatchResult | null>(null)
  const [brand, setBrand] = useState<BrandConfig>(() => loadStoredBrand())
  const [brandEditorOpen, setBrandEditorOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<'demo' | 'recommend' | 'generate' | null>(null)
  const [error, setError] = useState('')
  const presentedDashboard = useMemo(
    () => dashboard && selectedModel ? createDashboardVariant(dashboard, selectedModel) : dashboard,
    [dashboard, selectedModel],
  )

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('authError')) {
      setError('Não foi possível concluir o login Databricks. Revise a configuração OAuth e tente novamente.')
    }
    api<SessionResponse>('/api/auth/session').then(setSession).catch((reason: Error) => setError(reason.message)).finally(() => setLoadingSession(false))
  }, [])

  useEffect(() => {
    setBrand(loadStoredBrand(session.defaultBrand))
  }, [session.defaultBrand])

  useEffect(() => {
    applyBrandToDocument(brand)
    document.documentElement.style.setProperty('--action-contrast', contrastingText(brand.colors.primary))
  }, [brand])

  useEffect(() => {
    if (!session.authenticated) return
    try { sessionStorage.removeItem('dtd.pendingQuestion') } catch { /* armazenamento opcional */ }
  }, [session.authenticated])

  const enterDatabricks = () => {
    try {
      if (question) sessionStorage.setItem('dtd.pendingQuestion', question)
    } catch { /* a autenticação continua mesmo sem armazenamento local */ }
    window.location.assign('/api/auth/login')
  }

  const enterDemo = async () => {
    setBusy('demo'); setError('')
    try { setSession(await api<SessionResponse>('/api/auth/demo', { method: 'POST' })) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Falha ao entrar.') }
    finally { setBusy(null) }
  }

  const recommend = async () => {
    if (question.trim().length < 3) return setError('Escreva uma pergunta com pelo menos 3 caracteres.')
    setBusy('recommend'); setError('')
    try {
      const result = await api<{ models: RecommendedModel[] }>('/api/dashboards/recommend', { method: 'POST', body: JSON.stringify({ question }) })
      setModels(result.models)
      setSelectedModel(result.models[0]?.id || null)
      setDashboard(null)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Falha ao recomendar modelos.') }
    finally { setBusy(null) }
  }

  const generate = async () => {
    if (!selectedModel) return
    setBusy('generate'); setError('')
    try {
      const result = await api<DashboardSpec>('/api/dashboards/generate', {
        method: 'POST', body: JSON.stringify({ question, modelId: selectedModel, conversationId: dashboard?.source === 'genie' ? dashboard.conversationId : undefined }),
      })
      setDashboard(result)
      window.setTimeout(() => document.getElementById('resultado')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Falha ao gerar dashboard.') }
    finally { setBusy(null) }
  }

  const chooseStarterQuestion = (value: string) => {
    setQuestion(value)
    setModels([])
    setSelectedModel(null)
    setDashboard(null)
    setError('')
    document.getElementById('question')?.focus()
  }

  const closeBrandEditor = useCallback(() => setBrandEditorOpen(false), [])

  const saveBrand = (nextBrand: BrandConfig) => {
    const persisted = storeBrand(nextBrand)
    setBrand(nextBrand)
    setBrandEditorOpen(false)
    setNotice(persisted ? 'Marca aplicada e salva neste navegador. Os próximos HTMLs usarão essa identidade.' : 'Marca aplicada, mas o navegador bloqueou o armazenamento. Ela poderá ser perdida ao recarregar.')
  }

  const newAnalysis = () => {
    setQuestion(''); setModels([]); setSelectedModel(null); setDashboard(null); setPowerBISpec(null); setPowerBIFile(null); setPowerBIBatch(null); setError('')
    document.getElementById('question')?.focus()
  }

  const logout = async () => {
    setError('')
    try {
      await api('/api/auth/logout', { method: 'POST' })
      setSession(await api<SessionResponse>('/api/auth/session'))
      newAnalysis()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível sair da conta.')
    }
  }

  if (loadingSession) return <main className="loading-screen"><LoaderCircle className="spin" size={28} /><p>Preparando o workspace…</p></main>

  if (!session.authenticated) return (
    <main className="login-page">
      <section className="login-story">
        <BrandIdentity brand={brand} light />
        <div className="login-copy"><p className="overline">ANALYTICS EXPERIENCE</p><h1>Do pedido à decisão.<br />Sem sair da interface.</h1><p>Pergunte em linguagem natural, escolha a narrativa visual e consulte dados com as permissões que já existem no Databricks.</p></div>
        <div className="login-assurance"><ShieldCheck size={20} /><span>OAuth no workspace · tokens somente no BFF · Unity Catalog</span></div>
      </section>
      <section className="login-panel">
        <div className="login-form">
          <p className="overline">BEM-VINDO</p><h2>Entre no seu workspace</h2><p>Use sua identidade Databricks ou valide a experiência com dados sintéticos.</p>
          {error && <div className="error-banner" role="alert">{error}</div>}
          <button className="button primary full" type="button" disabled={!session.databricksConfigured || session.appsMode} onClick={enterDatabricks}>
            <Database size={18} /> {session.appsMode ? 'Autorização gerenciada pelo Databricks Apps' : 'Entrar com Databricks'} {!session.appsMode && <ArrowRight size={17} />}
          </button>
          {session.appsMode && <p className="config-note">O Databricks Apps gerencia seu login. Se esta tela permanecer, configure o escopo <code>genie</code> na autorização do usuário e reabra o app.</p>}
          {!session.appsMode && !session.databricksConfigured && <p className="config-note">Conexão real pendente: configure <code>DATABRICKS_HOST</code>, o OAuth e o Genie Space no arquivo <code>.env</code>.</p>}
          {session.demoAvailable && <><div className="separator"><span>ou</span></div><button className="button secondary full" type="button" onClick={enterDemo} disabled={busy !== null}>
            {busy === 'demo' ? <LoaderCircle className="spin" size={18} /> : <BarChart3 size={18} />} Explorar demonstração
          </button><p className="demo-note">A demonstração não consulta contas, tabelas ou workspaces.</p></>}
        </div>
      </section>
    </main>
  )

  return (
    <div className="app-shell">
      <aside className="workspace-rail">
        <BrandIdentity brand={brand} />
        <div className="rail-flow"><span className="overline">FLUXO</span><ol><li className="active">{factoryMode === 'question' ? <MessageSquareText size={16} /> : <FileArchive size={16} />}{factoryMode === 'question' ? 'Pergunte' : 'Importe'}</li><li className={models.length || factoryMode === 'powerbi' ? 'active' : ''}><BarChart3 size={16} />{factoryMode === 'question' ? 'Escolha o formato' : 'Revise a estrutura'}</li><li className={dashboard || powerBISpec ? 'active' : ''}><Database size={16} />{factoryMode === 'question' ? 'Explore o resultado' : 'Compare os destinos'}</li></ol></div>
        <div className="rail-governance"><ShieldCheck size={20} /><strong>Governança por identidade</strong><p>{session.mode === 'databricks' ? 'Consultas usam seu token OAuth no BFF e suas permissões no workspace.' : 'Modo de demonstração. Nenhuma consulta externa é executada.'}</p></div>
      </aside>

      <main className="workspace-main">
        <header className="workspace-header">
          <div><span className={`environment-dot ${session.mode}`} />{session.mode === 'databricks' ? session.workspaceHost : 'Ambiente de demonstração'}</div>
          <div className="user-menu"><span><strong>{session.user?.name}</strong><small>{session.user?.email}</small></span><button className="button secondary brand-customize" type="button" aria-label="Personalizar marca" title="Personalizar marca" onClick={() => setBrandEditorOpen(true)}><Palette size={17} /><span>Personalizar marca</span></button>{!session.appsMode && <button className="icon-button" type="button" aria-label="Sair da conta" title="Sair da conta" onClick={logout}><LogOut size={18} /></button>}</div>
        </header>

        <div className="workspace-content">
          {notice && <div className="status-banner" role="status"><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={() => setNotice('')}>×</button></div>}
          <div className="factory-mode-switch" role="tablist" aria-label="Modo da fábrica de relatórios">
            <button type="button" role="tab" aria-selected={factoryMode === 'question'} onClick={() => { setFactoryMode('question'); setError('') }}><MessageSquareText size={17} /><span><strong>Pergunta em texto</strong><small>Databricks Genie → dashboard</small></span></button>
            <button type="button" role="tab" aria-selected={factoryMode === 'powerbi'} onClick={() => { setFactoryMode('powerbi'); setError('') }}><FileArchive size={17} /><span><strong>Importar Power BI</strong><small>Arquivo → sete rotas de migração</small></span></button>
          </div>

          {factoryMode === 'question' ? <>
          <section className="prompt-section">
            <div className="page-heading"><div><p className="overline">NOVA ANÁLISE</p><h1>O que você quer entender?</h1><p>Descreva a decisão ou a análise. O agente recomenda o formato antes de consultar os dados.</p></div>{dashboard && <button className="button secondary" type="button" onClick={newAnalysis}><Plus size={17} /> Nova análise</button>}</div>
            <div className="prompt-box">
              <label htmlFor="question">Pedido em texto livre</label>
              <textarea id="question" value={question} maxLength={4000} disabled={busy !== null} onChange={(event) => { setQuestion(event.target.value); setModels([]); setSelectedModel(null) }} placeholder="Ex.: Compare a receita com a meta mensal e mostre os principais desvios por região." onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); if (selectedModel) generate(); else recommend() } }} />
              <div className="prompt-footer"><span>{question.length}/4.000 · ⌘/Ctrl + Enter</span><button className="button primary" type="button" disabled={busy !== null || question.trim().length < 3} onClick={recommend}>{busy === 'recommend' ? <LoaderCircle className="spin" size={17} /> : <MessageSquareText size={17} />} Sugerir modelos</button></div>
            </div>
          </section>

          <details className="quick-guide">
            <summary><CircleHelp size={18} /><span>Como usar em 4 passos</span></summary>
            <div className="quick-guide-content">
              <ol>
                <li><strong>Conte o que você precisa.</strong> Inclua métrica, período e como quer separar os dados, por exemplo: “Compare vendas com a meta por região neste ano”.</li>
                <li><strong>Escolha a apresentação.</strong> Compare os três modelos sugeridos e selecione o que melhor contará sua história.</li>
                <li><strong>Gere e confira.</strong> Revise KPIs, gráficos, tabela e SQL antes de usar os números em uma decisão.</li>
                <li><strong>Continue ou baixe.</strong> Faça outra pergunta ou baixe o HTML interativo para abrir sem o aplicativo.</li>
              </ol>
              <p><strong>Atenção ao compartilhar:</strong> o HTML contém uma cópia dos dados exibidos e não é atualizado automaticamente.</p>
            </div>
          </details>

          {!dashboard && models.length === 0 && session.starterQuestions.length > 0 && <section className="starter-questions" aria-labelledby="starter-questions-title">
            <div className="starter-questions-heading"><p className="overline">PONTO DE PARTIDA</p><h2 id="starter-questions-title">Não sabe qual pergunta fazer?</h2><p>Escolha uma sugestão para preencher o campo. Você poderá revisar o texto antes de consultar os dados.</p></div>
            <div className="starter-question-grid">{session.starterQuestions.map((starter) => <button type="button" key={starter} disabled={busy !== null} onClick={() => chooseStarterQuestion(starter)}><span>{starter}</span><ArrowRight size={16} /></button>)}</div>
          </section>}

          {error && <div className="error-banner floating-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Fechar erro">×</button></div>}

          {models.length > 0 && <section className="model-section" aria-label="Modelos recomendados">
            <div className="section-heading"><div><p className="overline">ESCOLHA VISUAL</p><h2>Três formas de contar o resultado</h2></div><p>O primeiro formato é uma sugestão por regras locais; você pode escolher outro.</p></div>
            <div className="model-grid">{models.map((model) => <button type="button" key={model.id} className={`model-option ${selectedModel === model.id ? 'selected' : ''}`} aria-pressed={selectedModel === model.id} onClick={() => setSelectedModel(model.id)}>
              <span className="model-check">{selectedModel === model.id && <Check size={15} />}</span>{model.recommended && <span className="recommended-tag">RECOMENDADO</span>}<strong>{model.name}</strong><p>{model.purpose}</p><small>{model.charts}</small>
            </button>)}</div>
            <div className="generate-bar"><div><ShieldCheck size={18} /><span>{session.mode === 'databricks' ? 'A consulta será executada pelo Genie com a sua identidade.' : 'Será gerado um exemplo com dados sintéticos.'}</span></div><button className="button primary" type="button" disabled={busy !== null || !selectedModel} onClick={generate}>{busy === 'generate' ? <LoaderCircle className="spin" size={18} /> : <BarChart3 size={18} />}{busy === 'generate' ? 'Gerando análise…' : 'Gerar dashboard'}<ArrowRight size={17} /></button></div>
          </section>}

          {busy === 'generate' && <div className="generation-progress" role="status"><LoaderCircle className="spin" size={24} /><div><strong>{session.mode === 'databricks' ? 'O Genie está interpretando e consultando os dados.' : 'Montando o modelo escolhido.'}</strong><p>O BFF validará o resultado antes de liberar os componentes visuais.</p></div></div>}

          <div id="resultado">{presentedDashboard && <DashboardView dashboard={presentedDashboard} brand={brand} onVariantChange={setSelectedModel} onSuggestion={(suggestion) => { setQuestion(suggestion); setSelectedModel(presentedDashboard.modelId); document.getElementById('question')?.focus() }} />}</div>
          {!dashboard && models.length === 0 && busy !== 'generate' && <section className="empty-state"><BarChart3 size={28} /><h2>Seu próximo relatório começa com uma pergunta.</h2><p>Você poderá revisar o modelo visual antes de qualquer consulta. Depois, explore gráficos, KPIs, tabela e SQL em um só lugar.</p><div>{DASHBOARD_MODELS.slice(0, 3).map((model) => <span key={model.id}>{model.shortName}</span>)}</div></section>}
          </> : powerBISpec ? <PowerBIReportPreview key={`${powerBISpec.source.fileName}-${powerBISpec.generatedAt}`} spec={powerBISpec} file={powerBIFile} brand={brand} onReset={() => { setPowerBISpec(null); setPowerBIFile(null) }} /> : powerBIBatch ? <PowerBIBatchOverview batch={powerBIBatch} onSelect={setPowerBISpec} onReset={() => setPowerBIBatch(null)} /> : <PowerBIImport onAnalyzed={(spec, file) => { setPowerBISpec(spec); setPowerBIFile(file); setPowerBIBatch(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }} onBatchAnalyzed={(batch) => { setPowerBIBatch(batch); setPowerBISpec(null); setPowerBIFile(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />}
        </div>
      </main>
      {brandEditorOpen && <BrandDialog brand={brand} defaultBrand={session.defaultBrand} onClose={closeBrandEditor} onSave={saveBrand} />}
    </div>
  )
}
