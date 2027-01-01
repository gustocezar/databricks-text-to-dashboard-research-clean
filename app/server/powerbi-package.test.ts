import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { unzipSync, zipSync } from 'fflate'
import { PowerBIImportError } from './powerbi'
import { loadPowerBISource } from './powerbi-homologation'
import { compactPackage } from './powerbi-package'
import { buildPowerBIProject } from './powerbi-project'

const original = new Uint8Array(readFileSync(new URL('../fixtures/powerbi-pbix/LojaFicticia.pbix', import.meta.url)))
const files = unzipSync(original)

/** O mesmo pacote com o índice de 64 bits, como o de um arquivo acima de 4 GB. */
function wide(input: Uint8Array): Uint8Array {
  const zip = Buffer.from(input), end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  const count = zip.readUInt16LE(end + 10), start = zip.readUInt32LE(end + 16), entries: Buffer[] = []
  for (let at = start, index = 0; index < count; index += 1) {
    const name = zip.readUInt16LE(at + 28), length = 46 + name + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
    const head = Buffer.from(zip.subarray(at, at + 46 + name)), extra = Buffer.alloc(28)
    extra.writeUInt16LE(1, 0); extra.writeUInt16LE(24, 2)
    for (const [place, field] of [[4, 24], [12, 20], [20, 42]] as const) { extra.writeBigUInt64LE(BigInt(head.readUInt32LE(field)), place); head.writeUInt32LE(0xffffffff, field) }
    head.writeUInt16LE(28, 30); head.writeUInt16LE(0, 32)
    entries.push(head, extra)
    at += length
  }
  const list = Buffer.concat(entries), record = Buffer.alloc(56), locator = Buffer.alloc(20), tail = Buffer.from(zip.subarray(end, end + 22))
  record.writeUInt32LE(0x06064b50, 0); record.writeBigUInt64LE(44n, 4); record.writeBigUInt64LE(BigInt(count), 24); record.writeBigUInt64LE(BigInt(count), 32); record.writeBigUInt64LE(BigInt(list.length), 40); record.writeBigUInt64LE(BigInt(start), 48)
  locator.writeUInt32LE(0x07064b50, 0); locator.writeBigUInt64LE(BigInt(start + list.length), 8); locator.writeUInt32LE(1, 16)
  tail.writeUInt16LE(0xffff, 8); tail.writeUInt16LE(0xffff, 10); tail.writeUInt32LE(0xffffffff, 12); tail.writeUInt32LE(0xffffffff, 16)
  return Buffer.concat([zip.subarray(0, start), list, record, locator, tail])
}

/** Fora a hora, a duração e o tamanho do arquivo, que mudam a cada leitura. */
const stable = (spec: object) => JSON.parse(JSON.stringify(spec, (name, value) => ['createdAt', 'generatedAt', 'analysisDurationMs', 'fileSize'].includes(name) ? undefined : value))

async function compact(content: Uint8Array): Promise<Uint8Array> {
  const folder = mkdtempSync(join(tmpdir(), 'pacote-'))
  try { writeFileSync(join(folder, 'grande.pbix'), content); return await compactPackage(join(folder, 'grande.pbix')) } finally { rmSync(folder, { recursive: true, force: true }) }
}

test('PBIX grande é lido por trechos, e o relatório e o modelo saem iguais aos da leitura inteira', async () => {
  const whole = loadPowerBISource(original, 'Loja.pbix'), project = buildPowerBIProject(original, 'Loja.pbix')
  for (const [name, content] of Object.entries({ comprimido: original, guardado: zipSync(files, { level: 0 }), 'índice de 64 bits': wide(original) })) {
    const small = await compact(content)
    assert.match(Buffer.from(unzipSync(small).DataModel!.subarray(0, 15)).toString(), /^SQLite format 3/, name)
    const read = loadPowerBISource(small, 'Loja.pbix')
    assert.deepEqual(stable(read.spec), stable(whole.spec), name)
    assert.deepEqual(read.parts.map(({ path, bytes }) => [path, Buffer.from(bytes).toString()]).sort(), whole.parts.map(({ path, bytes }) => [path, Buffer.from(bytes).toString()]).sort(), name)
    assert.deepEqual([...buildPowerBIProject(small, 'Loja.pbix').files].map(([path, bytes]) => [path, Buffer.from(bytes).toString()]), [...project.files].map(([path, bytes]) => [path, Buffer.from(bytes).toString()]), name)
  }
})

test('PBIX grande cortado ou estragado é recusado, e um modelo ilegível não esconde as páginas', async () => {
  for (const broken of [original.subarray(0, original.length - 30), original.subarray(0, 100), wide(original).subarray(500)]) await assert.rejects(compact(broken), PowerBIImportError)
  const small = await compact(zipSync({ ...files, DataModel: files.DataModel!.subarray(0, 20_000) }, { level: 0 }))
  assert.equal(loadPowerBISource(small, 'Loja.pbix').spec.report.pages.length, loadPowerBISource(original, 'Loja.pbix').spec.report.pages.length)
  assert.throws(() => buildPowerBIProject(small, 'Loja.pbix'), /PBIT|PBIP/)
  // O motivo verdadeiro chega à análise, e não um erro genérico sobre a compressão.
  const warnings = loadPowerBISource(small, 'Loja.pbix').spec.warnings.join(' ')
  assert.match(warnings, /terminou antes do esperado|blocos inválidos/)
  assert.doesNotMatch(warnings, /não é reconhecida|modelo não lido/)
})
