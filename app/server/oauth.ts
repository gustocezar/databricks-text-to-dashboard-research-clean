import type { Request } from 'express'
import * as client from 'openid-client'
import { config, databricksConfigured } from './config'
import type { AuthSession } from './types'

let oauthConfiguration: client.Configuration | undefined

async function getOAuthConfiguration() {
  if (!databricksConfigured || !config.databricksHost || !config.databricksClientId) {
    throw new Error('OAuth Databricks não configurado.')
  }
  if (!oauthConfiguration) {
    oauthConfiguration = await client.discovery(
      new URL(`${config.databricksHost}/oidc`),
      config.databricksClientId,
      config.databricksClientSecret,
    )
    oauthConfiguration.timeout = 15
  }
  return oauthConfiguration
}

export async function createAuthorizationRedirect(req: Request) {
  const oauth = await getOAuthConfiguration()
  const verifier = client.randomPKCECodeVerifier()
  const state = client.randomState()
  const nonce = client.randomNonce()
  req.session.oauth = { verifier, state, nonce }
  const codeChallenge = await client.calculatePKCECodeChallenge(verifier)
  return client.buildAuthorizationUrl(oauth, {
    redirect_uri: `${config.appBaseUrl}/api/auth/callback`,
    scope: config.oauthScopes,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
    nonce,
  })
}

export async function completeAuthorization(req: Request): Promise<AuthSession> {
  const pending = req.session.oauth
  if (!pending) throw new Error('Sessão OAuth expirada. Inicie o login novamente.')
  delete req.session.oauth
  const oauth = await getOAuthConfiguration()
  const callbackUrl = new URL(req.originalUrl, config.appBaseUrl)
  const tokens = await client.authorizationCodeGrant(oauth, callbackUrl, {
    pkceCodeVerifier: pending.verifier,
    expectedState: pending.state,
    expectedNonce: pending.nonce,
  })
  const claims = tokens.claims()
  if (!claims?.sub) throw new Error('Databricks não retornou uma identidade válida.')
  const email = typeof claims.email === 'string' ? claims.email : String(claims.preferred_username || claims.sub)
  const name = typeof claims.name === 'string' ? claims.name : email.split('@')[0]
  return {
    mode: 'databricks',
    user: { id: String(claims.sub), email, name },
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + (tokens.expiresIn() ?? 3_600) * 1_000,
  }
}

export class OAuthSessionError extends Error {
  constructor() {
    super('Sessão Databricks expirada. Entre novamente.')
    this.name = 'OAuthSessionError'
  }
}

type RefreshTokenSet = Awaited<ReturnType<typeof client.refreshTokenGrant>>
type RefreshGrant = (auth: AuthSession) => Promise<RefreshTokenSet>
const refreshGrants = new Map<string, Promise<RefreshTokenSet>>()

async function refreshAccessToken(auth: AuthSession) {
  const oauth = await getOAuthConfiguration()
  return client.refreshTokenGrant(oauth, auth.refreshToken!)
}

export async function validAccessToken(auth: AuthSession, sessionId = auth.user.id, refreshGrant: RefreshGrant = refreshAccessToken) {
  if (auth.mode === 'demo' || Date.now() < auth.expiresAt - 60_000) return auth.accessToken
  if (!auth.refreshToken) throw new OAuthSessionError()
  const key = `${sessionId}:${auth.user.id}`
  const existing = refreshGrants.get(key)
  const grant = existing || refreshGrant(auth)
  if (!existing) refreshGrants.set(key, grant)
  try {
    const tokens = await grant
    auth.accessToken = tokens.access_token
    auth.refreshToken = tokens.refresh_token || auth.refreshToken
    auth.expiresAt = Date.now() + (tokens.expiresIn() ?? 3_600) * 1_000
    return auth.accessToken
  } catch {
    throw new OAuthSessionError()
  } finally {
    if (refreshGrants.get(key) === grant) refreshGrants.delete(key)
  }
}
