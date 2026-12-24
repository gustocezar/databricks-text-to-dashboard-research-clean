import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import session, { type Store } from 'express-session'
import helmet from 'helmet'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { config, databricksConfigured } from './config'
import { DASHBOARD_MODELS, isModelId, recommendModels, type SessionResponse } from '../shared/dashboard'
import { completeAuthorization, createAuthorizationRedirect, OAuthSessionError, validAccessToken } from './oauth'
import { askGenie, GenieError } from './genie'
import { loadExportRuntime } from './export-runtime'
import { createDemoDashboard } from './demo'
import { requestAuth } from './apps-auth'
import { PowerBIImportError } from './powerbi'
import { analyzePowerBIInWorker, buildPowerBIProjectInWorker } from './powerbi-analysis'

const questionSchema = z.object({
  question: z.string().trim().min(3).max(4_000),
  modelId: z.string().optional(),
  conversationId: z.string().max(128).optional(),
})

function publicSession(req: Request): SessionResponse {
  const auth = requestAuth(req)
  return {
    authenticated: Boolean(auth),
    user: auth?.user,
    mode: auth?.mode,
    demoAvailable: config.demoAvailable,
    databricksConfigured,
    appsMode: config.appsMode,
    workspaceHost: config.databricksHost ? new URL(config.databricksHost).hostname : undefined,
    starterQuestions: config.starterQuestions,
    defaultBrand: config.defaultBrand,
  }
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!requestAuth(req)) return res.status(401).json({ error: 'Entre com sua conta para continuar.', code: 'AUTH_REQUIRED' })
  next()
}

function rateLimitKey(req: Request) {
  return requestAuth(req)?.user.id || ipKeyGenerator(req.ip || '0.0.0.0')
}

function sameOriginGuard(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const expected = new URL(config.appBaseUrl).origin
  const origin = req.get('origin')
  if ((origin && origin !== expected) || req.get('sec-fetch-site') === 'cross-site') {
    return res.status(403).json({ error: 'Origem da requisição não autorizada.', code: 'ORIGIN_REJECTED' })
  }
  next()
}

const POWERBI_UPLOAD_PATHS = new Set(['/api/powerbi/import', '/api/powerbi/project'])

export function apiErrorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  void _next
  if (error instanceof GenieError) return res.status(error.status).json({ error: error.message, code: error.code })
  if (error instanceof OAuthSessionError) return res.status(401).json({ error: error.message, code: 'SESSION_EXPIRED' })
  if (error instanceof PowerBIImportError) return res.status(error.status).json({ error: error.message, code: error.code })
  if (error instanceof Error && 'type' in error && error.type === 'entity.too.large') {
    if (POWERBI_UPLOAD_PATHS.has(req.path)) {
      return res.status(413).json({ error: 'O conteúdo enviado excede o limite de 100 MB.', code: 'POWERBI_FILE_TOO_LARGE' })
    }
    return res.status(413).json({ error: 'O conteúdo JSON enviado excede o limite de 16 KB.', code: 'REQUEST_BODY_TOO_LARGE' })
  }
  if (error instanceof Error && error.message.includes('expirada')) {
    return res.status(401).json({ error: error.message, code: 'SESSION_EXPIRED' })
  }
  console.error(`API: ${req.method} ${req.path} | ${error instanceof Error ? error.name : 'UnknownError'}`)
  return res.status(500).json({ error: 'Não foi possível concluir a operação. Tente novamente.', code: 'INTERNAL_ERROR' })
}

export interface AppOptions {
  sessionStore?: Store
  sessionStoreReady?: () => boolean
  acceptanceFixture?: RequestHandler
}

