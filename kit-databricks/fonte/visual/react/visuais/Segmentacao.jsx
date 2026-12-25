import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useContextoLocal } from '../contexto.js'
import { chaveSelecao, ehPeriodo } from '../dax.js'
import { compararCategoria, rotuloCategoria } from '../formato.js'
import { FONTE, px } from '../estilos.js'
import { SemDados } from './SemDados.jsx'

function useOpcoes(v, papeis, r) {
  const { rel } = useContextoLocal()
  return useMemo(() => {
    if (v.parametroDe) {
      const permitidas = v.filtros.find((f) => f.valores && !f.herdado)?.valores
      return rel.opcoesParametro[v.parametroDe].filter((o) => !permitidas || permitidas.includes(o.chave)).map((o) => ({ valor: o.chave, rotulo: o.rotulo }))
    }
    return r.linhas.map((l) => l.de(papeis.Values[0])).sort((a, b) => compararCategoria(a, b, papeis.Values[0])).map((x) => ({ valor: x, rotulo: rotuloCategoria(x) }))
    // selecoes muda quando novas opções de parâmetro chegam
  }, [v, papeis, r.linhas, rel, rel.opcoesParametro[v.parametroDe]?.length])
}

export function Segmentacao({ v, papeis, r }) {
  if (ehPeriodo(v)) return <Periodo v={v} r={r} />
  return v.definidos.data?.mode === 'Dropdown' ? <Suspensa v={v} papeis={papeis} r={r} /> : <Lista v={v} papeis={papeis} r={r} />
}

function useSelecao(v) {
  const { selecoes, selecionar } = useContextoLocal()
  const chave = chaveSelecao(v)
  const valores = selecoes[chave]?.valores || []
  const s = v.definidos.selection || {}
  const unica = s.strictSingleSelect || (v.tipo === 'advancedSlicerVisual' && s.singleSelect)
  const alternar = (x) => {
    if (unica) return selecionar(chave, { valores: valores.includes(x) && !s.strictSingleSelect ? [] : [x] })
    selecionar(chave, { valores: valores.includes(x) ? valores.filter((y) => y !== x) : [...valores, x] })
  }
  return { valores, alternar, unica, limpar: () => selecionar(chave, { valores: [] }) }
}

function Itens({ v, papeis, r, busca }) {
  const opcoes = useOpcoes(v, papeis, r)
  const { valores, alternar, unica, limpar } = useSelecao(v)
  const [termo, setTermo] = useState('')
  const todas = [...opcoes, ...valores.filter((x) => !opcoes.some((o) => o.valor === x)).map((x) => ({ valor: x, rotulo: rotuloCategoria(x) }))]
  const filtradas = todas.filter((o) => o.rotulo.toLowerCase().includes(termo.toLowerCase()))
  const tamanho = px(v.o.items?.base?.textSize ?? 10.5)
  return <div className="itens" style={{ fontFamily: FONTE, fontSize: tamanho }}>
    {busca && opcoes.length > 0 && <input type="search" placeholder="Pesquisar" aria-label="Pesquisar" value={termo} onChange={(e) => setTermo(e.target.value)} style={{ fontSize: tamanho }} />}
    {!opcoes.length && <SemDados r={r} />}
    {v.definidos.selection?.selectAllCheckboxEnabled && opcoes.length > 0 && !termo && <label><input type="checkbox" checked={!valores.length} onChange={limpar} />Selecionar tudo</label>}
    {filtradas.slice(0, 300).map((o) => <label key={String(o.valor)}><input type={unica ? 'radio' : 'checkbox'} checked={valores.includes(o.valor)} onChange={() => alternar(o.valor)} />{o.rotulo}</label>)}
    {filtradas.length > 300 && <small>Mais {filtradas.length - 300}. Use a pesquisa.</small>}
  </div>
}

const Lista = (p) => <div className="lista"><Itens {...p} /></div>

