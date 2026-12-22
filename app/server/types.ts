export interface AuthUser {
  id: string
  name: string
  email: string
}

export interface AuthSession {
  mode: 'demo' | 'databricks'
  user: AuthUser
  accessToken: string
  refreshToken?: string
  expiresAt: number
}

declare module 'express-session' {
  interface SessionData {
    auth?: AuthSession
    oauth?: { verifier: string; state: string; nonce: string }
    conversationOwnerId?: string
    conversationIds?: string[]
  }
}
