import type { Request } from 'express'
import { config } from './config'
import type { AuthSession } from './types'

function appsAuth(req: Request): AuthSession | undefined {
  if (!config.appsMode) return undefined
  const accessToken = req.get('x-forwarded-access-token')
  if (!accessToken) return undefined
  const id = req.get('x-forwarded-user') || req.get('x-forwarded-preferred-username') || req.get('x-forwarded-email')
  if (!id) return undefined
  const email = req.get('x-forwarded-email') || req.get('x-forwarded-preferred-username') || id
  const name = req.get('x-forwarded-preferred-username') || email.split('@')[0]
  return {
    mode: 'databricks',
    user: { id, name, email },
    accessToken,
    expiresAt: Number.MAX_SAFE_INTEGER,
  }
}

export function requestAuth(req: Request): AuthSession | undefined {
  if (config.appsMode) return appsAuth(req)
  return req.session.auth
}
