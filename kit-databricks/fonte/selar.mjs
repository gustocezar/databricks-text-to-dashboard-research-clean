// Grava INTEGRIDADE.json com o resumo de cada arquivo da página e põe o resumo dele em homologar.ps1. Rodar por último, antes de assinar.
// Uso: node kit-databricks/fonte/selar.mjs
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const resumo = (b) => createHash('sha256').update(b).digest('hex')

export function selar(kit) {
  const itens = readdirSync(join(kit, 'painel')).sort().map((n) => ({ arquivo: `painel/${n}`, sha256: resumo(readFileSync(join(kit, 'painel', n))) }))
  const lista = `${JSON.stringify(itens, null, 1)}\n`
  const script = join(kit, 'homologar.ps1'), texto = readFileSync(script, 'utf8'), lugar = /^\$selo = '[0-9a-f]*'/m
  if (!lugar.test(texto)) throw new Error('homologar.ps1 sem o lugar do selo')
  writeFileSync(join(kit, 'INTEGRIDADE.json'), lista)
  writeFileSync(script, texto.replace(lugar, `$selo = '${resumo(lista)}'`))
  return itens.length
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(selar(resolve(import.meta.dirname, '..')), 'arquivos selados')
