// Substitui createHash do Node no navegador, com o mesmo resultado.
import { md5 } from '@noble/hashes/legacy.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

export function createHash(nome: string) {
  const conta = ({ md5, sha256 } as Record<string, (b: Uint8Array) => Uint8Array>)[nome]
  if (!conta) throw new Error(`Resumo não previsto: ${nome}`)
  const partes: Uint8Array[] = []
  const api = {
    update(valor: string | Uint8Array) { partes.push(typeof valor === 'string' ? new TextEncoder().encode(valor) : valor); return api },
    digest(_formato?: string) {
      const tudo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0))
      let posicao = 0
      for (const p of partes) { tudo.set(p, posicao); posicao += p.length }
      return bytesToHex(conta(tudo))
    },
  }
  return api
}
