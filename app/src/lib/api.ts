async function failure(response: Response) {
  const body = await response.json().catch(() => ({})) as { error?: string; code?: string }
  return Object.assign(new Error(body.error || `Falha na requisição (${response.status}).`), { code: body.code, status: response.status })
}

/** Envia um arquivo e recebe outro, sem passar por JSON. */
export async function apiFile(path: string, file: Blob): Promise<Blob> {
  const response = await fetch(path, { method: 'POST', body: file, credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' } })
  if (!response.ok) throw await failure(response)
  return response.blob()
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: init.body ? { 'Content-Type': 'application/json', ...init.headers } : init.headers,
  })
  if (response.status === 204) return undefined as T
  if (!response.ok) throw await failure(response)
  return await response.json().catch(() => ({})) as T
}
