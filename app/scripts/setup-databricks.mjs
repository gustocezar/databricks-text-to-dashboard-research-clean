#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { access, readFile, writeFile, chmod } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import readline from 'node:readline/promises'

const appRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const envPath = path.join(appRoot, '.env')
const workspaceProfile = 'dtd-workspace'
const accountProfile = 'dtd-account'
const explicitMode = process.argv.includes('--auto') ? 'auto' : process.argv.includes('--apps') ? 'apps' : process.argv.includes('--local') ? 'local' : process.argv.includes('--html') ? 'html' : process.argv.includes('--no-cli') ? 'no-cli' : undefined
const forceDemo = process.argv.includes('--demo')
const scopes = ['genie', 'offline_access', 'openid', 'email', 'profile']

export function normalizeDatabricksHost(value) {
  const url = new URL(value.trim())
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) {
    throw new Error('Use uma URL Databricks HTTPS válida, sem usuário ou senha.')
  }
  if ((url.pathname && url.pathname !== '/') || url.search || url.hash) {
    throw new Error('Informe somente a URL base, sem caminho, query ou fragmento.')
  }
  return url.origin
}

export function normalizeAppBaseUrl(value) {
  const url = new URL(value.trim())
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) || url.username || url.password) {
    throw new Error('APP_BASE_URL deve usar HTTPS; HTTP é permitido somente em localhost/loopback.')
  }
  if ((url.pathname && url.pathname !== '/') || url.search || url.hash) {
    throw new Error('APP_BASE_URL não pode incluir caminho, query ou fragmento.')
  }
  return url.origin
}

export function normalizeAppName(value) {
  const name = value.trim()
  if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(name)) {
    throw new Error('Use um nome de app com 2 a 30 caracteres: letras minúsculas, números e hífens, começando por letra ou número.')
  }
  return name
}

export function recommendedSetupMode(capabilities) {
  if (capabilities.appsDetected) return 'apps'
  if (capabilities.genieCount > 0 || capabilities.warehouseCount > 0) return 'local'
  return 'html'
}

export function normalizePublishedAppUrl(value) {
  const origin = normalizeAppBaseUrl(value)
  if (new URL(origin).protocol !== 'https:') throw new Error('A URL do aplicativo publicado deve usar HTTPS.')
  return origin
}

export function configuredPublishedAppUrl(values) {
  const candidates = [values.PUBLISHED_APP_URL, values.DATABRICKS_APP_URL, values.TEAMS_DASHBOARD_URL, values.APP_BASE_URL]
  for (const candidate of candidates) {
    if (!candidate) continue
    try { return normalizePublishedAppUrl(candidate) } catch { /* Ignora URL local ou inválida na detecção. */ }
  }
  return ''
}

export function missingLocalConfiguration(values) {
  return ['DATABRICKS_HOST', 'DATABRICKS_CLIENT_ID', 'DATABRICKS_CLIENT_SECRET', 'DATABRICKS_GENIE_SPACE_ID']
    .filter((key) => !values[key]?.trim())
}

export function recommendedNoCliMode(values) {
  if (configuredPublishedAppUrl(values)) return 'published'
  if (!missingLocalConfiguration(values).length) return 'local'
  return 'html'
}

export function resolveNoCliChoice(answer, recommended = 'html') {
  const choice = answer.trim().toLowerCase()
  if (!choice) return recommended
  const modes = {
    '1': 'published', published: 'published', apps: 'published',
    '2': 'local', local: 'local',
    '3': 'html', html: 'html',
  }
  if (!modes[choice]) throw new Error('Escolha 1 para aplicativo publicado, 2 para React+BFF configurado ou 3 para HTML.')
  return modes[choice]
}

export function automaticNoCliCandidates(values) {
  const candidates = []
  const url = configuredPublishedAppUrl(values)
  if (url) candidates.push({ mode: 'published', url })
  if (!missingLocalConfiguration(values).length) candidates.push({ mode: 'local' })
  candidates.push({ mode: 'html' })
  return candidates
}

export function publishedProbeDecision(status) {
  if (status === 401 || status === 403) return 'authentication'
  if (status >= 200 && status < 400) return 'ready'
  return 'fallback'
}

export async function probePublishedApp(url, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(8_000),
      headers: { 'user-agent': 'Databricks-Text-to-Dashboard-Setup/0.2' },
    })
    await response.body?.cancel()
    return { decision: publishedProbeDecision(response.status), status: response.status }
  } catch {
    return { decision: 'fallback', status: 0 }
  }
}

