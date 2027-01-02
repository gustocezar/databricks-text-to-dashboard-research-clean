import test from 'node:test'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { strToU8, zipSync } from 'fflate'
import { analyzePowerBIArchive, PowerBIImportError } from './powerbi'
import { analyzePowerBIInWorker } from './powerbi-analysis'

const modelo = (tabelas: number) => zipSync({
  DataModelSchema: strToU8(JSON.stringify({ model: { name: 'Sintético', tables: Array.from({ length: tabelas }, (_, index) => ({
    name: `Tabela ${index}`,
    columns: Array.from({ length: 40 }, (_, column) => ({ name: `Coluna ${column}`, dataType: 'string' })),
    measures: [{ name: `Medida ${index}`, expression: `SUM('Tabela ${index}'[Coluna 1])` }],
  })) } })),
})
const comCodigo = (code: string) => (error: unknown) => error instanceof PowerBIImportError && error.code === code

test('análise em thread separada devolve o mesmo resultado e preserva os erros previstos', async () => {
  const esperado = analyzePowerBIArchive(modelo(2), 'vendas.pbit')
  const recebido = await analyzePowerBIInWorker(modelo(2), 'vendas.pbit')
  assert.deepEqual(recebido.model, esperado.model)
  assert.deepEqual(recebido.summary, esperado.summary)
  await assert.rejects(analyzePowerBIInWorker(strToU8('not-a-zip'), 'relatorio.pbix'), comCodigo('POWERBI_ARCHIVE_INVALID'))
})

test('análise grande não bloqueia o servidor', async () => {
  const entrada = modelo(4_000)
  const inicioDireto = performance.now()
  analyzePowerBIArchive(entrada.slice(), 'grande.pbit')
  const direto = performance.now() - inicioDireto
  let maiorPausa = 0
  let anterior = performance.now()
  const relogio = setInterval(() => { const agora = performance.now(); maiorPausa = Math.max(maiorPausa, agora - anterior); anterior = agora }, 5)
  try { await analyzePowerBIInWorker(entrada, 'grande.pbit') } finally { clearInterval(relogio) }
  assert.ok(maiorPausa < direto, `Pausa de ${maiorPausa} ms; a análise direta levou ${direto} ms.`)
})

test('tempo limite interrompe a análise e libera a vaga para as próximas', async () => {
  // O prazo só começa com a thread pronta, então o arquivo precisa ser grande para estourar 1 ms.
  const grande = modelo(4_000)
  await Promise.all(Array.from({ length: 3 }, () => assert.rejects(analyzePowerBIInWorker(grande.slice(), 'vendas.pbit', 1), comCodigo('POWERBI_ANALYSIS_TIMEOUT'))))
  assert.equal((await analyzePowerBIInWorker(modelo(1), 'vendas.pbit')).summary.tables, 1)
})

test('tamanho falsificado no cabeçalho ZIP não aumenta a memória descompactada', () => {
  const pacote = zipSync({ DataModelSchema: strToU8(`{"model":{"name":"${'x'.repeat(20 * 1024 * 1024)}"}}`) }, { level: 9 })
  const visao = new DataView(pacote.buffer, pacote.byteOffset, pacote.byteLength)
  for (let index = 0; index < pacote.length - 28; index += 1) if (visao.getUint32(index, true) === 0x02014b50) visao.setUint32(index + 24, 10, true)
  // Só os 10 bytes declarados são extraídos, então o modelo não chega a ser lido.
  assert.throws(() => analyzePowerBIArchive(pacote, 'falso.pbit'), comCodigo('POWERBI_DEFINITION_NOT_FOUND'))
})
