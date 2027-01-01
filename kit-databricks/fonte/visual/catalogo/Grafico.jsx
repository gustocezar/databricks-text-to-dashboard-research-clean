import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, GaugeChart, HeatmapChart, LineChart, SankeyChart, ScatterChart, TreemapChart } from 'echarts/charts'
import { GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { LabelLayout, UniversalTransition } from 'echarts/features'
import { SVGRenderer } from 'echarts/renderers'

echarts.use([BarChart, GaugeChart, HeatmapChart, LineChart, SankeyChart, ScatterChart, TreemapChart, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, LabelLayout, UniversalTransition, SVGRenderer])
export const FONTE = '"Geist Variable","Segoe UI",system-ui,sans-serif'
export const parado = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Grafico({ opcoes, aoClicar, descricao, altura }) {
  const caixa = useRef(null), inst = useRef(null), clique = useRef(aoClicar)
  useEffect(() => { clique.current = aoClicar })
  useEffect(() => {
    const g = inst.current = echarts.init(caixa.current, null, { renderer: 'svg' })
    g.on('click', (p) => clique.current?.(p))
    const ob = new ResizeObserver(() => { g.dispatchAction({ type: 'hideTip' }); g.resize() })
    ob.observe(caixa.current)
    return () => { ob.disconnect(); g.dispose() }
  }, [])
  useEffect(() => { inst.current.setOption({ animation: !parado(), animationDuration: 1000, animationEasing: 'cubicOut', animationDurationUpdate: 700, animationEasingUpdate: 'cubicInOut', textStyle: { fontFamily: FONTE }, ...opcoes }, { replaceMerge: ['series'] }) }, [opcoes])
  return <div ref={caixa} className={`grafico ${aoClicar ? 'clicavel' : ''}`} style={altura ? { height: altura, flex: 'none' } : undefined} role="img" aria-label={descricao} />
}
export const degrade = (a, b, deitado) => new echarts.graphic.LinearGradient(0, 0, deitado ? 1 : 0, deitado ? 0 : 1, [{ offset: 0, color: a }, { offset: 1, color: b }])
export const alfa = (c, a) => echarts.color.modifyAlpha(c, a)
const esc = (t) => echarts.format.encodeHTML(String(t))
export const dica = (html, mais = {}) => ({ trigger: 'item', backgroundColor: '#15181d', borderWidth: 0, padding: [10, 14], confine: true, textStyle: { color: '#fff', fontSize: 13, fontFamily: FONTE }, extraCssText: 'border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.3)', formatter: html, ...mais })
export const texto = (titulo, itens) => `<div style="opacity:.72;margin-bottom:3px">${esc(titulo)}</div>${itens.map(([n, x, c]) => `<div style="line-height:1.65">${c ? `<i style="display:inline-block;width:12px;height:3px;border-radius:2px;margin:0 8px 3px 0;background:${c}"></i>` : ''}<b>${esc(x)}</b> <span style="opacity:.72">${esc(n)}</span></div>`).join('')}`
export const eixoX = (T, data, mais = {}) => ({ type: 'category', data, axisTick: { show: false }, axisLine: { show: false }, ...mais, axisLabel: { color: T.fraca, fontSize: 13, margin: 12, hideOverlap: true, ...mais.axisLabel } })
export const eixoY = (T, formatter, mais = {}) => ({ type: 'value', splitNumber: 3, splitLine: { lineStyle: { color: T.grade } }, axisLabel: { color: T.fraca, fontSize: 13, formatter: (x) => formatter(x).replace(/,0(?!\d)/, '') }, ...mais })
export const grade = (m = {}) => ({ left: 4, right: 12, top: 14, bottom: 2, containLabel: true, ...m })
