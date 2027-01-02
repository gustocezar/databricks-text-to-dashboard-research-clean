// Roda o kit de ponta a ponta, respondendo às telas, com a Loja Fictícia e serviços simulados neste computador, uma vez por situação, e confere o resultado.
// Não faz login nem acessa nenhum serviço de verdade. O kit testado é uma cópia; nada é gravado nesta pasta.
// Uso: node testar.mjs [situação...]   Variáveis: POWERSHELL, NAVEGADOR, GUARDAR=1 (não apaga a pasta e guarda uma foto de cada tela), PROJETO (pasta que recebe o projeto React e o HTML, para projeto-react.mjs) e SPARK (endereço do spark.py, para regravar as respostas).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { selar } from '../selar.mjs'
import { celula } from './powerbi-simulado.mjs'
import { conectar, navegadorDeTeste, responder } from './robo.mjs'

const aqui = import.meta.dirname, fonte = resolve(aqui, '../..'), app = resolve(fonte, '../app'), windows = process.platform === 'win32'
const { unzipSync, zipSync, strToU8, strFromU8 } = createRequire(join(app, 'package.json'))('fflate')
const inteiro = readFileSync(join(app, 'fixtures/powerbi-pbix/LojaFicticia.pbix'))
const MODELO = '33333333-3333-4333-8333-333333333333'

/** O exemplo do repositório traz o modelo dentro. Aqui ele vira um relatório ligado a um modelo publicado, como os da maioria das empresas. */
function ligado(mudar = () => {}) {
  const { DataModel: _, ...partes } = unzipSync(new Uint8Array(inteiro))
  const ConnectionString = 'Data Source=powerbi://api.powerbi.com/v1.0/myorg/Loja%20Teste;Initial Catalog="Loja Fictícia";Integrated Security=ClaimsToken'
  partes.Connections = strToU8(JSON.stringify({ Version: 6, Connections: [{ Name: 'EntityDataSource', ConnectionString, ConnectionType: 'pbiServiceXmlaStyleLive', PbiModelDatabaseName: MODELO }] }))
  mudar(partes)
  return zipSync(partes, { level: 0 })
}

/** Para a comparação da tela: um gráfico oculto que só aparece com um botão, e um tipo de visual que o HTML não desenha. */
function comBotao(partes) {
  const pasta = 'Report/definition/pages/visaoGeral/visuals', ler = (p) => JSON.parse(strFromU8(partes[p])), gravar = (p, x) => { partes[p] = strToU8(JSON.stringify(x)) }
  const canais = ler(`${pasta}/canais/visual.json`)
  gravar(`${pasta}/canaisReceita/visual.json`, { ...canais, name: 'canaisReceita', isHidden: true, position: { ...canais.position, z: 9500 }, visual: { ...canais.visual, visualType: 'clusteredBarChart' } })
  gravar(`${pasta}/mapaDeArvore/visual.json`, { ...canais, name: 'mapaDeArvore', position: { x: 24, y: 362, z: 9900, width: 300, height: 80 }, visual: { ...canais.visual, visualType: 'treemap' } })
  const container = (mode) => ({ singleVisual: { visualType: 'x', ...(mode ? { display: { mode } } : {}) } })
  gravar('Report/definition/bookmarks/barras.bookmark.json', { displayName: 'Ver em barras', name: 'barras', options: { targetVisualNames: ['canais', 'canaisReceita'], applyOnlyToTargetVisuals: true }, explorationState: { version: '1.3', activeSection: 'visaoGeral', sections: { visaoGeral: { visualContainers: { canais: container('hidden'), canaisReceita: container() } } } } })
  gravar('Report/definition/bookmarks/bookmarks.json', { items: [{ name: 'barras' }] })
}

