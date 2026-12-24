import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileArchive, Files, FileUp, FolderOpen, Link2, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react'
import { POWERBI_MAX_FILE_BYTES, type PowerBIReportSpec } from '../../shared/powerbi'
import { POWERBI_MAX_BATCH_REPORTS } from '../../shared/powerbi-batch'
import { api } from '../lib/api'
import { analyzePowerBIBatch, type PowerBIBatchResult } from '../lib/powerbi-batch'

interface Props {
  onAnalyzed: (spec: PowerBIReportSpec, file: File) => void
  onBatchAnalyzed: (batch: PowerBIBatchResult) => void
}

export function PowerBIImport({ onAnalyzed, onBatchAnalyzed }: Props) {
  const [sourceMode, setSourceMode] = useState<'file' | 'batch' | 'link'>('file')
  const [file, setFile] = useState<File | null>(null)
  const [batchFiles, setBatchFiles] = useState<File[]>([])
  const [progress, setProgress] = useState({ completed: 0, total: 0, fileName: '' })
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const multipleInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    folderInputRef.current?.setAttribute('webkitdirectory', '')
    folderInputRef.current?.setAttribute('directory', '')
  }, [])

  const chooseFile = (selected: File | null) => {
    setError('')
    if (!selected) return setFile(null)
    if (!/\.(?:pbix|pbit|zip)$/i.test(selected.name)) {
      setFile(null)
      return setError('Escolha um arquivo .pbix, .pbit ou um .zip de projeto PBIP.')
    }
    if (selected.size > POWERBI_MAX_FILE_BYTES) {
      setFile(null)
      return setError('O arquivo excede o limite de 100 MB.')
    }
    setFile(selected)
  }

  const chooseBatch = (selection: File[]) => {
    setError('')
    setBatchFiles(selection)
    if (!selection.length) setError('Nenhum arquivo foi reconhecido. Para ler uma pasta, use o botão “Escolher pasta”.')
  }

  const analyzeFile = async () => {
    if (!file) return setError('Selecione um arquivo para analisar.')
    setBusy(true); setError('')
    try {
      const spec = await api<PowerBIReportSpec>(`/api/powerbi/import?filename=${encodeURIComponent(file.name)}`, {
        method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' },
      })
      onAnalyzed(spec, file)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível analisar o arquivo.')
    } finally { setBusy(false) }
  }

  const analyzeBatch = async () => {
    if (!batchFiles.length) return setError('Selecione os arquivos ou uma pasta para analisar.')
    setBusy(true); setError('')
    setProgress({ completed: 0, total: 0, fileName: 'Inventariando seleção' })
    try {
      const result = await analyzePowerBIBatch(batchFiles, (completed, total, fileName) => setProgress({ completed, total, fileName }))
      if (!result.items.length) throw new Error(result.failures.map((failure) => failure.error).join(' ') || 'Nenhum relatório pôde ser analisado.')
      onBatchAnalyzed(result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível analisar o lote.')
    } finally { setBusy(false) }
  }

  const analyzeLink = async () => {
    if (!link.trim()) return setError('Cole o link do relatório Power BI.')
    setBusy(true); setError('')
    try {
      await api('/api/powerbi/online', { method: 'POST', body: JSON.stringify({ url: link.trim() }) })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível analisar o link.')
    } finally { setBusy(false) }
  }

  const batchSize = batchFiles.reduce((total, item) => total + item.size, 0) / 1024 / 1024

  return <section className="powerbi-import" aria-labelledby="powerbi-import-title">
    <div className="page-heading"><div><p className="overline">POWER BI → DATABRICKS</p><h1 id="powerbi-import-title">Reconstrua a partir do relatório original.</h1><p>Envie um relatório ou uma pasta inteira para criar a baseline, comparar versões e homologar a migração com evidências.</p></div></div>
    <div className="powerbi-source-switch" role="tablist" aria-label="Origem do relatório">
      <button type="button" role="tab" aria-selected={sourceMode === 'file'} onClick={() => { setSourceMode('file'); setError('') }}><FileArchive size={17} />Arquivo único</button>
      <button type="button" role="tab" aria-selected={sourceMode === 'batch'} onClick={() => { setSourceMode('batch'); setError('') }}><Files size={17} />Vários arquivos ou pasta</button>
      <button type="button" role="tab" aria-selected={sourceMode === 'link'} onClick={() => { setSourceMode('link'); setError('') }}><Link2 size={17} />Link do Power BI</button>
    </div>

    {sourceMode === 'file' && <div className="powerbi-upload-panel">
      <div className={`powerbi-dropzone ${file ? 'has-file' : ''}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files[0] || null) }}>
        <input ref={inputRef} id="powerbi-file" type="file" accept=".pbix,.pbit,.zip" onChange={(event) => chooseFile(event.target.files?.[0] || null)} />
        {file ? <FileArchive size={34} /> : <FileUp size={34} />}
        <strong>{file ? file.name : 'Arraste o relatório ou escolha no computador'}</strong>
        <span>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · pronto para análise` : 'PBIX e PBIT até 100 MB · ZIP contendo .Report e .SemanticModel'}</span>
        <button className="button secondary" type="button" onClick={() => inputRef.current?.click()}>{file ? 'Escolher outro arquivo' : 'Escolher arquivo'}</button>
      </div>
      <div className="powerbi-format-notes"><article><strong>PBIX</strong><p>Basta este arquivo. O app lê páginas, filtros, tabelas, medidas e relacionamentos e monta o projeto editável.</p></article><article><strong>PBIT</strong><p>Traz o mesmo relatório e modelo, sem os dados. É o formato da importação nativa no Databricks AI/BI.</p></article><article><strong>PBIP em ZIP</strong><p>Lê PBIR e TMDL. Não compacte credenciais, caches ou pastas locais desnecessárias.</p></article></div>
      <div className="powerbi-submit"><div><ShieldCheck size={18} /><span>O arquivo é processado em memória e não é salvo pelo aplicativo.</span></div><button className="button primary" type="button" disabled={!file || busy} onClick={analyzeFile}>{busy ? <LoaderCircle className="spin" size={18} /> : <ArrowRight size={18} />}{busy ? 'Analisando estrutura…' : 'Criar assessment e baseline'}</button></div>
    </div>}

    {sourceMode === 'batch' && <div className="powerbi-upload-panel">
      <div className={`powerbi-dropzone ${batchFiles.length ? 'has-file' : ''}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseBatch([...event.dataTransfer.files]) }}>
        <input ref={multipleInputRef} id="powerbi-batch-files" type="file" multiple accept=".pbix,.pbit,.zip,.pbip" onChange={(event) => chooseBatch([...(event.target.files || [])])} />
        <input ref={folderInputRef} id="powerbi-folder" type="file" multiple onChange={(event) => chooseBatch([...(event.target.files || [])])} />
        <FolderOpen size={36} />
        <strong>{batchFiles.length ? `${batchFiles.length} arquivo(s) selecionado(s)` : 'Aponte para uma pasta ou selecione vários relatórios'}</strong>
        <span>{batchFiles.length ? `${batchSize.toFixed(2)} MB na seleção · até ${POWERBI_MAX_BATCH_REPORTS} relatórios por lote` : 'PBIX, PBIT, ZIP e pastas PBIP com .Report + .SemanticModel'}</span>
        <div className="powerbi-picker-actions"><button className="button secondary" type="button" onClick={() => multipleInputRef.current?.click()}><Files size={16} />Escolher arquivos</button><button className="button secondary" type="button" onClick={() => folderInputRef.current?.click()}><FolderOpen size={16} />Escolher pasta</button></div>
      </div>
      <div className="powerbi-format-notes"><article><strong>Versões preservadas</strong><p>PBIX, PBIT e PBIP do mesmo relatório são agrupados por nome, sem apagar diferenças entre baselines.</p></article><article><strong>Falha isolada</strong><p>Um arquivo inválido aparece no relatório do lote e não impede a análise dos demais.</p></article><article><strong>Pasta PBIP</strong><p>Somente PBIR, TMDL, Layout e modelos legíveis entram no pacote; caches e dados ficam de fora.</p></article></div>
      <div className="powerbi-submit"><div><ShieldCheck size={18} /><span>Limite: 12 relatórios, 6.000 arquivos e 300 MB por lote.</span></div><button className="button primary" type="button" disabled={!batchFiles.length || busy} onClick={analyzeBatch}>{busy ? <LoaderCircle className="spin" size={18} /> : <ArrowRight size={18} />}{busy ? 'Analisando lote…' : 'Criar baselines do lote'}</button></div>
    </div>}

    {sourceMode === 'link' && <div className="powerbi-link-panel">
      <div className="powerbi-link-notice"><LockKeyhole size={22} /><div><strong>O acesso online depende do seu tenant Microsoft.</strong><p>Um link não concede permissão. Esta versão detecta a rota, mas ainda não possui OAuth Microsoft configurado; ela informará essa pendência sem fingir a importação.</p></div></div>
      <label className="text-field" htmlFor="powerbi-link">Link HTTPS do Power BI ou Fabric<input id="powerbi-link" type="url" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://app.powerbi.com/groups/.../reports/..." /></label>
      <button className="button primary" type="button" disabled={!link.trim() || busy} onClick={analyzeLink}>{busy ? <LoaderCircle className="spin" size={18} /> : <Link2 size={18} />}Verificar disponibilidade do link</button>
      <p className="field-help">Para avançar agora, baixe o PBIX, exporte um PBIT ou salve como PBIP e use a opção de arquivo ou pasta.</p>
    </div>}

    {busy && sourceMode !== 'link' && <div className="generation-progress" role="status"><LoaderCircle className="spin" size={22} /><div><strong>{sourceMode === 'batch' ? `Processando ${progress.completed + (progress.completed < progress.total ? 1 : 0)} de ${progress.total || '…'} · ${progress.fileName}` : 'Lendo somente as definições selecionadas.'}</strong><p>Do modelo do PBIX, só tabelas, medidas e relacionamentos são aproveitados; as linhas de dados são descartadas. Arquivos grandes podem levar alguns segundos.</p></div></div>}
    {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={() => setError('')}>×</button></div>}
  </section>
}
