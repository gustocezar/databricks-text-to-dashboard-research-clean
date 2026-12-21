import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.dirname(appRoot)
await mkdir(path.join(repoRoot, 'artifacts'), { recursive: true })
const artifacts = await mkdtemp(path.join(repoRoot, 'artifacts', 'presentation-validation-'))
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
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
    chrome.once('error', reject)
    chrome.once('exit', (code) => { clearTimeout(timeout); reject(new Error(`Chrome encerrou antes do teste (${code}).`)) })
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
    } else if (message.method === 'Network.requestWillBeSent') networkRequests.push(message.params.request.url)
    else if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) httpErrors.push({ url: message.params.response.url, status: message.params.response.status })
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') consoleErrors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '))
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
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
  const studioState = () => evaluate(`(() => ({
    modes: document.querySelectorAll('.presentation-mode').length,
    selected: document.querySelector('.presentation-mode[aria-pressed="true"] strong')?.textContent,
    slides: document.querySelectorAll('.studio-navigation > div button').length,
    title: document.querySelector('.studio-slide > h3')?.textContent,
    text: document.querySelector('.studio-slide')?.textContent,
    outlier: document.querySelector('.outlier-panel')?.textContent,
    pageWidth: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    columns: getComputedStyle(document.querySelector('.presentation-mode-grid')).gridTemplateColumns.split(' ').length,
    minTarget: Math.min(...[...document.querySelectorAll('.presentation-mode, .studio-navigation button')].map((node) => node.getBoundingClientRect().height)),
  }))()`)

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts })
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: baseUrl })
  await waitFor("document.readyState === 'complete' && Boolean(document.querySelector('.login-page'))", 'Tela de login local não abriu.')
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Explorar demonstração')).click()`)
  await waitFor("Boolean(document.querySelector('#question'))", 'Demonstração não foi iniciada.')
  await evaluate(`(() => {
    const input = document.querySelector('#question')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Apresente o resultado consolidado e os desvios para a diretoria')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await waitFor("!document.querySelector('.prompt-footer button').disabled", 'Pergunta não foi preenchida.')
  await evaluate(`document.querySelector('.prompt-footer button').click()`)
  await waitFor("Boolean(document.querySelector('.generate-bar button.primary'))", 'Modelos não foram recomendados.')
  await evaluate(`document.querySelector('.generate-bar button.primary').click()`)
  await waitFor("Boolean(document.querySelector('.presentation-studio > summary'))", 'Estúdio de apresentação não foi renderizado.')
  await evaluate(`document.querySelector('.presentation-studio > summary').click()`)
  await waitFor("document.querySelectorAll('.presentation-mode').length === 5", 'Os cinco modos não foram exibidos.')
  networkRequests.length = 0

  const expected = [
    { selected: 'Indicadores', slides: 5 }, { selected: 'Técnica', slides: 7 },
    { selected: 'Mista', slides: 6 }, { selected: 'Executiva', slides: 5 }, { selected: 'Indicador', slides: 5 },
  ]
  const modes = []
  for (let index = 0; index < expected.length; index += 1) {
    await evaluate(`document.querySelectorAll('.presentation-mode')[${index}].click()`)
    await evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    const state = await studioState()
    assert.equal(state.modes, 5)
    assert.equal(state.selected, expected[index].selected)
    assert.equal(state.slides, expected[index].slides)
    assert.match(state.outlier, /IQR/)
    modes.push({ mode: state.selected, slides: state.slides, title: state.title })
  }
  assert.deepEqual(networkRequests.filter((url) => url.includes('/api/dashboards/generate')), [], 'Trocar a narrativa executou nova geração.')

  await evaluate(`(() => {
    const select = document.querySelector('.indicator-controls select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'kpi:0')
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await evaluate(`[...document.querySelectorAll('.indicator-controls button')].find((button) => button.textContent.includes('Sinalizar risco')).click()`)
  await evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  const risk = await studioState()
  assert.match(risk.title, /Receita líquida: risco a investigar/)
  assert.doesNotMatch(risk.text, /causará sérios problemas|causa comprovada/i)

  await evaluate(`document.querySelectorAll('.presentation-mode')[3].click()`)
  await evaluate(`document.querySelectorAll('.studio-navigation > div button')[1].click()`)
  await evaluate(`document.querySelector('.studio-preview-heading').scrollIntoView({ block: 'start', behavior: 'instant' })`)
  await evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  await waitFor("document.querySelectorAll('.dashboard-chart canvas').length === 3 && !document.querySelector('.chart-loading')", 'Os gráficos não concluíram a renderização antes da captura.')
  const desktop = await studioState()
  assert.equal(desktop.pageWidth <= desktop.viewport, true, 'O estúdio apresentou overflow no desktop.')
  assert.equal(desktop.columns, 5)
  assert.ok(desktop.minTarget >= 44)
  const desktopScreenshot = await screenshot('apresentacao-studio-desktop.png')

  await evaluate(`document.querySelector('.studio-preview-heading .button').click()`)
  const expectedName = 'apresentacao-resultado-consolidado-do-negocio-executiva.html'
  const downloadedHtml = path.join(artifacts, expectedName)
  const downloadDeadline = Date.now() + 15_000
  while (!existsSync(downloadedHtml) && Date.now() < downloadDeadline) await new Promise((resolve) => setTimeout(resolve, 120))
  assert.equal(existsSync(downloadedHtml), true, 'A apresentação HTML não foi baixada.')
  assert.deepEqual(networkRequests.filter((url) => url.includes('/api/dashboards/generate')), [])
  assert.deepEqual(networkRequests.filter((url) => url.includes('/api/dashboards/export-runtime')), [], 'A apresentação dependeu do runtime do dashboard.')
  const html = await readFile(downloadedHtml, 'utf8')
  const payload = html.match(/<script id="presentation-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(payload)
  const exported = JSON.parse(payload)
  assert.equal(exported.mode, 'executiva')
  assert.equal(exported.slides.length, 5)
  assert.match(html, /Imprimir \/ salvar PDF/)

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false })
  await waitFor('window.innerWidth === 375', 'Viewport do aplicativo não foi fixada em 375 px.')
  await evaluate(`document.querySelector('.presentation-studio').scrollIntoView({ block: 'start', behavior: 'instant' })`)
  await waitFor('document.documentElement.scrollWidth <= window.innerWidth', 'O estúdio não concluiu o redimensionamento para 375 px.', 5_000)
  const mobile = await studioState()
  assert.equal(mobile.pageWidth <= mobile.viewport, true, `O estúdio apresentou overflow móvel: ${JSON.stringify(mobile)}`)
  assert.equal(mobile.columns, 1)
  assert.ok(mobile.minTarget >= 44)
  const mobileScreenshot = await screenshot('apresentacao-studio-mobile-375.png')
  assert.deepEqual(exceptions, [])

  await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] })
  networkRequests.length = 0
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: pathToFileURL(downloadedHtml).href })
  await waitFor("document.readyState === 'complete' && document.querySelectorAll('.presentation-slide').length === 5", 'A apresentação não abriu offline.')
  const offlineInitial = await evaluate(`({
    visible: [...document.querySelectorAll('.presentation-slide')].filter((slide) => !slide.hidden).length,
    slides: document.querySelectorAll('.presentation-slide').length,
    resources: performance.getEntriesByType('resource').map((entry) => entry.name),
    pageWidth: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  })`)
  assert.equal(offlineInitial.visible, 1)
  assert.equal(offlineInitial.slides, 5)
  assert.deepEqual(offlineInitial.resources.filter((url) => /^https?:/i.test(url)), [])
  assert.equal(offlineInitial.pageWidth <= offlineInitial.viewport, true)
  const offlineDesktopScreenshot = await screenshot('apresentacao-offline-desktop.png')
  await evaluate(`document.querySelector('[data-next]').click()`)
  const offlineNext = await evaluate(`({ visible: [...document.querySelectorAll('.presentation-slide')].findIndex((slide) => !slide.hidden), current: document.querySelector('[data-goto][aria-current="true"]')?.textContent })`)
  assert.equal(offlineNext.visible, 1)
  assert.equal(offlineNext.current, '2')

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })
  await send('Page.reload', { ignoreCache: true })
  await waitFor("document.readyState === 'complete' && window.innerWidth === 375 && document.querySelectorAll('.presentation-slide').length === 5", 'A apresentação offline não reabriu em 375 px.')
  const offlineMobile = await evaluate(`({ viewport: window.innerWidth, pageWidth: document.documentElement.scrollWidth, visible: [...document.querySelectorAll('.presentation-slide')].filter((slide) => !slide.hidden).length })`)
  assert.equal(offlineMobile.pageWidth <= offlineMobile.viewport, true, 'A apresentação offline apresentou overflow no celular.')
  assert.equal(offlineMobile.visible, 1)
  const offlineMobileScreenshot = await screenshot('apresentacao-offline-mobile-375.png')
  assert.deepEqual(networkRequests.filter((url) => /^https?:/i.test(url)), [])
  assert.deepEqual(exceptions, [])
  assert.deepEqual(consoleErrors, [])
  assert.deepEqual(httpErrors, [])

  const evidence = {
    kind: 'PresentationAcceptance', version: 1, status: 'passed', browser: 'Google Chrome headless',
    consoleErrors: consoleErrors.length, httpErrors: httpErrors.length,
    modes, generationRequestsAfterStudio: 0,
    indicator: { selection: 'Receita líquida', riskWordingApproved: true, causalClaim: false },
    export: { file: downloadedHtml, mode: exported.mode, slides: exported.slides.length, runtimeRequest: false, printToPdfControl: true },
    responsive: { desktopColumns: desktop.columns, mobileColumns: mobile.columns, mobileViewport: mobile.viewport, overflow: false },
    offline: { rendered: true, slides: offlineInitial.slides, navigationApproved: true, externalRequests: 0 },
    screenshots: { desktopScreenshot, mobileScreenshot, offlineDesktopScreenshot, offlineMobileScreenshot },
    limitations: ['Aceite sintético local; não representa validação de números reais ou segunda identidade.', 'HTML imprimível em PDF; não é PPTX.'],
  }
  await writeFile(path.join(artifacts, 'evidence.json'), JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify(evidence, null, 2))
} finally {
  if (socket) socket.close()
  const exited = new Promise((resolve) => chrome.once('exit', resolve))
  chrome.kill('SIGTERM')
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2_000))])
  if (chrome.exitCode === null) chrome.kill('SIGKILL')
  await rm(profile, { recursive: true, force: true })
}