// iguais, diferentes e não conferidas em SQL, metric view e Genie; ou o texto que o kit precisa mostrar ao parar.
const TUDO = [[94, 0, 0], [22, 0, 0], [22, 0, 0]], PARTE = [[94, 0, 0], [22, 0, 0], [4, 0, 18]]
const situacoes = {
  nenhuma: { rotas: TUDO, mapa: [4, 4, 1], perguntas: 100, contem: ['loja/1-visoes-base.sql', "is_account_group_member('Vendas Sul')"] },
  valor: { rotas: [[24, 70, 0], [22, 0, 0], [4, 0, 18]] },
  genie: { rotas: [[94, 0, 0], [22, 0, 0], [0, 4, 18]] },
  // Cria as visões e a Genie. A Genie nova fica guardada; a permissão de criar, não.
  criar: { rotas: PARTE, escolhas: (d) => d.genies.loja === 'genie1' && !('criarVisoes' in d) },
  'sem-visoes': { rotas: [[94, 0, 0], [0, 0, 22], [0, 0, 22]] },
  // O acesso ao Databricks vence duas vezes no meio, e o kit o renova sem pedir outro login.
  renovar: { rotas: PARTE, vezes: [['/oidc/v1/authorize', 1], ['/oidc/v1/token', 3]] },
  // A primeira execução para no meio do SQL. A segunda aproveita o que já foi lido e só consulta o que falta.
  retomar: { rotas: PARTE, contem: ['loja/evidencia.json', 'Parte dos resultados veio da execução anterior'], vezes: [['/executeQueries', 94]] },
  // Uma consulta recusada sozinha fica sem conferir, e as outras seguem.
  'uma-recusa': { rotas: [[93, 0, 1], [22, 0, 0], [4, 0, 18]] },
  // Uma consulta nunca termina: depois de 10 minutos o kit pede o cancelamento e segue com as outras.
  'consulta-longa': { rotas: [[93, 0, 1], [22, 0, 0], [4, 0, 18]], contem: ['loja/evidencia.json', 'a consulta passou de 10 minutos e foi cancelada'], vezes: [['/cancel', 1]] },
  // O PBIX passa do limite e traz um modelo dentro: o kit lê as páginas e pede o modelo ao serviço.
  'pbix-grande': { rotas: PARTE, contem: ['loja/evidencia.json', 'o kit leu só as páginas dele'], arquivo: 'loja/relatorio-em-html.html', texto: 'A réplica do Power BI não foi criada, porque o PBIX é grande' },
  // O login recusado aparece na tela, e dá para seguir sem o Databricks.
  login: { rotas: [[0, 0, 94], [0, 0, 22], [0, 0, 22]], texto: 'O Databricks recusou o login', sem: 'sql/statements' },
  'sem-permissao': { texto: 'não tem permissão de leitura e gravação no modelo', arquivo: 'loja/pedido-ao-administrador.md', sem: 'oidc' },
  'sem-area': { texto: 'Não encontrei a área "Loja Teste"', sem: 'oidc' },
  // Sem a área, a pessoa cola o endereço do relatório: primeiro errado, depois certo.
  endereco: { rotas: PARTE, telas: ['Onde está publicado', 'Onde está publicado', 'Tudo certo?', 'Tudo certo?'] },
  'modelo-em-arquivo': { rotas: PARTE, sem: 'getDefinition' },
  // O Fabric recusa, e a pessoa escolhe na tela o arquivo que o administrador mandou.
  'modelo-pela-tela': { rotas: PARTE, telas: ['não foi entregue'], entrada: 'loja/modelo da região.bim' },
  'sem-endereco': { mapa: [4, 0, 0], rotas: [[0, 0, 94], [0, 0, 22], [0, 0, 22]], texto: 'As medidas foram convertidas, mas os números não foram comparados', sem: 'executeQueries' },
  // O modelo que vem dentro do exemplo tem os dados digitados, sem Databricks: nada pode ser convertido, e o kit precisa dizer isso.
  'origem-fora-do-databricks': { rotas: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], texto: 'Nenhuma consulta pôde ser convertida', sem: 'executeQueries' },
  'pasta-vazia': { rotas: PARTE },
  // A conta não pode listar nada: tudo é digitado, e um código errado é recusado na tela.
  'sem-listas': { rotas: PARTE, telas: ['Como comparar no Databricks', 'Como comparar no Databricks'] },
  // Segunda vez: as telas já vêm preenchidas, e é só confirmar.
  'segunda-vez': { rotas: PARTE },
  // Sem ninguém na tela: repete as últimas respostas. Sem elas, ou se uma não serve mais, para e diz o que falta.
  automatico: { rotas: PARTE, sozinho: true, saida: 0, arquivo: 'loja/conversao.zip', texto: 'medida(s) convertida(s)' },
  'automatico-criar': { rotas: [[94, 0, 0], [0, 0, 22], [0, 0, 22]], sozinho: true, saida: 0, texto: 'medida(s) convertida(s)' },
  'automatico-sem-respostas': { sozinho: true, saida: 3, texto: 'FALTA: O kit ainda não tem as suas respostas', sem: 'oidc' },
  'automatico-login': { sozinho: true, saida: 3, texto: 'FALTA: Comparar com o Databricks?', sem: 'sql/statements' },
  'automatico-sem-permissao': { sozinho: true, saida: 3, texto: 'FALTA: O Fabric não entregou', arquivo: 'loja/pedido-ao-administrador.md', sem: 'oidc' },
  'escolhas-estragadas': { rotas: PARTE, texto: 'As escolhas da última vez não puderam ser lidas' },
  // Comparação da tela, com o relatório publicado simulado: o que precisa sair como diferente, e em quais visuais.
  tela: { tela: { diferentes: [] } },
  'tela-valor': { tela: { diferentes: ['pedidos'] } },
  'tela-cor': { tela: { diferentes: ['receita'] } },
  'tela-tabela': { tela: { diferentes: ['lojas'] } },
  // Só a linha de Total está errada: as linhas da tabela continuam certas.
  'tela-linha-total': { tela: { diferentes: ['lojas'] } },
  'tela-formato': { tela: { diferentes: ['lojas'] } },
  'tela-posicao': { tela: { diferentes: ['canais'] } },
  'tela-filtro': { tela: { diferentes: ['periodo'] } },
  'tela-exportacao': { tela: { diferentes: ['categorias'] } },
  'tela-consulta': { tela: { diferentes: ['ticket'] } },
  'tela-replica': { tela: { diferentes: ['titulo'] } },
  // As duas comparações na mesma execução saem juntas, em um resultado por visual.
  'tela-prova': { rotas: [[96, 0, 0], [24, 0, 0], [4, 0, 20]], tela: { diferentes: [] }, prova: { ok: 12, falta: ['mapaDeArvore'] } },
  'tela-prova-valor': { rotas: [[96, 0, 0], [24, 0, 0], [4, 0, 20]], tela: { diferentes: ['pedidos'] }, prova: { ok: 11, falta: ['mapaDeArvore'], diverge: ['pedidos'] } },
  'tela-prova-total': { rotas: [[95, 1, 0], [24, 0, 0], [4, 0, 20]], tela: { diferentes: [] }, prova: { ok: 11, falta: ['mapaDeArvore'], diverge: ['detalhe'] } },
  // A lista de relatórios não vem: os dois endereços são colados.
  'tela-sem-lista': { tela: { diferentes: [] }, telas: ['Comparar a tela', 'Comparar a tela'] },
  'tela-sem-build': { texto: 'O HTML ficou sem números', arquivo: 'loja/relatorio-em-html.html', sem: 'reportEmbed' },
  // A pessoa fecha a segunda janela no meio: o resto do resultado continua, com o motivo.
  'tela-fechada': { texto: 'a janela da comparação foi fechada antes do fim', arquivo: 'loja/replica-power-bi.zip' },
  // Conversão e cópia na mesma execução, sem abrir a segunda janela.
  tudo: { rotas: PARTE, arquivo: 'loja/replica-power-bi.zip', sem: 'reportEmbed', texto: 'com a definição idêntica à do original',
    // O serviço recusa as perguntas sobre formato e ordem: elas saem da definição do modelo.
    contem: ['loja/relatorio-em-html.html', '"[ordem]":"Mês Número"'] },
  // Sem o modelo não há conversão, mas o relatório é recriado mesmo assim.
  'copia-sem-modelo': { texto: 'não informou o formato das medidas', arquivo: 'loja/relatorio-em-html.html', telas: ['não foi entregue'], sem: 'oidc' },
  // Catálogo de relatórios: a medida que não soma e a coluna que não é data são recusadas na tela, e os totais gravados são os do Power BI.
  catalogo: { arquivo: 'loja/catalogo-react.zip', sem: 'oidc', texto: 'Catálogo criado', telas: ['Catálogo de', 'Catálogo de', 'Catálogo de'], catalogo: ['rec', 'per', 'com', 'des'] },
  // Só o que o relatório tem: sem perdas nem custos. As respostas da última vez vêm preenchidas.
  'catalogo-simples': { arquivo: 'loja/catalogo-de-relatorios.html', texto: 'Só os últimos 24 meses foram lidos', catalogo: ['rec'] },
  alterado: { texto: 'Arquivo alterado ou ausente: painel/databricks.html', saida: 1 },
}
const ENDERECO = `https://app.powerbi.com/groups/${MODELO}/reports/${MODELO}/pagina?experience=power-bi`

