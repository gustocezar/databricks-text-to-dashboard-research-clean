import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createServer as createViteServer } from 'vite'
import { createApp } from './app'
import { config } from './config'
import { localBaseUrlForPort, selectListeningPort, validatePort } from './port'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const args = process.argv.slice(2)
const valueFor = (name: string) => {
  const inline = args.find((arg) => arg.startsWith(`${name}=`))
  if (inline) return inline.slice(name.length + 1)
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const requestedPort = validatePort(Number(valueFor('--port') || config.port))
const host = valueFor('--host') || '0.0.0.0'
// O assistente lê estas linhas para dizer em que etapa uma abertura lenta parou.
const stage = (name: string) => { if (!config.production) console.log(`Iniciando: ${name}...`) }
stage('escolha da porta')
const selection = await selectListeningPort({
  preferredPort: requestedPort,
  host,
  appsMode: config.appsMode,
  development: !config.production,
})
const port = selection.port
config.appBaseUrl = localBaseUrlForPort(config.appBaseUrl, config.port, port)
if (!process.env.TEAMS_DASHBOARD_URL) config.teamsDashboardUrl = config.appBaseUrl
if (selection.changed) {
  console.log(`Porta ${requestedPort} ocupada; usando ${port}. APP_BASE_URL local ajustada para ${config.appBaseUrl}.`)
  if (config.databricksClientId) console.log(`Atenção: para login OAuth, cadastre também ${config.appBaseUrl}/api/auth/callback no OAuth App.`)
}
stage('integrações configuradas')
// Teams e Redis somam mais da metade dos arquivos lidos ao iniciar: só carregam quando estão configurados.
const teamsRouter = config.teamsEnabled ? await (await import('./teams')).createTeamsRouter() : undefined
const sessionStore = config.sessionPolicy.store !== 'memory' ? await (await import('./session-store')).createConfiguredSessionStore(config.sessionPolicy, process.env) : undefined
const app = createApp(teamsRouter, {
  sessionStore: sessionStore?.store,
  sessionStoreReady: sessionStore?.isReady,
})
let vite: Awaited<ReturnType<typeof createViteServer>> | undefined

if (config.production) {
  app.use(express.static(path.join(root, 'dist'), { index: false, maxAge: '1h' }))
  app.get(/.*/, (_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')))
} else {
  stage('interface (Vite)')
  vite = await createViteServer({ root, server: { middlewareMode: true, hmr: { port: selection.hmrPort } }, appType: 'spa' })
  app.use(vite.middlewares)
}

stage('abertura da porta')
const server = app.listen(port, host, () => {
  console.log(`Databricks Text to Dashboard em http://localhost:${port}`)
  console.log(`Origem esperada pela aplicação: ${config.appBaseUrl}`)
  console.log(`Modo: ${config.production ? 'produção' : 'desenvolvimento'} · demo ${config.demoAvailable ? 'disponível' : 'desativada'}`)
  console.log(`Teams: ${config.teamsEnabled ? 'endpoint /api/messages habilitado' : 'não configurado'}`)
})
server.once('error', (error: NodeJS.ErrnoException) => {
  const detail = error.code === 'EADDRINUSE'
    ? `A porta ${port} foi ocupada antes da abertura do servidor. Execute novamente para escolher outra porta livre.`
    : `Não foi possível abrir o servidor em ${host}:${port}: ${error.message}`
  console.error(detail)
  process.exitCode = 1
  void vite?.close()
})

async function shutdown() {
  server.close(async () => {
    await vite?.close()
    await sessionStore?.close().catch(() => console.error('Session store: falha ao encerrar a conexão sem expor detalhes.'))
    process.exit(0)
  })
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
