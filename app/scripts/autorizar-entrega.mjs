// A pessoa autoriza uma vez, no terminal dela, e o ciclo segue sem perguntar a cada passo.
//   npm run entrega:autorizar
// Vale para um relatório, para os arquivos como estão hoje, por 7 dias e por um número de rodadas.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, parse, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'

export const RAIZ = resolve(import.meta.dirname, '../..')
export const arquivoDoMandato = (raiz) => join(raiz, 'artifacts/entrega/mandato.json')
const DIAS = 7, EXTENSOES = new Set(['.pbix', '.pbit', '.bim', '.tmdl', '.zip'])
export const resumo = (arquivo) => createHash('sha256').update(readFileSync(arquivo)).digest('hex')

/** Os relatórios da pasta entrada, com o mesmo código que o kit dá a cada um. */
export function relatoriosDaEntrada(raiz) {
  const pasta = join(raiz, 'kit-databricks/entrada'), achados = new Map()
  if (!existsSync(pasta)) return []
  const serve = (nome) => EXTENSOES.has(extname(nome).toLowerCase())
  for (const e of readdirSync(pasta, { withFileTypes: true }).sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1)) {
    const nome = e.isDirectory() ? e.name : parse(e.name).name
    const arquivos = e.isDirectory() ? readdirSync(join(pasta, e.name)).filter(serve).sort().map((n) => `${e.name}/${n}`) : serve(e.name) ? [e.name] : []
    if (!arquivos.length) continue
    const base = nome.replace(/[^\p{L}\p{M}\p{Nd}\p{Pc}-]+/gu, '-').replace(/^-+|-+$/g, '') || 'relatorio'
    let id = base
    for (let n = 2; achados.has(id); n++) id = `${base}-${n}`
    achados.set(id, { id, nome, arquivos })
  }
  return [...achados.values()]
}

/** A autorização, se ainda vale. Se não, `falta` diz por quê, sem nomes. */
export function lerMandato(raiz, agora = new Date()) {
  const arquivo = arquivoDoMandato(raiz), falta = (texto) => ({ falta: `${texto} Rode no seu terminal, na pasta app: npm run entrega:autorizar` })
  if (!existsSync(arquivo)) return falta('Ainda não há autorização para o ciclo.')
  let m
  try { m = JSON.parse(readFileSync(arquivo, 'utf8')) } catch { return falta('A autorização está estragada.') }
  if (m.versao !== 1 || !m.relatorio || !m.arquivos?.length) return falta('A autorização é de outra versão.')
  if (!(new Date(m.validoAte) > agora)) return falta('A autorização venceu.')
  for (const a of m.arquivos) {
    const caminho = join(raiz, 'kit-databricks/entrada', a.nome)
    if (!existsSync(caminho) || resumo(caminho) !== a.sha256) return falta('Um arquivo do relatório mudou depois da autorização.')
  }
  return { mandato: m }
}

export function gravarMandato(raiz, relatorio, { rodadas, formulas }, agora = new Date()) {
  const mandato = { versao: 1, criadoEm: agora.toISOString(), validoAte: new Date(agora.getTime() + DIAS * 86_400_000).toISOString(), relatorio: relatorio.id, arquivos: relatorio.arquivos.map((nome) => ({ nome, sha256: resumo(join(raiz, 'kit-databricks/entrada', nome)) })), rodadas, formulas }
  const arquivo = arquivoDoMandato(raiz)
  mkdirSync(dirname(arquivo), { recursive: true })
  writeFileSync(arquivo, `${JSON.stringify(mandato, null, 1)}\n`)
  return mandato
}

async function principal() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Esta autorização é dada por uma pessoa, em um terminal dela. Um agente não pode responder no lugar.')
  const itens = relatoriosDaEntrada(RAIZ)
  if (!itens.length || !existsSync(join(RAIZ, 'kit-databricks/escolhas.json'))) throw new Error('Antes, abra kit-databricks\\INICIAR.cmd uma vez, escolha o relatório e responda às telas. O ciclo repete essas respostas.')
  const leitor = createInterface({ input: process.stdin, output: process.stdout })
  const sim = async (texto, padrao) => { const r = (await leitor.question(`${texto} ${padrao ? '[S/n]' : '[s/N]'} `)).trim().toLowerCase(); return r ? r.startsWith('s') : padrao }
  try {
    console.log(`Você autoriza uma vez. Depois, o agente converte, compara com o original e corrige, em ciclo, sem perguntar a cada passo.\n`)
    itens.forEach((r, i) => console.log(`  ${i + 1}. ${r.nome} (${r.arquivos.join(', ')})`))
    const n = itens.length === 1 ? 1 : Number(await leitor.question('\nQual relatório? '))
    const relatorio = itens[n - 1]
    if (!relatorio) throw new Error('Número fora da lista. Nada foi gravado.')
    if (!await sim(`\n"${relatorio.nome}": é este o arquivo que vale, igual ao publicado hoje?`, false)) throw new Error('Troque o arquivo pelo INICIAR.cmd e autorize de novo. Nada foi gravado.')
    const rodadas = Number((await leitor.question('Quantas vezes o kit pode rodar, de 1 a 20? Cada uma lê o Power BI e liga o SQL warehouse, que tem custo. [5] ')).trim() || 5)
    if (!Number.isInteger(rodadas) || rodadas < 1 || rodadas > 20) throw new Error('O número vai de 1 a 20. Nada foi gravado.')
    console.log('\nPara corrigir o conversor, o agente precisa da forma do cálculo. Exemplo do que ele veria:\n  DIVIDE([Medida1], CALCULATE([Medida1], ALL(\'Tabela1\')))\nNomes, textos e números saem trocados. A forma da fórmula pode ir para o serviço do agente.')
    const formulas = await sim('A empresa permite isso?', false)
    console.log(`
O que fica autorizado, por ${DIAS} dias ou até o arquivo mudar:
  - abrir o kit até ${rodadas} vez(es), com as suas últimas respostas e a sua conta, só para ler;
  - corrigir o conversor e o kit neste computador, com testes de dados fictícios;
  - ${formulas ? 'ver fórmulas com nomes, textos e números trocados.' : 'trabalhar sem ver nenhuma fórmula. Ele vai precisar mais de você.'}
O que continua dependendo de você: criar algo no Databricks, publicar no Power BI, enviar código, tirar algo do escopo e dar o aceite.
`)
    if ((await leitor.question('Para confirmar, digite AUTORIZO: ')).trim() !== 'AUTORIZO') throw new Error('Não autorizado. Nada foi gravado.')
    gravarMandato(RAIZ, relatorio, { rodadas, formulas })
    console.log('\nPronto. Abra o agente e peça: Use a skill /conduzir-entrega no modo autônomo.\nPara cancelar a qualquer momento, apague artifacts/entrega/mandato.json.')
  } finally { leitor.close() }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) principal().catch((e) => { console.error(e.message); process.exitCode = 1 })
