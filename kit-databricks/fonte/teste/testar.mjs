// Roda o kit de ponta a ponta, respondendo às telas, com a Loja Fictícia e serviços simulados neste computador, uma vez por situação, e confere o resultado.
// Não faz login nem acessa nenhum serviço de verdade. O kit testado é uma cópia; nada é gravado nesta pasta.
// Uso: node testar.mjs [situação...]   Variáveis: POWERSHELL, NAVEGADOR, GUARDAR=1 (não apaga a pasta e guarda uma foto de cada tela) e SPARK (endereço do spark.py, para regravar as respostas).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { conectar, navegadorDeTeste, responder } from './robo.mjs'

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
  nenhuma: { rotas: TUDO, perguntas: 100, contem: ['loja/1-visoes-base.sql', "is_account_group_member('Vendas Sul')"] },
  valor: { rotas: [[5, 63, 0], [22, 0, 0], [4, 0, 18]] },
  genie: { rotas: [[68, 0, 0], [22, 0, 0], [0, 4, 18]] },
  // Cria as visões e a Genie. A Genie nova fica guardada; a permissão de criar, não.
  criar: { rotas: PARTE, escolhas: (d) => d.genies.loja === 'genie1' && !('criarVisoes' in d) },
  'sem-visoes': { rotas: [[68, 0, 0], [0, 0, 22], [0, 0, 22]] },
  // O login recusado aparece na tela, e dá para seguir sem o Databricks.
  login: { rotas: [[0, 0, 68], [0, 0, 22], [0, 0, 22]], texto: 'O Databricks recusou o login', sem: 'sql/statements' },
  'sem-permissao': { texto: 'não tem permissão de leitura e gravação no modelo', arquivo: 'loja/pedido-ao-administrador.md', sem: 'oidc' },
  'sem-area': { texto: 'Não encontrei a área "Loja Teste"', sem: 'oidc' },
  // Sem a área, a pessoa cola o endereço do relatório: primeiro errado, depois certo.
  endereco: { rotas: PARTE, telas: ['Onde está publicado', 'Onde está publicado', 'Tudo certo?', 'Tudo certo?'] },
  'modelo-em-arquivo': { rotas: PARTE, sem: 'getDefinition' },
  // O Fabric recusa, e a pessoa escolhe na tela o arquivo que o administrador mandou.
  'modelo-pela-tela': { rotas: PARTE, telas: ['não foi entregue'], entrada: 'loja/modelo da região.bim' },
  'sem-endereco': { rotas: [[0, 0, 68], [0, 0, 22], [0, 0, 22]], texto: 'As medidas foram convertidas, mas os números não foram comparados', sem: 'executeQueries' },
  // O modelo que vem dentro do exemplo tem os dados digitados, sem Databricks: nada pode ser convertido, e o kit precisa dizer isso.
  'origem-fora-do-databricks': { rotas: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], texto: 'Nenhuma consulta pôde ser convertida', sem: 'executeQueries' },
  'pasta-vazia': { rotas: PARTE },
  // A conta não pode listar nada: tudo é digitado, e um código errado é recusado na tela.
  'sem-listas': { rotas: PARTE, telas: ['Como comparar no Databricks', 'Como comparar no Databricks'] },
  // Segunda vez: as telas já vêm preenchidas, e é só confirmar.
  'segunda-vez': { rotas: PARTE },
  'escolhas-estragadas': { rotas: PARTE, texto: 'As escolhas da última vez não puderam ser lidas' },
  alterado: { texto: 'Arquivo alterado ou ausente: painel/databricks.html', saida: 1 },
}
const ENDERECO = `https://app.powerbi.com/groups/${MODELO}/reports/${MODELO}/pagina?experience=power-bi`

