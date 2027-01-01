import { useMemo, useState } from 'react'
import { alfa, degrade, dica, eixoX, eixoY, grade, Grafico, texto } from '../Grafico.jsx'
import { Bloco, Legenda, Numero, Opcoes } from '../Pecas.jsx'
import { fmt } from '../motor.js'

export function Ponte({ v, d, T }) {
  const [modo, setModo] = useState('formacao'), { total: t, ant: a } = d, m = a ? modo : 'formacao'
  const passos = useMemo(() => m === 'formacao'
    ? [[v.rec, t.rec, 'total'], [v.per, -t.per], [v.com, -t.com], [v.des, -t.des], ...(t.fin ? [[v.fin, t.fin]] : []), ['Resultado', t.res, 'total']]
    : [['Resultado anterior', a.res, 'total'], [v.rec, t.rec - a.rec], [v.per, a.per - t.per], [v.com, a.com - t.com], [v.des, a.des - t.des], ...(t.fin || a.fin ? [[v.fin, t.fin - a.fin]] : []), ['Resultado atual', t.res, 'total']], [m, t, a, v])
  const opcoes = useMemo(() => {
    let s = 0
    const faixas = passos.map(([nome, x, total]) => { const de = total ? 0 : s, ate = total ? x : s + x; s = ate; return { nome, x, total, de, ate } })
    // Cada degrau é uma barra flutuante: a base invisível leva ao ponto onde o anterior terminou, inclusive abaixo de zero.
    const parte = (f) => faixas.map(f), cor = (f) => f.total ? T.ac : f.x >= 0 ? T.bom : T.ruim
    const pos = (x) => Math.max(0, x), neg = (x) => Math.min(0, x)
    const serie = (id, f, visivel) => ({ id, type: 'bar', stack: 'p', barWidth: '56%', data: parte((x) => ({ value: f(x), itemStyle: { color: visivel ? cor(x) : 'transparent', borderRadius: 3 } })), silent: !visivel, animationDelay: (i) => i * 170 })
    return {
      grid: grade({ top: 46, bottom: 6 }), xAxis: eixoX(T, passos.map((p) => p[0]), { axisLabel: { color: T.tinta, fontSize: 14, interval: 0, width: 130, overflow: 'break', hideOverlap: false } }), yAxis: eixoY(T, (x) => fmt.din(x), { scale: m !== 'formacao' && false }),
      series: [
        serie('base+', (f) => pos(Math.min(f.de, f.ate))), serie('alto+', (f) => pos(Math.max(f.de, f.ate)) - pos(Math.min(f.de, f.ate)), true), serie('base-', (f) => neg(Math.max(f.de, f.ate))), serie('alto-', (f) => neg(Math.min(f.de, f.ate)) - neg(Math.max(f.de, f.ate)), true),
        { id: 'rotulo', type: 'scatter', silent: true, symbolSize: 1, itemStyle: { opacity: 0 }, data: faixas.map((f, i) => [i, Math.max(f.de, f.ate)]), label: { show: true, position: 'top', distance: 10, color: T.tinta, fontSize: 17, fontWeight: 600, formatter: (p) => `${faixas[p.dataIndex].total || faixas[p.dataIndex].x < 0 ? '' : '+'}${fmt.din(faixas[p.dataIndex].x)}` } },
      ],
      tooltip: dica((p) => { const f = faixas[p.dataIndex]; return texto(f.nome, [['', fmt.cheio(f.x)], [`sobre ${v.rec.toLowerCase()}`, fmt.pct(Math.abs(f.x) / t.rec)]]) }),
    }
  }, [passos, T, m, t, v])
  return <div className="ponte"><div className="cabeca"><div><h2><Numero x={t.res} f={fmt.din} /> de resultado</h2><p>{m === 'formacao' ? <>De <b data-rec>{fmt.din(t.rec)}</b> de {v.rec.toLowerCase()} até o que sobra, {d.intervalo}.</> : `O que levou o resultado de ${fmt.din(a.res)} para ${fmt.din(t.res)}.`}</p></div>{a && <Opcoes nome="Leitura" valor={m} mudar={setModo} itens={[['formacao', 'Como se forma'], ['mudanca', 'O que mudou']]} />}</div>
    <Grafico opcoes={opcoes} descricao="Cascata do resultado" altura={440} /><Legenda itens={[['Total', T.ac], ['Soma', T.bom], ['Reduz', T.ruim]]} /></div>
}

