import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  ensureDependenciesAutomatic,
  ensureOfflineRuntime,
  waitForLocalServer,
  npmInvocation,
  automaticNoCliCandidates,
  buildAgentDefinition,
  configuredPublishedAppUrl,
  extractAgentId,
  missingLocalConfiguration,
  normalizeAppBaseUrl,
  normalizeAppName,
  normalizeDatabricksHost,
  normalizePublishedAppUrl,
  parseCliJson,
  parseEnvContent,
  parseTableIdentifiers,
  probePublishedApp,
  publishedProbeDecision,
  recommendedNoCliMode,
  recommendedSetupMode,
  resolveModeChoice,
  resolveNoCliChoice,
  upsertEnvContent,
} from './setup-databricks.mjs'

test('normaliza hosts Databricks e rejeita protocolos e caminhos inseguros', () => {
  assert.equal(normalizeDatabricksHost('https://workspace.example.com/'), 'https://workspace.example.com')
  assert.throws(() => normalizeDatabricksHost('http://workspace.example.com'), /HTTPS/)
  assert.throws(() => normalizeDatabricksHost('https://workspace.example.com/path'), /sem caminho/)
  assert.throws(() => normalizeDatabricksHost('https://user:secret@workspace.example.com'), /sem usuário ou senha/)
})

test('URL do aplicativo permite HTTP somente em loopback', () => {
  assert.equal(normalizeAppBaseUrl('http://localhost:7100/'), 'http://localhost:7100')
  assert.equal(normalizeAppBaseUrl('https://dashboards.example.com'), 'https://dashboards.example.com')
  assert.throws(() => normalizeAppBaseUrl('http://dashboards.example.com'), /HTTPS/)
  assert.throws(() => normalizeAppBaseUrl('http://localhost:7100/app'), /não pode incluir caminho/)
})

test('valida nomes aceitos pelo Databricks Apps', () => {
  assert.equal(normalizeAppName('text-to-dashboard'), 'text-to-dashboard')
  assert.throws(() => normalizeAppName('Texto para Dashboard'), /nome de app/)
  assert.throws(() => normalizeAppName('-dashboard'), /nome de app/)
  assert.throws(() => normalizeAppName('a'), /nome de app/)
})

test('bundle do piloto declara memória volátil e exatamente uma réplica', () => {
  const bundle = readFileSync(new URL('../databricks.yml', import.meta.url), 'utf8')
  assert.match(bundle, /- name: ALLOW_SINGLE_INSTANCE_MEMORY_SESSION\s+value: 'true'/)
  assert.match(bundle, /- name: BFF_REPLICAS\s+value: '1'/)
})

test('recomenda Apps, React+BFF ou HTML conforme as capacidades confirmadas', () => {
  assert.equal(resolveModeChoice('', true), 'apps')
  assert.equal(resolveModeChoice('', false), 'local')
  assert.equal(recommendedSetupMode({ appsDetected: true, genieCount: 0, warehouseCount: 0 }), 'apps')
  assert.equal(recommendedSetupMode({ appsDetected: false, genieCount: 1, warehouseCount: 0 }), 'local')
  assert.equal(recommendedSetupMode({ appsDetected: false, genieCount: 0, warehouseCount: 2 }), 'local')
  assert.equal(recommendedSetupMode({ appsDetected: false, genieCount: 0, warehouseCount: 0 }), 'html')
  assert.equal(resolveModeChoice('', false, 'html'), 'html')
})

test('usuário pode escolher qualquer modalidade independentemente da detecção', () => {
  for (const detected of [true, false]) {
    assert.equal(resolveModeChoice('1', detected), 'apps')
    assert.equal(resolveModeChoice('2', detected), 'local')
    assert.equal(resolveModeChoice('3', detected), 'html')
    assert.equal(resolveModeChoice('apps', detected), 'apps')
    assert.equal(resolveModeChoice('local', detected), 'local')
    assert.equal(resolveModeChoice('html', detected), 'html')
  }
  assert.equal(resolveModeChoice('1', false, 'html'), 'apps')
  assert.equal(resolveModeChoice('2', true, 'apps'), 'local')
  assert.equal(resolveModeChoice('3', true, 'apps'), 'html')
  assert.throws(() => resolveModeChoice('4', true), /Escolha 1/)
})

