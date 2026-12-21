export function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

export function number(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function boolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export function expressionText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.filter((part): part is string => typeof part === 'string').join('\n')
  return ''
}

export function decodePowerBIText(bytes: Uint8Array): string {
  const utf16LE = (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe)
    || (bytes.length >= 4 && bytes[0] !== 0 && bytes[1] === 0 && bytes[2] !== 0 && bytes[3] === 0)
  const decoded = new TextDecoder(utf16LE ? 'utf-16le' : 'utf-8').decode(bytes)
  return decoded.replace(/^\uFEFF/, '')
}

export function parsePowerBIJson(bytes: Uint8Array): unknown {
  return JSON.parse(decodePowerBIText(bytes)) as unknown
}

export function parseEmbeddedJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) as unknown } catch { return {} }
}

export function embeddedText(value: unknown): string {
  if (typeof value === 'string') return value
  return value === undefined ? '' : JSON.stringify(value)
}

export function uniqueStrings(values: string[], limit = 100): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].slice(0, limit)
}

export function safeFileName(value: string): string {
  const base = value.split(/[\\/]/).pop() || 'power-bi-report'
  const sanitized = [...base].filter((character) => {
    const code = character.charCodeAt(0)
    return code >= 32 && code !== 127
  }).join('')
  return sanitized.slice(0, 180)
}
