import { useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, LineChart, MapChart, PieChart } from 'echarts/charts'
import { DataZoomComponent, GeoComponent, GridComponent, LegendComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { useContextoLocal } from '../contexto.js'
import { chaveCampo } from '../dax.js'
import { formatar, rotuloCategoria } from '../formato.js'
import { FONTE, misturar, px, resolverCor, rgba } from '../estilos.js'
import { ordenar } from './ordem.js'
import { SemDados } from './SemDados.jsx'

echarts.use([BarChart, LineChart, MapChart, PieChart, DataZoomComponent, GeoComponent, GridComponent, LegendComponent, TooltipComponent, VisualMapComponent, SVGRenderer])

function Grafico({ opcoes, descricao }) {
  const caixa = useRef(null), inst = useRef(null)
  useEffect(() => {
    inst.current = echarts.init(caixa.current, null, { renderer: 'svg' })
    const ob = new ResizeObserver(() => inst.current?.resize({ animation: { duration: 0 } }))
    ob.observe(caixa.current)
    return () => { ob.disconnect(); inst.current.dispose(); inst.current = null }
  }, [])
  useEffect(() => { inst.current.setOption(opcoes, true) }, [opcoes])
  return <div ref={caixa} className="grafico" role="img" aria-label={descricao} />
}

const base = (v, n) => v.o[n]?.base || {}
const esc = (t) => echarts.format.encodeHTML(String(t))
const dica = { textStyle: { fontFamily: FONTE, fontSize: 16, color: '#fff' }, backgroundColor: '#2A2A2A', borderWidth: 0, confine: true }

function legenda(v, nomes, rel) {
  const l = base(v, 'legend')
  if (l.show === false || nomes.length < 2) return { show: false }
  const pos = { Top: { top: 0, left: 0 }, TopCenter: { top: 0, left: 'center' }, Bottom: { bottom: 0, left: 0 }, RightCenter: { right: 0, top: 'middle', orient: 'vertical' }, Right: { right: 0, top: 0, orient: 'vertical' } }[l.position] || { top: 0, left: 0 }
  return { ...pos, type: 'scroll', icon: 'circle', itemGap: 18, data: nomes, textStyle: { fontFamily: FONTE, fontSize: px(l.fontSize ?? 10.5), color: rel.textoSecundario } }
}

const dicaMedidas = (medidas, linha) => medidas.map((m) => `${esc(m.nome || m.campo)}: <b>${esc(formatar(m, linha.de(m)))}</b>`).join('<br>')

// Em barras e linhas o rótulo só aparece quando foi ligado; na rosca ele já vem ligado.
// Séries: uma por medida ou, quando há campo de legenda, uma por valor desse campo.
function montarSeries(v, papeis, linhas, rel) {
  const cat = papeis.Category[0], leg = papeis.Series?.[0]
  const chaves = [], porCat = new Map()
  for (const l of ordenar(v, papeis, linhas)) {
    const k = l.de(cat)
    if (!porCat.has(k)) { porCat.set(k, []); chaves.push(k) }
    porCat.get(k).push(l)
  }
  const lab = v.o.labels || {}, pt = v.o.dataPoint || {}
  const doValor = (lista, campo, x) => (lista?.filter((i) => i.valor === x) || []).sort((a, b) => (b.campo && chaveCampo(b.campo) === chaveCampo(campo)) - (a.campo && chaveCampo(a.campo) === chaveCampo(campo)))[0]?.props
  if (leg) {
    const med = papeis.Y[0]
    const nomes = [...new Set(linhas.map((l) => l.de(leg)))].sort((a, b) => String(a ?? '').localeCompare(String(b ?? '')))
    return { chaves, porCat, series: nomes.map((n, i) => ({ nome: rotuloCategoria(n), valor: n, medida: med, linhaDe: (k) => porCat.get(k).find((l) => l.de(leg) === n), rot: { ...lab.base, ...doValor(lab.valores, leg, n) }, cor: doValor(pt.valores, leg, n)?.fill || rel.paleta[i] })) }
  }
  return { chaves, porCat, series: papeis.Y.map((m, i) => ({ nome: m.nome, medida: m, linhaDe: (k) => porCat.get(k)[0], rot: { ...lab.base, ...lab.medida?.[m.ref], ...(lab.todos || {}) }, cor: pt.medida?.[m.ref]?.fill || pt.base?.fill || rel.paleta[i], grad: pt.todos?.fill?.gradiente ? pt.todos.fill : null })) }
}

export function Barras({ v, papeis, r }) {
  const { rel } = useContextoLocal()
  const opcoes = useMemo(() => {
    if (r.estado !== 'ok') return null
    const deitado = /bar/i.test(v.tipo), agrupado = v.tipo.startsWith('clustered')
    const { chaves, porCat, series } = montarSeries(v, papeis, r.linhas, rel)
    const eixo = base(v, 'categoryAxis'), val = base(v, 'valueAxis'), tot = base(v, 'totals')
    const cheia = deitado ? v.a - 130 : v.l - 60
    const passo = Math.max(px(eixo.fontSize ?? 10.5) * 1.6, eixo.preferredCategoryWidth ?? 24)
    const cabem = Math.max(3, Math.floor(cheia / passo)), rola = chaves.length > cabem
    const todasDicas = [...papeis.Y, ...(papeis.Tooltips || [])]
    const grad = (s) => {
      if (!s.grad) return null
      const xs = chaves.map((k) => s.linhaDe(k)?.de(s.grad.por) ?? 0), [a, b] = [Math.min(...xs), Math.max(...xs)]
      return (i) => misturar(s.grad.gradiente, (xs[i] - a) / (b - a || 1))
    }
    const maximo = Math.max(...chaves.map((k) => series.reduce((s, x) => agrupado ? Math.max(s, x.linhaDe(k)?.de(x.medida) || 0) : s + (x.linhaDe(k)?.de(x.medida) || 0), 0)))
    const empilhadas = series.map((s) => {
      const g = grad(s), rot = s.rot, tam = px(rot.fontSize ?? 10.5)
      const detalhe = rot.enableDetailDataLabel && rot.dynamicLabelDetail?.campo
      const principal = rot.dynamicLabelValue?.campo
      const dentro = !agrupado && series.length > 1
      return {
        name: s.nome, type: 'bar', stack: agrupado ? undefined : 't', barCategoryGap: `${eixo.innerPadding ?? 20}%`, barGap: '5%', itemStyle: { color: s.cor },
        data: chaves.map((k, i) => { const x = s.linhaDe(k)?.de(s.medida); return { value: x ?? null, itemStyle: g ? { color: g(i) } : undefined } }),
        label: {
          show: rot.show === true, position: dentro ? 'inside' : deitado ? 'right' : 'top', fontFamily: FONTE, fontSize: tam, fontWeight: rot.bold ? 700 : 400, color: resolverCor(rot.color) || rel.texto, align: dentro ? 'center' : undefined,
          rich: { d: { fontFamily: FONTE, fontSize: px(rot.detailFontSize ?? 10.5), fontWeight: 400, color: rot.detailColor || rot.color, lineHeight: px(rot.detailFontSize ?? 10.5) * 1.25 } },
          formatter: (p) => {
            const l = s.linhaDe(chaves[p.dataIndex])
            if (!l || p.value === null) return ''
            const n = principal ? formatar(principal, l.de(principal)) : formatar(s.medida, l.de(s.medida), { grafico: true, unidade: rot.labelDisplayUnits ?? 0, casas: rot.labelPrecision })
            // Rótulo só entra quando cabe no pedaço da barra, como no original.
            const espaco = (p.value / (maximo || 1)) * (deitado ? v.l * 0.68 : v.a * 0.6)
            if (dentro && (deitado ? espaco < n.length * tam * 0.6 : espaco < tam * 1.1)) return ''
            const d = detalhe && formatar(detalhe, l.de(detalhe), { casas: rot.detailLabelPrecision })
            return d ? `${n}${rot.labelContentLayout === 'SingleLine' ? ' ' : '\n'}{d|${d}}` : n
          },
        },
        labelLayout: { hideOverlap: false },
      }
    })
    if (!agrupado && series.length > 1 && tot.show) {
      const corTotal = v.o.totals?.todos?.color || rel.texto
      empilhadas.push({
        name: '__total', type: 'bar', stack: 't', silent: true, itemStyle: { color: 'transparent' }, data: chaves.map(() => 0), tooltip: { show: false },
        label: { show: true, position: deitado ? 'right' : 'top', fontFamily: FONTE, fontSize: px(tot.fontSize ?? 10.5), fontWeight: tot.bold ? 700 : 400, color: corTotal, formatter: (p) => formatar(series[0].medida, series.reduce((s, x) => s + (x.linhaDe(chaves[p.dataIndex])?.de(x.medida) || 0), 0), { grafico: true, unidade: tot.labelDisplayUnits ?? 0, casas: tot.labelPrecision }) },
      })
    }
    const eixoCat = {
      type: 'category', data: chaves.map(rotuloCategoria), inverse: deitado, axisTick: { show: false }, axisLine: { show: false },
      axisLabel: { fontFamily: FONTE, fontSize: px(eixo.fontSize ?? 10.5), color: eixo.labelColor || rel.textoSecundario, fontWeight: eixo.bold ? 700 : 400, ...(deitado ? { width: v.l * Math.min(eixo.maxMarginFactor ?? 25, 40) / 100, overflow: 'truncate' } : { interval: 0, width: (v.l - 60) / Math.min(cabem, chaves.length) * 0.92, overflow: 'break' }) },
    }
    const eixoVal = { type: 'value', show: val.show !== false, max: maximo * 1.12 || 1, splitLine: { lineStyle: { color: '#F0F0F0' } }, axisLabel: { fontFamily: FONTE, fontSize: px(val.fontSize ?? 10.5), color: val.labelColor || rel.textoSecundario, showMaxLabel: false, formatter: (x) => formatar(series[0].medida, x, { unidade: 0, casas: val.labelPrecision }) } }
    const leg = legenda(v, series.map((s) => s.nome), rel)
    const topoLeg = leg.show !== false && leg.top === 0 ? 44 : 10
    return {
      animation: false, legend: leg, grid: { left: 8, right: rola && deitado ? 30 : 12, top: topoLeg, bottom: leg.bottom === 0 ? 44 : rola && !deitado ? 26 : 4, containLabel: true },
      xAxis: deitado ? eixoVal : eixoCat, yAxis: deitado ? eixoCat : eixoVal, series: empilhadas,
      tooltip: { ...dica, trigger: 'item', formatter: (p) => { const k = chaves[p.dataIndex]; const ls = porCat.get(k); return `<b>${esc(rotuloCategoria(k))}</b><br>${papeis.Series ? series.map((s) => `${esc(s.nome)}: <b>${esc(formatar(s.medida, s.linhaDe(k)?.de(s.medida)))}</b>`).join('<br>') : dicaMedidas(todasDicas, ls[0])}` } },
      dataZoom: rola ? [
        { type: 'inside', [deitado ? 'yAxisIndex' : 'xAxisIndex']: 0, startValue: 0, endValue: cabem - 1, zoomOnMouseWheel: false, moveOnMouseWheel: true, moveOnMouseMove: true },
        { type: 'slider', [deitado ? 'yAxisIndex' : 'xAxisIndex']: 0, startValue: 0, endValue: cabem - 1, zoomLock: true, brushSelect: false, showDetail: false, showDataShadow: false, handleSize: 0, borderColor: 'transparent', backgroundColor: '#f0f0f0', fillerColor: '#b3b3b3', moveHandleSize: 0, ...(deitado ? { width: 8, right: 4 } : { height: 8, bottom: 4 }) },
      ] : [],
    }
  }, [v, papeis, r.linhas, r.estado, rel])
  return opcoes ? <Grafico opcoes={opcoes} descricao={base(v, 'title').text} /> : <SemDados r={r} />
}

export function Linhas({ v, papeis, r }) {
  const { rel } = useContextoLocal()
  const opcoes = useMemo(() => {
    if (r.estado !== 'ok') return null
    const { chaves, porCat, series } = montarSeries(v, papeis, r.linhas, rel)
    const eixo = base(v, 'categoryAxis'), val = base(v, 'valueAxis'), ls = v.o.lineStyles || {}
    const pct = val.end === 1
    const teto = pct ? 1 : Math.max(...chaves.flatMap((k) => series.map((s) => s.linhaDe(k)?.de(s.medida) || 0))) || 1
    // Dois pontos muito próximos: o rótulo do menor vai para baixo, para não cobrir o outro.
    const posicao = (s, k) => {
      const x = s.linhaDe(k)?.de(s.medida) ?? 0, i = series.indexOf(s)
      const perto = series.some((o, j) => { const y = o.linhaDe(k)?.de(o.medida); return j !== i && y != null && (y > x || (y === x && j < i)) && (y - x) / teto < 0.14 })
      return perto && x / teto > 0.12 ? 'bottom' : 'top'
    }
    const leg = legenda(v, series.map((s) => s.nome), rel)
    return {
      animation: false, legend: leg, grid: { left: 8, right: 30, top: leg.show === false ? 40 : 76, bottom: 4, containLabel: true },
      xAxis: { type: 'category', data: chaves.map(rotuloCategoria), boundaryGap: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { fontFamily: FONTE, fontSize: px(eixo.fontSize ?? 10.5), color: eixo.labelColor || rel.textoSecundario, hideOverlap: true } },
      yAxis: { type: 'value', max: pct ? 1 : undefined, splitLine: { lineStyle: { color: '#F0F0F0' } }, axisLabel: { fontFamily: FONTE, fontSize: px(val.fontSize ?? 10.5), color: val.labelColor || rel.textoSecundario, formatter: (x) => formatar(series[0].medida, x, { unidade: 0 }) } },
      series: series.map((s) => {
        const e = { ...ls.base, ...ls.medida?.[s.medida.ref] }, rot = s.rot, d = rot.enableDetailDataLabel && rot.dynamicLabelDetail?.campo
        return {
          name: s.nome, type: 'line', smooth: e.lineChartType === 'smooth', symbol: 'circle', symbolSize: 7, showSymbol: true, itemStyle: { color: s.cor }, lineStyle: { color: s.cor, width: e.strokeWidth ?? 3, type: e.lineStyle === 'dashed' ? 'dashed' : 'solid' }, areaStyle: v.tipo === 'areaChart' ? { color: s.cor, opacity: 0.35 } : undefined,
          data: chaves.map((k) => ({ value: s.linhaDe(k)?.de(s.medida) ?? null, label: { position: posicao(s, k) } })),
          label: {
            show: rot.show === true, position: 'top', distance: 12, fontFamily: FONTE, fontSize: px(rot.fontSize ?? 10.5), fontWeight: rot.bold ? 700 : 400, color: rot.color || rel.texto,
            ...(rot.enableBackground ? { backgroundColor: rgba(rot.backgroundColor || s.cor, rot.backgroundTransparency), padding: [4, 8], borderRadius: 4 } : {}),
            formatter: (p) => { const l = s.linhaDe(chaves[p.dataIndex]); return formatar(s.medida, l?.de(s.medida), { grafico: true, unidade: rot.labelDisplayUnits ?? 0, casas: rot.labelPrecision }) + (d ? `\n${formatar(d, l?.de(d), { casas: rot.detailLabelPrecision })}` : '') },
          },
          labelLayout: { hideOverlap: chaves.length > 14 },
        }
      }),
      tooltip: { ...dica, trigger: 'axis', formatter: (ps) => { const k = chaves[ps[0].dataIndex]; return `<b>${esc(rotuloCategoria(k))}</b><br>${dicaMedidas([...papeis.Y, ...(papeis.Tooltips || [])], porCat.get(k)[0])}` } },
    }
  }, [v, papeis, r.linhas, r.estado, rel])
  return opcoes ? <Grafico opcoes={opcoes} descricao={base(v, 'title').text} /> : <SemDados r={r} />
}

export function Rosca({ v, papeis, r }) {
  const { rel } = useContextoLocal()
  const opcoes = useMemo(() => {
    if (r.estado !== 'ok') return null
    const cat = papeis.Category[0], med = papeis.Y[0], rot = base(v, 'labels')
    const linhas = ordenar(v, papeis, r.linhas).filter((l) => l.de(med))
    const cores = v.o.dataPoint?.valores || []
    // A cor gravada para o campo atual vence a de campos usados antes no mesmo visual.
    const corDe = (x, i) => (cores.find((c) => c.valor === x && chaveCampo(c.campo) === chaveCampo(cat)) || cores.find((c) => c.valor === x))?.props.fill || rel.paleta[i]
    const total = linhas.reduce((s, l) => s + l.de(med), 0)
    const pct = (x) => new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: rot.percentageLabelPrecision ?? 2 }).format(x / total)
    const leg = legenda(v, linhas.map((l) => rotuloCategoria(l.de(cat))), rel), lateral = leg.orient === 'vertical', raio = lateral ? 50 : 66
    return {
      animation: false, legend: leg, tooltip: { ...dica, trigger: 'item', formatter: (p) => `<b>${esc(p.name)}</b><br>${esc(med.nome)}: <b>${esc(formatar(med, p.value))}</b> (${pct(p.value)})` },
      series: [{
        type: 'pie', radius: [`${raio * (v.tipo === 'pieChart' ? 0 : base(v, 'slices').innerRadiusRatio ?? 60) / 100}%`, `${raio}%`], center: [lateral ? '38%' : '50%', '50%'], itemStyle: { borderColor: '#fff', borderWidth: 2 }, avoidLabelOverlap: true,
        data: linhas.map((l, i) => ({ name: rotuloCategoria(l.de(cat)), value: l.de(med), itemStyle: { color: corDe(l.de(cat), i) } })),
        label: { show: rot.show !== false, fontFamily: FONTE, fontSize: px(rot.fontSize ?? 10.5), fontWeight: rot.bold ? 700 : 400, color: rot.color || rel.texto, overflow: 'none', formatter: (p) => `${formatar(med, p.value, { grafico: true, unidade: rot.labelDisplayUnits ?? 0, casas: rot.labelPrecision })} (${pct(p.value)})` },
      }],
    }
  }, [v, papeis, r.linhas, r.estado, rel])
  return opcoes ? <Grafico opcoes={opcoes} descricao={base(v, 'title').text} /> : <SemDados r={r} />
}

