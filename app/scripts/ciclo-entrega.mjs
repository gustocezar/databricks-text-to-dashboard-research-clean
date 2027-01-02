// Um passo do ciclo autônomo: reconverte, roda o kit quando vale a pena, confere e diz quem age agora.
//   npm run entrega:ciclo                 (acrescente -- --de-novo depois que a pessoa resolver algo fora daqui, como atualizar os dados)
// Saída 0: pronto para o aceite. 2: o agente corrige e roda de novo. 3: só a pessoa resolve. 1: erro.
// Não mostra nomes nem valores. As fórmulas saem com apelidos, e só se a pessoa autorizou.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { planDatabricks } from '../server/databricks-plan.ts'
import { useServiceDay } from '../server/powerbi-filters.ts'
import { loadPowerBISource, planPowerBIChecks } from '../server/powerbi-homologation.ts'
import { lerMandato, RAIZ } from './autorizar-entrega.mjs'
import { conferirRelatorio, EXECUCAO, funcoes } from './conferir-entrega.mjs'
import { citadas, criarMascara } from './mascarar-dax.mjs'

const TENTATIVAS = 3
const sha = (texto) => createHash('sha256').update(texto).digest('hex').slice(0, 16)
const lerJson = (arquivo) => existsSync(arquivo) ? JSON.parse(readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, '')) : null

/** Muda quando muda o código que gera a conversão, a réplica ou o HTML. Testes não contam. */
export function codigoAtual(raiz) {
  const h = createHash('sha256')
  for (const pasta of ['app/server', 'app/shared', 'kit-databricks/fonte']) for (const e of readdirSync(join(raiz, pasta), { recursive: true, withFileTypes: true }).map((x) => x.isFile() ? relative(raiz, join(x.parentPath, x.name)).replaceAll('\\', '/') : '').filter((n) => n && !/\.test\.|\/teste\/|node_modules/.test(n)).sort()) h.update(e).update(readFileSync(join(raiz, e)))
  // O selo muda sozinho quando o kit é montado.
  h.update(readFileSync(join(raiz, 'kit-databricks/homologar.ps1'), 'utf8').replace(/^\$selo = .*$/m, ''))
  return h.digest('hex').slice(0, 16)
}

/** A última execução deste relatório. */
function ultimaExecucao(raiz, id) {
  const pasta = join(raiz, 'kit-databricks/resultados')
  const nome = existsSync(pasta) && readdirSync(pasta).filter((n) => EXECUCAO.test(n) && existsSync(join(pasta, n, id))).sort().at(-1)
  return nome ? { nome, pasta: join(pasta, nome, id) } : undefined
}

const consultas = (plano) => JSON.stringify([plano.baseViews.map((v) => v.sql ?? null), plano.metricViews.map((v) => v.sql), plano.checks.map((c) => [c.id, c.sql ?? null, c.metricView ?? null])])

/** Converte de novo com o código de agora, no mesmo dia da execução, sem entrar em conta nenhuma. */
function reconverter(raiz, mandato, execucao, plano) {
  const pacote = join(execucao.pasta, 'conversao.zip'), unico = mandato.arquivos.length === 1 && /\.(?:pbix|pbit|zip)$/i.test(mandato.arquivos[0].nome) && join(raiz, 'kit-databricks/entrada', mandato.arquivos[0].nome)
  const arquivo = existsSync(pacote) ? pacote : unico
  if (!arquivo) return undefined
  const quando = lerJson(join(execucao.pasta, 'evidencia.json'))?.generatedAt
  useServiceDay(quando ? new Date(quando) : new Date())
  try {
    const fonte = loadPowerBISource(new Uint8Array(readFileSync(arquivo)), arquivo, 1024 ** 3)
    return planDatabricks(fonte.spec, planPowerBIChecks(fonte), plano.target)
  } catch (erro) {
    // A mensagem pode citar um nome do modelo.
    throw new Error(`O conversor falhou ao ler o relatório (${erro.constructor.name}). Rode npm test; se passar, reproduza com um caso fictício.`, { cause: erro })
  } finally { useServiceDay(null) }
}