export function resolveModeChoice(answer, appsDetected, recommended = appsDetected ? 'apps' : 'local') {
  const choice = answer.trim().toLowerCase()
  if (!choice) return recommended
  const modes = { '1': 'apps', apps: 'apps', '2': 'local', local: 'local', '3': 'html', html: 'html' }
  if (!modes[choice]) throw new Error('Escolha 1 para Apps, 2 para React+BFF ou 3 para HTML.')
  return modes[choice]
}

export function parseTableIdentifiers(value) {
  const identifiers = value.split(',').map((item) => item.trim()).filter(Boolean)
  if (!identifiers.length) throw new Error('Informe ao menos uma tabela no formato catalogo.esquema.tabela.')
  identifiers.forEach((identifier) => {
    const parts = identifier.split('.')
    if (parts.length !== 3 || parts.some((part) => !part.trim() || /[\u0000-\u001f]/.test(part))) {
      throw new Error(`Tabela inválida: ${identifier}. Use catalogo.esquema.tabela.`)
    }
  })
  return [...new Set(identifiers)].sort((a, b) => a.localeCompare(b))
}

export function buildAgentDefinition(identifiers) {
  return { resources: { tables: identifiers.map((identifier) => ({ identifier })) } }
}

export function extractAgentId(payload) {
  if (payload.space_id) return payload.space_id
  if (payload.id) return payload.id
  if (typeof payload.name === 'string') {
    const match = payload.name.match(/^(?:agents|spaces)\/([A-Za-z0-9-]+)$/)
    if (match) return match[1]
  }
  throw new Error('O Databricks não retornou um ID de Genie Agent reconhecido.')
}

export function parseCliJson(output) {
  const text = output.trim()
  const starts = [text.indexOf('{'), text.indexOf('[')].filter((index) => index >= 0)
  if (!starts.length) throw new Error('O Databricks CLI não retornou JSON.')
  return JSON.parse(text.slice(Math.min(...starts)))
}

export function parseEnvContent(content) {
  const values = {}
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!match) continue
    const [, key, raw] = match
    if (raw.startsWith('"')) {
      try { values[key] = JSON.parse(raw) } catch { values[key] = raw }
    } else {
      values[key] = raw
    }
  }
  return values
}

export function upsertEnvContent(content, updates) {
  const pending = new Map(Object.entries(updates))
  const lines = content.split(/\r?\n/).map((line) => {
    const match = line.match(/^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=).*$/)
    if (!match || !pending.has(match[2])) return line
    const value = pending.get(match[2])
    pending.delete(match[2])
    return `${match[1]}${match[2]}=${JSON.stringify(String(value))}`
  })
  while (lines.at(-1) === '') lines.pop()
  for (const [key, value] of pending) lines.push(`${key}=${JSON.stringify(String(value))}`)
  return `${lines.join('\n')}\n`
}

async function readEnv() {
  try {
    const content = await readFile(envPath, 'utf8')
    return { content, values: parseEnvContent(content) }
  } catch (error) {
    if (error.code === 'ENOENT') return { content: '', values: {} }
    throw error
  }
}

async function saveEnv(content, updates) {
  const next = upsertEnvContent(content, updates)
  await writeFile(envPath, next, { encoding: 'utf8', mode: 0o600 })
  await chmod(envPath, 0o600)
  return next
}

function databricks(args, { inherit = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('databricks', args, {
      cwd: appRoot,
      stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PAGER: 'cat' },
    })
    let stdout = ''
    let stderr = ''
    if (!inherit) {
      child.stdout.on('data', (chunk) => { stdout += chunk })
      child.stderr.on('data', (chunk) => { stderr += chunk })
    }
    child.on('error', (error) => {
      if (error.code === 'ENOENT') {
        const missing = new Error('Databricks CLI não encontrado. Use o caminho Sem CLI ou instale a versão oficial atual mediante confirmação.')
        missing.code = 'DATABRICKS_CLI_NOT_FOUND'
        reject(missing)
      } else reject(error)
    })
    child.on('close', (code) => {
      if (code === 0) return resolve(stdout)
      const detail = stderr.trim().slice(-2_000)
      reject(new Error(`Databricks CLI terminou com código ${code}.${detail ? `\n${detail}` : ''}`))
    })
  })
}

async function workspaceToken() {
  const output = await databricks(['auth', 'token', '--profile', workspaceProfile, '--output', 'json'])
  const payload = parseCliJson(output)
  if (!payload.access_token) throw new Error('Não foi possível obter o token OAuth do perfil do workspace.')
  return payload.access_token
}

