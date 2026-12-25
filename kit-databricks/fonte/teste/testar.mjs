// Roda o kit de ponta a ponta com a Loja Fictícia e serviços simulados neste computador, uma vez por situação, e confere o resultado.
// Não faz login nem acessa nenhum serviço de verdade. O kit testado é uma cópia; nada é gravado nesta pasta.
// Uso: node testar.mjs [situação...]   Variáveis: POWERSHELL, NAVEGADOR, GUARDAR=1 (não apaga a pasta) e SPARK (endereço do spark.py, para regravar as respostas).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'

const aqui = import.meta.dirname, fonte = resolve(aqui, '../..'), app = resolve(fonte, '../app'), windows = process.platform === 'win32'
const { unzipSync, zipSync, strToU8 } = createRequire(join(app, 'package.json'))('fflate')
const inteiro = readFileSync(join(app, 'fixtures/powerbi-pbix/LojaFicticia.pbix'))
const MODELO = '33333333-3333-4333-8333-333333333333'

/** O exemplo do repositório traz o modelo dentro. Aqui ele vira um relatório ligado a um modelo publicado, como os da maioria das empresas. */
function ligado() {
  const { DataModel: _, ...partes } = unzipSync(new Uint8Array(inteiro))
  const ConnectionString = 'Data Source=powerbi://api.powerbi.com/v1.0/myorg/Loja%20Teste;Initial Catalog="Loja Fictícia";Integrated Security=ClaimsToken'
  partes.Connections = strToU8(JSON.stringify({ Version: 6, Connections: [{ Name: 'EntityDataSource', ConnectionString, ConnectionType: 'pbiServiceXmlaStyleLive', PbiModelDatabaseName: MODELO }] }))
  return zipSync(partes, { level: 0 })
}

// iguais, diferentes e não conferidas em SQL, metric view e Genie; ou o texto que o kit precisa mostrar ao parar.
const TUDO = [[68, 0, 0], [22, 0, 0], [22, 0, 0]], PARTE = [[68, 0, 0], [22, 0, 0], [4, 0, 18]]
const situacoes = {
  nenhuma: { rotas: TUDO },
  valor: { rotas: [[5, 63, 0], [22, 0, 0], [4, 0, 18]] },
  genie: { rotas: [[68, 0, 0], [22, 0, 0], [0, 4, 18]] },
  criar: { rotas: PARTE },
  'sem-visoes': { rotas: [[68, 0, 0], [0, 0, 22], [0, 0, 22]] },
  login: { rotas: [[0, 0, 68], [0, 0, 22], [0, 0, 22]], texto: 'O Databricks recusou o login' },
  'sem-permissao': { texto: 'não tem permissão de leitura e gravação no modelo', arquivo: 'loja/pedido-ao-administrador.md' },
  'sem-area': { texto: 'Não encontrei a área "Loja Teste"' },
  endereco: { rotas: PARTE, sem: 'groups?$filter' },
  'modelo-em-arquivo': { rotas: PARTE, sem: 'getDefinition' },
  'sem-endereco': { rotas: [[0, 0, 68], [0, 0, 22], [0, 0, 22]], texto: 'As medidas foram convertidas, mas os números não foram comparados', sem: 'executeQueries' },
  // O modelo que vem dentro do exemplo tem os dados digitados, sem Databricks: nada pode ser convertido, e o kit precisa dizer isso.
  'origem-fora-do-databricks': { rotas: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], texto: 'Nenhuma consulta pôde ser convertida', sem: 'executeQueries' },
  'pasta-vazia': { texto: 'A pasta entrada está vazia', saida: 1 },
  alterado: { texto: 'Arquivo alterado ou ausente: painel/databricks.html', saida: 1 },
}

const portaLivre = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
function preparar(kit, situacao, porta) {
  // Um a um: a cópia de pastas do Node 22 no Windows erra quando o destino tem acento.
  mkdirSync(join(kit, 'painel'))
  for (const p of [...readdirSync(join(fonte, 'painel')).map((n) => `painel/${n}`), 'homologar.ps1', 'INTEGRIDADE.json', 'config.exemplo.json']) copyFileSync(join(fonte, p), join(kit, p))
  const pasta = join(kit, 'entrada/loja')
  mkdirSync(pasta, { recursive: true })
  if (situacao !== 'pasta-vazia') writeFileSync(join(pasta, 'Loja.pbix'), ['sem-endereco', 'origem-fora-do-databricks'].includes(situacao) ? inteiro : ligado())
  if (['modelo-em-arquivo', 'sem-endereco'].includes(situacao)) copyFileSync(join(aqui, 'dados/model.bim'), join(pasta, 'model.bim'))
  if (situacao === 'alterado') writeFileSync(join(kit, 'painel/databricks.html'), 'outro')
  const config = JSON.parse(readFileSync(join(fonte, 'config.exemplo.json'), 'utf8')), criar = situacao === 'criar'
  if (situacao === 'endereco') config.relatorios.loja = `https://app.powerbi.com/groups/${MODELO}/reports/${MODELO}/pagina?experience=power-bi`
  Object.assign(config.databricks, { endereco: `http://127.0.0.1:${porta}`, warehouse: 'abc123', catalogo: 'loja_ficticia', esquema: 'power_bi', genie: criar ? '' : 'genie1', criarVisoes: criar, criarGenie: criar, maximoDePerguntas: situacao === 'nenhuma' ? 100 : 4 })
  writeFileSync(join(kit, 'config.json'), JSON.stringify(config, null, 2))
}

