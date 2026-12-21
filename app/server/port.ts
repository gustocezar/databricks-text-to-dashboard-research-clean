import net from 'node:net'

export type PortProbe = (port: number, host: string) => Promise<boolean>

export function validatePort(value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error(`Porta inválida: ${value}. Informe um número inteiro entre 1 e 65535.`)
  }
  return value
}

export function isPortAvailable(port: number, host: string): Promise<boolean> {
  validatePort(port)
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.unref()
    probe.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(false)
      else reject(error)
    })
    probe.listen({ port, host, exclusive: true }, () => {
      probe.close((error) => error ? reject(error) : resolve(true))
    })
  })
}

export function localBaseUrlForPort(baseUrl: string, originalPort: number, selectedPort: number) {
  if (originalPort === selectedPort) return baseUrl
  const url = new URL(baseUrl)
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  const urlPort = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
  if (!loopback || urlPort !== originalPort) return baseUrl
  url.port = String(selectedPort)
  return url.origin
}

export async function selectListeningPort({
  preferredPort,
  host,
  appsMode,
  development,
  maxAttempts = 20,
  probe = isPortAvailable,
}: {
  preferredPort: number
  host: string
  appsMode: boolean
  development: boolean
  maxAttempts?: number
  probe?: PortProbe
}) {
  validatePort(preferredPort)
  if (appsMode) return { port: preferredPort, hmrPort: undefined, changed: false }

  for (let offset = 0; offset < maxAttempts; offset += 1) {
    const port = preferredPort + offset
    const hmrPort = development ? port + 10_000 : undefined
    if (port > 65_535 || (hmrPort && hmrPort > 65_535)) break
    if (await probe(port, host) && (!hmrPort || await probe(hmrPort, host))) {
      return { port, hmrPort, changed: port !== preferredPort }
    }
  }

  const hmrNote = development ? ' e suas portas HMR correspondentes' : ''
  throw new Error(`Nenhuma porta livre entre ${preferredPort} e ${Math.min(preferredPort + maxAttempts - 1, 65_535)}${hmrNote}. Feche um servidor local ou informe outra porta com --port.`)
}
