import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { generateOfflineHtml } from '../src/lib/offline-html.ts'
import { parseRestrictedMarkdown } from '../src/offline/markdown.ts'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.dirname(appRoot)
const workspaceRoot = path.dirname(repoRoot)
const sourcePath = path.join(repoRoot, 'artifacts', 'real-v020', 'dashboard-real-v020.html')
const htmlPath = path.join(repoRoot, 'artifacts', 'real-v020', 'dashboard-real-ux001.html')
const screenshotPath = path.join(repoRoot, 'artifacts', 'real-v020', 'dashboard-real-ux001-desktop.png')
const mobileScreenshotPath = path.join(repoRoot, 'artifacts', 'real-v020', 'dashboard-real-ux001-mobile.png')
const evidencePath = path.join(workspaceRoot, 'powerbi-models', 'analysis', 'ux001-html-real.json')
const chromePath = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(chromePath)) throw new Error('Google Chrome não encontrado. Defina CHROME_BIN com o executável do navegador.')

const sourceHtml = await readFile(sourcePath, 'utf8')
const sourceHash = createHash('sha256').update(sourceHtml).digest('hex')
const extractJson = (id) => {
  const match = sourceHtml.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)<\\/script>`))
  if (!match) throw new Error(`Pacote ${id} ausente no HTML de origem.`)
  return JSON.parse(match[1])
}
const dashboard = extractJson('dashboard-data')
const brand = extractJson('brand-data')
assert.equal(dashboard.kind, 'DashboardSpec')
assert.equal(dashboard.version, 1)
assert.ok(Array.isArray(dashboard.charts) && dashboard.charts.length > 0)
assert.ok(Array.isArray(dashboard.table?.rows))
const tokens = parseRestrictedMarkdown(dashboard.narrative)
const expectedMarkdown = Object.fromEntries(['bold', 'italic', 'code', 'link', 'break'].map((type) => [
  type,
  tokens.filter((token) => token.type === type).length,
]))
assert.ok(expectedMarkdown.bold > 0, 'A massa real precisa conter negrito Markdown para este aceite.')

const [runtime, license] = await Promise.all([
  readFile(path.join(appRoot, 'offline-runtime', 'offline-dashboard.iife.js'), 'utf8'),
  readFile(path.join(appRoot, 'node_modules', 'echarts', 'LICENSE'), 'utf8'),
])
await writeFile(htmlPath, generateOfflineHtml(dashboard, runtime, license, brand))
assert.equal(createHash('sha256').update(await readFile(sourcePath, 'utf8')).digest('hex'), sourceHash)

const profile = await mkdtemp(path.join(repoRoot, 'artifacts', 'chrome-real-ux001-'))
const chrome = spawn(chromePath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] })

let socket
try {
  const devtoolsUrl = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chrome não abriu o controle DevTools em 15 segundos.')), 15_000)
    chrome.stderr.on('data', (chunk) => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/[^\s]+)/)
      if (match) {
        clearTimeout(timeout)
        resolve(match[1])
      }
    })
    chrome.once('error', reject)
    chrome.once('exit', (code) => {
      clearTimeout(timeout)
      reject(new Error(`Chrome encerrou antes do teste (${code}).`))
    })
  })

  const port = new URL(devtoolsUrl).port
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json())
  const page = targets.find((target) => target.type === 'page')
  if (!page) throw new Error('Nenhuma página Chrome disponível para o teste.')
  socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })

  let nextId = 0
  const pending = new Map()
  const networkRequests = []
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    if (message.id) {
      const handler = pending.get(message.id)
      if (!handler) return
      pending.delete(message.id)
      if (message.error) handler.reject(new Error(message.error.message))
      else handler.resolve(message.result)
    } else if (message.method === 'Network.requestWillBeSent') {
      networkRequests.push(message.params.request.url)
    }
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
    return response.result.value
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: pathToFileURL(htmlPath).href })

  let opened = false
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    opened = await evaluate("document.readyState === 'complete' && Boolean(window.OfflineDashboard) && Boolean(document.querySelector('.offline-shell'))")
    if (opened) break
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  assert.equal(opened, true, 'HTML real não abriu automaticamente')

  const initial = await evaluate(`({
    text: document.getElementById('app').textContent,
    canvases: document.querySelectorAll('canvas').length,
    rows: document.querySelectorAll('tbody tr').length,
    resources: performance.getEntriesByType('resource').map((entry) => entry.name),
    pageWidth: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  })`)
  assert.equal(initial.canvases, dashboard.charts.length)
  assert.equal(initial.rows, dashboard.table.rows.length)
  assert.ok(initial.pageWidth <= initial.viewport)
  assert.doesNotMatch(initial.text, /Carregando dashboard offline|Não foi possível renderizar/)

  const markdown = await evaluate(`(() => {
    const narrative = document.querySelector('.offline-narrative p')
    return {
      bold: narrative.querySelectorAll('strong').length,
      italic: narrative.querySelectorAll('em').length,
      code: narrative.querySelectorAll('code').length,
      link: narrative.querySelectorAll('a').length,
      break: narrative.querySelectorAll('br').length,
      injectedElements: narrative.querySelectorAll('img, script, iframe, object').length,
      unsafeLinks: Array.from(narrative.querySelectorAll('a')).filter((link) => link.protocol !== 'https:' || link.username || link.password).length,
      unsafeTargets: Array.from(narrative.querySelectorAll('a')).filter((link) => link.target !== '_blank' || !link.rel.includes('noopener') || !link.rel.includes('noreferrer')).length,
    }
  })()`)
  assert.deepEqual(markdown, { ...expectedMarkdown, injectedElements: 0, unsafeLinks: 0, unsafeTargets: 0 })

  const searchCell = dashboard.table.rows.flat().find((cell) => typeof cell === 'string' && cell.trim())
  let search = { exercised: false, matchingRows: null }
  if (searchCell) {
    const query = searchCell.trim()
    const expectedRows = dashboard.table.rows.filter((row) => row.some((cell) => String(cell ?? '').toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))).length
    const result = await evaluate(`(() => {
      const input = document.querySelector('.offline-search input')
      input.value = ${JSON.stringify(query)}
      input.dispatchEvent(new Event('input', { bubbles: true }))
      const rows = document.querySelectorAll('tbody tr').length
      input.value = ''
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return { rows, restoredRows: document.querySelectorAll('tbody tr').length }
    })()`)
    assert.equal(result.rows, expectedRows)
    assert.equal(result.restoredRows, dashboard.table.rows.length)
    search = { exercised: true, matchingRows: expectedRows }
  }

  const firstChart = dashboard.charts[0]
  const categoryField = firstChart.xField || firstChart.columns[0]
  const categoryIndex = Math.max(0, firstChart.columns.indexOf(categoryField))
  const category = String(firstChart.rows[0]?.[categoryIndex] ?? '—')
  const filter = await evaluate(`(() => {
    const select = document.querySelector('.offline-filter select')
    const chart = document.querySelector('.offline-chart')
    const originalLabel = chart.getAttribute('aria-label')
    select.value = ${JSON.stringify(category)}
    select.dispatchEvent(new Event('change', { bubbles: true }))
    const filterApplied = chart.getAttribute('aria-label').includes(select.value)
    const selectedValue = select.value
    select.value = ''
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return {
      filterApplied,
      selectionRestored: selectedValue !== '' && select.value === '',
      labelRestored: chart.getAttribute('aria-label') === originalLabel,
    }
  })()`)
  assert.deepEqual(filter, { filterApplied: true, selectionRestored: true, labelRestored: true })

  const screenshot = await send('Page.captureScreenshot', { format: 'png' })
  await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'))
  assert.deepEqual(networkRequests.filter((url) => /^https?:/i.test(url)), [])
  assert.deepEqual(initial.resources.filter((url) => /^https?:/i.test(url)), [])

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })
  await send('Page.reload', { ignoreCache: true })
  let mobileOpened = false
  const mobileDeadline = Date.now() + 15_000
  while (Date.now() < mobileDeadline) {
    mobileOpened = await evaluate("document.readyState === 'complete' && window.innerWidth === 375 && Boolean(document.querySelector('.offline-shell'))")
    if (mobileOpened) break
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  assert.equal(mobileOpened, true, 'HTML real não reabriu com viewport móvel de 375 px')
  const mobile = await evaluate(`({ viewport: window.innerWidth, pageWidth: document.documentElement.scrollWidth })`)
  assert.equal(mobile.viewport, 375)
  assert.ok(mobile.pageWidth <= mobile.viewport, 'HTML real apresentou overflow horizontal no celular')
  const mobileScreenshot = await send('Page.captureScreenshot', { format: 'png' })
  await writeFile(mobileScreenshotPath, Buffer.from(mobileScreenshot.data, 'base64'))
  assert.deepEqual(networkRequests.filter((url) => /^https?:/i.test(url)), [])
  assert.equal(createHash('sha256').update(await readFile(sourcePath, 'utf8')).digest('hex'), sourceHash)

  const evidence = {
    kind: 'OfflineRealHtmlAcceptance',
    version: 1,
    scope: 'UX-001-local-real-html',
    status: 'passed-local',
    sourcePreserved: true,
    sourceSha256: sourceHash,
    output: 'repo/artifacts/real-v020/dashboard-real-ux001.html',
    screenshots: [
      'repo/artifacts/real-v020/dashboard-real-ux001-desktop.png',
      'repo/artifacts/real-v020/dashboard-real-ux001-mobile.png',
    ],
    browser: 'Google Chrome headless',
    automaticRender: true,
    canvases: initial.canvases,
    incorporatedRows: initial.rows,
    markdown: { ...expectedMarkdown, injectedElements: 0, unsafeLinks: 0, unsafeTargets: 0 },
    search,
    chartFilter: 'applied-and-restored',
    desktop: { viewport: initial.viewport, pageWidth: initial.pageWidth },
    mobile,
    network: 'no-http-https-requests-or-resources',
    sensitiveValuesIncluded: false,
    deployExecuted: false,
    cloudChangesExecuted: false,
    limitations: ['Aceite local do artefato; não representa publicação, homologação de valores nem aceite multiusuário.'],
  }
  await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`)
  console.log(JSON.stringify(evidence, null, 2))
} finally {
  if (socket) socket.close()
  const exited = new Promise((resolve) => chrome.once('exit', resolve))
  chrome.kill('SIGTERM')
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2_000))])
  if (chrome.exitCode === null) chrome.kill('SIGKILL')
  await rm(profile, { recursive: true, force: true })
}
