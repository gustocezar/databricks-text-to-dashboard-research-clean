import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.dirname(appRoot)
await mkdir(path.join(repoRoot, 'artifacts'), { recursive: true })
const artifacts = await mkdtemp(path.join(repoRoot, 'artifacts', 'guided-powerbi-validation-'))
const profile = await mkdtemp(path.join(artifacts, 'chrome-profile-'))
const baseUrl = process.env.APP_TEST_URL || 'http://localhost:7100/'
const chromePath = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(chromePath)) throw new Error('Google Chrome não encontrado. Defina CHROME_BIN com o executável do navegador.')

const json = (value) => strToU8(JSON.stringify(value))
const fixture = path.join(artifacts, 'comercial-guiado-sintetico.pbit')
await writeFile(fixture, zipSync({
  DataModelSchema: json({ model: {
    name: 'Modelo comercial sintético', culture: 'pt-BR',
    tables: [
      { name: 'Vendas', columns: [
        { name: 'Valor', dataType: 'double', sourceColumn: 'Valor' },
        { name: 'RegiaoId', dataType: 'int64', sourceColumn: 'RegiaoId' },
        { name: 'Categoria', dataType: 'string', sourceColumn: 'Categoria' },
        { name: 'Data', dataType: 'dateTime', sourceColumn: 'Data' },
      ], measures: [
        { name: 'Receita', expression: 'SUM(Vendas[Valor])' },
        { name: 'Transações', expression: 'COUNTROWS(Vendas)' },
      ], partitions: [{ name: 'Vendas', mode: 'directQuery', source: { type: 'm', expression: 'let q = DatabricksMultiCloud.Catalogs("host.internal") in q' } }] },
      { name: 'Regioes', columns: [
        { name: 'Id', dataType: 'int64', sourceColumn: 'Id' },
        { name: 'Regiao', dataType: 'string', sourceColumn: 'Regiao' },
      ], measures: [], partitions: [] },
    ],
    relationships: [{ name: 'Vendas_Regioes', fromTable: 'Vendas', fromColumn: 'RegiaoId', toTable: 'Regioes', toColumn: 'Id', isActive: true }],
    roles: [{ name: 'Regional', tablePermissions: [{ tableName: 'Vendas', filterExpression: '[Categoria] = "A"' }] }],
  } }),
  'Report/definition/pages/pages.json': json({ pageOrder: ['resumo'] }),
  'Report/definition/pages/resumo/page.json': json({ name: 'resumo', displayName: 'Resumo', width: 1280, height: 720 }),
  'Report/definition/pages/resumo/visuals/cartao/visual.json': json({ name: 'cartao', position: { x: 10, y: 20, width: 250, height: 120 }, visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ queryRef: 'Vendas.Receita', displayName: 'Receita' }] } } } } }),
  'Report/definition/pages/resumo/visuals/barras/visual.json': json({ name: 'barras', position: { x: 300, y: 20, width: 500, height: 300 }, visual: { visualType: 'clusteredColumnChart', query: { queryState: { Category: { projections: [{ queryRef: 'Vendas.Categoria', displayName: 'Categoria' }] }, Values: { projections: [{ queryRef: 'Vendas.Receita', displayName: 'Receita' }] } } } } }),
  'Report/definition/report.json': json({ filters: [] }),
}))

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
  const consoleErrors = []
  const httpErrors = []
  const exceptions = []
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    if (message.id) {
      const handler = pending.get(message.id)
      if (!handler) return
      pending.delete(message.id)
      if (message.error) handler.reject(new Error(message.error.message))
      else handler.resolve(message.result)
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
    const body = await evaluate('document.body.innerText.slice(-3000)').catch(() => '')
    const overflow = await evaluate(`[...document.querySelectorAll('body *')].map((element) => ({ tag: element.tagName, className: typeof element.className === 'string' ? element.className : '', left: Math.round(element.getBoundingClientRect().left), right: Math.round(element.getBoundingClientRect().right), width: Math.round(element.getBoundingClientRect().width), scrollWidth: element.scrollWidth })).filter((item) => item.right > window.innerWidth + 1 || item.left < -1).slice(0, 30)`).catch(() => [])
    throw new Error(`${message}\nOverflow: ${JSON.stringify(overflow)}\n${body}`)
  }
  const clickText = async (selector, text) => {
    const clicked = await evaluate(`(() => { const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.textContent.includes(${JSON.stringify(text)})); if (!element) return false; element.click(); return true })()`)
    assert.equal(clicked, true, `Controle não encontrado: ${selector} / ${text}`)
  }
  const setNativeValue = async (selector, value) => {
    await evaluate(`(() => {
      const input = document.querySelector(${JSON.stringify(selector)})
      const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }
  const setInputFile = async (selector, file) => {
    const documentNode = await send('DOM.getDocument', { depth: 0 })
    const node = await send('DOM.querySelector', { nodeId: documentNode.root.nodeId, selector })
    assert.ok(node.nodeId, `Input de arquivo não encontrado: ${selector}`)
    await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [file] })
  }
  const next = async (expected) => {
    await evaluate(`document.querySelector('.guided-navigation button.primary').click()`)
    await waitFor(`document.querySelector('.guided-flow-summary strong')?.textContent === ${JSON.stringify(expected)}`, `Não avançou para ${expected}.`)
  }
  const waitNewDraft = async (before) => {
    const deadline = Date.now() + 15_000
    while (Date.now() < deadline) {
      const names = (await readdir(artifacts)).filter((name) => name.endsWith('-rascunho-guiado.json') && !before.has(name))
      if (names.length) return path.join(artifacts, names[0])
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    throw new Error('O rascunho guiado não foi baixado.')
  }
  const downloadDraft = async () => {
    const before = new Set(await readdir(artifacts))
    await clickText('.guided-draft-actions button', 'Baixar rascunho')
    return waitNewDraft(before)
  }
  const screenshot = async (name) => {
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    const file = path.join(artifacts, name)
    await writeFile(file, Buffer.from(result.data, 'base64'))
    return file
  }
  const state = () => evaluate(`(() => ({
    current: document.querySelector('.guided-flow-summary strong')?.textContent,
    visibleSteps: [...document.querySelectorAll('.migration-step')].filter((step) => !step.hidden).length,
    disabledSteps: [...document.querySelectorAll('.guided-flow li button')].filter((button) => button.disabled).length,
    generateDisabled: document.querySelector('.migration-generate button')?.disabled ?? null,
    pageWidth: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    minTarget: Math.min(...[...document.querySelectorAll('.guided-flow button, .guided-navigation button, .guided-draft-actions button')].filter((button) => button.getClientRects().length).map((button) => button.getBoundingClientRect().height)),
  }))()`)

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: artifacts })
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: baseUrl })
  await waitFor("document.readyState === 'complete' && Boolean(document.querySelector('.login-page'))", 'Tela de login local não abriu.')
  await clickText('button', 'Explorar demonstração')
  await waitFor("Boolean(document.querySelector('.factory-mode-switch'))", 'Demonstração não foi iniciada.')
  await clickText('.factory-mode-switch button', 'Importar Power BI')
  await waitFor("Boolean(document.querySelector('#powerbi-file'))", 'Importação Power BI não abriu.')
  await setInputFile('#powerbi-file', fixture)
  await clickText('.powerbi-submit button', 'Criar assessment e baseline')
  await waitFor("Boolean(document.querySelector('.powerbi-result'))", 'Baseline sintética não foi criada.')
  await clickText('.powerbi-tabs button', 'Planejar e simular')
  await waitFor("Boolean(document.querySelector('.guided-flow'))", 'Assistente guiado não abriu.')

  const initial = await state()
  assert.equal(initial.current, 'Acesso')
  assert.equal(initial.visibleSteps, 1)
  assert.equal(initial.disabledSteps, 5)
  assert.equal(initial.generateDisabled, null)
  assert.ok(initial.minTarget >= 44)
  const accessDraft = await downloadDraft()
  const accessPayload = JSON.parse(await readFile(accessDraft, 'utf8'))
  assert.equal(accessPayload.currentStep, 'access')
  assert.equal(accessPayload.kind, 'PowerBIGuidedDraft')
  assert.equal('report' in accessPayload, false)
  assert.equal('dataset' in accessPayload, false)

  await next('Estratégia')
  await evaluate(`document.querySelector('.guided-navigation button.secondary').click()`)
  await waitFor("document.querySelector('.guided-flow-summary strong')?.textContent === 'Acesso'", 'O botão Voltar não retornou ao acesso.')
  await next('Estratégia')
  await clickText('.migration-strategy-grid button', 'Migrar e aprimorar')
  assert.equal(await evaluate(`document.querySelectorAll('.guided-flow li').length`), 7)
  await next('Escopo')
  await next('Aprimorar')
  await setNativeValue('.enhancement-form input', 'Receita guiada')
  await setNativeValue('.enhancement-form textarea', 'SUM(Vendas[Valor])')
  await setNativeValue('.enhancement-expression input', 'Validar aprimoramento no fluxo guiado')
  await clickText('.enhancement-form button', 'Adicionar à cópia planejada')
  await waitFor("document.querySelector('.enhancement-list')?.textContent.includes('Receita guiada')", 'O indicador adicional não foi incluído.')
  await next('Layout')
  await next('Simulação')
  await next('Revisão')
  await waitFor("document.querySelector('.guided-review')?.textContent.includes('Receita guiada')", 'Revisão não apresentou o aprimoramento.')
  const review = await state()
  assert.equal(review.visibleSteps, 1)
  assert.equal(review.generateDisabled, true)
  assert.equal(review.pageWidth <= review.viewport, true)
  assert.ok(review.minTarget >= 44)
  await evaluate(`document.querySelector('.guided-review').scrollIntoView({ block: 'start', behavior: 'instant' })`)
  const desktopScreenshot = await screenshot('powerbi-guiado-revisao-desktop.png')
  const reviewPayload = {
    ...accessPayload, currentStep: 'review', strategy: 'enhancement',
    enhancements: [{ id: 'Vendas[Receita guiada]', kind: 'measure', table: 'Vendas', name: 'Receita guiada', expression: 'SUM(Vendas[Valor])', rationale: 'Validar aprimoramento no fluxo guiado' }],
  }
  const reviewDraft = path.join(artifacts, 'rascunho-revisao-valido.json')
  await writeFile(reviewDraft, JSON.stringify(reviewPayload))

  await evaluate(`document.querySelector('.guided-flow li button').click()`)
  await waitFor("document.querySelector('.guided-flow-summary strong')?.textContent === 'Acesso'", 'Não foi possível revisitar o acesso.')
  await setInputFile('.guided-draft-actions input[type="file"]', reviewDraft)
  await waitFor("document.querySelector('.guided-flow-summary strong')?.textContent === 'Revisão' && document.querySelector('.guided-review')?.textContent.includes('Receita guiada')", 'A retomada não restaurou etapa e aprimoramento.')
  assert.equal(await evaluate(`document.querySelector('.migration-generate button').disabled`), true)

  const invalidDraft = path.join(artifacts, 'rascunho-outra-baseline.json')
  await writeFile(invalidDraft, JSON.stringify({ ...reviewPayload, baselineId: 'baseline-incompativel' }))
  await setInputFile('.guided-draft-actions input[type="file"]', invalidDraft)
  await waitFor("document.querySelector('.powerbi-migration-studio > .error-banner')?.textContent.includes('outra baseline ou versão')", 'Rascunho incompatível não foi rejeitado.')
  assert.equal(await evaluate(`document.querySelector('.guided-flow-summary strong').textContent`), 'Revisão')
  await evaluate(`document.querySelector('.powerbi-migration-studio > .error-banner button').click()`)

  await evaluate(`document.querySelector('.guided-review-confirm input').click()`)
  await waitFor("!document.querySelector('.migration-generate button').disabled", 'A confirmação não liberou a geração.')
  await evaluate(`document.querySelector('.migration-generate button').click()`)
  await waitFor("Boolean(document.querySelector('.migration-generated')) && Boolean(document.querySelector('.migration-dashboard-preview'))", 'Plano e prévia sintética não foram gerados.')
  assert.match(await evaluate(`document.querySelector('.migration-generated').textContent`), /Original preservado/)
  assert.match(await evaluate(`document.querySelector('.migration-generated').textContent`), /Dados sintéticos não homologam produção/)

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false })
  await waitFor('window.innerWidth === 375 && document.documentElement.scrollWidth <= window.innerWidth', 'O assistente apresentou overflow em 375 px.')
  await evaluate(`document.querySelector('.guided-review').scrollIntoView({ block: 'start', behavior: 'instant' })`)
  const mobile = await state()
  assert.equal(mobile.pageWidth <= mobile.viewport, true)
  assert.ok(mobile.minTarget >= 44)
  const mobileScreenshot = await screenshot('powerbi-guiado-revisao-mobile-375.png')
  assert.deepEqual(exceptions, [])
  assert.deepEqual(consoleErrors, [])
  assert.deepEqual(httpErrors, [])

  const evidence = {
    kind: 'PowerBIGuidedFlowAcceptance', version: 1, status: 'passed', browser: 'Google Chrome headless',
    fixture: 'PBIT totalmente sintético', stepsWithEnhancement: 7,
    navigation: { next: true, back: true, unvisitedBlocked: true },
    reviewGate: { initiallyDisabled: true, enabledAfterConfirmation: true },
    draft: { download: true, restore: true, enhancementPreserved: true, incompatibleBaselineRejected: true, containsReportOrDataset: false },
    generation: { plan: true, syntheticDashboard: true, originalPreserved: true },
    responsive: { desktopOverflow: false, mobileViewport: mobile.viewport, mobileOverflow: false, minimumTargetPx: Math.min(initial.minTarget, review.minTarget, mobile.minTarget) },
    consoleErrors: consoleErrors.length, httpErrors: httpErrors.length,
    screenshots: { desktopScreenshot, mobileScreenshot },
    limitations: ['Aceite local com fixture sintética; não é homologação de Power BI Desktop, DAX, números reais, RLS ou desempenho.', 'A escrita em cópia PBIP continua planejada neste fluxo visual; nenhum relatório real foi alterado.'],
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
