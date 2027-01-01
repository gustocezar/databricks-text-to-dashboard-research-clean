import { useEffect, useMemo, useState } from 'react'
import { alfa, dica, eixoX, eixoY, grade, Grafico, texto } from '../Grafico.jsx'
import { Legenda } from '../Pecas.jsx'
import { fmt } from '../motor.js'
import { nomeMes } from '../base.js'

export function Bolhas({ base, v, d, T, sel, setSel, mini }) {
  const ult = base.meses.length - 1, ini = Math.min(2, ult), [m, setM] = useState(ult), [tocando, setTocando] = useState(false)
  useEffect(() => { if (!tocando) return; const t = setTimeout(() => m < ult ? setM(m + 1) : setTocando(false), 520); return () => clearTimeout(t) }, [tocando, m, ult])
  const quadros = useMemo(() => { const g = new Map(); for (const l of base.linhas) { if (sel.canal && l.canal !== sel.canal) continue; const k = `${l.mes}|${l.produto}|${l.regiao}`, x = g.get(k) ?? { rec: 0, per: 0 }; x.rec += l.rec; x.per += l.per; g.set(k, x) }
    const pares = [...new Set(base.linhas.map((l) => `${l.produto}|${l.regiao}`))]
    return base.meses.map((_, i) => pares.map((p) => { let rec = 0, per = 0; for (let j = Math.max(0, i - 2); j <= i; j++) { const x = g.get(`${base.meses[j]}|${p}`); if (x) { rec += x.rec; per += x.per } } const [produto, regiao] = p.split('|'); return { produto, regiao, rec, per, taxa: rec ? per / rec : 0 } })) }, [base, sel.canal])
  const maxR = Math.max(...quadros.flat().map((x) => x.rec)), maxT = Math.max(...quadros.flat().map((x) => x.taxa)), maxP = Math.max(...quadros.flat().map((x) => x.per)), total = d.total.taxa, minR = Math.min(...quadros.slice(ini).flat().map((x) => x.rec).filter((x) => x > 0))
  const opcoes = useMemo(() => ({
    grid: grade({ right: 30, top: 24, bottom: 26 }), xAxis: { ...eixoY(T, (x) => fmt.din(x), { splitNumber: 5 }), type: 'log', min: minR / 1.6, max: maxR * 2.2, splitLine: { show: false }, name: `${v.rec} em 3 meses (escala que aproxima pequenos e grandes)`, nameLocation: 'middle', nameGap: 34, nameTextStyle: { color: T.fraca, fontSize: 13 } }, yAxis: eixoY(T, (x) => fmt.pct(x), { max: Math.ceil(maxT * 5 + 0.2) / 5, interval: maxT > 0.5 ? 0.2 : maxT > 0.2 ? 0.1 : 0.05 }),
    series: [{ id: 'b', type: 'scatter', animationDurationUpdate: 520, animationEasingUpdate: 'linear', data: quadros[m].filter((x) => x.rec).sort((a, b) => b.taxa - a.taxa).map((x, i) => ({ label: { show: i < 4 || (sel.produto === x.produto && (!sel.regiao || sel.regiao === x.regiao)) }, id: `${x.produto}|${x.regiao}`, name: `${x.produto}, ${x.regiao}`, value: [x.rec, x.taxa, x.per], symbolSize: 12 + Math.sqrt(x.per / maxP) * 74, itemStyle: { color: alfa(T.cor(x.produto), 0.78), borderColor: T.cartao, borderWidth: 2, opacity: (sel.produto && sel.produto !== x.produto) || (sel.regiao && sel.regiao !== x.regiao) ? 0.12 : 1 } })), label: { show: true, position: 'top', color: T.tinta, fontSize: 13, formatter: (p) => p.name, distance: 5 }, labelLayout: { hideOverlap: true }, markLine: { silent: true, symbol: 'none', lineStyle: { color: T.fraca, type: [6, 4], width: 1.5 }, label: { color: T.tinta, fontSize: 13, position: 'insideStartTop', formatter: `Média do período escolhido: ${fmt.pct(total)}` }, data: [{ yAxis: total }] } }],
    tooltip: dica((p) => texto(p.name, [[v.rec, fmt.cheio(p.value[0])], [v.per, fmt.cheio(p.value[2])], [v.taxa, fmt.pct(p.value[1])]])),
  }), [quadros, m, T, v, sel, maxR, maxT, maxP, total])
  return <div className="bolhas"><div className="cabeca"><div><h2>{v.taxa} e tamanho, mês a mês</h2><p>Cada bolha junta {v.prod.toLowerCase()} e região. Quanto maior, mais {v.per.toLowerCase()}. {v.rec}, {d.intervalo}: <b data-rec>{fmt.din(d.total.rec)}</b>.</p></div><Legenda itens={v.produtos.map((p) => [p, T.cor(p)])} /></div>
    <div className="palco"><span aria-hidden="true">{nomeMes(base.meses[m])}</span><Grafico opcoes={opcoes} altura={470} descricao={`${v.taxa} por tamanho em ${nomeMes(base.meses[m])}`} aoClicar={(p) => p.name && setSel('produto', p.name.split(', ')[0])} /></div>
    {!mini && <div className="tempo"><button onClick={() => { if (!tocando && m === ult) setM(ini); setTocando(!tocando) }}>{tocando ? 'Pausar' : 'Ver a evolução'}</button><input id="mes-bolhas" type="range" min={ini} max={ult} value={m} aria-label="Mês" aria-valuetext={nomeMes(base.meses[m])} onChange={(e) => { setTocando(false); setM(+e.target.value) }} /><output>{nomeMes(base.meses[m])}</output></div>}</div>
}