test('Sem CLI aceita somente URL HTTPS publicada e ignora URL local na detecção', () => {
  assert.equal(normalizePublishedAppUrl('https://dashboards.example.com/'), 'https://dashboards.example.com')
  assert.throws(() => normalizePublishedAppUrl('http://localhost:7100'), /HTTPS/)
  assert.equal(configuredPublishedAppUrl({ APP_BASE_URL: 'http://localhost:7100' }), '')
  assert.equal(configuredPublishedAppUrl({ APP_BASE_URL: 'https://dashboards.example.com' }), 'https://dashboards.example.com')
  assert.equal(configuredPublishedAppUrl({ PUBLISHED_APP_URL: 'https://apps.example.com', APP_BASE_URL: 'https://outra.example.com' }), 'https://apps.example.com')
})

test('Sem CLI recomenda publicado, OAuth pronto ou HTML como melhor padrão disponível', () => {
  const oauth = {
    DATABRICKS_HOST: 'https://workspace.example.com',
    DATABRICKS_CLIENT_ID: 'client-id',
    DATABRICKS_CLIENT_SECRET: 'secret',
    DATABRICKS_GENIE_SPACE_ID: 'space-id',
  }
  assert.equal(recommendedNoCliMode({ ...oauth, PUBLISHED_APP_URL: 'https://apps.example.com' }), 'published')
  assert.equal(recommendedNoCliMode(oauth), 'local')
  assert.equal(recommendedNoCliMode({}), 'html')
  assert.equal(recommendedNoCliMode({ ...oauth, DATABRICKS_CLIENT_SECRET: '' }), 'html')
  assert.deepEqual(missingLocalConfiguration({ DATABRICKS_HOST: 'https://workspace.example.com' }), [
    'DATABRICKS_CLIENT_ID', 'DATABRICKS_CLIENT_SECRET', 'DATABRICKS_GENIE_SPACE_ID',
  ])
})

test('Sem CLI preserva escolha manual entre publicado, React+BFF e HTML', () => {
  assert.equal(resolveNoCliChoice('', 'published'), 'published')
  assert.equal(resolveNoCliChoice('', 'local'), 'local')
  assert.equal(resolveNoCliChoice('', 'html'), 'html')
  assert.equal(resolveNoCliChoice('1', 'html'), 'published')
  assert.equal(resolveNoCliChoice('apps', 'html'), 'published')
  assert.equal(resolveNoCliChoice('2', 'published'), 'local')
  assert.equal(resolveNoCliChoice('3', 'local'), 'html')
  assert.throws(() => resolveNoCliChoice('4'), /Escolha 1/)
})

test('modo automático ordena candidatos e sempre conserva HTML como última rota', () => {
  const oauth = {
    DATABRICKS_HOST: 'https://workspace.example.com',
    DATABRICKS_CLIENT_ID: 'client-id',
    DATABRICKS_CLIENT_SECRET: 'secret',
    DATABRICKS_GENIE_SPACE_ID: 'space-id',
  }
  assert.deepEqual(automaticNoCliCandidates({ ...oauth, PUBLISHED_APP_URL: 'https://apps.example.com' }), [
    { mode: 'published', url: 'https://apps.example.com' }, { mode: 'local' }, { mode: 'html' },
  ])
  assert.deepEqual(automaticNoCliCandidates(oauth), [{ mode: 'local' }, { mode: 'html' }])
  assert.deepEqual(automaticNoCliCandidates({}), [{ mode: 'html' }])
})

test('health check publico diferencia pronto, autenticação e fallback técnico', async () => {
  assert.equal(publishedProbeDecision(200), 'ready')
  assert.equal(publishedProbeDecision(302), 'ready')
  assert.equal(publishedProbeDecision(401), 'authentication')
  assert.equal(publishedProbeDecision(403), 'authentication')
  assert.equal(publishedProbeDecision(404), 'fallback')
  assert.equal(publishedProbeDecision(503), 'fallback')
  assert.deepEqual(await probePublishedApp('https://apps.example.com', async () => ({ status: 302, body: null })), {
    decision: 'ready', status: 302,
  })
  assert.deepEqual(await probePublishedApp('https://apps.example.com', async () => { throw new Error('offline') }), {
    decision: 'fallback', status: 0,
  })
})

