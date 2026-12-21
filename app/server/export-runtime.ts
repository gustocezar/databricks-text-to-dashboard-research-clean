import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
let cached: Promise<{ runtime: string; license: string }> | undefined

export function loadExportRuntime() {
  if (!cached) {
    cached = Promise.all([
      readFile(path.join(root, 'offline-runtime', 'offline-dashboard.iife.js'), 'utf8'),
      readFile(path.join(root, 'node_modules', 'echarts', 'LICENSE'), 'utf8'),
    ]).then(([runtime, license]) => ({ runtime, license }))
  }
  return cached.catch((error: unknown) => {
    cached = undefined
    throw error
  })
}