/** O que falta converter, junto por motivo: um conserto costuma resolver o grupo todo. */
function gruposSemTraducao(plano) {
  const grupos = new Map(), nomes = [...plano.measures.map((m) => m.name), ...plano.tables.map((t) => t.table), ...plano.dimensions.map((d) => d.column)].filter((n) => n.length > 2).sort((a, b) => b.length - a.length)
  const forma = (motivo) => nomes.reduce((t, n) => t.replaceAll(n, '#'), String(motivo ?? '')).replace(/\[[^\]]*\]|'[^']*'|"[^"]*"|\d+/g, '#')
  const juntar = (tipo, motivo, formula, peso = 1) => {
    const chave = sha(`${tipo}|${forma(motivo)}`), g = grupos.get(chave) ?? { chave, tipo, motivos: [], formulas: [], peso: 0 }
    g.motivos.push(motivo); if (formula) g.formulas.push(formula); g.peso += peso; grupos.set(chave, g)
  }
  for (const t of plano.tables) if (t.reason) juntar('origem de tabela', t.reason, undefined, 100)
  for (const m of plano.measures) if (m.status === 'not-converted') juntar('medida', m.reason, m.expression, 10)
  for (const c of plano.checks) if (c.kind !== 'measure' && !c.sql) juntar('consulta de visual', c.reason, c.dax)
  for (const v of plano.visuals) if (v.reason) juntar('visual', v.reason)
  for (const v of plano.baseViews) if (v.reason) juntar('visão base', v.reason)
  return [...grupos.values()].sort((a, b) => b.peso - a.peso || (a.chave < b.chave ? -1 : 1))
}

/** Consultas em que o Databricks deu outro número, da mais simples para a mais complexa, juntas pelas medidas que usam. */
function gruposDiferentes(plano, pasta, rota) {
  const evidencia = lerJson(join(pasta, 'evidencia.json')), ler = (nome) => new Map((lerJson(join(pasta, `valores-${nome}.json`))?.results ?? []).map((r) => [r.id, r]))
  const referencia = ler('powerbi'), outro = ler(rota), porId = new Map(plano.checks.map((c) => [c.id, c])), grupos = new Map()
  for (const o of evidencia?.outcomes ?? []) {
    const c = porId.get(o.id)
    if (o.routes[rota]?.status !== 'divergent' || !c) continue
    const chave = sha(`${rota}|${c.values.map((v) => v.id).sort().join('|')}`), g = grupos.get(chave) ?? { chave, tipo: rota === 'sql' ? 'número diferente no SQL' : 'número diferente na metric view', motivos: [], formulas: [], itens: [] }
    const a = referencia.get(o.id)?.rows, b = outro.get(o.id)?.rows, vazios = (l) => l?.flat().filter((v) => v === null).length ?? 0
    g.itens.push({ chaves: c.keys.length, sinal: !a || !b ? 'sem os valores guardados' : a.length !== b.length ? `o Databricks trouxe ${b.length > a.length ? 'mais' : 'menos'} linhas` : vazios(a) !== vazios(b) ? 'mesmas linhas, com vazio onde o outro tem valor' : 'mesmas linhas, com valores diferentes' })
    g.formulas.push(c.dax); grupos.set(chave, g)
  }
  // Primeiro as medidas que não dependem de outras: o erro delas explica o das que as usam.
  const peso = (g) => Math.min(...g.formulas.map((f) => citadas(f, plano.measures).length)) * 10_000 + g.formulas[0].length
  return [...grupos.values()].sort((a, b) => peso(a) - peso(b))
}

/** Quantas horas tinham os dados do Power BI quando foram comparados. */
function idadeDosDados(pasta) {
  const e = lerJson(join(pasta, 'evidencia.json')), m = /atualizados em (\d\d)\/(\d\d)\/(\d{4}),? (\d\d):(\d\d)/.exec(e?.engines?.powerbi ?? '')
  return m ? Math.round((new Date(e.generatedAt) - new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5])) / 3_600_000) : undefined
}

