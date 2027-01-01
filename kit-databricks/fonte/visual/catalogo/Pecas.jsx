import { useEffect, useRef, useState } from 'react'
import { parado } from './Grafico.jsx'

/** Número que corre até o valor novo. Leitores de tela recebem só o valor exato. */
export function Numero({ x, f }) {
  const [y, setY] = useState(x), atual = useRef(0)
  useEffect(() => {
    if (parado() || !Number.isFinite(x)) { atual.current = Number.isFinite(x) ? x : 0; setY(x); return }
    const de = atual.current, t0 = performance.now(); let q
    const passo = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 900)), n = k === 1 ? x : de + (x - de) * (1 - (1 - k) ** 3); atual.current = n; setY(n); if (k < 1) q = requestAnimationFrame(passo) }
    q = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(q)
  }, [x])
  return <span aria-label={f(x)}>{f(y)}</span>
}
export const Bloco = ({ titulo, nota, acao, children, className = '' }) => <section className={`bloco ${className}`}>{(titulo || acao) && <div className="bloco-topo"><div>{titulo && <h3>{titulo}</h3>}{nota && <p>{nota}</p>}</div>{acao}</div>}{children}</section>
export const Opcoes = ({ nome, valor, mudar, itens }) => <div className="opcoes" role="group" aria-label={nome}>{itens.map(([k, t]) => <button key={k} aria-pressed={valor === k} onClick={() => mudar(k)}>{t}</button>)}</div>
/** Variação com seta e palavra, para não depender só da cor. */
export const Delta = ({ x, f, bom = x >= 0, sufixo = 'contra o período anterior' }) => Number.isFinite(x) ? <p className={`delta ${bom ? 'bom' : 'ruim'}`}><b><i aria-hidden="true">{x >= 0 ? '↑' : '↓'}</i> {f(x)}</b> {sufixo}</p> : null
export function Faisca({ xs, cor, largura = 120, alto = 40 }) {
  const a = Math.min(...xs), b = Math.max(...xs), p = xs.map((x, i) => `${(i / (xs.length - 1 || 1) * (largura - 8) + 4).toFixed(1)},${(alto - 5 - (x - a) / (b - a || 1) * (alto - 10)).toFixed(1)}`)
  return <svg className="faisca" viewBox={`0 0 ${largura} ${alto}`} width={largura} height={alto} aria-hidden="true"><polyline points={p.join(' ')} pathLength="1" fill="none" stroke={cor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /><circle cx={p.at(-1).split(',')[0]} cy={p.at(-1).split(',')[1]} r="4" fill={cor} /></svg>
}
export const Legenda = ({ itens }) => <div className="legenda">{itens.map(([n, c, tracejada]) => <span key={n}><i style={tracejada ? { background: `repeating-linear-gradient(90deg,${c} 0 5px,transparent 5px 8px)`, height: 3 } : { background: c }} />{n}</span>)}</div>
