import { useEffect, useMemo, useState } from 'react'
import { alfa, degrade, dica, eixoX, eixoY, grade, Grafico, parado, texto } from '../Grafico.jsx'
import { Bloco, Delta, Faisca, Legenda, Numero } from '../Pecas.jsx'
import { achados, calcular as calcularCom, entender, fmt } from '../motor.js'

export function Resumo({ base, v, d, T, sel, setSel }) {
  const { total: t, ant: a } = d, linhas = useMemo(() => achados(base, sel).slice(0, 3), [base, sel]), custos = base.tem.custos
  const evolucao = useMemo(() => ({
    grid: grade({ right: 18 }), xAxis: eixoX(T, d.serie.map((m) => m.nome), { boundaryGap: false }), yAxis: eixoY(T, (x) => fmt.din(x), { scale: false }),
    series: [
      { id: 'real', type: 'line', smooth: 0.3, symbol: 'circle', symbolSize: 8, showSymbol: d.serie.length < 4, data: d.serie.map((m) => m.rec), lineStyle: { width: 3, color: T.ac }, itemStyle: { color: T.ac }, areaStyle: { color: degrade(alfa(T.ac, 0.28), alfa(T.ac, 0)) } },
      ...(d.antes ? [{ id: 'antes', type: 'line', smooth: 0.3, symbol: 'none', data: d.antes.map((m) => m.rec), lineStyle: { width: 2, color: T.fraca, type: 'dashed' } }] : []),
    ],
    tooltip: dica((ps) => { const i = ps[0].dataIndex; return texto(d.serie[i].nome, [[v.rec, fmt.cheio(d.serie[i].rec), T.ac], ...(d.antes ? [[d.antes[i].nome, fmt.cheio(d.antes[i].rec), '#9aa0a8']] : [])]) }, { trigger: 'axis' }),
  }), [d, T, v])
  const prods = d.por('produto'), maior = Math.max(...prods.map((p) => p.rec))
  return <div className="resumo">
    <section className="heroi"><p>{v.rec}, {d.intervalo}</p><strong data-rec><Numero x={t.rec} f={fmt.din} /></strong>{a && <Delta x={t.rec / a.rec - 1} f={fmt.sinal} />}</section>
    <div className="trio">
      {custos && <div><h3>{v.ic}</h3><strong><Numero x={t.ic} f={fmt.pct} /></strong>{a && <Delta x={t.ic - a.ic} f={fmt.pp} bom={t.ic <= a.ic} sufixo="" />}<Faisca xs={d.historico.map((m) => m.ic)} cor={T.ac} /></div>}
      {base.tem.per && <div><h3>{v.taxa}</h3><strong><Numero x={t.taxa} f={fmt.pct} /></strong>{a && <Delta x={t.taxa - a.taxa} f={fmt.pp} bom={t.taxa <= a.taxa} sufixo="" />}<Faisca xs={d.historico.map((m) => m.taxa)} cor={T.ac} /></div>}
      {custos && <div><h3>Resultado</h3><strong><Numero x={t.res} f={fmt.din} /></strong>{a && (a.res > 0 && t.res > 0 ? <Delta x={t.res / a.res - 1} f={fmt.sinal} sufixo="" /> : <Delta x={t.res - a.res} f={fmt.din} sufixo="" />)}<Faisca xs={d.historico.map((m) => m.res)} cor={T.ac} /></div>}
    </div>
    <Bloco titulo={`${v.rec} por mês`} className="g7" acao={d.antes && <Legenda itens={[['Período atual', T.ac], ['Mesmos meses do período anterior', T.fraca, true]]} />}><Grafico opcoes={evolucao} descricao={`${v.rec} por mês`} /></Bloco>
    <Bloco titulo={`Por ${v.prod.toLowerCase()}`} className="g5"><div className="barras">{prods.map((p) => <button key={p.k} aria-pressed={sel.produto === p.k} className={sel.produto && sel.produto !== p.k ? 'apagado' : ''} onClick={() => setSel('produto', p.k)}><span>{p.k}</span><em><i style={{ width: `${p.rec / maior * 100}%`, background: T.cor(p.k) }} /></em><b>{fmt.din(p.rec)}</b></button>)}</div></Bloco>
    {linhas.length > 0 && <Bloco titulo="O que mudou" className="g12"><div className="mudou">{linhas.map((x) => <div key={x.id}><h4>{x.titulo}</h4><p>{x.texto}</p></div>)}</div></Bloco>}
  </div>
}

