#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chmod, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import readline from 'node:readline/promises'
import { packageTeamsApp } from './build-teams-app.mjs'
import { parseEnvContent, upsertEnvContent } from './setup-databricks.mjs'

const appRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const envPath = path.join(appRoot, '.env')
const teamsEnvPath = path.join(appRoot, '.env.teams')

export function publicHttpsOrigin(value) {
  const url = new URL((value || '').trim())
  if (url.protocol !== 'https:' || url.username || url.password || (url.pathname && url.pathname !== '/') || url.search || url.hash) {
    throw new Error('Use uma origem HTTPS pública, sem caminho, query ou fragmento.')
  }
  if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('O Teams precisa de uma URL HTTPS pública ou de um dev tunnel; não use localhost no registro do bot.')
  }
  return url.origin
}

export function readCliCredentials(content) {
  const values = parseEnvContent(content)
  if (!values.CLIENT_ID || !values.CLIENT_SECRET || !values.TENANT_ID) {
    throw new Error('O arquivo .env.teams não contém CLIENT_ID, CLIENT_SECRET e TENANT_ID. Refaça o registro com o CLI oficial.')
  }
  return { clientId: values.CLIENT_ID, clientSecret: values.CLIENT_SECRET, tenantId: values.TENANT_ID }
}

async function readOptional(file) {
  try { return await readFile(file, 'utf8') } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw error
  }
}

function teamsCli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('teams', args, { cwd: appRoot, stdio: 'inherit', env: process.env })
    child.on('error', (error) => {
      if (error.code === 'ENOENT') {
        reject(new Error('CLI teams não encontrado. Peça ao agente para verificar a versão oficial e seus avisos de segurança antes de instalá-lo separadamente.'))
      } else reject(error)
    })
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`O CLI teams terminou com código ${code}.`)))
  })
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log('Uso: npm run teams:setup')
    console.log('Requer o CLI oficial `teams` instalado separadamente e um endpoint HTTPS público para o React+BFF.')
    console.log('Abre login no navegador, pede CRIAR antes do registro e usa .env.teams sem exibir segredos.')
    return
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  try {
    console.log('Databricks Text-to-Dashboard · configuração assistida do Teams')
    console.log('O bot devolve um cartão com link autenticado; não executa HTML/React dentro da mensagem.\n')
    const current = parseEnvContent(await readOptional(envPath))
    const appBaseInput = (await rl.question(`URL HTTPS pública do React+BFF [${current.APP_BASE_URL || ''}]: `)).trim()
    const appBaseUrl = publicHttpsOrigin(appBaseInput || current.APP_BASE_URL)
    const dashboardInput = (await rl.question(`URL que o cartão abrirá — React+BFF ou Databricks Apps [${current.TEAMS_DASHBOARD_URL || appBaseUrl}]: `)).trim()
    const dashboardUrl = publicHttpsOrigin(dashboardInput || current.TEAMS_DASHBOARD_URL || appBaseUrl)

    console.log('\nO navegador será aberto para entrar na conta Microsoft 365.')
    await teamsCli(['login'])
    console.log('\nSerá registrado um aplicativo/agente Teams com:')
    console.log(`  Nome: text-to-dashboard`)
    console.log(`  Endpoint: ${appBaseUrl}/api/messages`)
    console.log(`  Destino do cartão: ${dashboardUrl}`)
    console.log('  Credenciais: gravadas pelo CLI em app/.env.teams, sem exibição neste assistente.')
    const confirmation = (await rl.question('Digite CRIAR para confirmar; qualquer outra resposta cancela: ')).trim().toUpperCase()
    if (confirmation !== 'CRIAR') throw new Error('Configuração cancelada antes do registro.')
    await teamsCli(['app', 'create', '--endpoint', `${appBaseUrl}/api/messages`, '--name', 'text-to-dashboard', '--env', '.env.teams'])

    const credentials = readCliCredentials(await readFile(teamsEnvPath, 'utf8'))
    await chmod(teamsEnvPath, 0o600)
    const updates = {
      APP_BASE_URL: appBaseUrl,
      TEAMS_APP_ID: current.TEAMS_APP_ID || randomUUID(),
      TEAMS_DASHBOARD_URL: dashboardUrl,
    }
    const next = upsertEnvContent(await readOptional(envPath), updates)
    await writeFile(envPath, next, { encoding: 'utf8', mode: 0o600 })
    await chmod(envPath, 0o600)
    const output = await packageTeamsApp({ ...process.env, ...updates, TEAMS_CLIENT_ID: credentials.clientId })
    console.log(`\nPacote criado: ${path.relative(appRoot, output)}`)
    console.log('Nenhum segredo entrou no pacote. O endpoint do Teams será habilitado ao iniciar o React+BFF com .env.teams presente.')
    console.log('Se o CLI oferecer instalação no Teams, essa escolha e o consentimento ficam com você no navegador.')
  } finally {
    rl.close()
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) {
  main().catch((error) => {
    console.error(`\nNão foi possível concluir: ${error.message}`)
    console.error('Nenhum segredo foi impresso por este assistente. Revise o endpoint, o CLI e as permissões antes de tentar novamente.')
    process.exitCode = 1
  })
}
