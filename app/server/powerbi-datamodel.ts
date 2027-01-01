import { readFileSync } from 'node:fs'
import initSqlJs, { type Database } from 'sql.js'

// O PBIX guarda o modelo na parte `DataModel`: um backup do Analysis Services comprimido com Xpress9.
// Aqui só o catálogo de metadados (`metadata.sqlitedb`) é mantido; os blocos com dados das tabelas são descartados ao passar.
const SIGNATURE_BYTES = 102
const SINGLE_THREAD = 'This backup was created using XPress9 compression.'
const MULTI_THREAD = 'This backup was created using multithreaded XPrs9.'
const STREAM_STORAGE = 'STREAM_STORAGE_SIGNATURE_)!@#$%^&*('
const HEADER_PAGE = 0x1000
const MAX_CHUNK_BYTES = 16 * 1024 * 1024
const MAX_METADATA_BYTES = 256 * 1024 * 1024
const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024
const MAX_CHUNKS = 200_000

export class PowerBIDataModelError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PowerBIDataModelError'
  }
}

// O projeto do servidor não inclui a lib DOM, onde o TypeScript declara WebAssembly.
const { WebAssembly: Wasm } = globalThis as unknown as { WebAssembly: { Module: new (bytes: Uint8Array) => object; Instance: new (module: object) => { exports: unknown } } }
const decoderModule = new Wasm.Module(readFileSync(new URL('./vendor/xpress9/xpress9.wasm', import.meta.url)))
const SQL = await initSqlJs()

interface Decoder {
  memory: { buffer: ArrayBuffer }
  reserve(size: number): number
  start(): number
  decompress(input: number, inputSize: number, output: number, outputSize: number): number
}

/** Blocos do mesmo fluxo compartilham histórico: cada fluxo usa uma instância e precisa ser lido em ordem. */
function createStream() {
  const decoder = new Wasm.Instance(decoderModule).exports as Decoder
  if (!decoder.start()) throw new PowerBIDataModelError('Não foi possível iniciar o descompressor do modelo.')
  let input = { address: 0, size: 0 }
  let output = { address: 0, size: 0 }
  const room = (buffer: typeof input, size: number) => {
    if (size <= buffer.size) return buffer
    const address = decoder.reserve(size)
    if (!address) throw new PowerBIDataModelError('O modelo exige memória demais para ser lido.')
    return { address, size }
  }
  return (compressed: Uint8Array, size: number) => {
    input = room(input, compressed.byteLength)
    output = room(output, size)
    new Uint8Array(decoder.memory.buffer, input.address, compressed.byteLength).set(compressed)
    if (decoder.decompress(input.address, compressed.byteLength, output.address, size) !== size) throw new PowerBIDataModelError('O modelo do PBIX está corrompido ou usa uma compressão desconhecida.')
    return new Uint8Array(decoder.memory.buffer, output.address, size)
  }
}

const utf16 = (bytes: Uint8Array) => new TextDecoder('utf-16le').decode(bytes).replace(/^\uFEFF/, '')

/** O modelo em memória ou em disco: um PBIX de vários gigabytes é lido por trechos, sem caber inteiro na memória. */
export interface DataModelBytes { byteLength: number; subarray(start: number, end: number): Uint8Array }

