import type { EChartsOption } from 'echarts'
import type { Cell, ChartSpec } from '../../shared/dashboard'
import { contrastingText, DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'

const font = 'Avenir Next, Segoe UI, sans-serif'
const numeric = (value: Cell) => typeof value === 'number' ? value : Number(value) || 0
const dataValue = (value: Cell) => typeof value === 'boolean' ? String(value) : value

export function optionFor(chart: ChartSpec, brand: BrandConfig = DEFAULT_BRAND): EChartsOption {
  const colors = brand.colors.chart
  const primary = colors[0]
  const secondary = colors[1]
  const negative = colors[3]
  const index = (field: string) => chart.columns.indexOf(field)
  const xIndex = index(chart.xField || chart.columns[0])
  const yIndexes = chart.yFields.map(index)
  const categories = [...new Set(chart.rows.map((row) => String(row[xIndex] ?? '')))]
  const base: EChartsOption = {
    color: colors, animation: false, aria: { enabled: true },
    textStyle: { fontFamily: font, color: brand.colors.text },
    tooltip: { trigger: 'item', renderMode: 'richText', backgroundColor: brand.colors.text, borderWidth: 0, textStyle: { color: contrastingText(brand.colors.text), fontFamily: font } },
  }
  const legend = { bottom: 0, textStyle: { color: '#64748b', fontFamily: font, fontSize: 11 }, itemWidth: 14, itemHeight: 8 }
  const hasLongCategories = categories.some((category) => category.length > 16)
  const grid = { left: 52, right: 24, top: 30, bottom: hasLongCategories ? 78 : 56 }
  const xCategory = { type: 'category' as const, data: categories, axisTick: { show: false }, axisLine: { lineStyle: { color: '#cbd5e1' } }, axisLabel: { color: '#64748b', hideOverlap: true, width: 110, overflow: 'break' as const, rotate: hasLongCategories ? 20 : 0 } }
  const xValue = { type: 'value' as const, axisLabel: { color: '#64748b' }, splitLine: { lineStyle: { color: '#e8edf3' } } }
  const yValue = { ...xValue }

  if (['line', 'area', 'bar', 'bar-line'].includes(chart.kind)) {
    const seriesIndex = chart.seriesField ? index(chart.seriesField) : -1
    const seriesNames = seriesIndex >= 0 ? [...new Set(chart.rows.map((row) => String(row[seriesIndex] ?? '—')))] : []
    const definitions = seriesNames.length
      ? seriesNames.map((name) => ({ name, field: chart.yFields[0], yIndex: yIndexes[0], seriesName: name }))
      : chart.yFields.map((field, index) => ({ name: field, field, yIndex: yIndexes[index], seriesName: undefined }))
    const dataFor = (seriesName: string | undefined, yIndex: number) => {
      const matchingRows = chart.rows.filter((candidate) => seriesName === undefined || String(candidate[index(chart.seriesField!)] ?? '—') === seriesName)
      const hasDuplicates = categories.some((category) => matchingRows.filter((candidate) => String(candidate[xIndex] ?? '') === category).length > 1)
      if (hasDuplicates) return matchingRows.map((row) => [String(row[xIndex] ?? ''), dataValue(row[yIndex])])
      return categories.map((category) => {
        const row = matchingRows.find((candidate) => String(candidate[xIndex] ?? '') === category)
        return row ? dataValue(row[yIndex]) : null
      })
    }
    return { ...base, tooltip: { ...base.tooltip, trigger: 'axis' }, legend, grid, xAxis: xCategory, yAxis: chart.kind === 'bar-line' ? [yValue, { ...yValue, splitLine: { show: false } }] : yValue,
      series: definitions.map(({ name, yIndex, seriesName }, seriesIndex) => ({
        name, type: chart.kind === 'bar' || (chart.kind === 'bar-line' && seriesIndex === 0) ? 'bar' : 'line',
        yAxisIndex: chart.kind === 'bar-line' ? seriesIndex : 0,
        data: dataFor(seriesName, yIndex), smooth: true, symbolSize: 7, connectNulls: false,
        lineStyle: { width: 3 }, areaStyle: chart.kind === 'area' ? { opacity: seriesIndex ? 0.07 : 0.15 } : undefined,
        barWidth: 28, itemStyle: { borderRadius: [5, 5, 0, 0] },
      })) as EChartsOption['series'] }
  }
  if (chart.kind === 'bar-horizontal') {
    const horizontalCategories = chart.rows.map((row) => String(row[xIndex] ?? ''))
    const labelWidth = Math.min(180, Math.max(88, ...horizontalCategories.map((category) => category.length * 7 + 24)))
    return { ...base, grid: { ...grid, left: labelWidth }, xAxis: xValue, yAxis: { ...xCategory, data: horizontalCategories, inverse: true, axisLabel: { ...xCategory.axisLabel, width: labelWidth - 12, rotate: 0 } },
      series: chart.yFields.map((field, seriesIndex) => ({ name: field, type: 'bar', data: chart.rows.map((row) => dataValue(row[yIndexes[seriesIndex]])), barWidth: 20, itemStyle: { borderRadius: [0, 5, 5, 0] } })) as EChartsOption['series'] }
  }
  if (chart.kind === 'donut') {
    return { ...base, legend, series: [{ type: 'pie', radius: ['46%', '70%'], center: ['50%', '45%'], data: chart.rows.map((row) => ({ name: String(row[xIndex]), value: numeric(row[yIndexes[0]]) })), label: { formatter: '{d}%', fontFamily: font }, itemStyle: { borderColor: '#f8fafc', borderWidth: 3 } }] }
  }
  if (chart.kind === 'scatter') {
    return { ...base, grid, xAxis: { ...xValue, name: chart.xField, nameLocation: 'middle', nameGap: 32 }, yAxis: { ...yValue, name: chart.yFields[0] },
      series: [{ type: 'scatter', data: chart.rows.map((row) => [numeric(row[xIndex]), numeric(row[yIndexes[0]])]), symbolSize: 12, itemStyle: { opacity: 0.72 } }] }
  }
  if (chart.kind === 'funnel') {
    return { ...base, legend, series: [{ type: 'funnel', left: '10%', top: 15, bottom: 45, width: '80%', sort: 'descending', gap: 3, data: chart.rows.map((row) => ({ name: String(row[xIndex]), value: numeric(row[yIndexes[0]]) })), label: { show: true, position: 'inside', formatter: '{b}\n{c}', color: '#fff', fontFamily: font } }] }
  }
  if (chart.kind === 'gauge') {
    return { ...base, series: [{ type: 'gauge', min: 0, max: 100, startAngle: 210, endAngle: -30, progress: { show: true, width: 16 }, pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, axisLine: { lineStyle: { width: 16, color: [[0.8, negative], [0.95, colors[2]], [1, '#dbe7e5']] } }, detail: { fontSize: 32, fontFamily: font, color: brand.colors.text, formatter: '{value}%' }, data: [{ value: numeric(chart.rows[0]?.[yIndexes[0]]), name: chart.yFields[0] }] }] }
  }
  if (chart.kind === 'heatmap') {
    const categoryYIndex = chart.columns.findIndex((_, columnIndex) => columnIndex !== xIndex && !yIndexes.includes(columnIndex))
    const yCategories = [...new Set(chart.rows.map((row) => String(row[categoryYIndex] ?? '')))]
    const values = chart.rows.map((row) => [categories.indexOf(String(row[xIndex])), yCategories.indexOf(String(row[categoryYIndex])), numeric(row[yIndexes[0]])])
    const max = Math.max(...values.map((row) => row[2]), 1)
    return { ...base, grid: { ...grid, left: 72 }, xAxis: xCategory, yAxis: { ...xCategory, data: yCategories }, visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: [colors[5], secondary, negative] } }, series: [{ type: 'heatmap', data: values, label: { show: true, fontFamily: font }, itemStyle: { borderColor: '#f8fafc', borderWidth: 2 } }] }
  }
  if (chart.kind === 'boxplot') {
    return { ...base, grid, xAxis: xCategory, yAxis: yValue, series: [{ type: 'boxplot', data: chart.rows.map((row) => yIndexes.map((column) => numeric(row[column]))), itemStyle: { color: '#dbeafe', borderColor: primary, borderWidth: 2 } }] }
  }
  if (chart.kind === 'treemap') {
    return { ...base, series: [{ type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false }, top: 15, bottom: 10, data: chart.rows.map((row) => ({ name: String(row[xIndex]), value: numeric(row[yIndexes[0]]) })), label: { formatter: '{b}\n{c}', fontFamily: font }, itemStyle: { borderColor: '#f8fafc', borderWidth: 4, gapWidth: 3 } }] }
  }
  if (chart.kind === 'waterfall') {
    let running = 0
    const bases: number[] = []
    const values: { value: number; itemStyle: { color: string } }[] = []
    chart.rows.forEach((row, rowIndex) => {
      const raw = numeric(row[yIndexes[0]])
      const total = rowIndex === 0 || rowIndex === chart.rows.length - 1
      bases.push(total ? 0 : raw >= 0 ? running : running + raw)
      values.push({ value: Math.abs(raw), itemStyle: { color: total ? primary : raw >= 0 ? secondary : negative } })
      if (!total || rowIndex === 0) running += raw
    })
    return { ...base, grid, xAxis: { ...xCategory, axisLabel: { color: '#64748b', interval: 0, rotate: categories.length > 6 ? 22 : 0 } }, yAxis: yValue,
      series: [{ type: 'bar', stack: 'total', itemStyle: { color: 'transparent' }, data: bases, silent: true }, { type: 'bar', stack: 'total', data: values, label: { show: true, position: 'top', fontFamily: font } }] }
  }
  if (chart.kind === 'radar') {
    return { ...base, legend, radar: { center: ['50%', '48%'], radius: '62%', indicator: categories.map((name) => ({ name, max: 100 })), axisName: { color: '#475569', fontFamily: font }, splitArea: { areaStyle: { color: ['#f8fafc', '#edf2f7'] } } },
      series: [{ type: 'radar', data: chart.yFields.map((field, seriesIndex) => ({ name: field, value: chart.rows.map((row) => numeric(row[yIndexes[seriesIndex]])), areaStyle: { opacity: seriesIndex ? 0 : 0.16 } })) }] }
  }
  return base
}
