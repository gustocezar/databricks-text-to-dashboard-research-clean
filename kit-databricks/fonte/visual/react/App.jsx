import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { consultaParametro, selecoesIniciais } from './dax.js'
import { lidoEm, useConsulta } from './dados.js'
import { rgba } from './estilos.js'
import { Contexto, useContextoLocal } from './contexto.js'
import { Visual } from './visuais/Visual.jsx'

export function App({ rel }) {
  const [paginaId, setPaginaId] = useState(rel.paginaInicial)
  const [selecoes, setSelecoes] = useState(() => rel.selecoes || selecoesIniciais(rel))
  const [marcadorAtivo, setMarcadorAtivo] = useState({})
  const [visivel, setVisivel] = useState(() => Object.fromEntries(rel.paginas.flatMap((p) => p.visuais.map((v) => [`${p.id}/${v.id}`, !v.oculto]))))
  const pagina = rel.paginas.find((p) => p.id === paginaId) || rel.paginas[0]

  useEffect(() => { document.title = `${rel.nome} | ${pagina.nome}` }, [rel, pagina])

  const irPara = useCallback((id) => { if (rel.paginas.some((p) => p.id === id)) { setPaginaId(id); window.scrollTo(0, 0) } }, [rel])
  const aplicarMarcador = useCallback((id, grupo) => {
    const m = rel.marcadores[id]
    if (!m) return
    const alvo = m.pagina || pagina.id
    setVisivel((a) => ({ ...a, ...Object.fromEntries(Object.entries(m.visivel).map(([v, x]) => [`${alvo}/${v}`, x])) }))
    if (grupo) setMarcadorAtivo((a) => ({ ...a, [grupo]: id }))
    if (m.pagina) setPaginaId(m.pagina)
  }, [rel, pagina])
  const selecionar = useCallback((chave, valor) => setSelecoes((s) => ({ ...s, [chave]: valor })), [])

  const contexto = useMemo(() => ({ rel, pagina, selecoes, selecionar, visivel, irPara, aplicarMarcador, marcadorAtivo }),
    [rel, pagina, selecoes, selecionar, visivel, irPara, aplicarMarcador, marcadorAtivo])

  return <Contexto.Provider value={contexto}>
    <header className="barra"><strong>{rel.nome}</strong>
      {rel.paginas.length > 1 && <select aria-label="Página" value={pagina.id} onChange={(e) => irPara(e.target.value)}>{rel.paginas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>}
      <span>{lidoEm() ? `Números lidos em ${new Date(lidoEm()).toLocaleString('pt-BR')}` : 'Sem números'}</span></header>
    <CarregarParametros rel={rel} />
    <Pagina pagina={pagina} />
  </Contexto.Provider>
}

// As opções de cada parâmetro de campo vivem no modelo; o PBIX só guarda as que estavam em uso.
function CarregarParametros({ rel }) {
  const exemplos = useMemo(() => {
    const m = new Map()
    for (const p of rel.paginas) for (const v of p.visuais) if (v.parametroDe && !m.has(v.parametroDe)) m.set(v.parametroDe, v)
    return [...m.values()]
  }, [rel])
  return exemplos.map((v) => <Parametro key={v.id} rel={rel} v={v} />)
}
function Parametro({ rel, v }) {
  const { selecionar } = useContextoLocal()
  const dax = consultaParametro(rel, v)
  const r = useConsulta(dax ? { dax } : null)
  useEffect(() => {
    if (r.estado !== 'ok') return
    const lista = rel.opcoesParametro[v.parametroDe]
    let novas = 0
    for (const l of r.brutas) {
      const m = String(l['[chave]']).match(/^'(.+)'\[(.+)\]$/)
      if (m && !lista.some((x) => x.chave === l['[chave]'])) { lista.push({ chave: l['[chave]'], rotulo: l['[rotulo]'], tabela: m[1].replaceAll("''", "'"), campo: m[2] }); novas++ }
    }
    if (novas) selecionar('__parametros', { quando: Date.now() })
  }, [r.estado, r.brutas, rel, v, selecionar])
  return null
}

function Pagina({ pagina }) {
  const area = useRef(null)
  const [largura, setLargura] = useState(0)
  useEffect(() => {
    const medir = () => setLargura(area.current.clientWidth)
    const ob = new ResizeObserver(medir)
    ob.observe(area.current); medir()
    return () => ob.disconnect()
  }, [])
  const escala = largura ? largura / pagina.l : 0
  return <main ref={area} data-pagina={pagina.id} className="area" style={{ height: pagina.a * escala || undefined, background: rgba(pagina.fundo.cor, pagina.fundo.transparencia) }}>
    {escala > 0 && <div key={pagina.id} className="pagina" style={{ width: pagina.l, height: pagina.a, transform: `scale(${escala})` }}>
      <Filhos pagina={pagina} pai={null} />
    </div>}
  </main>
}

export function Filhos({ pagina, pai }) {
  const { visivel } = useContextoLocal()
  return pagina.visuais.filter((v) => v.pai === pai && visivel[`${pagina.id}/${v.id}`]).sort((a, b) => a.z - b.z).map((v) => {
    const pos = { left: v.x, top: v.y, width: v.l, height: v.a }
    if (v.tipo === 'grupo') return <div key={v.id} className="grupo" data-visual={v.id} style={pos}><Filhos pagina={pagina} pai={v.id} /></div>
    return <Visual key={v.id} v={v} pos={pos} />
  })
}
