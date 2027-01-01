import { closeSync, createReadStream, createWriteStream, fstatSync, mkdtempSync, openSync, readSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createInflateRaw, inflateRawSync } from 'node:zlib'
import { strToU8, zipSync } from 'fflate'
import { PowerBIImportError } from './powerbi'
import { readMetadataDatabase, PowerBIDataModelError, UNREAD_MODEL, type DataModelBytes } from './powerbi-datamodel'

const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024
const MAX_ENTRIES = 6000
const MAX_PARTS_BYTES = 300 * 1024 * 1024

interface Entry { path: string; method: number; compressed: number; size: number; offset: number }

const invalid = () => new PowerBIImportError('Não foi possível abrir o pacote. O arquivo pode estar cortado, protegido ou não ser um PBIX.', 400, 'POWERBI_ARCHIVE_INVALID')

/**
 * Versão pequena de um PBIX grande demais para caber na memória: as partes do relatório como estão e, no lugar do modelo com os
 * dados, só o catálogo que descreve tabelas, medidas e relacionamentos. O arquivo é lido por trechos e nunca é alterado.
 */
export async function compactPackage(path: string): Promise<Uint8Array> {
  const file = openSync(path, 'r')
  try {
    const total = fstatSync(file).size
    const read = reader(file, total)
    const parts: Record<string, Uint8Array> = {}
    let sum = 0
    for (const entry of directory(read, total)) {
      if (entry.path.endsWith('/')) continue
      // O cabeçalho de cada parte repete o nome e pode ter campos de outro tamanho: o conteúdo começa depois dele.
      const header = read(entry.offset, 30)
      if (header.readUInt32LE(0) !== 0x04034b50 || header.readUInt16LE(6) & 1) throw invalid()
      if (entry.method !== 0 && entry.method !== 8) throw invalid()
      const start = entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28)
      if (/^DataModel$/i.test(entry.path)) { parts[entry.path] = entry.method === 8 ? await inflatedCatalog(path, entry, start) : catalog(entry.compressed, start, read); continue }
      sum += entry.size
      if (sum > MAX_PARTS_BYTES) throw new PowerBIImportError('Sem contar os dados, o relatório passa de 300 MB.', 413, 'POWERBI_DEFINITIONS_TOO_LARGE')
      const content = read(start, entry.compressed)
      try { parts[entry.path] = entry.method ? new Uint8Array(inflateRawSync(content, { maxOutputLength: Math.max(entry.size, 1) })) : new Uint8Array(content) } catch { throw invalid() }
    }
    return zipSync(parts, { level: 0 })
  } finally { closeSync(file) }
}

type Read = (start: number, length: number) => Buffer

const reader = (file: number, total: number): Read => (start, length) => {
  if (start < 0 || length < 0 || start + length > total) throw invalid()
  const bytes = Buffer.alloc(length)
  for (let done = 0; done < length;) {
    const count = readSync(file, bytes, done, length - done, start + done)
    if (!count) throw invalid()
    done += count
  }
  return bytes
}

/** Índice do ZIP, também no formato de 64 bits, que arquivos acima de 4 GB usam. */
function directory(read: Read, total: number): Entry[] {
  const tail = read(Math.max(0, total - 65_557), Math.min(total, 65_557))
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0 || end + 22 > tail.length) throw invalid()
  let count = tail.readUInt16LE(end + 10), size = tail.readUInt32LE(end + 12), offset = tail.readUInt32LE(end + 16)
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
    const locator = read(Math.max(0, total - tail.length + end - 20), 20)
    if (locator.readUInt32LE(0) !== 0x07064b50) throw invalid()
    const record = read(Number(locator.readBigUInt64LE(8)), 56)
    if (record.readUInt32LE(0) !== 0x06064b50) throw invalid()
    count = Number(record.readBigUInt64LE(32)); size = Number(record.readBigUInt64LE(40)); offset = Number(record.readBigUInt64LE(48))
  }
  if (count > MAX_ENTRIES || size > MAX_DIRECTORY_BYTES) throw new PowerBIImportError('O pacote contém entradas demais para uma análise segura.', 413, 'POWERBI_ARCHIVE_TOO_COMPLEX')
  const bytes = read(offset, size), entries: Entry[] = []
  for (let at = 0; entries.length < count;) {
    if (at + 46 > bytes.length || bytes.readUInt32LE(at) !== 0x02014b50) throw invalid()
    const name = bytes.readUInt16LE(at + 28), extra = bytes.readUInt16LE(at + 30), next = at + 46 + name + extra + bytes.readUInt16LE(at + 32)
    if (next > bytes.length) throw invalid()
    const entry: Entry = { path: bytes.toString('utf8', at + 46, at + 46 + name).replace(/\\/g, '/'), method: bytes.readUInt16LE(at + 10), compressed: bytes.readUInt32LE(at + 20), size: bytes.readUInt32LE(at + 24), offset: bytes.readUInt32LE(at + 42) }
    for (let field = at + 46 + name; field + 4 <= at + 46 + name + extra; field += 4 + bytes.readUInt16LE(field + 2)) {
      if (bytes.readUInt16LE(field) !== 1) continue
      const last = field + 4 + bytes.readUInt16LE(field + 2)
      let place = field + 4
      // Só vêm aqui, nesta ordem, os números que não couberam no campo normal.
      const wide = (value: number) => { if (value !== 0xffffffff) return value; if (place + 8 > last || last > next) throw invalid(); place += 8; return Number(bytes.readBigUInt64LE(place - 8)) }
      entry.size = wide(entry.size); entry.compressed = wide(entry.compressed); entry.offset = wide(entry.offset)
    }
    entries.push(entry)
    at = next
  }
  return entries
}

/** Comprimido também pelo ZIP, o modelo só pode ser lido em ordem: ele passa por um arquivo temporário, apagado em seguida. */
async function inflatedCatalog(path: string, entry: Entry, start: number): Promise<Uint8Array> {
  const folder = mkdtempSync(join(tmpdir(), 'powerbi-modelo-')), target = join(folder, 'modelo')
  try {
    let size = 0
    try {
      await pipeline(createReadStream(path, { start, end: start + entry.compressed - 1 }), createInflateRaw(), async function* (chunks: AsyncIterable<Buffer>) {
        for await (const chunk of chunks) { size += chunk.length; if (size > entry.size) throw invalid(); yield chunk }
      }, createWriteStream(target, { mode: 0o600 }))
    } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOSPC') throw new PowerBIImportError('Falta espaço em disco para abrir o modelo deste arquivo. Use um PBIT, que não leva os dados.', 507, 'POWERBI_MODEL_UNREADABLE'); throw invalid() }
    const file = openSync(target, 'r')
    try { return catalog(size, 0, reader(file, size)) } finally { closeSync(file) }
  } finally { rmSync(folder, { recursive: true, force: true }) }
}

function catalog(size: number, start: number, read: Read): Uint8Array {
  const source: DataModelBytes = { byteLength: size, subarray: (from, to) => read(start + Math.min(from, size), Math.max(0, Math.min(to, size) - from)) }
  try { return new Uint8Array(readMetadataDatabase(source)) } catch (error) {
    // O motivo aparece na análise, e as páginas do relatório continuam podendo ser lidas.
    if (error instanceof PowerBIDataModelError) return strToU8(`${UNREAD_MODEL}${error.message}`)
    throw error
  }
}