async function workspaceApi(host, token, route, init = {}) {
  const response = await fetch(`${host}${route}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(30_000),
  })
  const text = await response.text()
  let payload = {}
  try { payload = text ? JSON.parse(text) : {} } catch { payload = { message: text.slice(0, 500) } }
  if (!response.ok) {
    throw new Error(`Databricks HTTP ${response.status}: ${payload.message || payload.error || 'falha na requisição'}`)
  }
  return payload
}

async function confirmCreation(rl, summary) {
  console.log(`\n${summary}`)
  const answer = await rl.question('Digite CRIAR para confirmar; qualquer outra resposta cancela: ')
  if (answer.trim().toUpperCase() !== 'CRIAR') throw new Error('Configuração cancelada antes de criar o recurso.')
}

async function chooseNumber(rl, items, label, format) {
  if (!items.length) throw new Error(`Nenhum ${label} disponível para esta identidade.`)
  console.log(`\n${label}s disponíveis:`)
  items.forEach((item, index) => console.log(`  ${index + 1}. ${format(item)}`))
  while (true) {
    const answer = await rl.question(`Escolha um número de 1 a ${items.length}: `)
    const index = Number(answer) - 1
    if (Number.isInteger(index) && index >= 0 && index < items.length) return items[index]
    console.log('Escolha inválida.')
  }
}

async function createAgent(rl, host, token) {
  const warehousePayload = await workspaceApi(host, token, '/api/2.0/sql/warehouses')
  const warehouses = warehousePayload.warehouses || (Array.isArray(warehousePayload) ? warehousePayload : [])
  const warehouse = await chooseNumber(rl, warehouses, 'SQL warehouse', (item) => `${item.name || 'Sem nome'} · ${item.id}`)
  const title = (await rl.question('Nome do Genie Agent [Text to Dashboard]: ')).trim() || 'Text to Dashboard'
  const tableInput = await rl.question('Tabelas UC separadas por vírgula (catalogo.esquema.tabela): ')
  const identifiers = parseTableIdentifiers(tableInput)
  await confirmCreation(rl, [
    'Será criado um Genie Agent com:',
    `  Nome: ${title}`,
    `  Warehouse: ${warehouse.name || warehouse.id} (${warehouse.id})`,
    `  Tabelas: ${identifiers.join(', ')}`,
  ].join('\n'))
  const payload = await workspaceApi(host, token, '/api/2.0/genie/agents', {
    method: 'POST',
    body: JSON.stringify({
      display_name: title,
      description: 'Agente preparado pelo assistente Databricks Text-to-Dashboard.',
      warehouse_id: warehouse.id,
      definition: buildAgentDefinition(identifiers),
    }),
  })
  const id = extractAgentId(payload)
  await workspaceApi(host, token, `/api/2.0/genie/spaces/${encodeURIComponent(id)}`)
  console.log('Genie Agent criado e compatibilidade com a Conversation API confirmada.')
  return id
}

async function selectAgent(rl, host, token, currentId) {
  if (currentId) {
    const keep = (await rl.question(`Manter o Genie Agent já configurado (${currentId})? [S/n]: `)).trim().toLowerCase()
    if (!keep || ['s', 'sim', 'y', 'yes'].includes(keep)) return currentId
  }
  const payload = await workspaceApi(host, token, '/api/2.0/genie/spaces?page_size=100')
  const spaces = payload.spaces || payload.agents || (Array.isArray(payload) ? payload : [])
  spaces.forEach((space, index) => {
    console.log(`  ${index + 1}. ${space.title || space.display_name || 'Sem nome'} · ${space.space_id || space.id || space.name}`)
  })
  const answer = (await rl.question('Escolha um Genie Agent, N para criar ou I para informar o ID: ')).trim().toUpperCase()
  if (answer === 'N') return createAgent(rl, host, token)
  if (answer === 'I') {
    const id = (await rl.question('ID do Genie Agent: ')).trim()
    if (!id) throw new Error('O ID do Genie Agent não pode ficar vazio.')
    await workspaceApi(host, token, `/api/2.0/genie/spaces/${encodeURIComponent(id)}`)
    return id
  }
  const selected = spaces[Number(answer) - 1]
  if (!selected) throw new Error('Escolha de Genie Agent inválida.')
  return extractAgentId(selected)
}

async function detectApps() {
  try {
    await databricks(['apps', 'list', '--profile', workspaceProfile, '--output', 'json'])
    return true
  } catch {
    return false
  }
}

function resourceCount(payload, keys) {
  if (Array.isArray(payload)) return payload.length
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key].length
  }
  return 0
}

async function detectCapabilities(host, token) {
  const [apps, genie, warehouses] = await Promise.allSettled([
    detectApps(),
    workspaceApi(host, token, '/api/2.0/genie/spaces?page_size=100'),
    workspaceApi(host, token, '/api/2.0/sql/warehouses'),
  ])
  return {
    appsDetected: apps.status === 'fulfilled' && apps.value,
    genieReadable: genie.status === 'fulfilled',
    genieCount: genie.status === 'fulfilled' ? resourceCount(genie.value, ['spaces', 'agents']) : 0,
    warehousesReadable: warehouses.status === 'fulfilled',
    warehouseCount: warehouses.status === 'fulfilled' ? resourceCount(warehouses.value, ['warehouses']) : 0,
  }
}

function resourceStatus(readable, count, singular, plural) {
  if (!readable) return 'não confirmado para esta identidade'
  if (!count) return `consulta permitida; nenhum ${singular} encontrado`
  return `${count} ${count === 1 ? singular : plural} acessível${count === 1 ? '' : 'eis'}`
}

async function chooseSetupMode(rl, host, token) {
  console.log('\nConsultando capacidades em modo somente leitura. Isso pode levar alguns segundos...')
  const capabilities = await detectCapabilities(host, token)
  const recommended = recommendedSetupMode(capabilities)
  console.log('\nDetecção (não comprova permissão de criação):')
  console.log(`  Databricks Apps: ${capabilities.appsDetected ? 'acesso de leitura confirmado' : 'não confirmado neste workspace'}`)
  console.log(`  Genie Spaces/Agents: ${resourceStatus(capabilities.genieReadable, capabilities.genieCount, 'espaço', 'espaços')}`)
  console.log(`  SQL warehouses: ${resourceStatus(capabilities.warehousesReadable, capabilities.warehouseCount, 'warehouse', 'warehouses')}`)
  console.log('  OAuth/account admin: verificado somente se você escolher React+BFF e precisar criar o OAuth App.')
  console.log('Listar recursos não garante autorização para criar ou atualizar recursos; o resumo CRIAR continuará obrigatório.')
  console.log('\nA recomendação não bloqueia sua escolha. Todas as modalidades continuam disponíveis:')
  console.log(`  1. Databricks Apps + React ${recommended === 'apps' ? '(RECOMENDADO)' : ''}`)
  console.log('     Login e identidade gerenciados pela plataforma; deploy no workspace.')
  console.log(`  2. React + BFF local/externo ${recommended === 'local' ? '(RECOMENDADO)' : ''}`)
  console.log('     OAuth personalizado; exige account console/administrador para criar o app OAuth.')
  console.log(`  3. HTML interativo/demonstração ${recommended === 'html' ? '(RECOMENDADO)' : ''}`)
  console.log('     Sem deploy; gere e exporte snapshots. Dados reais exigem uma das opções anteriores.')
  const defaults = { apps: '1', local: '2', html: '3' }
  while (true) {
    const answer = await rl.question(`Escolha 1, 2 ou 3 [${defaults[recommended]}]: `)
    try { return resolveModeChoice(answer, capabilities.appsDetected, recommended) } catch (error) { console.log(error.message) }
  }
}

async function htmlSetup(rl) {
  console.log('\nModo HTML/demonstração selecionado. Nenhum recurso Databricks será criado ou atualizado.')
  await installDependencies(rl)
  console.log('\nPara gerar e baixar HTML com dados sintéticos, execute:')
  console.log('  cd app && npm run dev -- --host 127.0.0.1 --port 7100')
  console.log('Abra http://localhost:7100, selecione “Explorar demonstração”, gere um dashboard e escolha “Baixar HTML interativo”.')
  console.log('Para HTML com dados reais, configure Apps ou React+BFF e use a mesma exportação depois da consulta.')
}

// No Windows o npm é um .cmd, que o Node só executa por meio do shell. Os argumentos são sempre fixos.
export function npmInvocation(platform = process.platform) {
  return platform === 'win32' ? { command: 'npm.cmd', shell: true } : { command: 'npm', shell: false }
}

function runNpm(args) {
  const { command, shell } = npmInvocation()
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: appRoot, stdio: 'inherit', shell })
    child.on('error', reject)
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`npm ${args.join(' ')} terminou com código ${code}.`)))
  })
}

// O Git ignora offline-runtime/, então uma cópia nova não teria como exportar o HTML.
export async function ensureOfflineRuntime(root = appRoot, build = () => runNpm(['run', 'build:offline'])) {
  try {
    await access(path.join(root, 'offline-runtime', 'offline-dashboard.iife.js'))
    return false
  } catch { /* Gera somente quando ausente. */ }
  console.log('Preparando a exportação em HTML...')
  await build()
  return true
}

export async function ensureDependenciesAutomatic(root = appRoot, install = () => runNpm(['ci'])) {
  try {
    await access(path.join(root, 'node_modules', 'tsx', 'package.json'))
    return false
  } catch { /* Instala somente as dependências já fixadas no lockfile. */ }
  console.log('Dependências locais ausentes; executando npm ci com o lockfile do projeto...')
  await install()
  return true
}

async function openBrowser(url) {
  if (process.env.DTD_SETUP_NO_BROWSER === '1') {
    console.log(`Abertura automática do navegador desativada nesta execução. Acesse: ${url}`)
    return false
  }
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  const opened = await new Promise((resolve) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' })
    child.once('error', () => resolve(false))
    child.once('spawn', () => { child.unref(); resolve(true) })
  })
  if (!opened) console.log(`Não foi possível abrir o navegador automaticamente. Acesse: ${url}`)
  return opened
}

async function localHealth(baseUrl, timeoutMs = 1_500) {
  try {
    const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(timeoutMs) })
    await response.body?.cancel()
    return response.ok
  } catch {
    return false
  }
}

const SERVER_START_LIMIT_MS = 180_000

// Espera enquanto o processo estiver vivo. Uma resposta boa basta: logo depois de abrir a porta o Vite ainda prepara os pacotes, e uma segunda conferência pode passar do tempo.
export async function waitForLocalServer({ output, exitCode, health = (url) => localHealth(url, 5_000), limitMs = SERVER_START_LIMIT_MS, noticeMs = 15_000, intervalMs = 200, notify = console.log }) {
  const start = Date.now()
  const elapsed = () => Math.round((Date.now() - start) / 1000)
  let nextNotice = noticeMs
  let url
  while (Date.now() - start < limitMs) {
    const code = exitCode()
    if (code !== undefined) throw new Error(`O servidor encerrou antes do health check (código ${code}).`)
    url ??= output().match(/Databricks Text to Dashboard em (http:\/\/localhost:\d+)/)?.[1]
    // O servidor escuta só em IPv4; `localhost` pode tentar IPv6 antes.
    if (url && await health(url.replace('localhost', '127.0.0.1'))) return url
    if (Date.now() - start >= nextNotice) {
      notify(`Ainda iniciando, há ${elapsed()} segundos. A primeira abertura lê muitos arquivos e pode demorar com antivírus.`)
      nextNotice += noticeMs
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(url
    ? `O servidor abriu a porta, mas não respondeu ao health check em ${elapsed()} segundos.`
    : `O servidor não abriu a porta em ${elapsed()} segundos. Parou em: ${[...output().matchAll(/Iniciando: (.+)\.\.\./g)].at(-1)?.[1] ?? 'leitura dos módulos do servidor'}.`)
}

async function startLocalExperience(mode, configuredPort) {
  await ensureDependenciesAutomatic()
  const port = process.env.DTD_SETUP_PORT || configuredPort || '7100'
  const existingUrl = `http://localhost:${port}`
  if (await localHealth(existingUrl)) {
    console.log(`Instância local saudável encontrada em ${existingUrl}; nenhum processo duplicado será iniciado.`)
    await openBrowser(existingUrl)
    return
  }

  await ensureOfflineRuntime()
  console.log(`Iniciando o estúdio ${mode === 'local' ? 'React+BFF com OAuth configurado' : 'de demonstração com dados sintéticos'}...`)
  // Sem o processo intermediário do tsx: no Windows, encerrar só ele deixaria o servidor órfão.
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: appRoot,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let exited = false
  let exitCode
  let output = ''
  child.once('close', (code) => { exited = true; exitCode = code })
  child.stdout.on('data', (chunk) => {
    const text = String(chunk)
    output = `${output}${text}`.slice(-8_000)
    process.stdout.write(text)
  })
  child.stderr.on('data', (chunk) => process.stderr.write(chunk))
  const stop = () => { if (!exited) child.kill('SIGTERM') }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)

  try {
    const url = await waitForLocalServer({ output: () => output, exitCode: () => exited ? exitCode ?? 'sinal' : undefined })
    console.log(`Health check aprovado em ${url}.`)
    if (mode === 'local') console.log('Abra “Entrar com Databricks” e valide uma pergunta simples, SQL, números e permissões.')
    else console.log('Modo demonstração: selecione “Explorar demonstração”. Todos os números são sintéticos.')
    await openBrowser(url)
    console.log('O estúdio permanecerá vinculado a este assistente. Use Ctrl+C para encerrar.')
    if (!exited) await new Promise((resolve) => { child.once('close', resolve) })
  } catch (error) {
    stop()
    throw error
  } finally {
    process.removeListener('SIGINT', stop)
    process.removeListener('SIGTERM', stop)
  }
}

