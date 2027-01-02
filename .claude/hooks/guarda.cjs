// Proteção e rastro para o Copilot CLI e o Claude Code. Guia: docs/PROTECAO-DOS-AGENTES.md
// Só lê a ação que o agente vai fazer, responde "bloquear" ou "perguntar" e acrescenta uma linha ao rastro.
// Não apaga, não altera e não envia nada. Não usa pacotes: roda só com o Node.
// Reduz acidentes. Não é barreira contra quem quer contornar: um comando escrito de outro jeito pode passar.
const { appendFileSync, existsSync, mkdirSync, readFileSync } = require('node:fs')
const { createHash } = require('node:crypto')
const { join, posix } = require('node:path')

const RAIZ = join(__dirname, '..', '..')
const GATES = { 'conduzir-entrega': 0, 'preparar-ambiente': 1, 'entender-relatorio': 2, 'converter-relatorio': 3, 'provar-numeros': 4, 'entregar-relatorio': 5, 'corrigir-erro': 0 }
const COMANDOS = { test: 'teste', lint: 'lint', build: 'build', 'powerbi:conferir': 'conferir', 'powerbi:mapa': 'mapa', 'powerbi:databricks': 'converter', 'powerbi:extrair': 'extrair', 'powerbi:comparar': 'comparar', 'powerbi:alterar': 'alterar', 'entrega:ciclo': 'ciclo' }

const REGRAS = {
  segredo: ['deny', 'mostra senha, token ou o conteúdo de um .env'],
  mandato: ['deny', 'dá ou muda a autorização do ciclo no lugar da pessoa'],
  criar: ['deny', 'digita CRIAR no lugar da pessoa'],
  publicar: ['ask', 'faz commit, envia ou publica código'],
  descartar: ['ask', 'descarta mudanças que ainda não foram salvas no Git'],
  apagar: ['ask', 'apaga uma pasta inteira'],
  relatorio: ['ask', 'abre um relatório real ou os resultados do kit, e o conteúdo pode sair do computador'],
  kit: ['ask', 'abre o kit, o que cabe à pessoa'],
  nuvem: ['ask', 'cria, muda ou apaga algo no Databricks'],
  protecao: ['ask', 'muda ou desliga a proteção'],
  falha: ['ask', 'não pôde ser conferida pela proteção'],
}