function rodar(kit, porta) {
  // O módulo de login de mentira vem antes dos módulos do Windows PowerShell; os do PowerShell 7 ficam de fora.
  const modulos = [join(aqui, 'modulos'), ...(windows ? [join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/Modules'), join(process.env.ProgramFiles, 'WindowsPowerShell/Modules')] : [])]
  const argumentos = ['-NoProfile', '-File', join(kit, 'homologar.ps1'), '-Api', `http://127.0.0.1:${porta}`, '-ApiFabric', `http://127.0.0.1:${porta}`, '-IntervaloMs', '0', ...(process.env.NAVEGADOR ? ['-Navegador', process.env.NAVEGADOR] : [])]
  // OS vazio impede que o relatório pronto seja aberto na tela.
  const processo = spawn(process.env.POWERSHELL || (windows ? 'powershell.exe' : 'pwsh'), argumentos, { env: { ...process.env, PSModulePath: modulos.join(delimiter), OS: 'teste' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let texto = ''
  for (const canal of [processo.stdout, processo.stderr]) canal.on('data', (b) => { texto += b.toString('utf8').replace(/^.*:ERROR:.*\r?\n/gm, '') })
  const prazo = setTimeout(() => processo.kill(), 240_000)
  return new Promise((ok) => {
    const fim = (codigo, erro = '') => { clearTimeout(prazo); ok({ codigo, texto: texto + erro }) }
    processo.on('error', (e) => fim(-1, e.message)).on('close', (codigo) => fim(codigo))
  })
}

// O Windows PowerShell escreve no console com a página de código do computador: os acentos não servem para comparar.
const simples = (t) => t.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, '')
const semAcentos = (t) => t.replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, '')
let erros = 0
for (const nome of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(situacoes)) {
  const espera = situacoes[nome], kit = mkdtempSync(join(tmpdir(), 'kit com espaço ')), porta = await portaLivre(), falhas = []
  if (!espera) throw new Error(`Situação desconhecida: ${nome}`)
  preparar(kit, nome, porta)
  const servidor = spawn(process.execPath, [join(aqui, 'servidor.mjs'), kit, porta, nome, join(aqui, 'dados'), ...(process.env.SPARK ? [process.env.SPARK] : [])], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((ok) => servidor.stdout.once('data', ok))
  const { codigo, texto } = await rodar(kit, porta)
  servidor.kill()
  const resultados = join(kit, 'resultados'), execucao = existsSync(resultados) ? join(resultados, readdirSync(resultados).at(-1)) : ''
  const ler = (arquivo) => existsSync(join(execucao, arquivo)) ? readFileSync(join(execucao, arquivo), 'utf8') : ''
  const chamadas = existsSync(join(kit, 'chamadas.json')) ? JSON.parse(readFileSync(join(kit, 'chamadas.json'), 'utf8')) : []
  let rotas
  if (ler('loja/evidencia.json')) {
    const { outcomes } = JSON.parse(ler('loja/evidencia.json'))
    rotas = ['sql', 'metricView', 'genie'].map((rota) => ['passed', 'divergent', 'pending'].map((estado) => outcomes.filter((o) => o.routes[rota].status === estado).length))
  }
  if (JSON.stringify(rotas) !== JSON.stringify(espera.rotas)) falhas.push(`números: esperava ${JSON.stringify(espera.rotas)}, veio ${JSON.stringify(rotas)}`)
  if (codigo !== (espera.saida ?? 0)) falhas.push(`código de saída ${codigo}`)
  const visto = texto + ler('relatorio.html').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
  if (espera.texto && !simples(visto).includes(simples(espera.texto)) && !semAcentos(visto).includes(semAcentos(espera.texto))) falhas.push(`faltou o aviso "${espera.texto}"`)
  if (espera.arquivo && !ler(espera.arquivo)) falhas.push(`faltou o arquivo ${espera.arquivo}`)
  if (espera.sem && chamadas.some((c) => c.includes(espera.sem))) falhas.push(`fez uma chamada que não devia: ${espera.sem}`)
  if (espera.saida && chamadas.length) falhas.push('chamou um serviço depois de um problema que devia parar tudo')
  console.log(`${falhas.length ? 'FALHOU' : 'ok'} ${nome}`, rotas ? JSON.stringify(rotas) : '')
  if (falhas.length) { erros++; console.log(falhas.map((f) => `  - ${f}`).join('\n'), `\n${texto}`) }
  if (process.env.GUARDAR) { console.log(kit); continue }
  rmSync(kit, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
process.exitCode = erros ? 1 : 0