async function automaticNoCliSetup(env) {
  console.log('\nModo automático Sem CLI: detectar → escolher → verificar → abrir; sem criar recursos ou solicitar segredos.')
  const candidates = forceDemo ? [{ mode: 'html' }] : automaticNoCliCandidates(env.values)
  for (const candidate of candidates) {
    if (candidate.mode === 'published') {
      console.log(`Verificando o aplicativo publicado configurado (${candidate.url})...`)
      const probe = await probePublishedApp(candidate.url)
      if (probe.decision === 'fallback') {
        console.log(`A URL não ficou disponível para uso (${probe.status ? `HTTP ${probe.status}` : 'falha de rede/timeout'}). Tentando a próxima rota.`)
        continue
      }
      console.log(probe.decision === 'authentication'
        ? `O serviço respondeu HTTP ${probe.status}; o navegador será aberto para login ou revisão de acesso, sem contornar permissões.`
        : `O serviço respondeu HTTP ${probe.status}; abrindo o navegador.`)
      await openBrowser(candidate.url)
      return
    }
    try {
      await startLocalExperience(candidate.mode, env.values.PORT)
      return
    } catch (error) {
      if (candidate.mode === 'html') throw error
      console.log(`Não foi possível iniciar o React+BFF: ${error.message}`)
      console.log('Tentando a demonstração HTML como fallback técnico; dados reais não serão substituídos silenciosamente.')
    }
  }
}