/** Percorre o modelo descomprimido em ordem. A visão entregue só vale até o bloco seguinte. */
function* decompressed(dataModel: DataModelBytes): Generator<Uint8Array> {
  const signature = utf16(dataModel.subarray(0, SIGNATURE_BYTES))
  if (signature.startsWith(STREAM_STORAGE)) {
    for (let start = 0; start < dataModel.byteLength; start += MAX_CHUNK_BYTES) yield dataModel.subarray(start, Math.min(start + MAX_CHUNK_BYTES, dataModel.byteLength))
    return
  }
  let position = SIGNATURE_BYTES
  let chunks = 0
  const next = (decompress: ReturnType<typeof createStream>) => {
    if (position + 8 > dataModel.byteLength) throw new PowerBIDataModelError('O modelo do PBIX terminou antes do esperado.')
    const head = dataModel.subarray(position, position + 8), view = new DataView(head.buffer, head.byteOffset, 8)
    const size = view.getUint32(0, true)
    const compressedSize = view.getUint32(4, true)
    const start = position + 8
    position = start + compressedSize
    chunks += 1
    if (size > MAX_CHUNK_BYTES || compressedSize > MAX_CHUNK_BYTES || position > dataModel.byteLength || chunks > MAX_CHUNKS) throw new PowerBIDataModelError('O modelo do PBIX tem blocos inválidos.')
    return decompress(dataModel.subarray(start, position), size)
  }
  if (signature.startsWith(SINGLE_THREAD)) {
    const decompress = createStream()
    while (position < dataModel.byteLength) yield next(decompress)
    return
  }
  if (signature.startsWith(MULTI_THREAD)) {
    // Um arquivo cortado pode acabar aqui, antes do primeiro bloco.
    if (position + 40 > dataModel.byteLength) throw new PowerBIDataModelError('O modelo do PBIX terminou antes do esperado.')
    const head = dataModel.subarray(position, position + 40), view = new DataView(head.buffer, head.byteOffset, 40)
    const number = () => { const value = Number(view.getBigUint64(position - SIGNATURE_BYTES, true)); position += 8; return value }
    const mainChunks = number(), prefixChunks = number(), prefixThreads = number(), mainThreads = number()
    number()
    for (const [threads, perThread] of [[prefixThreads, prefixChunks], [mainThreads, mainChunks]] as const) {
      if (threads * perThread > MAX_CHUNKS) throw new PowerBIDataModelError('O modelo do PBIX tem blocos inválidos.')
      for (let thread = 0; thread < threads; thread += 1) {
        const decompress = createStream()
        for (let chunk = 0; chunk < perThread; chunk += 1) yield next(decompress)
      }
    }
    return
  }
  throw new PowerBIDataModelError('A compressão do modelo deste PBIX não é reconhecida.')
}

interface Range { offset: number; size: number }

/** Copia somente os intervalos pedidos e para assim que o último termina. */
function readRanges(dataModel: DataModelBytes, ranges: Range[]): Uint8Array[] {
  const targets = ranges.map((range) => new Uint8Array(range.size))
  const end = Math.max(...ranges.map((range) => range.offset + range.size))
  let position = 0
  for (const chunk of decompressed(dataModel)) {
    ranges.forEach((range, index) => {
      const from = Math.max(range.offset, position)
      const to = Math.min(range.offset + range.size, position + chunk.byteLength)
      if (from < to) targets[index]!.set(chunk.subarray(from - position, to - position), from - range.offset)
    })
    position += chunk.byteLength
    if (position >= end) return targets
  }
  throw new PowerBIDataModelError('O índice do modelo aponta para fora do arquivo.')
}

function xmlValue(xml: string, tag: string) {
  return new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1]?.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&amp;', '&')
}

function xmlRange(xml: string, offsetTag: string, sizeTag: string, limit: number): Range {
  const offset = Number(xmlValue(xml, offsetTag))
  const size = Number(xmlValue(xml, sizeTag))
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size <= 0) throw new PowerBIDataModelError('O índice do modelo não pôde ser lido.')
  if (size > limit) throw new PowerBIDataModelError('O catálogo de metadados deste modelo é grande demais.')
  return { offset, size }
}

const xmlItems = (xml: string) => [...xml.matchAll(/<BackupFile>([\s\S]*?)<\/BackupFile>/g)].map((match) => match[1]!)

/** Começo do que fica no lugar do modelo que não pôde ser lido em um PBIX grande; o motivo vem em seguida (ver powerbi-package.ts). */
export const UNREAD_MODEL = 'modelo não lido: '

const isCatalog = (start: Uint8Array) => new TextDecoder('latin1').decode(start) === 'SQLite format 3'