/** O que a pessoa responde em cada tela. */
function respostas(situacao, porta, pasta) {
  const conferir = (certo, texto) => { if (!certo) throw new Error(texto) }
  const pular = { 'sem-endereco': 'Seguir sem comparar os números', 'origem-fora-do-databricks': 'Seguir sem comparar os números', 'sem-area': 'Pular este relatório' }[situacao]
  return {
    'Quais relatórios?': async (r, vez) => {
      if (situacao === 'pasta-vazia' && !vez) { await r.arquivo(join(pasta, 'loja.pbix')); return }
      conferir(await r.valor('loja') === true, 'o relatório não veio marcado')
      await r.clicar('Continuar')
    },
    'Onde está publicado': async (r, vez, e) => {
      if (pular) { await r.clicar(pular); return }
      if (vez) conferir(e.alerta.includes('não foi reconhecido'), `faltou o aviso do endereço errado: ${e.alerta}`)
      await r.preencher('Endereço do relatório', vez ? ENDERECO : 'https://app.powerbi.com/groups/me/reports/x')
      await r.clicar('Continuar')
    },
    'não foi entregue': (r) => situacao === 'modelo-pela-tela' ? r.arquivo(join(pasta, 'modelo da região.bim')) : r.clicar('Pular este relatório'),
    'Comparar com o Databricks?': async (r, vez, e) => {
      if (situacao === 'login' && vez) { conferir(e.alerta.includes('recusou o login'), 'a recusa do login não apareceu na tela'); await r.clicar('Seguir sem o Databricks'); return }
      if (situacao === 'segunda-vez') conferir(await r.valor('Endereço do Databricks') === `http://127.0.0.1:${porta}`, 'o endereço não veio preenchido')
      // Colado de uma página qualquer do Databricks, com o resto do endereço.
      else await r.preencher('Endereço do Databricks', `http://127.0.0.1:${porta}/sql/editor?o=1`)
      await r.clicar('Entrar no Databricks')
    },
    'Como comparar no Databricks?': async (r, vez, e) => {
      conferir(await r.valor('Criar as visões') === false, 'criar visões veio ligado')
      if (situacao === 'segunda-vez') { conferir(await r.valor('SQL warehouse') === 'abc123' && await r.valor('Esquema das visões') === 'power_bi' && await r.valor('Genie') === 'genie1', 'as escolhas não vieram preenchidas'); await r.clicar('Continuar'); return }
      if (situacao === 'sem-listas') {
        if (vez) conferir(e.alerta.includes('SQL warehouse'), `faltou o aviso do código errado: ${e.alerta}`)
        for (const [lista, campo, valor] of [['SQL warehouse', 'Código do SQL warehouse', vez ? 'abc123' : "x' OR 1"], ['Catálogo das visões', 'Nome do catálogo', 'loja_ficticia'], ['Esquema das visões', 'Nome do esquema', 'power_bi'], ['Genie', 'Código do espaço', 'genie1']]) {
          await r.escolher(lista, 'Outro'); await r.preencher(campo, valor)
          if (campo === 'Nome do catálogo') await new Promise((ok) => setTimeout(ok, 1500))
        }
      } else {
        conferir(!e.texto.includes('information_schema') && !/^system$/m.test(e.texto), 'apareceu um catálogo do sistema')
        await r.escolher('SQL warehouse', 'Pequeno (ligado)'); await r.escolher('Catálogo das visões', 'loja_ficticia'); await r.escolher('Esquema das visões', 'power_bi')
        await r.escolher('Genie', situacao === 'criar' ? 'Criar um espaço novo' : 'Loja')
        if (situacao === 'criar') await r.preencher('Criar as visões', true)
        await r.preencher('Grupo do papel Regional Sul', 'Vendas Sul')
      }
      await r.preencher('Máximo de perguntas', String(situacoes[situacao].perguntas ?? 4))
      await r.clicar('Continuar')
    },
    'Tudo certo?': async (r, vez, e) => {
      conferir(situacao === 'criar' ? e.texto.includes('visões novas em loja_ficticia.power_bi') : e.texto.includes('Nada. Só leitura.'), 'o resumo não diz o que será gravado')
      await r.clicar(situacao === 'endereco' && !vez ? 'Voltar' : 'Começar')
    },
  }
}

const portaLivre = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
function preparar(kit, situacao, porta) {
  // Um a um: a cópia de pastas do Node 22 no Windows erra quando o destino tem acento.
  mkdirSync(join(kit, 'painel'))
  for (const p of [...readdirSync(join(fonte, 'painel')).map((n) => `painel/${n}`), 'homologar.ps1', 'INTEGRIDADE.json']) copyFileSync(join(fonte, p), join(kit, p))
  const pasta = join(kit, 'entrada/loja')
  mkdirSync(pasta, { recursive: true })
  writeFileSync(join(situacao === 'pasta-vazia' ? kit : pasta, 'loja.pbix'), ['sem-endereco', 'origem-fora-do-databricks'].includes(situacao) ? inteiro : ligado())
  if (['modelo-em-arquivo', 'sem-endereco'].includes(situacao)) copyFileSync(join(aqui, 'dados/model.bim'), join(pasta, 'model.bim'))
  if (situacao === 'modelo-pela-tela') copyFileSync(join(aqui, 'dados/model.bim'), join(kit, 'modelo da região.bim'))
  if (situacao === 'alterado') writeFileSync(join(kit, 'painel/databricks.html'), 'outro')
  if (situacao === 'pasta-vazia') rmSync(pasta, { recursive: true })
  if (situacao === 'segunda-vez') writeFileSync(join(kit, 'escolhas.json'), JSON.stringify({ relatorios: {}, databricks: { endereco: `http://127.0.0.1:${porta}`, warehouse: 'abc123', catalogo: 'loja_ficticia', esquema: 'power_bi', gruposPorPapel: {}, grupoAcessoTotal: '', genies: { loja: 'genie1' }, maximoDeConsultas: 400, maximoDePerguntas: 4, criarVisoes: true } }))
  if (situacao === 'escolhas-estragadas') writeFileSync(join(kit, 'escolhas.json'), '{"databricks": ')
}