/** Visuais com a tela diferente, juntos por tipo e pelo que não bateu. */
function gruposDaTela(pasta) {
  const grupos = new Map()
  for (const i of lerJson(join(pasta, 'comparacao-visual.json'))?.itens ?? []) {
    if (i.parecer.estado !== 'diverge') continue
    const tipo = /^[A-Za-z]{1,40}$/.test(i.tipo ?? '') ? i.tipo : 'outro', onde = Object.entries(i.caminhos).filter(([, c]) => c?.estado === 'diverge').map(([k]) => k).sort().join(', ')
    const chave = sha(`tela|${tipo}|${onde}`), g = grupos.get(chave) ?? { chave, tipo: 'tela diferente', motivos: [], formulas: [], tela: `visual ${tipo}, diferente em: ${onde}`, vezes: 0 }
    g.vezes++; grupos.set(chave, g)
  }
  return [...grupos.values()]
}

const FORMULAS_POR_VEZ = 3
/** O caso para o agente, sem nomes nem valores. */
function descrever(grupo, plano, mostrarFormulas) {
  const linhas = [`Caso ${grupo.chave}: ${grupo.tipo}.`], citados = funcoes(grupo.motivos)
  if (grupo.motivos.length) linhas.push(`Itens com o mesmo motivo: ${grupo.motivos.length}.${citados ? ` Funções citadas: ${citados}.` : ''}`)
  if (grupo.tela) linhas.push(`${grupo.vezes} vez(es), ${grupo.tela}.`)
  if (grupo.itens) { const s = new Map(); for (const i of grupo.itens) s.set(i.sinal, (s.get(i.sinal) ?? 0) + 1); linhas.push(`Consultas: ${grupo.itens.length}. Sinais: ${[...s].map(([t, n]) => `${t} (${n})`).join('; ')}.`) }
  if (!grupo.formulas.length) return linhas
  if (!mostrarFormulas) return [...linhas, 'A pessoa não autorizou mostrar fórmulas. Trabalhe pelas funções citadas.']
  const mascara = criarMascara(plano.measures.map((m) => m.name)), vistas = new Set(), definidas = new Set()
  for (const formula of [...new Set(grupo.formulas)].sort((a, b) => a.length - b.length)) {
    const forma = criarMascara(plano.measures.map((m) => m.name)).mascarar(formula)
    if (vistas.has(forma)) continue
    if (vistas.size === FORMULAS_POR_VEZ) { linhas.push('Há outras formas no mesmo grupo. Elas aparecem quando estas forem resolvidas.'); break }
    vistas.add(forma)
    linhas.push(`Fórmula com apelidos:\n${mascara.mascarar(formula).slice(0, 4000)}`)
    for (const m of citadas(formula, plano.measures).filter((x) => !definidas.has(x.name)).slice(0, 8)) { definidas.add(m.name); linhas.push(`${mascara.medida(m.name)} =\n${mascara.mascarar(m.expression ?? '').slice(0, 2000)}`) }
  }
  return linhas
}

