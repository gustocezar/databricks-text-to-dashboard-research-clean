import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.dirname(appRoot)
await mkdir(path.join(repoRoot, 'artifacts'), { recursive: true })
const artifacts = await mkdtemp(path.join(repoRoot, 'artifacts', 'genie-trace-validation-'))
const profile = await mkdtemp(path.join(artifacts, 'chrome-profile-'))
const baseUrl = process.env.APP_TEST_URL || 'http://localhost:7100/'
const chromePath = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(chromePath)) throw new Error('Google Chrome não encontrado. Defina CHROME_BIN com o executável do navegador.')

const trace = (responseKind) => ({
  conversationId: `conv-${responseKind}`, messageId: `msg-${responseKind}`, responseKind,
  attachmentCount: 1, queryAttachmentCount: responseKind === 'query' ? 1 : 0,
  processedQueryCount: responseKind === 'query' ? 1 : 0,
  textAttachmentCount: 1, externalLinksOnly: false,
})
const base = {
  kind: 'DashboardSpec', version: 1, question: 'detectar outliers', modelId: 'analitico', source: 'genie',
  generatedAt: '2026-12-21T20:00:00.000Z', kpis: [], charts: [], truncated: false,
}
const textual = {
  ...base, title: 'Esclarecimento necessário', narrative: 'Qual domínio e métrica você quer analisar?',
  table: { columns: [], rows: [] }, sql: [], suggestedQuestions: ['Analise propostas por produto'],
  conversationId: 'conv-text-only', trace: trace('text-only'), rowCount: 0,
}
const queried = {
  ...base, title: 'Consulta com fonte', narrative: 'Uma linha fictícia para aceite da interface.',
  table: { columns: ['produto', 'valor'], rows: [['ROW_VALUE_MUST_NOT_EXPORT', 10]] },
  sql: [{
    title: 'Valores por produto', description: 'Consulta fictícia para verificar a origem.',
    query: 'SELECT produto, valor FROM samples.public.sales', sources: ['samples.public.sales'],
  }],
  suggestedQuestions: [], conversationId: 'conv-query', trace: trace('query'), rowCount: 1,
}
const emptyQueried = {
  ...base, title: 'Consulta sem linhas', narrative: 'Nenhum produto correspondente foi encontrado.',
  table: { columns: ['produto'], rows: [] },
  sql: [{
    title: 'Produtos correspondentes', description: 'Metadado original que pode divergir da consulta.',
    query: "SELECT DISTINCT produto FROM samples.public.sales WHERE produto = 'INEXISTENTE'", sources: ['samples.public.sales'],
  }],
  suggestedQuestions: [], conversationId: 'conv-query-empty', trace: trace('query'), rowCount: 0,
}
let responseForGeneration = textual
let interceptedGenerateRequests = 0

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
  const exceptions = []
  const networkRequests = []
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    if (message.id) {
      const handler = pending.get(message.id)
      if (!handler) return
      pending.delete(message.id)
      if (message.error) handler.reject(new Error(message.error.message))
      else handler.resolve(message.result)
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params
      if (request.method === 'POST' && request.url.includes('/api/dashboards/generate')) {
        interceptedGenerateRequests += 1
        void send('Fetch.fulfillRequest', {
          requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }],
          body: Buffer.from(JSON.stringify(responseForGeneration)).toString('base64'),
        }).catch((error) => exceptions.push(error.message))
      } else void send('Fetch.continueRequest', { requestId }).catch((error) => exceptions.push(error.message))
    } else if (message.method === 'Network.requestWillBeSent') networkRequests.push(message.params.request.url)
    else if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') exceptions.push('console.error')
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
  const waitDownload = async (name) => {
    const file = path.join(artifacts, name)
    const deadline = Date.now() + 15_000
    while (!existsSync(file) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 120))
    assert.equal(existsSync(file), true, `Download não encontrado: ${name}`)
    return file
  }
  const screenshot = async (name) => {
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    const file = path.join(artifacts, name)
    await writeFile(file, Buffer.from(result.data, 'base64'))
    return file
  }
  const recommendAndGenerate = async () => {
    await evaluate(`(() => {
      const input = document.querySelector('#question')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'detectar outliers')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await waitFor("!document.querySelector('.prompt-footer button').disabled", 'Pergunta não foi preenchida.')
    await evaluate(`document.querySelector('.prompt-footer button').click()`)
    await waitFor("Boolean(document.querySelector('.generate-bar button.primary'))", 'Modelos não foram recomendados.')
    await evaluate(`document.querySelector('.generate-bar button.primary').click()`)
    await waitFor("Boolean(document.querySelector('.traceability-card'))", 'Resultado Genie simulado não foi renderizado.')
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/dashboards/generate', requestStage: 'Request' }] })
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts })
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: baseUrl })
  await waitFor("document.readyState === 'complete' && Boolean(document.querySelector('.login-page'))", 'Tela de login local não abriu.')
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Explorar demonstração')).click()`)
  await waitFor("Boolean(document.querySelector('#question'))", 'Demonstração não foi iniciada.')

  await recommendAndGenerate()
  const textState = await evaluate(`(() => ({
    title: document.querySelector('.empty-chart h3')?.textContent,
    description: document.querySelector('.empty-chart p')?.textContent,
    table: Boolean(document.querySelector('.table-card')),
    traceOpen: document.querySelector('.traceability-card')?.open,
    followups: document.querySelectorAll('.suggestion-list button').length,
  }))()`)
  assert.equal(textState.title, 'O Genie respondeu sem consultar dados')
  assert.doesNotMatch(textState.description, /Consulte a tabela abaixo/)
  assert.equal(textState.table, false)
  assert.equal(textState.traceOpen, false)
  assert.equal(textState.followups, 1)

  await evaluate(`document.querySelector('.traceability-card > summary').click()`)
  assert.equal(await evaluate(`document.querySelector('.traceability-card').open`), true)
  const textTrace = await evaluate(`document.querySelector('.traceability-body').textContent`)
  assert.match(textTrace, /Somente texto/)
  assert.match(textTrace, /conv-text-only/)
  assert.match(textTrace, /msg-text-only/)
  assert.match(textTrace, /Nenhuma consulta SQL foi retornada/)
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Baixar eval JSON')).click()`)
  const textEvalPath = await waitDownload('esclarecimento-necessario.eval.json')
  const textEval = JSON.parse(await readFile(textEvalPath, 'utf8'))
  assert.equal(textEval.result.responseKind, 'text-only')
  assert.equal(textEval.result.trace.messageId, 'msg-text-only')
  assert.equal('rows' in textEval.result.table, false)
  await evaluate(`document.querySelector('.traceability-card').scrollIntoView({ block: 'start', behavior: 'instant' })`)
  const textScreenshot = await screenshot('genie-esclarecimento-rastreabilidade.png')

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false })
  await waitFor('window.innerWidth === 375', 'Viewport móvel não foi aplicada.')
  const mobile = await evaluate(`({ viewport: window.innerWidth, pageWidth: document.documentElement.scrollWidth })`)
  assert.equal(mobile.pageWidth <= mobile.viewport, true, 'Painel apresentou overflow horizontal em 375 px.')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })

  responseForGeneration = emptyQueried
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Nova análise')).click()`)
  await recommendAndGenerate()
  const emptyQueryState = await evaluate(`(() => ({
    title: document.querySelector('.empty-chart h3')?.textContent,
    description: document.querySelector('.empty-chart p')?.textContent,
    rows: document.querySelectorAll('.table-card tbody tr').length,
  }))()`)
  assert.equal(emptyQueryState.title, 'Consulta concluída sem linhas')
  assert.match(emptyQueryState.description, /não equivale a valor zero/)
  assert.doesNotMatch(emptyQueryState.description, /retornou dados/)
  assert.equal(emptyQueryState.rows, 0)
  await evaluate(`document.querySelector('.traceability-card > summary').click()`)
  assert.match(await evaluate(`document.querySelector('.traceability-body').textContent`), /Descrição original do Genie — não validada/)
  await evaluate(`document.querySelector('.empty-chart').scrollIntoView({ block: 'start', behavior: 'instant' })`)
  const emptyQueryScreenshot = await screenshot('genie-consulta-zero-linhas.png')
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Baixar eval JSON')).click()`)
  const emptyQueryEvalPath = await waitDownload('consulta-sem-linhas.eval.json')
  const emptyQueryEval = JSON.parse(await readFile(emptyQueryEvalPath, 'utf8'))
  assert.equal(emptyQueryEval.result.table.rowCount, 0)
  assert.equal(emptyQueryEval.result.table.incorporatedRowCount, 0)
  assert.equal(emptyQueryEval.result.kpiCount, 0)
  assert.equal(emptyQueryEval.result.emptyState.title, 'Consulta concluída sem linhas')

  responseForGeneration = queried
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Nova análise')).click()`)
  await recommendAndGenerate()
  assert.equal(await evaluate(`document.querySelector('.traceability-card').open`), false)
  await evaluate(`document.querySelector('.traceability-card > summary').click()`)
  await evaluate(`document.querySelector('.traceability-sql > summary').click()`)
  const queryTrace = await evaluate(`document.querySelector('.traceability-body').textContent`)
  assert.match(queryTrace, /samples\.public\.sales/)
  assert.match(queryTrace, /Consulta fictícia para verificar a origem/)
  assert.match(queryTrace, /Descrição original do Genie — não validada/)
  assert.match(queryTrace, /pode divergir da pergunta, do SQL e dos dados/)
  assert.match(queryTrace, /SELECT produto, valor FROM samples\.public\.sales/)
  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Baixar eval JSON')).click()`)
  const queryEvalPath = await waitDownload('consulta-com-fonte.eval.json')
  const queryEvalText = await readFile(queryEvalPath, 'utf8')
  const queryEval = JSON.parse(queryEvalText)
  assert.equal(queryEval.result.responseKind, 'query')
  assert.deepEqual(queryEval.result.queries[0].sources, ['samples.public.sales'])
  assert.equal(queryEvalText.includes('ROW_VALUE_MUST_NOT_EXPORT'), false)
  await evaluate(`document.querySelector('.traceability-card').scrollIntoView({ block: 'start', behavior: 'instant' })`)
  const queryScreenshot = await screenshot('genie-consulta-fontes-sql.png')

  await evaluate(`document.querySelector('.export-button').click()`)
  const htmlPath = await waitDownload('consulta-com-fonte-analitico.html')
  await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] })
  networkRequests.length = 0
  await send('Page.navigate', { url: pathToFileURL(htmlPath).href })
  await waitFor("document.readyState === 'complete' && Boolean(document.querySelector('.offline-traceability'))", 'Rastreabilidade offline não foi renderizada.')
  assert.equal(await evaluate(`document.querySelector('.offline-traceability').open`), false)
  await evaluate(`document.querySelector('.offline-traceability > summary').click()`)
  await evaluate(`document.querySelector('.offline-traceability-sql > summary').click()`)
  const offlineTrace = await evaluate(`document.querySelector('.offline-traceability-body').textContent`)
  assert.match(offlineTrace, /samples\.public\.sales/)
  assert.match(offlineTrace, /Descrição original do Genie — não validada/)
  assert.match(offlineTrace, /pode divergir da pergunta, do SQL e dos dados/)
  assert.match(offlineTrace, /SELECT produto, valor FROM samples\.public\.sales/)
  assert.deepEqual(networkRequests.filter((url) => /^https?:/.test(url)), [])
  await evaluate(`document.querySelector('.offline-traceability-description').scrollIntoView({ block: 'center', behavior: 'instant' })`)
  const offlineScreenshot = await screenshot('genie-consulta-offline-fontes-sql.png')
  assert.equal(interceptedGenerateRequests, 3)
  assert.deepEqual(exceptions, [])

  const evidence = {
    scope: 'Somente respostas Genie simuladas localmente; nenhuma conexão Databricks ou dado empresarial.',
    interceptedGenerateRequests,
    textOnly: { correctEmptyState: true, absentTable: true, collapsedByDefault: true, eval: textEvalPath, mobileOverflow: false },
    emptyQuery: { correctEmptyState: true, zeroRows: true, zeroKpis: true, descriptionMarkedUnvalidated: true, eval: emptyQueryEvalPath },
    query: { sources: ['samples.public.sales'], sqlVisibleOnDemand: true, descriptionMarkedUnvalidated: true, evalExcludesRows: true, eval: queryEvalPath },
    offline: { collapsedByDefault: true, sourcesVisibleOnDemand: true, descriptionMarkedUnvalidated: true, externalRequests: 0, html: htmlPath },
    screenshots: { textScreenshot, emptyQueryScreenshot, queryScreenshot, offlineScreenshot },
    exceptions,
  }
  await writeFile(path.join(artifacts, 'evidence.json'), JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify({ status: 'ok', artifacts, ...evidence }, null, 2))
} finally {
  if (socket) socket.close()
  if (chrome.exitCode === null && chrome.signalCode === null) {
    const exited = new Promise((resolve) => chrome.once('exit', resolve))
    chrome.kill('SIGTERM')
    const timeout = setTimeout(() => chrome.kill('SIGKILL'), 5_000)
    await exited
    clearTimeout(timeout)
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
}
