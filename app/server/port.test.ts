import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { isPortAvailable, localBaseUrlForPort, selectListeningPort, validatePort } from './port'

function occupyPort() {
  return new Promise<net.Server>((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen({ port: 0, host: '127.0.0.1', exclusive: true }, () => resolve(server))
  })
}

function closeServer(server: net.Server) {
  return new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
}

test('valida os limites de portas TCP', () => {
  assert.equal(validatePort(7100), 7100)
  for (const port of [0, -1, 65_536, 7100.5, Number.NaN]) assert.throws(() => validatePort(port), /Porta inválida/)
})

test('escolhe a próxima porta livre quando a preferida está realmente ocupada', async (t) => {
  const server = await occupyPort()
  t.after(() => closeServer(server))
  const address = server.address() as net.AddressInfo
  assert.equal(await isPortAvailable(address.port, '127.0.0.1'), false)

  const result = await selectListeningPort({
    preferredPort: address.port,
    host: '127.0.0.1',
    appsMode: false,
    development: false,
  })
  assert.ok(result.port > address.port)
  assert.ok(result.port <= address.port + 19)
  assert.equal(result.changed, true)
})

test('escolhe imediatamente a porta seguinte quando ela está livre', async () => {
  const probed: number[] = []
  const result = await selectListeningPort({
    preferredPort: 7400,
    host: '127.0.0.1',
    appsMode: false,
    development: false,
    probe: async (port) => {
      probed.push(port)
      return port !== 7400
    },
  })
  assert.deepEqual(result, { port: 7401, hmrPort: undefined, changed: true })
  assert.deepEqual(probed, [7400, 7401])
})

test('também evita conflito com a porta HMR no desenvolvimento', async () => {
  const unavailable = new Set([7300, 7301 + 10_000])
  const probed: number[] = []
  const result = await selectListeningPort({
    preferredPort: 7300,
    host: '127.0.0.1',
    appsMode: false,
    development: true,
    probe: async (port) => {
      probed.push(port)
      return !unavailable.has(port)
    },
  })
  assert.deepEqual(result, { port: 7302, hmrPort: 17_302, changed: true })
  assert.deepEqual(probed, [7300, 7301, 17_301, 7302, 17_302])
})

test('nunca troca a porta fornecida pelo Databricks Apps', async () => {
  let probes = 0
  const result = await selectListeningPort({
    preferredPort: 8080,
    host: '0.0.0.0',
    appsMode: true,
    development: false,
    probe: async () => { probes += 1; return false },
  })
  assert.deepEqual(result, { port: 8080, hmrPort: undefined, changed: false })
  assert.equal(probes, 0)
})

test('atualiza somente APP_BASE_URL local que corresponde à porta original', () => {
  assert.equal(localBaseUrlForPort('http://localhost:7100', 7100, 7101), 'http://localhost:7101')
  assert.equal(localBaseUrlForPort('http://127.0.0.1:7100', 7100, 7102), 'http://127.0.0.1:7102')
  assert.equal(localBaseUrlForPort('https://dashboards.example.com', 7100, 7101), 'https://dashboards.example.com')
  assert.equal(localBaseUrlForPort('http://localhost:7200', 7100, 7101), 'http://localhost:7200')
})

test('informa quando a faixa de busca está esgotada', async () => {
  await assert.rejects(selectListeningPort({
    preferredPort: 7100,
    host: '127.0.0.1',
    appsMode: false,
    development: false,
    maxAttempts: 2,
    probe: async () => false,
  }), /Nenhuma porta livre entre 7100 e 7101/)
})