/** Extrai o banco SQLite de metadados do backup, sem manter dados das tabelas em memória. */
export function readMetadataDatabase(dataModel: DataModelBytes): Uint8Array {
  // De um PBIX muito grande chega só o catálogo, já separado dos dados (ver powerbi-package.ts).
  if (isCatalog(dataModel.subarray(0, Math.min(15, dataModel.byteLength)))) return dataModel.subarray(0, dataModel.byteLength)
  const note = new TextDecoder().decode(dataModel.subarray(0, Math.min(1000, dataModel.byteLength)))
  if (note.startsWith(UNREAD_MODEL)) throw new PowerBIDataModelError(note.slice(UNREAD_MODEL.length))
  const [page] = readRanges(dataModel, [{ offset: 0, size: HEADER_PAGE }])
  const start = page![0] === 0xff && page![1] === 0xfe ? 2 : 0
  if (!utf16(page!.subarray(start, 72)).startsWith(STREAM_STORAGE)) throw new PowerBIDataModelError('O modelo do PBIX não tem o cabeçalho esperado.')
  const header = utf16(page!.subarray(72))
  // Com ErrorCode, cada arquivo termina com quatro bytes de verificação.
  const trailer = xmlValue(header, 'ErrorCode') === 'true' ? 4 : 0
  if (xmlValue(header, 'EncryptionFlag') === 'true') throw new PowerBIDataModelError('O modelo deste PBIX está criptografado e não pode ser lido.')
  if (xmlValue(header, 'ApplyCompression') === 'true') throw new PowerBIDataModelError('O modelo deste PBIX usa uma segunda compressão ainda não suportada.')

  const [directoryBytes] = readRanges(dataModel, [xmlRange(header, 'm_cbOffsetHeader', 'DataSize', MAX_DIRECTORY_BYTES)])
  // O diretório costuma ser UTF-8, mas o cabeçalho e o log são UTF-16.
  const text = (bytes: Uint8Array) => bytes[0] === 0xff || bytes[1] === 0 ? utf16(bytes) : new TextDecoder().decode(bytes)
  const files = xmlItems(text(directoryBytes!))
  const log = files.at(-1)
  if (!log) throw new PowerBIDataModelError('O índice do modelo está vazio.')
  const [logBytes] = readRanges(dataModel, [xmlRange(log, 'm_cbOffsetHeader', 'Size', MAX_DIRECTORY_BYTES)])
  const entry = xmlItems(text(logBytes!.subarray(0, logBytes!.byteLength - trailer))).find((item) => /(?:^|\\)metadata\.sqlitedb$/i.test(xmlValue(item, 'Path') || ''))
  const storagePath = entry && xmlValue(entry, 'StoragePath')
  const stored = storagePath && files.find((item) => xmlValue(item, 'Path') === storagePath)
  if (!stored) throw new PowerBIDataModelError('O modelo deste PBIX não contém o catálogo de metadados.')
  const [database] = readRanges(dataModel, [xmlRange(stored, 'm_cbOffsetHeader', 'Size', MAX_METADATA_BYTES)])
  const content = database!.subarray(0, database!.byteLength - trailer)
  if (!isCatalog(content.subarray(0, 15))) throw new PowerBIDataModelError('O catálogo de metadados do PBIX não pôde ser lido.')
  return content
}

export type MetadataRow = Record<string, string | number | null>

/** Abre o catálogo em memória e entrega linhas por tabela; tabelas ausentes em versões antigas viram lista vazia. */
export function openMetadata(database: Uint8Array): { rows(table: string): MetadataRow[]; close(): void } {
  let connection: Database
  try { connection = new SQL.Database(database) } catch { throw new PowerBIDataModelError('O catálogo de metadados do PBIX não pôde ser aberto.') }
  const available = new Set<string>()
  try {
    for (const [name] of connection.exec("SELECT name FROM sqlite_master WHERE type = 'table'")[0]?.values || []) available.add(String(name))
  } catch { throw new PowerBIDataModelError('O catálogo de metadados do PBIX está corrompido.') }
  return {
    rows(table) {
      if (!available.has(table)) return []
      let result
      try { result = connection.exec(`SELECT * FROM [${table}] ORDER BY ID`)[0] } catch { throw new PowerBIDataModelError('O catálogo de metadados do PBIX está corrompido.') }
      return result ? result.values.map((values) => Object.fromEntries(result.columns.map((column, index) => {
        const value = values[index]
        return [column, typeof value === 'string' || typeof value === 'number' ? value : null]
      }))) : []
    },
    close: () => connection.close(),
  }
}