async function noCliSetup(rl, env, { automatic = false } = {}) {
  console.log('\nCaminho Sem CLI: Azure CLI, Databricks CLI e Teams CLI não são necessários.')
  console.log('Nenhum recurso será criado ou alterado. O navegador será usado para login quando a modalidade escolhida oferecer essa autenticação.')
  console.log(`Node.js detectado: ${process.version}. Este caminho reutiliza configuração existente; não solicita tokens nem client secret.`)
  if (automatic) {
    await automaticNoCliSetup(env)
    return
  }

  const publishedUrl = configuredPublishedAppUrl(env.values)
  const missing = missingLocalConfiguration(env.values)
  const recommended = recommendedNoCliMode(env.values)
  console.log('\nDetecção local, sem consultar o workspace:')
  console.log(`  Aplicativo Apps/BFF publicado: ${publishedUrl ? 'URL HTTPS configurada' : 'não configurado; você pode informar a URL'}`)
  console.log(`  OAuth React+BFF: ${missing.length ? `configuração incompleta (${missing.join(', ')})` : 'parâmetros necessários presentes; conexão ainda não validada'}`)
  console.log('  HTML/demonstração: disponível sem login e sem consultar dados reais')
  console.log('\nA melhor rota conhecida fica como padrão; as alternativas continuam disponíveis:')
  console.log(`  1. Abrir Databricks Apps ou React+BFF já publicado ${recommended === 'published' ? '(RECOMENDADO)' : ''}`)
  console.log('     Não exige instalação local; a publicação precisa ter sido feita por outra máquina ou CI/CD.')
  console.log(`  2. Executar React+BFF com OAuth já configurado ${recommended === 'local' ? '(RECOMENDADO)' : ''}`)
  console.log('     Reutiliza app/.env; segredos permanecem no BFF e não são exibidos.')
  console.log(`  3. Preparar HTML/demonstração local ${recommended === 'html' ? '(RECOMENDADO)' : ''}`)
  console.log('     Funciona sem CLI; nesta rota isolada, os dados são sintéticos.')
  const defaults = { published: '1', local: '2', html: '3' }

  while (true) {
    const answer = await rl.question(`Escolha 1, 2 ou 3 [${defaults[recommended]}]: `)
    let mode
    try { mode = resolveNoCliChoice(answer, recommended) } catch (error) { console.log(error.message); continue }
    if (mode === 'html') {
      await htmlSetup(rl)
      return
    }
    if (mode === 'local') {
      if (missing.length) {
        console.log(`\nAinda faltam: ${missing.join(', ')}.`)
        console.log('Peça ao administrador para provisionar o OAuth App e o Genie e configurar app/.env por um canal seguro. Não cole segredos aqui.')
        console.log('Depois execute npm run setup:no-cli novamente ou escolha outra rota agora.')
        continue
      }
      console.log('\nConfiguração local encontrada, mas a conexão real ainda precisa de aceite. Execute:')
      console.log('  cd app && npm run dev -- --host 127.0.0.1 --port 7100')
      console.log(`Abra ${env.values.APP_BASE_URL || 'http://localhost:7100'} e selecione “Entrar com Databricks”.`)
      console.log('Faça uma pergunta simples e confira SQL, números e permissões antes de usar relatórios empresariais.')
      return
    }

    const urlInput = (await rl.question(`URL HTTPS do aplicativo publicado${publishedUrl ? ` [${publishedUrl}]` : ''}: `)).trim()
    try {
      const url = normalizePublishedAppUrl(urlInput || publishedUrl)
      env.content = await saveEnv(env.content, { PUBLISHED_APP_URL: url })
      env.values.PUBLISHED_APP_URL = url
      console.log('\nAplicativo pronto para uso sem CLI. Abra esta URL e conclua o login no navegador:')
      console.log(url)
      console.log('A URL foi preservada em app/.env; nenhuma conexão ou permissão foi presumida.')
      return
    } catch (error) {
      console.log(error.message)
    }
  }
}