export function createApp(teamsRouter?: RequestHandler, options: AppOptions = {}) {
  const app = express()
  app.disable('x-powered-by')
  if (teamsRouter) app.use(teamsRouter)
  if (config.trustProxy || config.appsMode) app.set('trust proxy', 1)
  app.use(helmet({
    contentSecurityPolicy: config.production ? {
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'], fontSrc: ["'self'", 'data:'], connectSrc: ["'self'"],
        objectSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"],
      },
    } : false,
  }))
  const jsonParser = express.json({ limit: '16kb' })
  app.use((req, res, next) => POWERBI_UPLOAD_PATHS.has(req.path) ? next() : jsonParser(req, res, next))
  app.use(session({
    name: 'dtd.sid', secret: config.sessionSecret, resave: false, saveUninitialized: false, rolling: true,
    store: options.sessionStore,
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.production, maxAge: 8 * 60 * 60 * 1_000 },
  }))
  app.use('/api', sameOriginGuard)
  app.use('/api', rateLimit({ windowMs: 5 * 60 * 1_000, limit: 150, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: rateLimitKey }))

  app.get('/api/health', (_req, res) => {
    if (options.sessionStoreReady && !options.sessionStoreReady()) {
      return res.status(503).json({ status: 'unavailable', code: 'SESSION_STORE_UNAVAILABLE' })
    }
    return res.json({ status: 'ok' })
  })
  app.get('/api/auth/session', (req, res) => res.json(publicSession(req)))
  app.get('/api/auth/login', async (req, res, next) => {
    if (config.appsMode) return res.status(409).json({ error: 'A autenticação é gerenciada pelo Databricks Apps. Configure o escopo genie na autorização do usuário.', code: 'APPS_MANAGED_AUTH' })
    if (!databricksConfigured) return res.status(503).json({ error: 'Configure o OAuth Databricks no servidor.', code: 'OAUTH_NOT_CONFIGURED' })
    try {
      const authorizationUrl = await createAuthorizationRedirect(req)
      await new Promise<void>((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()))
      return res.redirect(authorizationUrl.href)
    } catch (error) { next(error) }
  })
  app.get('/api/auth/callback', async (req, res, next) => {
    try {
      const auth = await completeAuthorization(req)
      req.session.regenerate((error) => {
        if (error) return next(error)
        req.session.auth = auth
        req.session.conversationOwnerId = auth.user.id
        req.session.conversationIds = []
        req.session.save((saveError) => saveError ? next(saveError) : res.redirect('/'))
      })
    } catch (error) {
      console.error(`OAuth: ${error instanceof Error ? error.message : 'falha desconhecida'}`)
      res.redirect('/?authError=oauth')
    }
  })
  app.post('/api/auth/demo', (req, res, next) => {
    if (!config.demoAvailable) return res.status(404).json({ error: 'Demonstração indisponível.' })
    req.session.regenerate((error) => {
      if (error) return next(error)
      req.session.auth = {
        mode: 'demo', user: { id: 'demo-user', name: 'Usuário demonstração', email: 'demo@local.invalid' },
        accessToken: 'demo-only', expiresAt: Number.MAX_SAFE_INTEGER,
      }
      req.session.conversationOwnerId = 'demo-user'
      req.session.conversationIds = []
      req.session.save((saveError) => saveError ? next(saveError) : res.json(publicSession(req)))
    })
  })
  app.post('/api/auth/logout', (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error)
      res.clearCookie('dtd.sid', { httpOnly: true, sameSite: 'lax', secure: config.production })
      res.status(204).end()
    })
  })

  app.get('/api/models', requireAuth, (_req, res) => res.json({ models: DASHBOARD_MODELS }))
  app.get('/api/dashboards/export-runtime', requireAuth, async (_req, res, next) => {
    try {
      res.set('Cache-Control', 'private, max-age=300')
      res.json(await loadExportRuntime())
    } catch (error) {
      next(error)
    }
  })
  app.post('/api/dashboards/recommend', requireAuth, (req, res) => {
    const parsed = questionSchema.pick({ question: true }).safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Escreva uma pergunta entre 3 e 4.000 caracteres.', code: 'INVALID_QUESTION' })
    const ids = recommendModels(parsed.data.question)
    res.json({ models: ids.map((id, index) => ({ ...DASHBOARD_MODELS.find((model) => model.id === id)!, recommended: index === 0 })) })
  })

  const generationLimit = rateLimit({ windowMs: 5 * 60 * 1_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: rateLimitKey })
  app.post('/api/dashboards/generate', requireAuth, generationLimit, async (req, res, next) => {
    const parsed = questionSchema.safeParse(req.body)
    if (!parsed.success || !isModelId(parsed.data.modelId)) {
      return res.status(400).json({ error: 'Informe uma pergunta válida e escolha um dos modelos permitidos.', code: 'INVALID_DASHBOARD_REQUEST' })
    }
    const auth = requestAuth(req)!
    const { question, modelId, conversationId } = parsed.data
    try {
      if (req.session.conversationOwnerId !== auth.user.id) {
        req.session.conversationOwnerId = auth.user.id
        req.session.conversationIds = []
      }
      if (conversationId && !(req.session.conversationIds || []).includes(conversationId)) {
        return res.status(403).json({ error: 'A conversa não pertence a esta sessão.', code: 'CONVERSATION_FORBIDDEN' })
      }
      if (auth.mode === 'demo') return res.json(createDemoDashboard(question, modelId))
      if (!databricksConfigured) return res.status(503).json({ error: 'A conexão Databricks não está configurada.', code: 'CONFIGURATION_MISSING' })
      const token = config.appsMode ? auth.accessToken : await validAccessToken(auth, req.session.id)
      const dashboard = await askGenie(question, modelId, token, conversationId)
      req.session.conversationIds = [...new Set([...(req.session.conversationIds || []), dashboard.conversationId!])].slice(-20)
      res.json(dashboard)
    } catch (error) { next(error) }
  })

  const powerBIImportLimit = rateLimit({ windowMs: 5 * 60 * 1_000, limit: 24, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: rateLimitKey })
  app.post('/api/powerbi/import', requireAuth, powerBIImportLimit, express.raw({ type: () => true, limit: '100mb' }), async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Envie o conteúdo binário do arquivo.', code: 'POWERBI_BODY_INVALID' })
      const fileName = typeof req.query.filename === 'string' ? req.query.filename : ''
      res.json(await analyzePowerBIInWorker(new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.byteLength), fileName))
    } catch (error) { next(error) }
  })

  // Devolve o projeto PBIP editável. Nada é salvo no servidor: o arquivo entra e o ZIP sai na mesma resposta.
  app.post('/api/powerbi/project', requireAuth, powerBIImportLimit, express.raw({ type: () => true, limit: '100mb' }), async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Envie o conteúdo binário do arquivo.', code: 'POWERBI_BODY_INVALID' })
      const fileName = typeof req.query.filename === 'string' ? req.query.filename : ''
      const project = await buildPowerBIProjectInWorker(new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.byteLength), fileName)
      res.attachment(`${project.name}.zip`).set('Cache-Control', 'no-store').type('application/zip').send(Buffer.from(project.archive))
    } catch (error) { next(error) }
  })

  app.post('/api/powerbi/online', requireAuth, (req, res) => {
    const parsed = z.object({ url: z.url().max(2_000) }).safeParse(req.body)
    if (!parsed.success || !/^https:\/\/(?:app\.powerbi\.com|[^/]+\.fabric\.microsoft\.com)\//i.test(parsed.data.url)) {
      return res.status(400).json({ error: 'Informe um link HTTPS válido do Power BI ou Microsoft Fabric.', code: 'POWERBI_URL_INVALID' })
    }
    return res.status(501).json({
      error: 'A leitura por link ainda precisa de OAuth Microsoft e consentimento no seu tenant. O link sozinho não concede acesso; nesta versão, baixe PBIX/PBIT ou exporte o projeto PBIP.',
      code: 'POWERBI_ONLINE_NOT_CONFIGURED',
    })
  })

  if (!config.production && options.acceptanceFixture) {
    app.use('/api/_acceptance', requireAuth, options.acceptanceFixture)
  }
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint não encontrado.' }))
  app.use(apiErrorHandler)
  return app
}
