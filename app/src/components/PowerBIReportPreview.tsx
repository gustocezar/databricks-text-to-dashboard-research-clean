import { useState } from 'react'
import { AlertTriangle, BarChart3, CheckCircle2, Database, Download, ExternalLink, FileJson, Filter, LayoutDashboard, ShieldCheck, Table2 } from 'lucide-react'
import { POWERBI_COMPONENT_LABELS, POWERBI_STATUS_LABELS, type PowerBIReportSpec, type PowerBIVisual } from '../../shared/powerbi'
import { DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'
import { downloadBlob } from '../lib/download'
import { generatePowerBIBlueprint, powerBIFileName } from '../lib/powerbi-blueprint'
import { PowerBIAssessment } from './PowerBIAssessment'
import { PowerBIMigrationStudio } from './PowerBIMigrationStudio'
import { PowerBIProjectDownload } from './PowerBIProjectDownload'

interface Props {
  spec: PowerBIReportSpec
  /** O arquivo enviado fica só no navegador; sem ele, o projeto editável não pode ser montado. */
  file?: File | null
  onReset: () => void
  brand?: BrandConfig
}

const fitLabels = { recommended: 'Recomendado neste arquivo', conditional: 'Possível com ressalvas', limited: 'Caminho limitado' } as const
const readinessLabels = {
  'source-optimization': 'Plano de fonte e otimização',
  'native-path': 'Plano para rota nativa',
  'integration-plan': 'Plano de integração',
  'structural-preview': 'Prévia estrutural disponível',
  'structural-download': 'Download estrutural disponível',
  'semantic-plan': 'Plano semântico',
  'transition-plan': 'Plano de transição',
} as const
const targetLinks = {
  powerbi: { href: 'https://github.com/databricks-solutions/power-bi-on-databricks-quickstarts', label: 'Abrir quickstarts Power BI' },
  aibi: { href: 'https://docs.databricks.com/aws/en/dashboards/manage/import-bi', label: 'Abrir rota nativa AI/BI' },
  'aibi-embedded': { href: 'https://github.com/databricks-solutions/aibi-dashboards-external-embedding', label: 'Abrir referência de embedding' },
  genie: { href: 'https://docs.databricks.com/aws/en/genie/genie-ontology/external-knowledge-sources/power-bi', label: 'Abrir ontologia no Genie' },
} as const

const download = (content: string, type: string, fileName: string) => downloadBlob(new Blob([content], { type }), fileName)

function VisualCard({ visual, pageWidth, pageHeight }: { visual: PowerBIVisual; pageWidth: number; pageHeight: number }) {
  const style = {
    left: `${visual.position.x / pageWidth * 100}%`, top: `${visual.position.y / pageHeight * 100}%`,
    width: `${visual.position.width / pageWidth * 100}%`, height: `${visual.position.height / pageHeight * 100}%`,
    zIndex: Math.max(1, Math.min(10_000, Math.round(visual.position.z) + 1)),
  }
  return <article className={`powerbi-visual ${visual.mappedKind ? '' : 'review'}`} style={style} title={`${visual.title || visual.type} · ${visual.type} · estrutura recuperada, sem dados`}>
    <div className="powerbi-visual-heading">{visual.mappedKind === 'filter' ? <Filter size={13} /> : visual.mappedKind === 'table' ? <Table2 size={13} /> : <BarChart3 size={13} />}<strong>{visual.title || visual.type}</strong></div>
    <div className={`powerbi-visual-glyph ${visual.mappedKind || 'unknown'}`} aria-hidden="true"><i /><i /><i /><i /></div>
    <small>{visual.mappedKind ? `Mapeado: ${visual.mappedKind}` : 'Revisão manual'} · sem dados</small>
  </article>
}

export function PowerBIReportPreview({ spec, file, onReset, brand = DEFAULT_BRAND }: Props) {
  const [pageId, setPageId] = useState(spec.report.pages[0]?.id || '')
  const [tab, setTab] = useState<'assessment' | 'migration' | 'pages' | 'coverage' | 'model'>('assessment')
  const page = spec.report.pages.find((item) => item.id === pageId) || spec.report.pages[0]
  const metrics = [
    ['Páginas', spec.summary.pages], ['Visuais', spec.summary.visuals], ['Tabelas', spec.summary.tables],
    ['Colunas', spec.summary.columns], ['Medidas', spec.summary.measures], ['Relacionamentos', spec.summary.relationships], ['Papéis RLS', spec.summary.roles],
  ] as const

  return <section className="powerbi-result" aria-label="Análise estrutural do Power BI">
    <div className="result-heading">
      <div><span className="source-badge synthetic"><LayoutDashboard size={14} />Baseline estrutural · origem sem dados</span><h2>{spec.title}</h2><p>{spec.source.fileName} · {spec.source.inputKind.toUpperCase()} · {(spec.source.fileSize / 1024 / 1024).toFixed(2)} MB</p></div>
      <div className="result-actions"><button className="button secondary" type="button" onClick={() => download(JSON.stringify(spec, null, 2), 'application/json;charset=utf-8', powerBIFileName(spec.title, 'json'))}><FileJson size={17} />Baixar especificação</button><button className="button secondary" type="button" onClick={() => download(generatePowerBIBlueprint(spec), 'text/html;charset=utf-8', powerBIFileName(spec.title, 'html'))}><Download size={17} />Baixar blueprint HTML</button><button className="button primary" type="button" onClick={onReset}>Analisar outro</button></div>
    </div>

    <div className="powerbi-disclaimer" role="note"><AlertTriangle size={20} /><div><strong>A baseline acima é estrutural, não o relatório convertido.</strong><p>Nenhum dado da origem foi carregado e nenhuma permissão foi migrada. A aba “Planejar e simular” pode criar separadamente uma prévia com números sintéticos e DAX simples avaliado somente sobre essa massa; isso não homologa produção.</p></div></div>
    <PowerBIProjectDownload spec={spec} file={file} />
    <div className="powerbi-metrics">{metrics.map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>

    <div className="powerbi-tabs" role="tablist" aria-label="Detalhes da análise">
      <button type="button" role="tab" aria-selected={tab === 'assessment'} onClick={() => setTab('assessment')}>Assessment e homologação</button>
      <button type="button" role="tab" aria-selected={tab === 'migration'} onClick={() => setTab('migration')}>Planejar e simular</button>
      <button type="button" role="tab" aria-selected={tab === 'pages'} onClick={() => setTab('pages')}>Páginas e visuais</button>
      <button type="button" role="tab" aria-selected={tab === 'coverage'} onClick={() => setTab('coverage')}>Cobertura e destinos</button>
      <button type="button" role="tab" aria-selected={tab === 'model'} onClick={() => setTab('model')}>Modelo e linhagem</button>
    </div>

    <div className="powerbi-tab-panel" role="tabpanel" hidden={tab !== 'assessment'}><PowerBIAssessment spec={spec} /></div>
    <div className="powerbi-tab-panel" role="tabpanel" hidden={tab !== 'migration'}><PowerBIMigrationStudio spec={spec} brand={brand} /></div>

    {tab === 'pages' && <div className="powerbi-tab-panel" role="tabpanel">
      {spec.report.pages.length > 0 ? <>
        <nav className="powerbi-page-list" aria-label="Páginas recuperadas">{spec.report.pages.map((item) => <button type="button" key={item.id} aria-pressed={item.id === page?.id} onClick={() => setPageId(item.id)}>{item.name}<span>{item.visuals.length} visuais</span></button>)}</nav>
        {page && <div className="powerbi-canvas-scroll"><div className="powerbi-canvas" style={{ aspectRatio: `${page.width} / ${page.height}` }} aria-label={`Estrutura da página ${page.name}`}>
          {page.visuals.map((visual) => <VisualCard key={visual.id} visual={visual} pageWidth={page.width} pageHeight={page.height} />)}
          {!page.visuals.length && <p className="powerbi-empty">Página recuperada sem visuais legíveis.</p>}
        </div></div>}
        {page && page.visuals.length > 0 && <section className="powerbi-visual-names" aria-label={`Nomes completos dos visuais da página ${page.name}`}>
          <div><h3>Nomes completos dos visuais</h3><span>{page.visuals.length} item(ns) · {page.name}</span></div>
          <div className="powerbi-visual-name-grid">{page.visuals.map((visual) => <article key={visual.id}>
            <strong>{visual.title || visual.type}</strong>
            <small>{visual.type} · {visual.mappedKind ? `Mapeado: ${visual.mappedKind}` : 'Revisão manual'} · sem dados</small>
          </article>)}</div>
        </section>}
        <p className="field-help">Os blocos preservam tipo e posição. Títulos longos que não couberem em um bloco pequeno permanecem completos no inventário acima. As formas são indicativas, não gráficos com valores.</p>
      </> : <div className="powerbi-empty"><LayoutDashboard size={28} /><p>Nenhuma página legível foi encontrada. O modelo recuperado ainda pode ser revisado na aba correspondente.</p></div>}
    </div>}

    {tab === 'coverage' && <div className="powerbi-tab-panel" role="tabpanel">
      <section className="powerbi-coverage"><div className="section-heading"><div><p className="overline">COBERTURA</p><h3>O que foi realmente recuperado</h3></div></div><div className="powerbi-coverage-grid">{spec.coverage.map((item) => <article key={item.component} className={`coverage-${item.status}`}><span>{POWERBI_STATUS_LABELS[item.status]}</span><strong>{POWERBI_COMPONENT_LABELS[item.component]}</strong><p>{item.detail}</p></article>)}</div></section>
      {spec.warnings.length > 0 && <section className="powerbi-warnings"><h3>Limites desta análise</h3><ul>{spec.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></section>}
      <section className="powerbi-targets"><div className="section-heading"><div><p className="overline">MATRIZ DE DESTINO</p><h3>Sete rotas para migrar ou coexistir</h3></div><p>A porcentagem mede tipos mapeados, não fidelidade de valores ou interações.</p></div><div className="powerbi-target-grid">{spec.targets.map((target) => <article key={target.target} className={`powerbi-target fit-${target.fit}`}>
        <span className="powerbi-fit">{target.fit === 'recommended' && <CheckCircle2 size={14} />}{fitLabels[target.fit]}</span><span className="powerbi-readiness">{readinessLabels[target.readiness]}</span><h4>{target.name}</h4><div className="powerbi-coverage-number"><strong>{target.visualCoveragePct}%</strong><span>dos tipos com mapeamento inicial</span></div><p>{target.supportedVisuals} com mapeamento · {target.reviewVisuals} para revisão</p>
        <details><summary>Prós, contras e requisitos</summary><h5>Vantagens</h5><ul>{target.pros.map((item) => <li key={item}>{item}</li>)}</ul><h5>Limites</h5><ul>{target.cons.map((item) => <li key={item}>{item}</li>)}</ul><h5>Pré-requisitos</h5><ul>{target.requirements.map((item) => <li key={item}>{item}</li>)}</ul></details>
        <details><summary>Plano de reconstrução</summary><ol>{target.steps.map((item) => <li key={item}>{item}</li>)}</ol></details>
        {target.target in targetLinks && <a className="button secondary full" href={targetLinks[target.target as keyof typeof targetLinks].href} target="_blank" rel="noreferrer">{targetLinks[target.target as keyof typeof targetLinks].label}<ExternalLink size={15} /></a>}
        {target.target === 'react' && <button className="button secondary full" type="button" onClick={() => setTab('pages')}>Revisar prévia React</button>}
        {target.target === 'html' && <button className="button secondary full" type="button" onClick={() => download(generatePowerBIBlueprint(spec), 'text/html;charset=utf-8', powerBIFileName(spec.title, 'html'))}><Download size={15} />Baixar blueprint</button>}
      </article>)}</div></section>
    </div>}

    {tab === 'model' && <div className="powerbi-tab-panel" role="tabpanel">
      <div className="powerbi-model-heading"><div><p className="overline">MODELO SEMÂNTICO</p><h3>{spec.model.name || 'Modelo não identificado'}</h3><p>{spec.model.culture ? `Cultura: ${spec.model.culture} · ` : ''}Expressões são preservadas para análise; não foram convertidas.</p></div><Database size={26} /></div>
      <section className="powerbi-databricks-lineage"><div className="section-heading"><div><p className="overline">POWER BI ↔ DATABRICKS</p><h3>Linhagem física candidata</h3></div><a href="https://docs.databricks.com/aws/en/genie/genie-ontology/external-knowledge-sources/power-bi" target="_blank" rel="noreferrer">Configurar linhagem oficial<ExternalLink size={14} /></a></div>
        <p className="field-help">Os caminhos abaixo vêm das partições M/SQL do Power BI. O mapeamento não consulta o Unity Catalog nem comprova existência, owner ou permissões.</p>
        {spec.assessment.databricksLineage.length ? <div className="table-scroll"><table><thead><tr><th>Tabela no Power BI</th><th>Objeto Databricks</th><th>Mapeamento no arquivo</th><th>Unity Catalog</th></tr></thead><tbody>{spec.assessment.databricksLineage.map((lineage) => <tr key={lineage.id}><td><strong>{lineage.powerBITable}</strong><small>Conector {lineage.connector}</small></td><td><code>{lineage.fullyQualifiedName || [lineage.catalog, lineage.schema, lineage.table].filter(Boolean).join('.') || 'Caminho não identificado'}</code></td><td><span className={`lineage-status ${lineage.mappingStatus}`}>{lineage.mappingStatus === 'complete' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}{lineage.mappingStatus === 'complete' ? 'Mapeado no arquivo' : 'Caminho incompleto'}</span></td><td><span className="lineage-status not-verified"><ShieldCheck size={15} />UC não verificado</span><small>{lineage.verificationDetail}</small></td></tr>)}</tbody></table></div> : <div className="powerbi-empty">Nenhuma origem Databricks foi identificada nas definições legíveis. Isso não comprova ausência de conexão: revise o modelo ou use uma fonte de extração autorizada.</div>}
      </section>
      {spec.model.tables.map((table) => <details className="powerbi-model-table" key={table.name}><summary><span><Table2 size={16} /><strong>{table.name}</strong></span><small>{table.columns.length} colunas · {table.measures.length} medidas · {table.partitions.length} partições</small></summary><div className="powerbi-model-body">
        {table.sources.length > 0 && <section><h4>Linhagem recuperada</h4><ul>{table.sources.map((source, index) => <li key={`${source.connector}-${index}`}><strong>{source.connector}</strong> · {[source.catalog, source.schema, source.table].filter(Boolean).join('.') || 'caminho físico não identificado'}</li>)}</ul></section>}
        {table.columns.length > 0 && <section><h4>Colunas</h4><div className="table-scroll"><table><thead><tr><th>Nome</th><th>Tipo</th><th>Origem</th><th>Visibilidade</th></tr></thead><tbody>{table.columns.map((column) => <tr key={column.name}><td>{column.name}</td><td>{column.dataType}</td><td>{column.sourceColumn || (column.expression ? 'Calculada' : '—')}</td><td>{column.isHidden ? 'Oculta' : 'Visível'}</td></tr>)}</tbody></table></div></section>}
        {table.measures.map((measure) => <section key={measure.name}><h4>Medida · {measure.name}</h4><pre className="powerbi-expression"><code>{measure.expression || 'Expressão não recuperada'}</code></pre>{measure.formatString && <p className="field-help">Formato: {measure.formatString}</p>}</section>)}
        {table.partitions.map((partition) => <details key={partition.name} className="powerbi-partition"><summary>Partição {partition.name} · {partition.mode}</summary><pre className="powerbi-expression"><code>{partition.expression || 'Expressão não recuperada'}</code></pre></details>)}
      </div></details>)}
      {!spec.model.tables.length && <div className="powerbi-empty">O modelo semântico não está legível neste pacote. Exporte PBIT/PBIP ou use uma API autorizada.</div>}
      {spec.model.relationships.length > 0 && <section className="powerbi-relationships"><h3>Relacionamentos</h3><div className="table-scroll"><table><thead><tr><th>Origem</th><th>Destino</th><th>Filtro cruzado</th><th>Ativo</th></tr></thead><tbody>{spec.model.relationships.map((relationship) => <tr key={relationship.name}><td>{relationship.fromTable}[{relationship.fromColumn}]</td><td>{relationship.toTable}[{relationship.toColumn}]</td><td>{relationship.crossFilteringBehavior}</td><td>{relationship.isActive ? 'Sim' : 'Não'}</td></tr>)}</tbody></table></div></section>}
      {spec.model.roles.length > 0 && <section className="powerbi-roles"><h3><ShieldCheck size={19} />Papéis e RLS recuperados</h3><p>As regras abaixo não foram aplicadas. Membros e identidades precisam ser redesenhados e testados no destino.</p>{spec.model.roles.map((role) => <article key={role.name}><strong>{role.name}</strong><span>{role.memberCount === undefined ? 'Membros não informados' : `${role.memberCount} membro(s) no arquivo`}</span>{role.permissions.map((permission) => <pre className="powerbi-expression" key={`${permission.table}-${permission.filterExpression}`}><code>{permission.table}: {permission.filterExpression}</code></pre>)}</article>)}</section>}
    </div>}
  </section>
}
