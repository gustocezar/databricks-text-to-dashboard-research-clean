import { useState } from 'react'
import { FolderDown, LoaderCircle } from 'lucide-react'
import type { PowerBIFilterScope, PowerBIReportSpec } from '../../shared/powerbi'
import { apiFile } from '../lib/api'
import { downloadBlob } from '../lib/download'

const scopes: Record<PowerBIFilterScope, string> = { report: 'Relatório inteiro', page: 'Página', visual: 'Visual', slicer: 'Segmentação' }

/** Projeto PBIP editável montado a partir do PBIX ou PBIT enviado, com os filtros que o original aplica ao abrir. */
export function PowerBIProjectDownload({ spec, file }: { spec: PowerBIReportSpec; file?: File | null }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const filters = spec.filterContext || []
  const published = spec.source.publishedModel
  const available = Boolean(file) && (spec.source.hasReadableModel || Boolean(published)) && spec.report.pages.length > 0 && /\.(?:pbix|pbit)$/i.test(spec.source.fileName)

  const downloadProject = async () => {
    if (!file) return
    setBusy(true); setError('')
    try {
      const archive = await apiFile(`/api/powerbi/project?filename=${encodeURIComponent(file.name)}`, file)
      downloadBlob(archive, `${file.name.replace(/\.\w+$/, '')} - replica.zip`)
      setReady(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível montar o projeto.')
    } finally { setBusy(false) }
  }

  const place = (page?: string, visual?: string) => {
    const found = spec.report.pages.find((item) => item.id === page)
    const target = found?.visuals.find((item) => item.id === visual)
    return [found?.name, target && (target.title || target.type)].filter(Boolean).join(' › ')
  }

  if (!available && !filters.length) return null
  return <section className="powerbi-project" aria-labelledby="powerbi-project-title">
    {available && <div className="powerbi-project-action">
      <div><h3 id="powerbi-project-title">Recriar ou alterar este Power BI</h3><p>Baixe o projeto editável, montado só com o arquivo que você enviou. Páginas, posições, cores e filtros são os do original; o arquivo original não muda.{published && ' Este relatório usa um modelo publicado: tabelas e medidas não vêm no arquivo e não podem ser alteradas por aqui.'}</p></div>
      <button className="button primary" type="button" disabled={busy} onClick={downloadProject}>{busy ? <LoaderCircle className="spin" size={17} /> : <FolderDown size={17} />}{busy ? 'Montando projeto…' : 'Baixar projeto editável'}</button>
    </div>}
    {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={() => setError('')}>×</button></div>}
    {ready && <ol className="powerbi-project-steps" role="status"><li>Extraia o ZIP em uma pasta curta, como <code>C:\tmp\replica</code>.</li><li>Abra o arquivo <code>.pbip</code> no Power BI Desktop.</li>{published ? <li>Entre com uma conta que tenha acesso ao modelo publicado{published.name && <> <strong>{published.name}</strong></>}. A réplica usa o mesmo modelo do original.</li> : <li>Clique em <strong>Atualizar</strong>. Os dados não vão no projeto: é preciso ter acesso às mesmas fontes do original.</li>}</ol>}
    {filters.length > 0 && <details open={filters.length <= 8}><summary id={available ? undefined : 'powerbi-project-title'}>Filtros que o original aplica ao abrir ({filters.length})</summary>
      <p className="field-help">Compare valores só com estes mesmos filtros. Um total sem o período do original não serve para homologar.</p>
      <ul>{filters.map((filter, index) => <li key={index}><span>{[scopes[filter.scope], place(filter.page, filter.visual)].filter(Boolean).join(' · ')}</span><strong>{filter.description}</strong>{!filter.translated && <em>Conferir à mão</em>}</li>)}</ul>
    </details>}
  </section>
}