/** Abre o kit com as últimas respostas. O texto dele tem nomes: nada é repassado ao agente. */
export function rodarKit(raiz, id, { espera = 10 * 60_000, prazo = 4 * 3_600_000 } = {}) {
  if (process.platform !== 'win32') return Promise.resolve({ codigo: 3, motivo: 'O kit só roda no Windows.' })
  return new Promise((pronto) => {
    const p = spawn('cmd.exe', ['/d', '/c', 'INICIAR.cmd', '-Automatico', '-Relatorio', id], { cwd: join(raiz, 'kit-databricks'), stdio: ['ignore', 'pipe', 'pipe'] })
    let texto = '', motivo = ''
    const parar = (porque) => { motivo = porque; spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']) }
    const login = setTimeout(() => parar('Ninguém entrou com a conta de trabalho em 10 minutos.'), espera), fim = setTimeout(() => parar('O kit passou de 4 horas.'), prazo)
    for (const canal of [p.stdout, p.stderr]) canal.on('data', (b) => { texto += b.toString('latin1'); if (/Painel aberto/.test(texto)) clearTimeout(login) })
    const acabar = (codigo) => { clearTimeout(login); clearTimeout(fim); pronto({ codigo: motivo ? 3 : codigo, motivo, texto }) }
    p.on('error', () => acabar(1)).on('close', (codigo) => acabar(codigo ?? 1))
  })
}

function montarKit(raiz) {
  const r = spawnSync(process.execPath, [join(raiz, 'kit-databricks/fonte/montar.mjs')], { cwd: raiz, encoding: 'utf8' })
  if (r.status !== 0) throw new Error('O kit não pôde ser montado com o código atual. Rode npm ci e node kit-databricks/fonte/montar.mjs, e veja o erro.')
}

const DEPOIS = 'Corrija pela skill corrigir-erro: caso fictício que falha, correção, testes, npm run lint. Depois rode npm run entrega:ciclo de novo, sem perguntar. Se o caso fictício não reproduz o erro, não mude a tradução: rode npm run entrega:ciclo -- --passar, e ele vai para a pessoa.'

/** Um passo. `kit` e `montar` podem ser trocados nos testes. */
export async function ciclo({ raiz = RAIZ, kit = rodarKit, montar = montarKit, agora = new Date(), contar = () => {}, deNovo = false, passar = false } = {}) {
  const pessoa = (...linhas) => ({ saida: 3, linhas: ['DEPENDE DE VOCÊ', ...linhas] })
  const { mandato, falta } = lerMandato(raiz, agora)
  if (falta) return pessoa(`- ${falta}`)
  const arquivoDoEstado = join(raiz, 'artifacts/entrega/ciclo.json'), dono = sha(JSON.stringify(mandato))
  const novo = { mandato: dono, rodadas: 0, casos: {}, codigoDoKit: undefined, repetida: false }
  let salvo; try { salvo = lerJson(arquivoDoEstado) } catch { /* estragado: começa de novo */ }
  const estado = salvo?.mandato === dono ? salvo : novo
  const guardar = () => { mkdirSync(join(raiz, 'artifacts/entrega'), { recursive: true }); writeFileSync(arquivoDoEstado, `${JSON.stringify(estado, null, 1)}\n`) }
  const codigo = codigoAtual(raiz)
  // Só o caso mostrado ao agente conta tentativa, e só quando o código mudou desde que foi mostrado.
  if (estado.foco && estado.casos[estado.foco]?.codigo !== codigo) { const c = estado.casos[estado.foco]; c.tentativas++; c.codigo = codigo }
  const aberto = (grupos) => grupos.find((g) => (estado.casos[g.chave]?.tentativas ?? 0) < TENTATIVAS)
  if (passar && estado.foco) estado.casos[estado.foco].tentativas = TENTATIVAS
  const agente = (g, plano, resto, aviso = []) => {
    estado.casos[g.chave] ??= { tentativas: 0, codigo }
    estado.casos[g.chave].codigo = codigo; estado.foco = g.chave; guardar()
    return { saida: 2, linhas: ['O AGENTE CORRIGE', `Tentativa ${estado.casos[g.chave].tentativas + 1} de ${TENTATIVAS}. Outros casos na fila: ${resto}. Rodadas do kit: ${estado.rodadas} de ${mandato.rodadas}.`, ...descrever(g, plano, mandato.formulas), ...aviso, DEPOIS] }
  }

  for (;;) {
    const execucao = ultimaExecucao(raiz, mandato.relatorio), salvoNoKit = execucao && lerJson(join(execucao.pasta, 'plano.json'))
    let rodar = !execucao || deNovo, pendencias = [], esgotados = 0
    if (execucao) {
      let plano = salvoNoKit
      if (plano && !plano.missingFields?.length) {
        const agoraSim = estado.codigoDoKit === codigo ? undefined : reconverter(raiz, mandato, execucao, plano)
        if (agoraSim) { if (consultas(agoraSim) !== consultas(plano)) rodar = true; plano = agoraSim } else if (estado.codigoDoKit && estado.codigoDoKit !== codigo) rodar = true
        const sem = gruposSemTraducao(plano), g = aberto(sem)
        if (g) return agente(g, plano, sem.length - 1)
        esgotados += sem.length
      }
      // Mudança só no desenho da tela não aparece nas consultas.
      if (estado.codigoDoKit && estado.codigoDoKit !== codigo) rodar = true
      if (!rodar) {
        if (plano) {
          const diferentes = [...gruposDiferentes(plano, execucao.pasta, 'sql'), ...gruposDiferentes(plano, execucao.pasta, 'metricView'), ...gruposDaTela(execucao.pasta)], g = aberto(diferentes)
          if (g) {
            const horas = idadeDosDados(execucao.pasta)
            return agente(g, plano, diferentes.length - 1, g.itens ? [`${horas === undefined ? 'A hora dos dados do Power BI não foi informada.' : `Os dados do Power BI tinham ${horas} hora(s) quando foram comparados.`} Siga a ordem de causas da skill provar-numeros: só a última é a tradução.`] : [])
          }
          esgotados += diferentes.length
        }
        const { passos } = conferirRelatorio(execucao.pasta)
        pendencias = passos.filter((p) => p.estado === 'corrigir' || p.estado === 'falta')
        // Uma leitura interrompida é retomada sozinha, uma vez.
        if (!estado.repetida && lerJson(join(execucao.pasta, 'parcial.json'))?.concluido === false) { estado.repetida = true; rodar = true }
      }
    }
    if (!rodar) {
      estado.foco = undefined; guardar()
      if (!pendencias.length) return { saida: 0, linhas: ['PRONTO PARA O SEU ACEITE', 'Números, tela e arquivos conferidos. Abra original, réplica, HTML e React lado a lado e siga o passo 8 do roteiro. Este comando não homologa.'] }
      return pessoa(...pendencias.map((p) => `- ${p.nome}: ${p.detalhe}\n  ${p.acao}`), ...(esgotados ? [`- ${esgotados} caso(s) ficaram sem solução depois das tentativas do agente. Decida: ajuda do dono do número, ou retirar do escopo por escrito.`] : []), 'Resolva tudo de uma vez e peça para continuar. Se você mudou algo fora daqui, o agente usa npm run entrega:ciclo -- --de-novo.')
    }
    if (estado.rodadas >= mandato.rodadas) { guardar(); return pessoa(`- O kit já rodou ${estado.rodadas} vez(es), que é o limite autorizado. Para seguir, autorize de novo: npm run entrega:autorizar`) }
    montar(raiz)
    estado.rodadas++; guardar()
    contar(`Rodada ${estado.rodadas} de ${mandato.rodadas}: abrindo o kit. Se aparecer a janela de login, a pessoa precisa entrar com a conta.`)
    const antes = execucao?.nome, r = await kit(raiz, mandato.relatorio)
    if (r.codigo === 3) return pessoa(`- ${r.motivo || 'O kit parou em algo que só você pode responder. Abra kit-databricks\\INICIAR.cmd uma vez, resolva o que ele mostrar e peça para continuar.'}`)
    if (r.codigo !== 0 || ultimaExecucao(raiz, mandato.relatorio)?.nome === antes) return pessoa('- O kit não terminou. Abra kit-databricks\\INICIAR.cmd para ver a mensagem.')
    deNovo = false; if (estado.codigoDoKit && estado.codigoDoKit !== codigo) estado.repetida = false
    estado.codigoDoKit = codigo; guardar()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { const { saida, linhas } = await ciclo({ contar: console.log, deNovo: process.argv.includes('--de-novo'), passar: process.argv.includes('--passar') }); console.log(linhas.join('\n')); process.exitCode = saida } catch (erro) { console.error(erro.cause ? erro.message : erro instanceof Error && /^O (?:kit|conversor)/.test(erro.message) ? erro.message : `O ciclo falhou (${erro?.constructor?.name ?? 'erro'}). Rode npm test para achar a causa.`); process.exitCode = 1 }
}