async function installDependencies(rl) {
  const install = (await rl.question('Instalar/validar dependências com npm ci agora? [S/n]: ')).trim().toLowerCase()
  if (install && !['s', 'sim', 'y', 'yes'].includes(install)) return
  await runNpm(['ci'])
}

async function deployApps(rl, host, spaceId) {
  const nameInput = (await rl.question('Nome do Databricks App [text-to-dashboard]: ')).trim()
  const appName = normalizeAppName(nameInput || 'text-to-dashboard')
  await confirmCreation(rl, [
    'Será criado ou atualizado um Databricks App com:',
    `  Workspace: ${host}`,
    `  App: ${appName}`,
    `  Genie Space: ${spaceId}`,
    '  Autorização do usuário: genie',
    '  Nenhum OAuth App personalizado, account console ou client secret próprio será usado.',
  ].join('\n'))
  await installDependencies(rl)
  await databricks([
    'apps', 'deploy',
    '--profile', workspaceProfile,
    '--var', `app_name=${appName}`,
    '--var', `genie_space_id=${spaceId}`,
    '--auto-approve',
  ], { inherit: true })
  const output = await databricks(['apps', 'get', appName, '--profile', workspaceProfile, '--output', 'json'])
  const app = parseCliJson(output)
  const url = app.url || app.app_url
  if (!url) throw new Error('O app foi implantado, mas o CLI não retornou sua URL. Consulte o recurso no workspace.')
  console.log('\nDatabricks App implantado. Abra esta URL e autorize o escopo genie:')
  console.log(url)
  console.log('O login e as permissões continuarão sendo gerenciados pelo Databricks.')
}

