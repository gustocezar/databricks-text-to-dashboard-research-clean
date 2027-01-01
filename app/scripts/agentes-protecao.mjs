// Mostra e troca a proteção dos agentes (hooks do Copilot CLI e do Claude Code). Guia: docs/PROTECAO-DOS-AGENTES.md
//   npm run agentes:protecao                                  mostra o estado e pergunta
//   npm run agentes:protecao -- sem | protecao | completo     troca direto
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const OPCOES = {
  sem: 'Sem nada: nenhum hook roda nesta cópia do projeto',
  protecao: 'Só proteção: bloqueia ou pergunta, sem gravar nada',
  completo: 'Proteção e rastro mínimo: também anota data, gate, skill e resultado',
}

const arquivos = (raiz) => ({ local: join(raiz, '.claude', 'settings.local.json'), pasta: join(raiz, 'artifacts', 'agentes') })

function lerLocal(caminho) {
  if (!existsSync(caminho)) return {}
  try {
    const valor = JSON.parse(readFileSync(caminho, 'utf8').replace(/^\uFEFF/, ''))
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) return valor
  } catch { /* tratado abaixo */ }
  throw new Error('.claude/settings.local.json não é um JSON válido. Corrija o arquivo; nada foi alterado.')
}

export function estado(raiz) {
  const { local, pasta } = arquivos(raiz), modo = join(pasta, 'modo.txt')
  if (lerLocal(local).disableAllHooks === true) return 'sem'
  return existsSync(modo) && readFileSync(modo, 'utf8').trim() === 'protecao' ? 'protecao' : 'completo'
}

export function trocar(raiz, opcao) {
  if (!Object.hasOwn(OPCOES, opcao)) throw new Error(`Opção desconhecida. Use ${Object.keys(OPCOES).join(', ')}.`)
  const { local, pasta } = arquivos(raiz), atual = lerLocal(local)
  if (opcao === 'sem') writeFileSync(local, JSON.stringify({ ...atual, disableAllHooks: true }, null, 2) + '\n')
  else {
    if ('disableAllHooks' in atual) { const resto = { ...atual }; delete resto.disableAllHooks; writeFileSync(local, JSON.stringify(resto, null, 2) + '\n') }
    mkdirSync(pasta, { recursive: true })
    writeFileSync(join(pasta, 'modo.txt'), opcao + '\n')
  }
  return estado(raiz)
}

async function principal() {
  const raiz = fileURLToPath(new URL('../../', import.meta.url)), nomes = Object.keys(OPCOES)
  let opcao = process.argv[2]
  if (!opcao) {
    console.log(`Agora: ${OPCOES[estado(raiz)]}.`)
    const { pasta } = arquivos(raiz)
    if (existsSync(pasta) && readdirSync(pasta).some((nome) => nome.startsWith('rastro-'))) console.log('Rastro: artifacts/agentes (fica neste computador, fora do Git).')
    nomes.forEach((nome, i) => console.log(`  ${i + 1}. ${OPCOES[nome]}`))
    if (!process.stdin.isTTY) return
    const leitor = createInterface({ input: process.stdin, output: process.stdout })
    const resposta = (await leitor.question('Número da opção, ou Enter para manter: ')).trim()
    leitor.close()
    if (!resposta) return
    opcao = nomes[Number(resposta) - 1] ?? resposta
  }
  console.log(`Pronto: ${OPCOES[trocar(raiz, opcao)]}.\nFeche o agente e abra de novo na raiz do projeto para valer.`)
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) principal().catch((erro) => { console.error(erro.message); process.exitCode = 1 })
