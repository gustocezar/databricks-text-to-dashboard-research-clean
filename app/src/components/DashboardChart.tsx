import { useEffect, useRef } from 'react'
import ReactEChartsCore from 'echarts-for-react/lib/core'
import { echarts } from '../charts/echarts'
import { optionFor } from '../charts/options'
import type { ChartSpec } from '../../shared/dashboard'
import { DEFAULT_BRAND, type BrandConfig } from '../../shared/branding'

export function DashboardChart({ chart, brand = DEFAULT_BRAND }: { chart: ChartSpec; brand?: BrandConfig }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ReactEChartsCore>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(() => chartRef.current?.getEchartsInstance().resize())
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  return <div ref={containerRef} className="dashboard-chart">
    <ReactEChartsCore ref={chartRef} echarts={echarts} option={optionFor(chart, brand)} style={{ width: '100%', height: 300 }} notMerge lazyUpdate />
  </div>
}