function Suspensa(p) {
  const { v, papeis, r } = p
  const { rel } = useContextoLocal()
  const [aberta, setAberta] = useState(null)
  const botao = useRef(null), painel = useRef(null)
  const { valores } = useSelecao(v)
  const rotulo = (x) => v.parametroDe ? rel.opcoesParametro[v.parametroDe].find((o) => o.chave === x)?.rotulo || x : rotuloCategoria(x)
  const resumo = !valores.length ? 'Todos' : valores.length === 1 ? rotulo(valores[0]) : 'Seleções múltiplas'
  useEffect(() => {
    if (!aberta) return
    const fora = (e) => { if (!painel.current?.contains(e.target) && !botao.current?.contains(e.target)) setAberta(null) }
    const tecla = (e) => { if (e.key === 'Escape') { setAberta(null); botao.current?.focus() } }
    const rolar = (e) => { if (!painel.current?.contains(e.target)) setAberta(null) }
    addEventListener('mousedown', fora); addEventListener('keydown', tecla); addEventListener('scroll', rolar, true)
    return () => { removeEventListener('mousedown', fora); removeEventListener('keydown', tecla); removeEventListener('scroll', rolar, true) }
  }, [aberta])
  const abrir = () => {
    if (aberta) return setAberta(null)
    const q = botao.current.getBoundingClientRect(), escala = q.width / botao.current.offsetWidth
    setAberta({ left: Math.min(q.left, innerWidth - 220), top: q.bottom + 2, width: Math.max(q.width, 200), escala, maxHeight: Math.max(160, innerHeight - q.bottom - 16) })
  }
  return <>
    <button ref={botao} className="suspensa" aria-expanded={!!aberta} onClick={abrir} style={{ fontFamily: FONTE, fontSize: px(v.o.items?.base?.textSize ?? 10.5), color: rel.texto }}><span>{resumo}</span><i aria-hidden="true" /></button>
    {aberta && createPortal(<div ref={painel} className="painel" style={{ left: aberta.left, top: aberta.top, width: aberta.width, maxHeight: Math.min(380, aberta.maxHeight), '--escala': Math.max(0.6, aberta.escala) }}><Itens v={v} papeis={papeis} r={r} busca /></div>, document.body)}
  </>
}

function Periodo({ v, r }) {
  const { selecoes, selecionar, rel } = useContextoLocal()
  const chave = chaveSelecao(v)
  const s = selecoes[chave] || {}
  const limite = (k) => r.brutas?.[0]?.[`[${k}]`]?.slice?.(0, 10) || ''
  const mudar = (k) => (e) => selecionar(chave, { ...s, [k]: e.target.value || null })
  const css = { fontFamily: FONTE, fontSize: px(v.o.date?.base?.textSize ?? 10.5), color: rel.texto }
  return <div className="periodo">
    <input type="date" aria-label="Data inicial" style={css} value={s.de || limite('min')} onChange={mudar('de')} />
    <input type="date" aria-label="Data final" style={css} value={s.ate || limite('max')} onChange={mudar('ate')} />
  </div>
}

export function Blocos({ v, papeis, r }) {
  const opcoes = useOpcoes(v, papeis, r)
  const { valores, alternar } = useSelecao(v)
  const { rel } = useContextoLocal()
  const f = v.o.fillCustom || {}, borda = v.o.outline || {}
  if (!opcoes.length) return <SemDados r={r} />
  return <div className="blocos" style={{ gap: v.o.layout?.base?.cellPadding ?? 8 }}>
    {opcoes.map((o) => {
      const ativo = valores.includes(o.valor)
      const fundo = (ativo ? f.estado?.['selection:selected']?.fillColor : null) || f.base?.fillColor
      return <button key={String(o.valor)} aria-pressed={ativo} onClick={() => alternar(o.valor)} style={{ fontFamily: FONTE, fontSize: px(v.o.value?.base?.fontSize ?? 10.5), background: fundo, color: ativo ? '#fff' : rel.texto, borderRadius: v.o.shapeCustomRectangle?.base?.rectangleRoundedCurve ?? 4, border: `1px solid ${ativo ? 'transparent' : borda.base?.lineColor}` }}>{o.rotulo}</button>
    })}
  </div>
}