const barra = (texto) => String(texto).replaceAll('\\', '/')
const ENV = /(?:^|[\s"'`/=(<@:])\.env(?!\.example\b)(?:\.[\w*?-]+)?(?![\w-])/i
const LEITORES = /(?:^|[\s(`"'/])(?:cat|type|gc|get-content|head|tail|less|more|bat|sed|awk|grep|rg|findstr|select-string|sls|strings|xxd|base64|cp|copy|copy-item|mv|move|move-item|curl|scp)(?:\.exe)?\s|[<@]|\bgit\s+(?:add|show|diff)\b/i
const SO_LEITURA = /^\s*(?:cat|type|get-content|gc|head|tail|less|grep|rg|findstr|select-string|ls|dir|wc|diff|test|git)\b[^>]*$/i
const GIT = '\\bgit(?:\\.exe)?(?:\\s+-c\\s+\\S+|\\s+-C\\s+(?:"[^"]*"|\'[^\']*\'|\\S+)|\\s+--?[\\w-]+(?:=\\S+)?)*\\s+'
const PUBLICA = new RegExp(`${GIT}(?:push|commit)\\b|\\bgh\\s+(?:pr\\s+(?:create|merge)|release\\s+(?:create|upload)|repo\\s+(?:create|delete|edit))\\b`, 'i')
const DESCARTA = new RegExp(`${GIT}(?:reset\\s.*--(?:hard|merge)\\b|clean\\s+.*(?:-\\w*f|--force)|checkout\\s+(?:.*\\s)?(?:--\\s|\\.(?:\\s|$)|-f\\b|--force\\b)|restore\\s+(?!--staged\\b(?!.*--worktree))|stash\\s+(?:drop|clear)\\b|branch\\s+.*(?:-D\\b|--delete\\s+--force))`)
const APAGA = /(?:^|[\s(`"'/])(?:rm\s+(?:.*\s)?-(?:\w*r|-recursive)|(?:remove-item|ri|rm|del|erase)\s.*-r(?:e\w*)?\b|(?:rmdir|rd|del)\s.*\/s\b)|\bfind\s.*-delete\b/i
const APAGA_A_VONTADE = /^\s*rm\s+(?:-\w+\s+)+(?:["']?(?:(?:[\w.-]+\/)*(?:node_modules|dist)\/?|\/tmp\/(?!\S*\.\.)[\w.-][\w./-]*)["']?\s*)+$/
const NUVEM = /(?:^|[\s/"'(`])databricks(?:\.exe)?\s+(?!auth\b|help\b|version\b|-v\b|--version\b).*?\b(?:create|delete|deploy|destroy|update|remove|put|post|patch|import|sync|run|start|stop|execute|set|upload|cp|rm|mkdir)\b/i
const CONFERIR = /^\s*(?:npm(?:\.cmd)?\s+(?:--prefix\s+[\w./-]+\s+)?run\s+powerbi:conferir|node\s+(?:\.\/)?(?:app\/)?scripts\/conferir-entrega\.mjs)(?:\s+--)?(?:\s+--resultados[\s=](?:"[^"$`]+"|'[^']+'|[^\s"'$`()<>]+))?\s*(?:2>&1)?\s*$/i
const PROTECAO = /\.claude\/(?:hooks|settings)|\.github\/(?:hooks|copilot)|artifacts\/agentes\/modo|disableAllHooks|(?:agentes-protecao|autorizar-entrega|ciclo-entrega)\.mjs/i
const MANDATO = /\bentrega:autorizar\b|autorizar-entrega\.mjs|artifacts\/entrega\/(?:mandato|ciclo)\.json/i
const PBI = /\.(?:pbix|pbit)\b/i

/** Regra que um caminho de arquivo aciona, ou null. */
function regraDoCaminho(caminho, pasta, escreve) {
  const bruto = barra(caminho), absoluto = /^(?:\/|[a-z]:)/i.test(bruto)
  const alvo = posix.normalize(absoluto ? bruto : `${barra(pasta)}/${bruto}`), nome = posix.basename(alvo)
  if (/^\.env(?!\.example$)(?:\.|\*|$)/i.test(nome)) return 'segredo'
  if (/(?:^|\/)kit-databricks\/(?:entrada|resultados)(?:\/|$)/i.test(alvo) && !/\/entrada\/LEIA-ME\.txt$/i.test(alvo)) return 'relatorio'
  if (PBI.test(nome) && !/(?:^|\/)app\/fixtures\//i.test(alvo)) return 'relatorio'
  if (escreve && MANDATO.test(alvo) && /\.json$/i.test(nome)) return 'mandato'
  if (escreve && PROTECAO.test(alvo)) return 'protecao'
  return null
}

function regrasDoComando(comando, pasta) {
  const texto = barra(comando), achadas = [], onde = barra(pasta)
  if (/\bCRIAR\b/.test(texto) && /setup|teams|INICIAR|homologar/i.test(texto)) achadas.push('criar')
  const noKit = /kit-databricks/i.test(`${onde} ${texto}`)
  for (const parte of texto.split(/&&|\|\||[;|\n]|(?<!>)&(?!>)/)) {
    if (!parte.trim()) continue
    if (/\b(?:databricks|gh)(?:\.exe)?\s+auth\s+token\b/i.test(parte)) achadas.push('segredo')
    // Citar um .env com comando que lê é bloqueio; com outro comando, a pessoa decide.
    if (ENV.test(parte)) achadas.push(LEITORES.test(parte) ? 'segredo' : 'falha')
    if (MANDATO.test(parte) && !SO_LEITURA.test(parte)) achadas.push('mandato')
    if (PUBLICA.test(parte)) achadas.push('publicar')
    if (DESCARTA.test(parte)) achadas.push('descartar')
    if (APAGA.test(parte) && !APAGA_A_VONTADE.test(parte)) achadas.push('apagar')
    if (NUVEM.test(parte)) achadas.push('nuvem')
    if (/INICIAR\.cmd|homologar\.ps1/i.test(parte) && !SO_LEITURA.test(parte)) achadas.push('kit')
    if (/\bagentes:protecao\b.*\s["']?(?:sem|protecao)\b/i.test(parte) || (PROTECAO.test(parte) && !SO_LEITURA.test(parte))) achadas.push('protecao')
    if (CONFERIR.test(parte)) continue
    if (/\/kit-databricks\/(?:entrada|resultados)(?:\/|$)/i.test(onde) || (noKit && /(?:^|[\s"'`/=(])(?:entrada|resultados)(?=[\s"'`/)*]|$)/i.test(parte))) achadas.push('relatorio')
    for (const palavra of parte.match(/"[^"]*"|'[^']*'|\S+/g) ?? []) if (PBI.test(palavra) && !/(?:^|[/"'])fixtures\/(?!.*\.\.)/i.test(palavra)) achadas.push('relatorio')
  }
  return achadas
}

const objeto = (valor) => { if (typeof valor !== 'string') return valor ?? {}; try { return JSON.parse(valor) } catch { return { patch: valor } } }

/** Diz qual regra a ação aciona: a que bloqueia vence a que pergunta. Devolve null se pode seguir. */
function avaliar(entrada) {
  const dados = objeto(entrada.tool_input), ferramenta = String(entrada.tool_name ?? ''), pasta = entrada.cwd ?? '.'
  const escreve = /write|edit|create|patch/i.test(ferramenta), achadas = []
  if (typeof dados.command === 'string') achadas.push(...regrasDoComando(dados.command, pasta))
  // O Copilot digita em um programa aberto com `write_bash` e `write_powershell`.
  if (/^write_(?:bash|powershell)$/.test(ferramenta) && /\bCRIAR\b/.test(String(dados.input ?? ''))) achadas.push('criar')
  const caminhos = ['path', 'file_path', 'filePath', 'notebook_path', 'glob'].map((campo) => dados[campo])
  if (/^glob$/i.test(ferramenta)) caminhos.push(dados.pattern)
  if (Array.isArray(dados.paths)) caminhos.push(...dados.paths)
  for (const texto of [dados.patch, dados.input]) if (typeof texto === 'string') for (const [, caminho] of texto.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) caminhos.push(caminho.trim())
  for (const caminho of caminhos) if (typeof caminho === 'string' && caminho) achadas.push(regraDoCaminho(caminho, pasta, escreve))
  const regras = achadas.filter(Boolean)
  return regras.find((regra) => REGRAS[regra][0] === 'deny') ?? regras[0] ?? null
}

/** Nome fixo do comando e se deu certo. Só afirma "passou" quando o código de saída é mesmo o do comando. */
function comandoConhecido(entrada) {
  const dados = objeto(entrada.tool_input)
  if (typeof dados.command !== 'string') return null
  const nomes = [...dados.command.matchAll(/\bnpm(?:\.cmd)?\s+(?:(?:--prefix|-C)[\s=](?:"[^"]*"|'[^']*'|\S+)\s+)?(?:run\s+)?([\w:-]+)/g)].map((m) => m[1]).filter((nome) => Object.hasOwn(COMANDOS, nome))
  if (!nomes.length) return null
  const acao = nomes.length === 1 ? COMANDOS[nomes[0]] : 'varios-comandos'
  const resposta = entrada.tool_result?.text_result_for_llm
  let codigo = null
  if (entrada.hook_event_name === 'PostToolUseFailure') codigo = /\bexit code (\d+)/i.exec(String(entrada.error ?? ''))?.[1] ?? null
  else if (resposta !== undefined) codigo = /completed with exit code (-?\d+)>?\s*$/.exec(String(resposta))?.[1] ?? null
  else if (!dados.run_in_background) codigo = '0'
  const simples = !/[;|\n]|(?<![>&])&(?![>&])/.test(dados.command.trim())
  if (!simples || codigo === null) return [acao, 'nao-confirmado']
  if (codigo === '0') return [acao, 'passou']
  return [acao, (acao === 'conferir' && codigo === '2') || (acao === 'ciclo' && /^[23]$/.test(codigo)) ? 'pendente' : 'falhou']
}

function lerModo(raiz) {
  const arquivo = join(raiz, 'artifacts', 'agentes', 'modo.txt')
  return existsSync(arquivo) && readFileSync(arquivo, 'utf8').trim() === 'protecao' ? 'protecao' : 'completo'
}

function gravar(raiz, entrada, acao, resultado, agora, skillNova) {
  const pasta = join(raiz, 'artifacts', 'agentes'), data = agora.toISOString().slice(0, 19) + 'Z'
  const arquivo = join(pasta, `rastro-${data.slice(0, 7)}.jsonl`)
  const sessao = createHash('sha256').update(String(entrada.session_id ?? '')).digest('hex').slice(0, 8)
  let skill = skillNova ?? null
  if (!skill && existsSync(arquivo)) for (const linha of readFileSync(arquivo, 'utf8').split('\n').reverse()) {
    try { const r = JSON.parse(linha); if (r.sessao === sessao && r.acao === 'skill') { skill = r.skill; break } } catch { /* linha cortada não atrapalha */ }
  }
  if (!Object.hasOwn(GATES, skill ?? '')) skill = null
  mkdirSync(pasta, { recursive: true })
  appendFileSync(arquivo, JSON.stringify({ data, sessao, gate: skill ? GATES[skill] || null : null, skill, acao, resultado }) + '\n')
}

function responder(decisao, motivo) {
  // Um só objeto para os dois agentes: o Copilot lê o nível de cima e o Claude Code lê `hookSpecificOutput`.
  const campos = { permissionDecision: decisao, permissionDecisionReason: motivo }
  return JSON.stringify({ ...campos, hookSpecificOutput: { hookEventName: 'PreToolUse', ...campos } })
}

/** Trata um evento e devolve o texto de resposta, vazio quando a ação segue normalmente. */
function tratar(entrada, { raiz = RAIZ, nuvem = false, agora = new Date() } = {}) {
  const antes = entrada.hook_event_name === 'PreToolUse'
  const anotar = (...linha) => { try { if (lerModo(raiz) === 'completo') gravar(raiz, entrada, linha[0], linha[1], agora, linha[2]) } catch { /* sem rastro, o trabalho continua */ } }
  let regra = avaliar(entrada)
  // Na nuvem do Claude não há pessoa no terminal, e as aprovações são as da própria conversa: ficam só os bloqueios.
  if (regra && nuvem && REGRAS[regra][0] === 'ask') regra = null
  if (antes) {
    if (regra) {
      const [decisao, motivo] = REGRAS[regra]
      anotar(regra, decisao === 'deny' ? 'bloqueado' : 'confirmacao-pedida')
      return responder(decisao, decisao === 'deny'
        ? `Proteção do projeto (${regra}): esta ação ${motivo}. Não tente por outro caminho. Diga à pessoa o que você precisa.`
        : `Proteção do projeto (${regra}): esta ação ${motivo}. Só siga com a autorização da pessoa.`)
    }
    const skill = /^skill$/i.test(String(entrada.tool_name)) ? String(objeto(entrada.tool_input).skill ?? '') : ''
    if (Object.hasOwn(GATES, skill)) anotar('skill', 'iniciada', skill)
    return ''
  }
  if (regra && REGRAS[regra][0] === 'ask') anotar(regra, 'autorizado')
  const comando = comandoConhecido(entrada)
  if (comando) anotar(...comando)
  return ''
}

function iniciar() {
  let texto = ''
  try { texto = readFileSync(0, 'utf8').replace(/^\uFEFF/, ''); process.stdout.write(tratar(JSON.parse(texto), { nuvem: process.env.CLAUDE_CODE_REMOTE === 'true' })) }
  // Erro da própria proteção não trava o trabalho nem libera em silêncio: a pessoa decide.
  catch { if (!/"Post/.test(texto)) process.stdout.write(responder('ask', `Proteção do projeto (falha): esta ação ${REGRAS.falha[1]}. Só siga com a autorização da pessoa.`)) }
}

module.exports = { avaliar, tratar, iniciar, GATES, REGRAS }
