import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyzePowerBIArchive } from './powerbi.ts'

const root = fileURLToPath(new URL('../../../powerbi-models/', import.meta.url))
const output = join(root, 'analysis')
mkdirSync(output, { recursive: true })

const slugify = (fileName: string) => basename(fileName, '.pbit')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')

const files = readdirSync(root)
  .filter((name) => name.toLowerCase().endsWith('.pbit'))
  .sort((left, right) => left.localeCompare(right, 'pt-BR'))

if (files.length !== 4) throw new Error(`Esperados 4 PBITs; encontrados ${files.length}.`)

const reports = files.map((fileName) => {
  const input = readFileSync(join(root, fileName))
  const spec = analyzePowerBIArchive(new Uint8Array(input), fileName)
  const specFile = `${slugify(fileName)}.spec.json`
  writeFileSync(join(output, specFile), `${JSON.stringify(spec, null, 2)}\n`, 'utf8')
  return {
    fileName,
    sha256: createHash('sha256').update(input).digest('hex'),
    specFile,
    title: spec.title,
    source: spec.source,
    baselineId: spec.assessment.baselineId,
    sourceFingerprint: spec.assessment.sourceFingerprint,
    summary: spec.summary,
    metrics: spec.assessment.metrics,
    pages: spec.report.pages.map((page) => ({
      name: page.name,
      ordinal: page.ordinal,
      visuals: page.visuals.length,
      filters: page.filters.length,
    })),
    tables: spec.model.tables.map((table) => ({
      name: table.name,
      hidden: table.isHidden,
      columns: table.columns.length,
      measures: table.measures.length,
      partitions: table.partitions.length,
      sources: table.sources,
    })),
    coverage: spec.coverage.map(({ component, status }) => ({ component, status })),
    warnings: spec.warnings,
    limitations: spec.assessment.limitations,
  }
})

const tableUsage = new Map<string, string[]>()
for (const report of reports) {
  for (const table of report.tables) {
    tableUsage.set(table.name, [...(tableUsage.get(table.name) ?? []), report.fileName])
  }
}

const manifest = {
  kind: 'PowerBIModelCollection',
  version: 1,
  generatedAt: new Date().toISOString(),
  analysisMode: 'structural',
  containsData: false,
  reportCount: reports.length,
  totals: reports.reduce((totals, report) => {
    for (const [key, value] of Object.entries(report.summary)) {
      totals[key] = (totals[key] ?? 0) + value
    }
    return totals
  }, {} as Record<string, number>),
  sharedTables: [...tableUsage.entries()]
    .filter(([, sources]) => sources.length > 1)
    .map(([table, sources]) => ({ table, reports: sources }))
    .sort((left, right) => left.table.localeCompare(right.table, 'pt-BR')),
  reports,
}

writeFileSync(join(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
console.log(JSON.stringify({
  reportCount: manifest.reportCount,
  totals: manifest.totals,
  sharedTableCount: manifest.sharedTables.length,
  reports: reports.map((report) => ({
    fileName: report.fileName,
    baselineId: report.baselineId,
    summary: report.summary,
    coverage: report.coverage,
  })),
}, null, 2))