const CENAS = ['#0b3d2e', '#1c2f6e', '#7a2533', '#4a2a68', '#0d4a5c']
export function Historia({ base, v, d, sel, mini, T }) {
  const [i, setI] = useState(0), [tocando, setTocando] = useState(() => !mini && !parado())
  const cenas = useMemo(() => {
    const { total: t, ant: a } = d, p = d.por('produto', d.linhas), lider = p[0], claro = { ...T, tinta: '#fff', fraca: 'rgba(255,255,255,.72)', grade: 'rgba(255,255,255,.14)' }, custos = base.tem.custos
    const barras = (dados, f) => ({ grid: grade({ right: 90 }), xAxis: { type: 'value', show: false }, yAxis: { ...eixoX(claro, dados.map((x) => x[0])), axisLabel: { color: '#fff', fontSize: 17, margin: 18 }, inverse: true }, series: [{ type: 'bar', barWidth: 30, data: dados.map((x, n) => ({ value: x[1], itemStyle: { color: n ? 'rgba(255,255,255,.42)' : '#fff' } })), itemStyle: { borderRadius: [0, 8, 8, 0] }, animationDelay: (n) => n * 140, label: { show: true, position: 'right', color: '#fff', fontSize: 17, fontWeight: 600, distance: 12, formatter: (q) => f(q.value) } }] })
    const linha = (k, f) => ({ grid: grade({ right: 20, top: 30 }), xAxis: eixoX(claro, d.historico.map((m) => m.nome), { boundaryGap: false }), yAxis: eixoY(claro, f, { scale: true }), series: [{ type: 'line', smooth: 0.35, symbol: 'none', data: d.historico.map((m) => m[k]), lineStyle: { width: 5, color: '#fff' }, areaStyle: { color: degrade('rgba(255,255,255,.3)', 'rgba(255,255,255,0)') }, animationDuration: 1800 }] })
    return [
      { q: `${v.nome}, ${d.intervalo}`, n: t.rec, f: fmt.din, t: a ? `de ${v.rec.toLowerCase()}, ${t.rec >= a.rec ? 'um crescimento' : 'uma queda'} de ${fmt.pct(Math.abs(t.rec / a.rec - 1))} sobre o período anterior.` : `de ${v.rec.toLowerCase()} no período.`, o: linha('rec', (x) => fmt.din(x)) },
      { q: `Quem puxou o resultado`, n: lider.rec / t.rec, f: fmt.pct, t: `de ${v.rec.toLowerCase()} vem de ${lider.k}.`, o: barras(p.map((x) => [x.k, x.rec]), fmt.din) },
      base.tem.per && { q: v.taxa, n: t.taxa, f: fmt.pct, t: a ? `${t.taxa > a.taxa ? 'Subiu' : 'Caiu'} ${fmt.pp(Math.abs(t.taxa - a.taxa)).slice(1)} contra o período anterior.` : `${v.per} sobre ${v.rec.toLowerCase()}.`, o: linha('taxa', (x) => fmt.pct(x)) },
      base.tem.per && { q: `Onde ${v.per.toLowerCase()} pesam mais`, n: Math.max(...p.map((x) => x.taxa)), f: fmt.pct, t: `é a taxa de ${[...p].sort((x, y) => y.taxa - x.taxa)[0].k}, a maior entre os ${v.prods}.`, o: barras([...p].sort((x, y) => y.taxa - x.taxa).map((x) => [x.k, x.taxa]), fmt.pct) },
      custos && { q: 'No fim da conta', n: t.res, f: fmt.din, t: `de resultado: ${fmt.pct(t.res / t.rec)} de cada real recebido.`, o: linha('res', (x) => fmt.din(x)) },
    ].filter(Boolean)
  }, [d, v, base, T])
  const n = Math.min(i, cenas.length - 1), c = cenas[n], ir = (k) => setI((k + cenas.length) % cenas.length)
  useEffect(() => { if (!tocando) return; const t = setTimeout(() => n === cenas.length - 1 ? setTocando(false) : setI(n + 1), 6500); return () => clearTimeout(t) }, [tocando, n, cenas.length, sel])
  return <div className="historia" style={{ background: `radial-gradient(120% 120% at 85% 0%,color-mix(in oklab,${CENAS[n]},white 16%),${CENAS[n]} 60%)` }} tabIndex={0} aria-label="História em telas. Use as setas para avançar." onKeyDown={(e) => { if (e.key === 'ArrowRight') ir(n + 1); if (e.key === 'ArrowLeft') ir(n - 1) }}>
    <div className="marcas">{cenas.map((x, k) => <button key={k} aria-label={`Tela ${k + 1}: ${x.q}`} aria-current={k === n} onClick={() => { ir(k); setTocando(false) }}><i className={k < n ? 'cheia' : k === n ? tocando ? 'enchendo' : 'cheia' : ''} /></button>)}</div>
    <div className="cena" key={n}><div><h3>{c.q}</h3><strong data-rec={n === 0 || undefined}><Numero x={c.n} f={c.f} /></strong><p>{c.t}</p></div><Grafico opcoes={c.o} descricao={c.q} /></div>
    <div className="controles"><button onClick={() => { ir(n - 1); setTocando(false) }}>Anterior</button><button onClick={() => { if (!tocando && n === cenas.length - 1) setI(0); setTocando(!tocando) }}>{tocando ? 'Pausar' : n === cenas.length - 1 ? 'Ver de novo' : 'Continuar'}</button><button onClick={() => { ir(n + 1); setTocando(false) }}>Próxima</button></div>
  </div>
}

