import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
import { loadGenieCertification } from './genie-certification'
import { normalizeRuntimeHost } from './runtime-host'
import { parseStarterQuestions } from './starter-questions'
import { resolveSessionPolicy } from './session-policy'
import { resolveRuntimeLimits } from './runtime-limits'
import { parseDefaultBrand } from '../shared/branding'

dotenv.config()
dotenv.config({ path: process.env.TEAMS_ENV_FILE || '.env.teams', quiet: true })

const production = process.env.NODE_ENV === 'production'
const appsMode = process.env.DATABRICKS_APPS_MODE === 'true' || Boolean(process.env.DATABRICKS_APP_NAME && process.env.DATABRICKS_APP_URL)
const host = normalizeRuntimeHost(process.env.DATABRICKS_HOST, appsMode)
const teamsCredentials = [
  process.env.TEAMS_CLIENT_ID || process.env.CLIENT_ID,
  process.env.TEAMS_CLIENT_SECRET || process.env.CLIENT_SECRET,
  process.env.TEAMS_TENANT_ID || process.env.TENANT_ID,
]
const teamsRequested = teamsCredentials.some(Boolean)
const teamsEnabled = teamsCredentials.every(Boolean)
if (teamsRequested && !teamsEnabled) {
  throw new Error('Teams exige TEAMS_CLIENT_ID, TEAMS_CLIENT_SECRET e TEAMS_TENANT_ID configurados juntos.')
}
if (appsMode && teamsRequested) {
  throw new Error('Hospede o endpoint do Teams no React+BFF externo. O proxy autenticado do Databricks Apps não é o endpoint do bot.')
}
const sessionPolicy = resolveSessionPolicy(process.env, production)
const runtimeLimits = resolveRuntimeLimits(process.env)

export const config = {
  production,
  appsMode,
  appBaseUrl: (process.env.APP_BASE_URL || process.env.DATABRICKS_APP_URL || 'http://localhost:7100').replace(/\/$/, ''),
  port: Number(process.env.PORT || process.env.DATABRICKS_APP_PORT || 7100),
  sessionSecret: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
  sessionPolicy,
  demoAvailable: process.env.DEMO_MODE !== 'false' && !production && !appsMode,
  databricksHost: host,
  databricksClientId: process.env.DATABRICKS_CLIENT_ID,
  databricksClientSecret: process.env.DATABRICKS_CLIENT_SECRET,
  genieSpaceId: process.env.DATABRICKS_GENIE_SPACE_ID,
  genieCertification: loadGenieCertification(process.env.GENIE_CERTIFICATION_FILE),
  starterQuestions: parseStarterQuestions(process.env.DATABRICKS_STARTER_QUESTIONS),
  defaultBrand: parseDefaultBrand(process.env.BRAND_CONFIG),
  oauthScopes: process.env.DATABRICKS_OAUTH_SCOPES || 'genie offline_access openid email profile',
  genieTimeoutMs: runtimeLimits.genieTimeoutMs,
  genieRequestTimeoutMs: runtimeLimits.genieRequestTimeoutMs,
  maxResultRows: runtimeLimits.maxResultRows,
  trustProxy: process.env.TRUST_PROXY === 'true',
  teamsEnabled,
  teamsClientId: process.env.TEAMS_CLIENT_ID || process.env.CLIENT_ID,
  teamsClientSecret: process.env.TEAMS_CLIENT_SECRET || process.env.CLIENT_SECRET,
  teamsTenantId: process.env.TEAMS_TENANT_ID || process.env.TENANT_ID,
  teamsDashboardUrl: (process.env.TEAMS_DASHBOARD_URL || process.env.APP_BASE_URL || process.env.DATABRICKS_APP_URL || 'http://localhost:7100').replace(/\/$/, ''),
}

export const databricksConfigured = Boolean(
  config.databricksHost && config.genieSpaceId && (
    config.appsMode || (config.databricksClientId && config.databricksClientSecret)
  ),
)

if (production && !process.env.SESSION_SECRET && (!appsMode || sessionPolicy.store !== 'memory')) {
  throw new Error('SESSION_SECRET fixo é obrigatório em produção com sessões compartilhadas ou fora do Databricks Apps.')
}