export function Fluxo({ v, d, T, setSel }) {
  const { total: t } = d
  const opcoes = useMemo(() => {
    const ps = d.por('produto', d.linhas), total = 'Entradas', cores = { [v.per]: '#c2456b', [v.com]: '#c08a1e', [v.des]: '#7c6bb0', Resultado: T.ac, [total]: T.neutro, [v.fin]: '#5b8fa8', 'Resultado negativo': '#c2456b' }, cor = (n) => cores[n] ?? T.cor(n)
    const l = [...ps.map((p) => ({ source: p.k, target: total, value: p.rec })), ...(t.fin > 0 ? [{ source: v.fin, target: total, value: t.fin }] : []), ...(t.res < 0 ? [{ source: 'Resultado negativo', target: total, value: -t.res }] : []), ...[[v.per, t.per], [v.com, t.com], [v.des, t.des], ['Resultado', t.res]].filter((x) => x[1] > 0).map(([n, x]) => ({ source: total, target: n, value: x }))]
    return {
      series: [{ type: 'sankey', left: 6, right: 190, top: 14, bottom: 26, nodeWidth: 20, nodeGap: 30, draggable: false, layoutIterations: 0, emphasis: { focus: 'adjacency', lineStyle: { opacity: 0.7 } }, blur: { lineStyle: { opacity: 0.08 } }, data: [...new Set(l.flatMap((x) => [x.source, x.target]))].map((name) => ({ name, itemStyle: { color: cor(name), borderWidth: 0, borderRadius: 5 } })), links: l, lineStyle: { color: 'gradient', opacity: 0.42, curveness: 0.52 }, label: { color: T.tinta, fontSize: 15, distance: 12, formatter: (p) => `{n|${p.name}}\n{v|${fmt.din(p.value)}}`, rich: { n: { fontSize: 15, color: T.tinta, lineHeight: 20 }, v: { fontSize: 15, fontWeight: 600, color: T.tinta, lineHeight: 20 } } }, animationDuration: 1600 }],
      tooltip: dica((p) => texto(p.dataType === 'edge' ? `${p.data.source} para ${p.data.target}` : p.name, [['', fmt.cheio(p.value)], [`de ${v.rec.toLowerCase()}`, fmt.pct(p.value / t.rec)]])),
    }
  }, [d, t, v, T])
  return <div className="fluxo"><div className="cabeca"><div><h2>De cada R$ 100 recebidos, {t.res >= 0 ? `sobram R$ ${(t.res / t.rec * 100).toFixed(1).replace('.', ',')}` : `faltam R$ ${(-t.res / t.rec * 100).toFixed(1).replace('.', ',')}`}</h2><p><b data-rec>{fmt.din(t.rec)}</b> de {v.rec.toLowerCase()}, {d.intervalo}. Clique em um item à esquerda para ver só ele.</p></div></div><div className="rolagem"><Grafico opcoes={opcoes} altura={520} descricao="Fluxo da receita até o resultado" aoClicar={(p) => p.dataType === 'node' && v.produtos.includes(p.name) && setSel('produto', p.name)} /></div></div>
}