async function createOAuthApp(rl, appBaseUrl) {
  const accountConsole = normalizeDatabricksHost((await rl.question('Account console [https://accounts.cloud.databricks.com]: ')).trim() || 'https://accounts.cloud.databricks.com')
  const accountId = (await rl.question('Databricks account ID: ')).trim()
  if (!accountId) throw new Error('O account ID é necessário para criar o OAuth App.')
  console.log('\nO navegador será aberto para autenticar um administrador da conta Databricks.')
  await databricks(['auth', 'login', '--host', accountConsole, '--account-id', accountId, '--profile', accountProfile], { inherit: true })
  await confirmCreation(rl, [
    'Será criado um OAuth App confidencial com:',
    `  Nome: Databricks Text to Dashboard`,
    `  Redirect: ${appBaseUrl}/api/auth/callback`,
    `  Escopos: ${scopes.join(', ')}`,
  ].join('\n'))
  const output = await databricks([
    'account', 'custom-app-integration', 'create', '--profile', accountProfile, '--confidential', '--output', 'json',
    '--json', JSON.stringify({ name: 'Databricks Text to Dashboard', redirect_urls: [`${appBaseUrl}/api/auth/callback`], scopes }),
  ])
  const result = parseCliJson(output)
  if (!result.client_id || !result.client_secret) throw new Error('O OAuth App foi criado, mas a resposta não trouxe client ID e secret.')
  return { clientId: result.client_id, clientSecret: result.client_secret }
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log('Uso: npm run setup        Assistente guiado; se faltar o Databricks CLI, oferece a rota Sem CLI.')
    console.log('     npm run setup:apps   Vai direto ao Databricks Apps, incluindo Free Edition.')
    console.log('     npm run setup:local  Vai direto ao React+BFF local/externo com OAuth personalizado.')
    console.log('     npm run setup:html   Prepara somente a demonstração e a exportação HTML, sem CLI, login ou deploy.')
    console.log('     npm run setup:no-cli Reutiliza app publicado/OAuth pronto ou prepara HTML, sem chamar CLIs.')
    console.log('     npm run setup:auto   Detecta, verifica, escolhe fallback e abre o estúdio automaticamente.')
    console.log('O assistente abre o navegador para login nos modos conectados. Segredos locais são gravados somente em app/.env; o modo Apps não grava tokens.')
    return
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  try {
    console.log('Databricks Text-to-Dashboard · configuração assistida')
    console.log('Nenhum token ou client secret será exibido neste terminal.\n')
    const env = await readEnv()
    if (explicitMode === 'html') {
      await htmlSetup(rl)
      return
    }
    if (explicitMode === 'no-cli' || explicitMode === 'auto') {
      await noCliSetup(rl, env, { automatic: explicitMode === 'auto' })
      return
    }
    try {
      const version = await databricks(['--version'])
      console.log(`CLI detectado: ${version.trim().split('\n')[0]}`)
    } catch (error) {
      if (error.code !== 'DATABRICKS_CLI_NOT_FOUND') throw error
      console.log('Databricks CLI não encontrado. A configuração seguirá pela alternativa Sem CLI, sem instalar nada.')
      await noCliSetup(rl, env)
      return
    }
    const hostInput = (await rl.question(`URL do workspace${env.values.DATABRICKS_HOST ? ` [${env.values.DATABRICKS_HOST}]` : ''}: `)).trim()
    const host = normalizeDatabricksHost(hostInput || env.values.DATABRICKS_HOST || '')

    console.log('\nO navegador será aberto para entrar no workspace com sua identidade.')
    await databricks(['auth', 'login', '--host', host, '--profile', workspaceProfile], { inherit: true })
    const token = await workspaceToken()
    const setupMode = explicitMode || await chooseSetupMode(rl, host, token)
    if (setupMode === 'html') {
      await htmlSetup(rl)
      return
    }
    const spaceId = await selectAgent(rl, host, token, env.values.DATABRICKS_GENIE_SPACE_ID)

    if (setupMode === 'apps') {
      await deployApps(rl, host, spaceId)
      return
    }

    const appBaseInput = (await rl.question(`URL do aplicativo [${env.values.APP_BASE_URL || 'http://localhost:7100'}]: `)).trim()
    const appBaseUrl = normalizeAppBaseUrl(appBaseInput || env.values.APP_BASE_URL || 'http://localhost:7100')
    let clientId = env.values.DATABRICKS_CLIENT_ID
    let clientSecret = env.values.DATABRICKS_CLIENT_SECRET
    if (clientId && clientSecret) {
      const keep = (await rl.question('Manter o OAuth App já configurado? [S/n]: ')).trim().toLowerCase()
      if (keep && !['s', 'sim', 'y', 'yes'].includes(keep)) {
        const oauth = await createOAuthApp(rl, appBaseUrl)
        clientId = oauth.clientId
        clientSecret = oauth.clientSecret
      }
    } else {
      const oauth = await createOAuthApp(rl, appBaseUrl)
      clientId = oauth.clientId
      clientSecret = oauth.clientSecret
    }

    const updates = {
      APP_BASE_URL: appBaseUrl,
      PORT: new URL(appBaseUrl).port || '7100',
      SESSION_SECRET: env.values.SESSION_SECRET || randomBytes(48).toString('hex'),
      DEMO_MODE: env.values.DEMO_MODE || 'true',
      DATABRICKS_HOST: host,
      DATABRICKS_CLIENT_ID: clientId,
      DATABRICKS_CLIENT_SECRET: clientSecret,
      DATABRICKS_GENIE_SPACE_ID: spaceId,
      DATABRICKS_OAUTH_SCOPES: scopes.join(' '),
      GENIE_TIMEOUT_MS: env.values.GENIE_TIMEOUT_MS || '90000',
      MAX_RESULT_ROWS: env.values.MAX_RESULT_ROWS || '200',
      TRUST_PROXY: env.values.TRUST_PROXY || 'false',
    }
    env.content = await saveEnv(env.content, updates)
    console.log('\nConfiguração gravada em app/.env com permissão 0600. O arquivo continua fora do Git.')

    await installDependencies(rl)
    console.log('\nConfiguração concluída. O agente pode agora executar:')
    console.log('  cd app && npm run dev -- --host 127.0.0.1 --port 7100')
    console.log(`Abra ${appBaseUrl} e selecione “Entrar com Databricks”.`)
    console.log('Se o OAuth recém-criado ainda falhar, aguarde a propagação de até 30 minutos antes de investigar.')
  } finally {
    rl.close()
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) {
  main().catch((error) => {
    console.error(`\nNão foi possível concluir: ${error.message}`)
    console.error('Nenhum segredo foi impresso. Revise permissões e execute o assistente novamente para retomar.')
    process.exitCode = 1
  })
}