const setupScript = fileURLToPath(new URL('./setup-databricks.mjs', import.meta.url))
const withoutCli = { ...process.env, PATH: '' }

async function availablePort() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const port = 20_000 + Math.floor(Math.random() * 20_000)
    const available = await new Promise((resolve, reject) => {
      const server = createServer()
      server.once('error', (error) => error.code === 'EADDRINUSE' ? resolve(false) : reject(error))
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
    })
    if (available) return port
  }
  throw new Error('Não foi possível reservar uma porta para o aceite automático.')
}

async function runSetupWithAnswers(t, args, answers) {
  const child = spawn(process.execPath, [setupScript, ...args], {
    env: withoutCli,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL') })
  let stdout = ''
  let stderr = ''
  let nextAnswer = 0
  let timer
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  const completed = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (status, signal) => resolve({ status, signal }))
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.stdout.on('data', (chunk) => {
      stdout += chunk
      const answer = answers[nextAnswer]
      if (!answer || !stdout.includes(answer.prompt)) return
      child.stdin.write(answer.input)
      nextAnswer += 1
      if (nextAnswer === answers.length) child.stdin.end()
    })
    timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`Timeout do assistente: ${stdout}\n${stderr}`))
    }, 10_000)
  })
  try {
    const result = await completed
    assert.equal(nextAnswer, answers.length, `Perguntas não respondidas: ${stdout}\n${stderr}`)
    return { ...result, stdout, stderr }
  } finally {
    clearTimeout(timer)
  }
}

const chooseHtml = { prompt: 'Escolha 1, 2 ou 3 [', input: '3\n' }
const skipDependencies = { prompt: 'Instalar/validar dependências com npm ci agora? [S/n]:', input: 'n\n' }

function runTaskkill(pid) {
  return new Promise((resolve, reject) => {
    const killer = spawn('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    killer.stderr.on('data', (chunk) => { stderr += chunk })
    killer.once('error', reject)
    killer.once('close', (code) => resolve({ code, stderr }))
  })
}

async function waitForExit(child, timeoutMs) {
  const exited = () => child.exitCode !== null || child.signalCode !== null
  const deadline = Date.now() + timeoutMs
  while (!exited() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25))
  return exited()
}

// Retorna os códigos de saída aceitáveis do assistente para a rota usada.
async function terminateSetupTree(child, signal = 'SIGTERM', { platform = process.platform, taskkill = runTaskkill, exitTimeoutMs = 10_000 } = {}) {
  if (platform !== 'win32') {
    child.kill(signal)
    return [0]
  }
  if (!child.pid) throw new Error('PID do assistente indisponível para encerramento no Windows.')
  const { code, stderr } = await taskkill(child.pid)
  if (code === 0) return [1]
  // 128: um processo da árvore já tinha saído. O assistente termina sozinho, com código 0,
  // quando o servidor filho é encerrado antes dele; só aceitamos se ele de fato saiu.
  if (code === 128 && await waitForExit(child, exitTimeoutMs)) return [0, 1]
  throw new Error(`taskkill terminou com código ${code}: ${stderr.trim()}`)
}

test('encerramento no Windows aceita taskkill 128 somente quando o assistente já saiu', async () => {
  const taskkill = (code) => async () => ({ code, stderr: 'processo não encontrado' })
  const options = (code) => ({ platform: 'win32', taskkill: taskkill(code), exitTimeoutMs: 50 })
  const running = { pid: 1, exitCode: null, signalCode: null }
  const finished = { pid: 1, exitCode: 0, signalCode: null }
  assert.deepEqual(await terminateSetupTree(running, 'SIGTERM', options(0)), [1])
  assert.deepEqual(await terminateSetupTree(finished, 'SIGTERM', options(128)), [0, 1])
  await assert.rejects(terminateSetupTree(running, 'SIGTERM', options(128)), /código 128: processo não encontrado/)
  await assert.rejects(terminateSetupTree(finished, 'SIGTERM', options(1)), /código 1:/)
})