const ZERO = { cresce: 0, taxa: 0, com: 0, des: 0 }, PRONTOS = [['Base', ZERO], ['Ano bom', { cresce: 12, taxa: -4, com: 0, des: -1 }], ['Concorrência forte', { cresce: -8, taxa: 1, com: 3, des: 0 }], ['Estresse', { cresce: -5, taxa: 14, com: 0, des: 1 }]]
export function Simulador({ v, d, T }) {
  const [c, setC] = useState(ZERO), b = d.total
  const aplicar = (x, k) => { const rec = x.rec * (1 + k.cresce / 100), per = Math.max(0, rec * (x.per / x.rec + k.taxa / 100)), com = Math.max(0, rec * (x.com / x.rec + k.com / 100)), des = Math.max(0, rec * (x.des / x.rec + k.des / 100)), fin = x.fin * (1 + k.cresce / 100); return { rec, per, com, des, fin, res: rec - per - com - des + fin, ic: (per + com + des) / rec } }
  const novo = aplicar(b, c), itens = [['cresce', `Crescimento de ${v.rec.toLowerCase()}`, '%', -25, 40], ['taxa', v.taxa, ' p.p.', -15, 20], ['com', v.com, ' p.p.', -8, 8], ['des', v.des, ' p.p.', -6, 6]]
  const opcoes = useMemo(() => { let x = 0, y = 0; const base = d.serie.map((m) => x += m.res), cen = d.serie.map((m) => y += aplicar(m, c).res); return {
    grid: grade({ right: 20, top: 24 }), xAxis: eixoX(T, d.serie.map((m) => m.nome), { boundaryGap: false }), yAxis: eixoY(T, (n) => fmt.din(n)),
    series: [{ id: 'base', type: 'line', smooth: 0.2, symbol: 'none', data: base, lineStyle: { color: T.fraca, width: 2, type: 'dashed' } }, { id: 'cen', type: 'line', smooth: 0.2, symbol: 'none', data: cen, lineStyle: { color: T.ac, width: 4 }, areaStyle: { color: degrade(alfa(T.ac, 0.3), alfa(T.ac, 0)) } }], animationDurationUpdate: 300,
    tooltip: dica((p) => { const i = p[0].dataIndex; return texto(`Acumulado até a posição de ${d.serie[i].nome}`, [['no cenário', fmt.cheio(cen[i]), T.ac], ['na base', fmt.cheio(base[i]), '#9aa0a8']]) }, { trigger: 'axis' }) } }, [d, c, T])
  // Alcance: o resultado com a premissa em cada ponta do controle, mantendo as outras como estão.
  const alcance = itens.map(([k, n, , a, z]) => { const r = [a, z].map((x) => aplicar(b, { ...c, [k]: x }).res); return [n, Math.min(...r), Math.max(...r)] }).sort((x, y) => (y[2] - y[1]) - (x[2] - x[1])), lo = Math.min(...alcance.map((x) => x[1])), hi = Math.max(...alcance.map((x) => x[2])), onde = (x) => (x - lo) / (hi - lo || 1) * 100
  return <div className="simulador">
    <section className="ajustes"><h3>E se…</h3><div className="prontos">{PRONTOS.map(([n, x]) => <button key={n} aria-pressed={JSON.stringify(x) === JSON.stringify(c)} onClick={() => setC(x)}>{n}</button>)}</div>
      {itens.map(([k, n, u, a, z]) => <label key={k} htmlFor={`s-${k}`}><span>{n}<b>{c[k] > 0 ? '+' : c[k] < 0 ? '−' : ''}{String(Math.abs(c[k])).replace('.', ',')}{u}</b></span><input id={`s-${k}`} type="range" min={a} max={z} step="0.5" value={c[k]} onChange={(e) => setC({ ...c, [k]: +e.target.value })} /></label>)}</section>
    <section className="efeito"><div className="numeros"><div><h3>Resultado no cenário</h3><strong><Numero x={novo.res} f={fmt.din} /></strong><p>{Math.abs(novo.res - b.res) < 1 ? 'Igual à base' : `${novo.res >= b.res ? '+' : ''}${fmt.din(novo.res - b.res)} contra a base`}</p></div><div><h3>{v.ic}</h3><strong><Numero x={novo.ic} f={fmt.pct} /></strong><p>{fmt.pp(novo.ic - b.ic)}</p></div><div><h3>{v.rec}</h3><strong data-rec><Numero x={novo.rec} f={fmt.din} /></strong><p>Base: {fmt.din(b.rec)}</p></div></div>
      <Bloco titulo="Resultado acumulado" acao={<Legenda itens={[['Cenário', T.ac], ['Base', T.fraca, true]]} />}><Grafico opcoes={opcoes} altura={270} descricao="Resultado acumulado no cenário e na base" /></Bloco>
      <Bloco titulo="Até onde cada premissa leva o resultado" nota="De uma ponta à outra do controle, com as outras premissas como estão. O traço é o cenário atual."><div className="alcance">{alcance.map(([n, x, y]) => <div key={n}><span>{n}</span><b>{fmt.din(x)}</b><em><i style={{ left: `${onde(x)}%`, width: `${onde(y) - onde(x)}%` }} /><u style={{ left: `${onde(novo.res)}%` }} /></em><b>{fmt.din(y)}</b></div>)}</div></Bloco></section>
  </div>
}