// O mapa do PBIX está em TopoJSON; o ECharts lê GeoJSON.
function paraGeoJson(topo) {
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform
  const arcos = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty] }) })
  const linha = (ids) => ids.flatMap((i, k) => { const p = i < 0 ? [...arcos[~i]].reverse() : arcos[i]; return k ? p.slice(1) : p })
  const objeto = Object.values(topo.objects)[0]
  return { type: 'FeatureCollection', features: objeto.geometries.map((g) => ({ type: 'Feature', properties: { name: String(g.properties?.name || g.id) }, geometry: { type: g.type, coordinates: g.type === 'Polygon' ? g.arcs.map(linha) : g.arcs.map((p) => p.map(linha)) } })) }
}
const UF = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapa', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceara', DF: 'Distrito Federal', ES: 'Espirito Santo', GO: 'Goias', MA: 'Maranhao', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Para', PB: 'Paraiba', PR: 'Parana', PE: 'Pernambuco', PI: 'Piaui', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondonia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'Sao Paulo', SE: 'Sergipe', TO: 'Tocantins' }
const simples = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function Mapa({ v, papeis, r }) {
  const { rel } = useContextoLocal()
  const nomes = useMemo(() => { const g = paraGeoJson(rel.mapa); echarts.registerMap(`mapa-${rel.id}`, g); return g.features.map((f) => f.properties.name) }, [rel])
  const opcoes = useMemo(() => {
    const cat = papeis.Category[0], med = papeis.Value[0]
    const g = v.o.dataPoint?.base?.fillRule?.gradiente || ['#DCE6F2', '#0B5CAD']
    const dados = r.linhas.map((l) => { const e = l.de(cat), alvo = simples(UF[String(e).toUpperCase()] || e); return { name: nomes.find((n) => simples(n) === alvo) || String(e), value: l.de(med) ?? 0 } })
    const xs = dados.map((d) => d.value)
    return {
      animation: false, tooltip: { ...dica, trigger: 'item', formatter: (p) => `<b>${esc(p.name)}</b>${Number.isFinite(p.value) ? `<br>${esc(med.nome)}: <b>${esc(formatar(med, p.value))}</b>` : ''}` },
      visualMap: { show: false, min: Math.min(0, ...xs), max: Math.max(1, ...xs), inRange: { color: g } },
      series: [{ type: 'map', map: `mapa-${rel.id}`, data: dados, aspectScale: 1, layoutCenter: ['50%', '50%'], layoutSize: '98%', selectedMode: false, itemStyle: { areaColor: r.estado === 'ok' ? g[0] : '#f5f5f5', borderColor: base(v, 'defaultColors').borderColor || '#242424', borderWidth: 0.7 }, emphasis: { disabled: true }, label: { show: false } }],
    }
  }, [v, papeis, r.linhas, r.estado, rel, nomes])
  return <><Grafico opcoes={opcoes} descricao={base(v, 'title').text} />{r.estado !== 'ok' && <div className="sobre-mapa"><SemDados r={r} /></div>}</>
}
