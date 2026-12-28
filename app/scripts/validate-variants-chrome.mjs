import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { formatCell } from '../shared/cell-format.ts'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.dirname(appRoot)
await mkdir(path.join(repoRoot, 'artifacts'), { recursive: true })
const artifacts = await mkdtemp(path.join(repoRoot, 'artifacts', 'variant-validation-'))
const profile = await mkdtemp(path.join(artifacts, 'chrome-profile-'))
const baseUrl = process.env.APP_TEST_URL || 'http://localhost:7100/'
const chromePath = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(chromePath)) throw new Error('Google Chrome não encontrado. Defina CHROME_BIN com o executável do navegador.')

const chrome = spawn(chromePath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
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
  const httpErrors = []
  const consoleErrors = []
  const exceptions = []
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
    } else if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
      httpErrors.push({ url: message.params.response.url, status: message.params.response.status })
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      consoleErrors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '))
    } else if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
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
  const waitFor = async (expression, message, timeout = 15_000) => {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    throw new Error(message)
  }
  const screenshot = async (name) => {
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    const file = path.join(artifacts, name)
    await writeFile(file, Buffer.from(result.data, 'base64'))
    return file
  }
  const presentation = () => evaluate(`(() => ({
    selected: document.querySelector('.variant-option[aria-pressed="true"] strong')?.textContent,
    pressed: document.querySelectorAll('.variant-option[aria-pressed="true"]').length,
    charts: [...document.querySelectorAll('.chart-title span')].map((node) => node.textContent),
    kpis: [...document.querySelectorAll('.kpi')].map((node) => node.textContent),
    table: document.querySelector('.table-card table')?.textContent,
    narrative: document.querySelector('.narrative-card p')?.textContent,
    generatedAt: document.querySelector('.generated-at')?.textContent,
    versions: document.querySelectorAll('.variant-option').length,
    pageWidth: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    gridColumns: getComputedStyle(document.querySelector('.variant-grid')).gridTemplateColumns.split(' ').length,
    minTarget: Math.min(...[...document.querySelectorAll('.variant-option')].map((node) => node.getBoundingClientRect().height)),
  }))()`)
  const assertCanonical = (current, baseline) => {
    assert.equal(current.versions, 6)
    assert.equal(current.pressed, 1)
    assert.equal(current.charts.length, 3)
    assert.deepEqual(current.kpis, baseline.kpis)
    assert.equal(current.table, baseline.table)
    assert.equal(current.narrative, baseline.narrative)
    assert.equal(current.generatedAt, baseline.generatedAt)
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts })
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: baseUrl })
  await waitFor("document.readyState === 'complete' && Boolean(document.querySelector('.login-page'))", 'Tela de login local não abriu.')
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Explorar demonstração')).click()`)
  await waitFor("Boolean(document.querySelector('#question'))", 'Demonstração não foi iniciada.')
  await evaluate(`(() => {
    const input = document.querySelector('#question')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Compare realizado versus orçamento e margem EBITDA')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await waitFor("!document.querySelector('.prompt-footer button').disabled", 'Pergunta não foi preenchida.')
  await evaluate(`document.querySelector('.prompt-footer button').click()`)
  await waitFor("Boolean(document.querySelector('.generate-bar button.primary'))", 'Modelos não foram recomendados.')
  const recommendation = await evaluate(`(() => ({
    recommended: document.querySelector('.model-option[aria-pressed="true"] strong')?.textContent,
    guidance: document.querySelector('.model-section .section-heading > p')?.textContent,
    options: [...document.querySelectorAll('.model-option strong')].map((node) => node.textContent),
  }))()`)
  assert.equal(recommendation.recommended, 'Relatório financeiro')
  assert.match(recommendation.guidance, /regras locais/)
  assert.equal(recommendation.options.length, 3)
  await evaluate(`[...document.querySelectorAll('.model-option')].find((option) => option.querySelector('strong')?.textContent === 'Performance comercial').click()`)
  assert.equal(await evaluate(`document.querySelector('.model-option[aria-pressed="true"] strong')?.textContent`), 'Performance comercial')
  await evaluate(`document.querySelector('.generate-bar button.primary').click()`)
  await waitFor("document.querySelectorAll('.report-variants .variant-option').length === 6 && document.querySelectorAll('.dashboard-chart canvas').length === 3", 'Dashboard ou seletor de versões não foi renderizado.')

  const baseline = await presentation()
  assert.equal(baseline.selected, 'Comercial')
  assert.equal(baseline.pageWidth <= baseline.viewport, true, 'A página desktop apresentou overflow horizontal.')
  assert.equal(baseline.gridColumns, 3)
  assert.ok(baseline.minTarget >= 44)
  networkRequests.length = 0

  const variants = []
  for (let index = 0; index < 6; index += 1) {
    await evaluate(`document.querySelectorAll('.variant-option')[${index}].click()`)
    await evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    const current = await presentation()
    assertCanonical(current, baseline)
    variants.push({ selected: current.selected, charts: current.charts })
  }
  assert.ok(new Set(variants.map((variant) => variant.charts.join(','))).size > 1, 'As versões não alteraram nenhuma apresentação.')
  assert.deepEqual(networkRequests.filter((url) => url.includes('/api/dashboards/generate')), [], 'Trocar a versão executou uma nova geração.')

  await evaluate(`document.querySelectorAll('.variant-option')[3].click()`)
  await evaluate(`document.querySelector('.report-variants').scrollIntoView({ block: 'start' })`)
  const desktopScreenshot = await screenshot('dashboard-variantes-desktop.png')
  const analytic = await presentation()
  assert.equal(analytic.selected, 'Analítico')
  assertCanonical(analytic, baseline)

  networkRequests.length = 0
  await evaluate(`document.querySelector('.export-button').click()`)
  const expectedName = 'pipeline-e-eficiencia-comercial-analitico.html'
  const downloadedHtml = path.join(artifacts, expectedName)
  const downloadDeadline = Date.now() + 15_000
  while (!existsSync(downloadedHtml) && Date.now() < downloadDeadline) await new Promise((resolve) => setTimeout(resolve, 120))
  assert.equal(existsSync(downloadedHtml), true, 'O HTML da variante não foi baixado.')
  assert.deepEqual(networkRequests.filter((url) => url.includes('/api/dashboards/generate')), [])
  assert.ok(networkRequests.some((url) => url.includes('/api/dashboards/export-runtime')))

  const html = await readFile(downloadedHtml, 'utf8')
  const payload = html.match(/<script id="dashboard-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(payload)
  const exported = JSON.parse(payload)
  assert.equal(exported.modelId, 'analitico')
  // O arquivo guarda o número puro; a tela e o HTML mostram o mesmo número em pt-BR.
  const { columns, rows } = exported.table
  const expectedBody = rows.map((row) => row.map((cell, index) => formatCell(cell, columns[index])).join('')).join('')
  assert.equal(columns.join('') + expectedBody, baseline.table)
  assert.equal(exported.narrative, baseline.narrative)
  assert.equal(exported.kpis.map((kpi) => `${kpi.label}${kpi.value}${kpi.delta}`).join(''), baseline.kpis.join(''))
  assert.ok(exported.generatedAt)

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false })
  await waitFor('window.innerWidth === 375', 'Viewport do aplicativo não foi fixada em 375 px.')
  await evaluate(`document.querySelector('.report-variants').scrollIntoView({ block: 'start' })`)
  await waitFor('document.documentElement.scrollWidth <= window.innerWidth', 'Os gráficos não concluíram o redimensionamento para 375 px.', 5_000)
  const mobile = await presentation()
  assertCanonical(mobile, baseline)
  assert.equal(mobile.viewport, 375)
  const mobileOverflow = await evaluate(`[...document.querySelectorAll('body *')].map((node) => ({
    tag: node.tagName,
    className: typeof node.className === 'string' ? node.className : '',
    left: Math.round(node.getBoundingClientRect().left),
    right: Math.round(node.getBoundingClientRect().right),
    width: Math.round(node.getBoundingClientRect().width),
  })).filter((item) => item.width > 0 && (item.right > window.innerWidth + 1 || item.left < -1)).slice(0, 20)`)
  assert.equal(mobile.pageWidth <= mobile.viewport, true, `A página móvel apresentou overflow horizontal: ${JSON.stringify({ pageWidth: mobile.pageWidth, viewport: mobile.viewport, mobileOverflow })}`)
  assert.equal(mobile.gridColumns, 2)
  assert.ok(mobile.minTarget >= 44)
  const mobileScreenshot = await screenshot('dashboard-variantes-mobile-375.png')
  assert.deepEqual(exceptions, [])

  await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] })
  networkRequests.length = 0
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: pathToFileURL(downloadedHtml).href })
  await waitFor("document.readyState === 'complete' && Boolean(document.querySelector('.offline-shell')) && document.querySelectorAll('.offline-chart canvas').length === 3", 'HTML da variante não abriu offline.')
  const offline = await evaluate(`({
    title: document.querySelector('h1')?.textContent,
    table: document.querySelector('.offline-table tbody')?.textContent,
    rows: document.querySelectorAll('.offline-table tbody tr').length,
    canvases: document.querySelectorAll('.offline-chart canvas').length,
    resources: performance.getEntriesByType('resource').map((entry) => entry.name),
    model: JSON.parse(document.getElementById('dashboard-data').textContent).modelId,
  })`)
  assert.equal(offline.model, 'analitico')
  assert.equal(offline.canvases, 3)
  assert.equal(offline.rows, 5)
  assert.equal(offline.table, expectedBody)
  assert.match(offline.table, /Leads/)
  assert.match(offline.table, /1\.280/)
  assert.match(offline.table, /Fechados/)
  assert.deepEqual(offline.resources.filter((url) => /^https?:/i.test(url)), [])
  assert.deepEqual(networkRequests.filter((url) => /^https?:/i.test(url)), [])
  const offlineDesktopScreenshot = await screenshot('dashboard-variante-offline-desktop.png')

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })
  await send('Page.reload', { ignoreCache: true })
  await waitFor("document.readyState === 'complete' && window.innerWidth === 375 && Boolean(document.querySelector('.offline-shell'))", 'HTML offline não reabriu em 375 px.')
  const offlineMobile = await evaluate(`({ viewport: window.innerWidth, pageWidth: document.documentElement.scrollWidth })`)
  assert.equal(offlineMobile.pageWidth <= offlineMobile.viewport, true, 'HTML offline apresentou overflow no celular.')
  const offlineMobileScreenshot = await screenshot('dashboard-variante-offline-mobile-375.png')
  assert.deepEqual(networkRequests.filter((url) => /^https?:/i.test(url)), [])
  assert.deepEqual(exceptions, [])
  assert.deepEqual(consoleErrors, [])
  assert.deepEqual(httpErrors, [])

  console.log(JSON.stringify({
    ok: true,
    browser: 'Google Chrome headless',
    recommendation: { suggested: recommendation.recommended, humanChoice: baseline.selected, localRulesDisclosed: true },
    consoleErrors: consoleErrors.length,
    httpErrors: httpErrors.length,
    variants,
    variantRequests: 0,
    export: { file: downloadedHtml, modelId: exported.modelId, runtimeRequest: true },
    responsive: { desktopColumns: baseline.gridColumns, mobileColumns: mobile.gridColumns, mobileViewport: mobile.viewport, overflow: false },
    offline: { rendered: true, canvases: offline.canvases, externalRequests: 0 },
    screenshots: { desktopScreenshot, mobileScreenshot, offlineDesktopScreenshot, offlineMobileScreenshot },
  }, null, 2))
} finally {
  if (socket) socket.close()
  const exited = new Promise((resolve) => chrome.once('exit', resolve))
  chrome.kill('SIGTERM')
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2_000))])
  if (chrome.exitCode === null) chrome.kill('SIGKILL')
  await rm(profile, { recursive: true, force: true })
}
