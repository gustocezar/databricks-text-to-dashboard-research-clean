export interface RuntimeLimits {
  genieTimeoutMs: number
  genieRequestTimeoutMs: number
  maxResultRows: number
}

function boundedInteger(value: string | undefined, fallback: number, maximum: number, name: string) {
  if (value === undefined || value.trim() === '') return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 1) throw new Error(`${name} precisa ser um inteiro positivo.`)
  return Math.min(parsed, maximum)
}

export function resolveRuntimeLimits(env: NodeJS.ProcessEnv): RuntimeLimits {
  return {
    genieTimeoutMs: boundedInteger(env.GENIE_TIMEOUT_MS, 90_000, 180_000, 'GENIE_TIMEOUT_MS'),
    genieRequestTimeoutMs: boundedInteger(env.GENIE_REQUEST_TIMEOUT_MS, 20_000, 60_000, 'GENIE_REQUEST_TIMEOUT_MS'),
    maxResultRows: boundedInteger(env.MAX_RESULT_ROWS, 200, 1_000, 'MAX_RESULT_ROWS'),
  }
}