test('setup:html executa sem Databricks CLI e sem instalar dependências automaticamente', async (t) => {
  const result = await runSetupWithAnswers(t, ['--html'], [skipDependencies])
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Modo HTML\/demonstração selecionado/)
  assert.doesNotMatch(result.stdout, /CLI detectado/)
})

test('setup geral oferece fallback Sem CLI quando o executável não existe', async (t) => {
  const result = await runSetupWithAnswers(t, [], [chooseHtml, skipDependencies])
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Databricks CLI não encontrado/)
  assert.match(result.stdout, /Caminho Sem CLI/)
  assert.match(result.stdout, /HTML\/demonstração local \(RECOMENDADO\)/)
  assert.match(result.stdout, /Modo HTML\/demonstração selecionado/)
})

test('setup:no-cli direto nunca exige o executável Databricks', async (t) => {
  const result = await runSetupWithAnswers(t, ['--no-cli'], [chooseHtml, skipDependencies])
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Caminho Sem CLI/)
  assert.match(result.stdout, /Azure CLI, Databricks CLI e Teams CLI não são necessários/)
  assert.match(result.stdout, /Modo HTML\/demonstração selecionado/)
})

test('setup:auto inicia demonstração, verifica saúde e encerra sem deixar servidor', async (t) => {
  const port = await availablePort()
  const child = spawn(process.execPath, [setupScript, '--no-cli', '--auto', '--demo'], {
    env: { ...withoutCli, DTD_SETUP_NO_BROWSER: '1', DTD_SETUP_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) await terminateSetupTree(child, 'SIGKILL')
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => { stdout += chunk })
  child.stderr.on('data', (chunk) => { stderr += chunk })
  const closed = new Promise((resolve) => child.once('close', (code, signal) => resolve({ code, signal })))
  let timer
  try {
    await Promise.race([
      new Promise((resolve, reject) => {
        child.stdout.on('data', (chunk) => { if (String(chunk).includes('O estúdio permanecerá vinculado')) resolve() })
        child.once('close', (code) => reject(new Error(`Setup encerrou antes do aceite (${code}): ${stdout}\n${stderr}`)))
      }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timeout do aceite automático: ${stdout}\n${stderr}`)), 200_000) }),
    ])
    clearTimeout(timer)
    const response = await fetch(`http://localhost:${port}/api/health`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: 'ok' })
    assert.match(stdout, /Health check aprovado/)
    assert.match(stdout, /Todos os números são sintéticos/)
    const acceptedCodes = await terminateSetupTree(child)
    const outcome = await closed
    assert.ok(acceptedCodes.includes(outcome.code), `Código ${outcome.code} inesperado; aceitos: ${acceptedCodes}. ${stderr}`)
    await assert.rejects(async () => {
      const response = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(2_000) })
      await response.body?.cancel()
    }, 'O servidor continuou respondendo depois do encerramento do assistente.')
  } finally {
    clearTimeout(timer)
  }
})

test('valida, ordena e remove tabelas duplicadas', () => {
  const tables = parseTableIdentifiers('main.sales.orders, main.sales.customers,main.sales.orders')
  assert.deepEqual(tables, ['main.sales.customers', 'main.sales.orders'])
  assert.deepEqual(buildAgentDefinition(tables), {
    resources: { tables: [{ identifier: 'main.sales.customers' }, { identifier: 'main.sales.orders' }] },
  })
  assert.throws(() => parseTableIdentifiers('orders'), /Tabela inválida/)
  assert.throws(() => parseTableIdentifiers(''), /ao menos uma tabela/)
})

test('extrai IDs dos formatos Genie Agent e Space', () => {
  assert.equal(extractAgentId({ name: 'agents/0123456789abcdef0123456789abcdef' }), '0123456789abcdef0123456789abcdef')
  assert.equal(extractAgentId({ space_id: 'space-1' }), 'space-1')
  assert.equal(extractAgentId({ id: 'agent-1' }), 'agent-1')
  assert.throws(() => extractAgentId({ name: 'other/thing' }), /não retornou/)
})

test('lê JSON do CLI mesmo com aviso antes do payload', () => {
  assert.deepEqual(parseCliJson('Warning: update available\n{"client_id":"id","client_secret":"secret"}'), {
    client_id: 'id', client_secret: 'secret',
  })
  assert.throws(() => parseCliJson('sem json'), /não retornou JSON/)
})

test('atualiza .env preservando comentários e valores não relacionados', () => {
  const original = '# comentário\nAPP_BASE_URL=http://localhost:7100\nCUSTOM_FLAG=preserve\n'
  const updated = upsertEnvContent(original, { APP_BASE_URL: 'https://app.example', NEW_VALUE: 'a b"c' })
  assert.match(updated, /# comentário/)
  assert.match(updated, /CUSTOM_FLAG=preserve/)
  assert.match(updated, /APP_BASE_URL="https:\/\/app.example"/)
  const values = parseEnvContent(updated)
  assert.equal(values.APP_BASE_URL, 'https://app.example')
  assert.equal(values.CUSTOM_FLAG, 'preserve')
  assert.equal(values.NEW_VALUE, 'a b"c')
  assert.equal(updated.endsWith('\n'), true)
})

test('npm usa o shell somente no Windows, onde é um arquivo .cmd', async () => {
  assert.deepEqual(npmInvocation('win32'), { command: 'npm.cmd', shell: true })
  assert.deepEqual(npmInvocation('linux'), { command: 'npm', shell: false })
  const { command, shell } = npmInvocation()
  const code = await new Promise((resolve, reject) => {
    const child = spawn(command, ['--version'], { stdio: 'ignore', shell })
    child.once('error', reject)
    child.once('close', resolve)
  })
  assert.equal(code, 0)
})

test('setup prepara a exportação HTML somente quando ela ainda não existe', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'dtd-runtime-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  let builds = 0
  const build = async () => {
    builds += 1
    mkdirSync(path.join(root, 'offline-runtime'))
    writeFileSync(path.join(root, 'offline-runtime', 'offline-dashboard.iife.js'), '')
  }
  assert.equal(await ensureOfflineRuntime(root, build), true)
  assert.equal(await ensureOfflineRuntime(root, build), false)
  assert.equal(builds, 1)
})

test('setup instala as dependências somente quando faltam, e uma falha do npm aparece', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'dtd-dependencias-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  let installs = 0
  await assert.rejects(ensureDependenciesAutomatic(root, async () => { throw new Error('npm ci terminou com código 1.') }), /npm ci terminou/)
  const install = async () => {
    installs += 1
    mkdirSync(path.join(root, 'node_modules', 'tsx'), { recursive: true })
    writeFileSync(path.join(root, 'node_modules', 'tsx', 'package.json'), '{}')
  }
  assert.equal(await ensureDependenciesAutomatic(root, install), true)
  assert.equal(await ensureDependenciesAutomatic(root, install), false)
  assert.equal(installs, 1)
})

test('espera do servidor aceita uma única resposta boa, avisa a demora e diz em que etapa parou', async () => {
  const aberto = 'Databricks Text to Dashboard em http://localhost:7100'
  const base = { output: () => aberto, exitCode: () => undefined, intervalMs: 1, limitMs: 40, noticeMs: 10, notify: () => {} }
  // Regressão: a segunda conferência falhava com o servidor ocupado, e o assistente desistia na hora.
  const answers = [false, true]
  const probed = []
  assert.equal(await waitForLocalServer({ ...base, limitMs: 5_000, health: async (url) => { probed.push(url); return answers.shift() ?? false } }), 'http://localhost:7100')
  assert.deepEqual(probed, ['http://127.0.0.1:7100', 'http://127.0.0.1:7100'])
  const notices = []
  await assert.rejects(waitForLocalServer({ ...base, output: () => '', notify: (text) => notices.push(text) }), /não abriu a porta.*leitura dos módulos/)
  await assert.rejects(waitForLocalServer({ ...base, output: () => 'Iniciando: escolha da porta...\nIniciando: interface (Vite)...\n' }), /Parou em: interface \(Vite\)/)
  assert.match(notices[0], /Ainda iniciando/)
  await assert.rejects(waitForLocalServer({ ...base, health: async () => false }), /abriu a porta, mas não respondeu/)
  await assert.rejects(waitForLocalServer({ ...base, exitCode: () => 1 }), /código 1/)
})