const TOM = { alerta: ['Agir agora', '#d03b3b'], atencao: ['Acompanhar', '#c98500'], bom: ['Boa notícia', '#0a8f3c'] }
export function Agente({ base, v, d, T, sel, abrir, modelos }) {
  const itens = useMemo(() => achados(base, sel), [base, sel]), [conversa, setConversa] = useState([]), [pedido, setPedido] = useState('')
  const nome = (id) => modelos.find((m) => m.id === id)?.nome
  const perguntar = (t) => {
    if (!t.trim()) return
    const e = entender(t, modelos, base), s = e.sel, id = e.ordem.find((x) => x !== 'agente')
    // A resposta é calculada com o recorte que foi entendido; o que não foi entendido é dito.
    const r = calcularResposta(base, s, v)
    setConversa((c) => [...c, { t, r: e.lido.length || e.achou ? r : 'Não reconheci nenhum item, região, canal, período ou modelo nesse pedido. Tente, por exemplo, um dos atalhos abaixo.', id: e.lido.length || e.achou ? id : null, s, lido: e.lido }]); setPedido('')
  }
  const atalhos = [`Como está ${v.produtos.find((p) => p !== 'Outros') ?? v.produtos[0]}?`, 'Mostre o resultado do semestre', 'O que precisa de atenção no trimestre?']
  return <div className="agente">
    <section className="abertura"><p>{d.intervalo}</p><h2>{itens.filter((x) => x.tom !== 'bom').length ? `${itens.filter((x) => x.tom !== 'bom').length === 1 ? '1 ponto pede' : `${itens.filter((x) => x.tom !== 'bom').length} pontos pedem`} sua atenção` : 'Nenhum ponto pede atenção agora'}</h2><p>Percorri {fmt.int(d.linhas.length)} linhas. {v.rec}: <b data-rec>{fmt.din(d.total.rec)}</b>.</p></section>
    <div className="achados">{itens.map((x, i) => <article key={x.id} style={{ '--i': i }}><span className="tom"><i style={{ background: TOM[x.tom][1] }} />{TOM[x.tom][0]}</span><h3>{x.titulo}</h3><p>{x.texto}</p>{x.serie && <Faisca xs={x.serie} cor={x.tom === 'bom' ? T.ac : T.tinta} largura={260} alto={56} />}{x.ir && modelos.find((m) => m.id === x.ir && m.serve(base)) && <button onClick={() => abrir(x.ir, x.sel)}>Abrir em {nome(x.ir)}</button>}</article>)}</div>
    <section className="conversa"><h3>Pergunte sobre estes números</h3>
      <div aria-live="polite">{conversa.map((c, i) => <div key={i} className="troca-fala"><p className="eu">{c.t}</p><div className="ele"><p>{c.r}</p>{c.id && <button onClick={() => abrir(c.id, c.s)}>Abrir em {nome(c.id)}</button>}</div></div>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); perguntar(pedido) }}><input id="pergunta" value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Escreva sua pergunta" aria-label="Sua pergunta" /><button>Enviar</button></form>
      <div className="atalhos">{atalhos.map((a) => <button key={a} onClick={() => perguntar(a)}>{a}</button>)}</div>
    </section>
  </div>
}
function calcularResposta(base, s, v) {
  const d = calcularCom(base, s), { total: t, ant: a } = d, quem = [s.produto, s.regiao, s.canal].filter(Boolean).join(', ') || v.nome
  if (d.vazio) return `Não há dados para ${quem} nesse período.`
  return `${quem}, ${d.intervalo}: ${v.rec.toLowerCase()} de ${fmt.din(t.rec)}${a?.rec ? ` (${fmt.sinal(t.rec / a.rec - 1)})` : ''}${base.tem.per ? `, ${v.taxa.toLowerCase()} de ${fmt.pct(t.taxa)}${a?.rec ? ` (${fmt.pp(t.taxa - a.taxa)})` : ''}` : ''}${base.tem.custos ? ` e resultado de ${fmt.din(t.res)}` : ''}.`
}