let segunda = false
/** O que a pessoa responde em cada tela. */
function respostas(situacao, porta, pasta) {
  // Nenhuma tela pode pedir nada: qualquer uma que apareça é erro.
  if (situacoes[situacao].sozinho) return {}
  const conferir = (certo, texto) => { if (!certo) throw new Error(texto) }
  const pular = { 'sem-endereco': 'Seguir sem comparar os números', 'origem-fora-do-databricks': 'Seguir sem comparar os números', 'sem-area': 'Pular este relatório' }[situacao]
  const tela = situacao.startsWith('tela'), catalogo = situacao.startsWith('catalogo'), converte = !catalogo && (!tela || situacao.startsWith('tela-prova')), copia = tela || ['tudo', 'copia-sem-modelo', 'pbix-grande'].includes(situacao)
  return {
    'O que você quer fazer?': async (r) => {
      if (!segunda) conferir(await r.valor('Converter para o Databricks') && await r.valor('Recriar o relatório') && await r.valor('Criar o catálogo'), 'as três opções deviam vir marcadas')
      await r.preencher('Converter para o Databricks', converte); await r.preencher('Recriar o relatório', copia); await r.preencher('Criar o catálogo', catalogo)
      await r.clicar('Continuar')
    },
    'Comparar a tela de': async (r, vez, e) => {
      if (!tela) { await r.clicar('Só criar os arquivos'); return }
      if (situacao === 'tela-sem-lista') {
        if (vez) conferir(e.alerta.includes('não foi reconhecido'), `faltou o aviso do endereço errado: ${e.alerta}`)
        const endereco = (n) => `https://app.powerbi.com/groups/${MODELO}/reports/aaaaaaaa-0000-4000-8000-00000000000${n}/pagina`
        await r.escolher('Relatório original', 'Outro'); await r.preencher('Endereço do relatório original', vez ? endereco(1) : 'https://exemplo.com')
        await r.escolher('Réplica publicada', 'Outro'); await r.preencher('Endereço da réplica', endereco(2))
      } else {
        conferir(!e.texto.includes('Estoque'), 'apareceu um relatório de outro modelo')
        conferir(await r.valor('Relatório original') === 'aaaaaaaa-0000-4000-8000-000000000001' && await r.valor('Réplica publicada') === 'aaaaaaaa-0000-4000-8000-000000000002', 'os relatórios não vieram escolhidos')
      }
      // O segundo período só entra na situação sem erro: as outras ficam mais rápidas.
      if (situacao !== 'tela') await r.preencher('Repetir com outro período', false)
      await r.clicar('Continuar')
    },
    'Catálogo de': async (r, vez, e) => {
      if (situacao === 'catalogo-simples') conferir(await r.valor('Canal') === '', 'a resposta guardada não veio preenchida')
      conferir(e.texto.includes('Vendas[Canal] não é Teste') && e.texto.includes('Lojas[Região] é Sul'), 'a tela não avisou dos filtros gravados no relatório')
      if (!vez) conferir(await r.valor('Data') === "'Calendario'[Data]" && await r.valor('Receita ou prêmio') === '[Receita]' && await r.valor('Produto ou ramo') === "'Produtos'[Categoria]", 'os campos não vieram sugeridos')
      if (situacao === 'catalogo') {
        if (!vez) { await r.escolher('Meta', 'Ticket Médio'); await r.clicar('Criar o catálogo'); return }
        if (vez === 1) {
          conferir(e.alerta.includes('Ticket Médio não pode ser somada'), `faltou recusar a medida que não soma: ${e.alerta}`)
          await r.escolher('Meta', 'Não tem'); await r.escolher('Data', 'Outro'); await r.preencher('Data: Tabela', 'Vendas[Mês]'); await r.clicar('Criar o catálogo'); return
        }
        conferir(e.alerta.includes('não é uma coluna de data'), `faltou recusar a coluna que não é data: ${e.alerta}`)
        await r.escolher('Data', 'Data')
        for (const [campo, medida] of [['Perdas ou sinistros', 'Sinistros'], ['Comissões', 'Comissões'], ['Despesas', 'Despesas']]) { await r.escolher(campo, 'Outro'); await r.preencher(`${campo}: [Medida]`, `[${medida}]`) }
      }
      await r.clicar('Criar o catálogo')
    },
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
    'não foi entregue': (r) => situacao === 'modelo-pela-tela' ? r.arquivo(join(pasta, 'modelo da região.bim')) : r.clicar(copia ? 'Seguir sem converter para o Databricks' : 'Pular este relatório'),
    'Comparar com o Databricks?': async (r, vez, e) => {
      if (situacao === 'login' && vez) { conferir(e.alerta.includes('recusou o login'), 'a recusa do login não apareceu na tela'); await r.clicar('Seguir sem o Databricks'); return }
      if (situacao === 'segunda-vez') conferir(await r.valor('Endereço do Databricks') === `http://127.0.0.1:${porta}`, 'o endereço não veio preenchido')
      // Colado de uma página qualquer do Databricks, com o resto do endereço.
      else await r.preencher('Endereço do Databricks', `http://127.0.0.1:${porta}/sql/editor?o=1`)
      await r.clicar('Entrar no Databricks')
    },
    'Como comparar no Databricks?': async (r, vez, e) => {
      conferir(await r.valor('Criar as visões') === false, 'criar visões veio ligado')
      conferir(e.texto.includes('Continuar de onde') === segunda, 'a opção de continuar apareceu na hora errada')
      if (segunda) { conferir(await r.valor('Continuar de onde') === true, 'a opção de continuar não veio marcada'); await r.clicar('Continuar'); return }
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
  writeFileSync(join(situacao === 'pasta-vazia' ? kit : pasta, 'loja.pbix'), ['sem-endereco', 'origem-fora-do-databricks'].includes(situacao) ? inteiro : ligado(situacao.startsWith('tela') ? comBotao : situacao === 'pbix-grande' ? (partes) => { partes.DataModel = strToU8('modelo grande demais') } : undefined))
  if (situacao.startsWith('tela')) { writeFileSync(join(kit, 'painel/powerbi.min.js'), readFileSync(join(aqui, 'powerbi-cliente.js'), 'utf8').replace('__ERRO__', situacao.replace(/^tela-(?:prova-?)?/, ''))); selar(kit) }
  if (['modelo-em-arquivo', 'sem-endereco'].includes(situacao)) copyFileSync(join(aqui, 'dados/model.bim'), join(pasta, 'model.bim'))
  if (situacao === 'modelo-pela-tela') copyFileSync(join(aqui, 'dados/model.bim'), join(kit, 'modelo da região.bim'))
  if (situacao === 'alterado') writeFileSync(join(kit, 'painel/databricks.html'), 'outro')
  if (situacao === 'pasta-vazia') rmSync(pasta, { recursive: true })
  if (situacao === 'segunda-vez' || (situacao.startsWith('automatico') && situacao !== 'automatico-sem-respostas')) writeFileSync(join(kit, 'escolhas.json'), JSON.stringify({ relatorios: {}, ...(situacao === 'segunda-vez' ? {} : { fazer: { databricks: true, copia: false, catalogo: true } }), databricks: { endereco: `http://127.0.0.1:${porta}`, warehouse: 'abc123', catalogo: 'loja_ficticia', esquema: 'power_bi', gruposPorPapel: {}, grupoAcessoTotal: '', genies: { loja: 'genie1' }, maximoDeConsultas: 400, maximoDePerguntas: 4, criarVisoes: true } }))
  if (situacao === 'catalogo-simples') writeFileSync(join(kit, 'escolhas.json'), JSON.stringify({ relatorios: {}, catalogos: { loja: { canal: '' } } }))
  if (situacao === 'escolhas-estragadas') writeFileSync(join(kit, 'escolhas.json'), '{"databricks": ')
}

const EDGE = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((p) => join(p, 'Microsoft/Edge/Application/msedge.exe')).find(existsSync)
async function rodar(kit, porta, situacao, falhas) {
  const portaNavegador = await portaLivre(), navegador = navegadorDeTeste(kit, process.env.NAVEGADOR || EDGE, portaNavegador)
  // O módulo de login de mentira vem antes dos módulos do Windows PowerShell; os do PowerShell 7 ficam de fora.
  const modulos = [join(aqui, 'modulos'), ...(windows ? [join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/Modules'), join(process.env.ProgramFiles, 'WindowsPowerShell/Modules')] : [])]
  const argumentos = ['-NoProfile', '-File', join(kit, 'homologar.ps1'), '-Api', `http://127.0.0.1:${porta}`, '-ApiFabric', `http://127.0.0.1:${porta}`, '-IntervaloMs', '0', '-Navegador', navegador, ...(situacoes[situacao].sozinho ? ['-Automatico'] : []), ...(situacao === 'pbix-grande' ? ['-LimitePbix', '1000'] : [])]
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
    // Dez minutos passam em poucas esperas.
    if (situacao === 'consulta-longa') await robo.acelerar(50)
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
// Nomes de situações, ou uma parte de todas elas, como 1/3. Sem nada, roda tudo.
const pedidas = process.argv.slice(2), [, parte, partes] = pedidas[0]?.match(/^(\d+)\/(\d+)$/) ?? []
for (const nome of partes ? Object.keys(situacoes).filter((_, i) => i % partes === parte - 1) : pedidas.length ? pedidas : Object.keys(situacoes)) {
  const espera = situacoes[nome], kit = mkdtempSync(join(tmpdir(), 'kit com espaço ')), porta = await portaLivre(), falhas = []
  if (!espera) throw new Error(`Situação desconhecida: ${nome}`)
  preparar(kit, nome, porta)
  const servidor = spawn(process.execPath, [join(aqui, 'servidor.mjs'), kit, porta, nome.replace(/^automatico-(?=sem-permissao|login)/, '').replace('automatico-criar', 'sem-visoes'), join(aqui, 'dados'), ...(process.env.SPARK ? [process.env.SPARK] : [])], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((ok) => servidor.stdout.once('data', ok))
  segunda = false
  if (nome === 'retomar') {
    const primeira = await rodar(kit, porta, nome, falhas)
    if (!simples(primeira.texto).includes(simples('O Databricks recusou a consulta (403)'))) falhas.push(`a primeira execução não parou como devia: ${primeira.texto}`)
    segunda = true
  }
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
  // Tabelas de origem, quantas o Unity Catalog confirmou e quantos relacionamentos também são chave lá.
  if (espera.mapa) {
    const { objects = [], relationships = [] } = JSON.parse(ler('loja/mapa-de-tabelas.json') || '{}'), veio = [objects.length, objects.filter((o) => o.status === 'found').length, relationships.filter((x) => x.declared === 'yes').length]
    if (JSON.stringify(veio) !== JSON.stringify(espera.mapa)) falhas.push(`mapa de tabelas: esperava ${espera.mapa}, veio ${veio}`)
    if (!ler('loja/mapa-de-tabelas.html').includes('<svg') || !ler('relatorio.html').includes('mapa-de-tabelas.html')) falhas.push('faltou a página do mapa de tabelas ou o caminho até ela')
  }
  if (espera.tela) {
    const { itens, avisos } = JSON.parse(ler('loja/comparacao-visual.json') || '{"itens":[],"avisos":[]}'), por = (estado) => [...new Set(itens.filter((i) => i.parecer.estado === estado).map((i) => i.id))].sort()
    if (JSON.stringify(por('diverge')) !== JSON.stringify(espera.tela.diferentes)) falhas.push(`diferentes: esperava ${espera.tela.diferentes}, veio ${por('diverge')}: ${itens.filter((i) => i.parecer.estado === 'diverge').map((i) => `${i.id} ${i.cenario} ${i.parecer.por.map((k) => `${k} ${i.caminhos[k].motivo} ${i.caminhos[k].detalhes.join('; ')}`)}`).join(' | ')}`)
    // O tipo que o HTML não desenha precisa ficar sem conferir, e nunca aprovado.
    if (JSON.stringify(por('falta')) !== JSON.stringify(['mapaDeArvore'])) falhas.push(`não conferidos: ${itens.filter((i) => i.parecer.estado === 'falta').map((i) => `${i.id} ${i.cenario} ${i.parecer.por.map((k) => `${k} ${i.caminhos[k]?.motivo} ${i.caminhos[k]?.detalhes?.join('; ')}`)}`).join(' | ')}`)
    if (nome === 'tela' && !['salvo', 'periodo', 'botao1'].every((c) => itens.some((i) => i.cenario === c && i.parecer.estado === 'ok'))) falhas.push('faltou uma situação da tela')
    if (process.env.GUARDAR) console.log(avisos, itens.length)
  }
  if (espera.prova) {
    const { visuals } = JSON.parse(ler('loja/prova-por-visual.json') || '{"visuals":[]}'), por = (estado) => visuals.filter((v) => v.status === estado).map((v) => v.id.split('/').pop()).sort()
    const veio = { ok: por('ok').length, falta: por('falta'), diverge: por('diverge') }, certo = { diverge: [], ...espera.prova }
    if (Object.keys(veio).some((k) => JSON.stringify(veio[k]) !== JSON.stringify(certo[k]))) falhas.push(`por visual: ${JSON.stringify(veio)} ${visuals.map((v) => `${v.id}: ${v.reason}`).join(' | ')}`)
    if (!ler('relatorio.html').includes('prova-por-visual.html')) falhas.push('faltou o caminho para o resultado por visual')
  }
  // Quem recria o relatório recebe também o projeto React, com o mesmo relatório que foi comparado e sem nada fora da pasta dele.
  if (ler('loja/relatorio-em-html.html')) {
    const zip = join(execucao, 'loja/projeto-react.zip'), partes = existsSync(zip) ? unzipSync(new Uint8Array(readFileSync(zip))) : {}
    const parte = (n) => partes[`projeto-react/${n}`] && strFromU8(partes[`projeto-react/${n}`]), json = (n) => JSON.parse(parte(n) ?? 'null')
    const faltam = ['package.json', 'package-lock.json', '.gitignore', 'index.html', 'src/main.jsx', 'src/App.jsx', 'src/visuais/Visual.jsx'].filter((n) => !parte(n))
    if (faltam.length) falhas.push(`projeto React sem ${faltam}`)
    if (JSON.stringify(json('dados/relatorio.json')) !== JSON.stringify(JSON.parse(ler('loja/relatorio.json')))) falhas.push('o projeto React tem outro relatório')
    const naPagina = JSON.parse(ler('loja/relatorio-em-html.html').match(/<script type="application\/json" id="dados">(.*?)<\/script>/s)?.[1] ?? 'null')
    if (JSON.stringify(json('dados/numeros.json')?.resultados) !== JSON.stringify(naPagina?.resultados)) falhas.push('o projeto React tem outros números')
    if (process.env.PROJETO) for (const n of ['projeto-react.zip', 'relatorio-em-html.html']) copyFileSync(join(execucao, 'loja', n), join(process.env.PROJETO, n))
  }
  if (espera.catalogo) {
    const dados = JSON.parse(ler('loja/catalogo-de-relatorios.html').match(/<script type="application\/json" id="catalogo">(.*?)<\/script>/s)?.[1] ?? '{"linhas":[],"meses":[],"nomes":{}}'), zip = join(execucao, 'loja/catalogo-react.zip')
    const meses = Array.from({ length: 24 }, (_, i) => `${i ? 2025 + Math.floor((i - 1) / 12) : 2024}-${String((i + 11) % 12 + 1).padStart(2, '0')}`)
    const chaves = ['Livros', 'Casa', 'Moda', 'Esporte', 'Jogos', 'Papelaria'].flatMap((p) => ['Norte', 'Sul', 'Leste'].flatMap((g) => ['Loja', 'Site'].map((c) => [p, g, c])))
    if (JSON.stringify(dados.meses) !== JSON.stringify(meses)) falhas.push(`catálogo com outros meses: ${dados.meses}`)
    if (JSON.stringify(Object.keys(dados.nomes).filter((k) => ['rec', 'per', 'com', 'des', 'meta'].includes(k)).sort()) !== JSON.stringify([...espera.catalogo].sort())) falhas.push(`catálogo com outros campos: ${JSON.stringify(dados.nomes)}`)
    for (const v of espera.catalogo) for (const mes of meses) { const certo = chaves.reduce((t, k) => t + celula(`[${dados.nomes[v]}]`, mes, k), 0), veio = dados.linhas.filter((l) => l.mes === mes).reduce((t, l) => t + l[v], 0); if (Math.abs(certo - veio) > 0.01) { falhas.push(`catálogo: ${v} em ${mes} devia ser ${certo}, veio ${veio}`); break } }
    const guardado = JSON.parse(readFileSync(join(kit, 'escolhas.json'), 'utf8').replace(/^\uFEFF/, '')).catalogos?.loja
    if (guardado?.rec !== '[Receita]' || guardado?.meta !== '') falhas.push(`as respostas do catálogo não foram guardadas: ${JSON.stringify(guardado)}`)
    if (!dados.filtros?.includes('Vendas[Canal] não é Teste') || dados.filtros.some((f) => f.includes('Porte'))) falhas.push(`catálogo com outros filtros: ${dados.filtros}`)
    // Seis categorias: as quatro maiores e "Outros".
    if (new Set(dados.linhas.map((l) => l.produto)).size !== 5) falhas.push('as categorias menores não foram juntadas em "Outros"')
    const partes = existsSync(zip) ? unzipSync(new Uint8Array(readFileSync(zip))) : {}
    if (!partes['catalogo-react/src/App.jsx'] || JSON.stringify(JSON.parse(strFromU8(partes['catalogo-react/dados/catalogo.json'] ?? strToU8('null')))) !== JSON.stringify(dados)) falhas.push('o projeto React do catálogo está incompleto ou tem outros números')
    if (process.env.PROJETO && existsSync(zip)) for (const n of ['catalogo-react.zip', 'catalogo-de-relatorios.html']) copyFileSync(join(execucao, 'loja', n), join(process.env.PROJETO, n))
  }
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
  for (const [trecho, vezes] of espera.vezes ?? []) { const feitas = chamadas.filter((c) => c.includes(trecho)).length; if (feitas !== vezes) falhas.push(`${trecho}: esperava ${vezes} chamada(s), fez ${feitas}`) }
  if (espera.saida === 1 && chamadas.length) falhas.push('chamou um serviço depois de um problema que devia parar tudo')
  console.log(`${falhas.length ? 'FALHOU' : 'ok'} ${nome}`, rotas ? JSON.stringify(rotas) : '')
  if (falhas.length) { erros++; console.log(falhas.map((f) => `  - ${f}`).join('\n'), `\n${texto}`) }
  if (process.env.GUARDAR) { console.log(kit); continue }
  rmSync(kit, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
process.exitCode = erros ? 1 : 0