const EDGE = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((p) => join(p, 'Microsoft/Edge/Application/msedge.exe')).find(existsSync)
async function rodar(kit, porta, situacao, falhas) {
  const portaNavegador = await portaLivre(), navegador = navegadorDeTeste(kit, process.env.NAVEGADOR || EDGE, portaNavegador)
  // O módulo de login de mentira vem antes dos módulos do Windows PowerShell; os do PowerShell 7 ficam de fora.
  const modulos = [join(aqui, 'modulos'), ...(windows ? [join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/Modules'), join(process.env.ProgramFiles, 'WindowsPowerShell/Modules')] : [])]
  const argumentos = ['-NoProfile', '-File', join(kit, 'homologar.ps1'), '-Api', `http://127.0.0.1:${porta}`, '-ApiFabric', `http://127.0.0.1:${porta}`, '-IntervaloMs', '0', '-Navegador', navegador]
  // OS vazio impede que o relatório pronto seja aberto na tela.
  const processo = spawn(process.env.POWERSHELL || (windows ? 'powershell.exe' : 'pwsh'), argumentos, { env: { ...(windows ? {} : { LC_ALL: 'C.UTF-8' }), ...process.env, PSModulePath: modulos.join(delimiter), OS: 'teste' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let texto = ''
  for (const canal of [processo.stdout, processo.stderr]) canal.on('data', (b) => { texto += b.toString('utf8').replace(/^.*:ERROR:.*\r?\n/gm, '') })
  const prazo = setTimeout(() => processo.kill(), 240_000)
  let vivo = true
  const fim = new Promise((ok) => {
    const acabar = (codigo, erro = '') => { vivo = false; clearTimeout(prazo); ok({ codigo, texto: texto + erro }) }
    processo.on('error', (e) => acabar(-1, e.message)).on('close', (codigo) => acabar(codigo))
  })
  const vistas = [], robo = await conectar(portaNavegador, () => vivo)
  if (robo) {
    processo.on('exit', () => { void robo.fechar() })
    const telas = respostas(situacao, porta, kit)
    if (process.env.GUARDAR) for (const [nome, fazer] of Object.entries(telas)) telas[nome] = async (r, vez, e) => { await r.foto(join(kit, `tela-${vistas.length}.png`)); await fazer(r, vez, e) }
    await responder(robo, telas, () => vivo, vistas).catch(async (e) => { falhas.push(`${e.message}\n  tela: ${JSON.stringify(await robo.estado())}`); return robo.fechar().then(() => { processo.kill() }) })
  }
  const saida = await fim
  await robo?.fechar()
  for (const nome of situacoes[situacao].telas ?? []) { const achada = vistas.findIndex((v) => v.includes(nome)); if (achada < 0) falhas.push(`não passou pela tela "${nome}"`); else vistas.splice(achada, 1) }
  return saida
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
  const { codigo, texto } = await rodar(kit, porta, nome, falhas)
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
  if (espera.entrada && !existsSync(join(kit, 'entrada', espera.entrada))) falhas.push(`faltou entrada/${espera.entrada}`)
  if (espera.contem && !ler(espera.contem[0]).includes(espera.contem[1])) falhas.push(`${espera.contem[0]} sem ${espera.contem[1]}`)
  const guardado = existsSync(join(kit, 'escolhas.json')) ? readFileSync(join(kit, 'escolhas.json'), 'utf8') : ''
  if (/ficticio/.test(guardado)) falhas.push('guardou um código de acesso')
  if (espera.escolhas && !espera.escolhas(JSON.parse(guardado).databricks)) falhas.push(`escolhas guardadas erradas: ${guardado}`)
  if (espera.arquivo && !ler(espera.arquivo)) falhas.push(`faltou o arquivo ${espera.arquivo}`)
  if (espera.sem && chamadas.some((c) => c.includes(espera.sem))) falhas.push(`fez uma chamada que não devia: ${espera.sem}`)
  if (espera.saida && chamadas.length) falhas.push('chamou um serviço depois de um problema que devia parar tudo')
  console.log(`${falhas.length ? 'FALHOU' : 'ok'} ${nome}`, rotas ? JSON.stringify(rotas) : '')
  if (falhas.length) { erros++; console.log(falhas.map((f) => `  - ${f}`).join('\n'), `\n${texto}`) }
  if (process.env.GUARDAR) { console.log(kit); continue }
  rmSync(kit, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
process.exitCode = erros ? 1 : 0
