export function normalizeRuntimeHost(value: string | undefined, appsMode: boolean) {
  const trimmed = value?.trim().replace(/\/$/, '')
  if (!trimmed) return undefined
  const host = appsMode && !trimmed.includes('://') ? `https://${trimmed}` : trimmed
  let url: URL
  try {
    url = new URL(host)
  } catch {
    throw new Error('DATABRICKS_HOST deve usar HTTPS e não incluir caminhos.')
  }
  if (
    url.protocol !== 'https:' || url.username || url.password ||
    (url.pathname && url.pathname !== '/') || url.search || url.hash
  ) {
    throw new Error('DATABRICKS_HOST deve usar HTTPS e não incluir caminhos.')
  }
  return url.origin
}
