// Recriar um relatório a partir do PBIX e homologar a réplica por código.
//   npm run powerbi:extrair -- relatorio.pbix --saida pasta
//   npm run powerbi:alterar -- --projeto pasta --mudancas mudancas.json --saida pasta-nova
//   npm run powerbi:modelos
//   npm run powerbi:homologar -- --original relatorio.pbix --replica pasta-do-projeto --saida pasta
//   npm run powerbi:mapa -- --original relatorio [--unity resultado.json] --saida pasta
//   npm run powerbi:databricks -- --original relatorio --catalogo x --esquema y [--grupos grupos.json] --saida pasta
//   npm run powerbi:consultar -- --plano pasta/plano.json --original relatorio.pbix --saida powerbi.json
//   npm run powerbi:comparar -- --plano pasta/plano.json --powerbi powerbi.json [--sql a.json] [--metrica b.json] [--genie c.json] --saida pasta
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { zipSync } from 'fflate'
import { PowerBIImportError } from '../server/powerbi.ts'
import { applyPowerBIChangeSet, readPowerBIProject } from '../server/powerbi-as-code.ts'
import { comparePowerBILayouts, comparePowerBIResults, loadPowerBISource, planPowerBIChecks } from '../server/powerbi-homologation.ts'
import { buildGenieCertification, buildGenieSpace, certifiedChecks, genieQuestion, labelGenieAnswer } from '../server/databricks-genie.ts'
import { compareWithPowerBI, DatabricksPlanError, planDatabricks } from '../server/databricks-plan.ts'
import { renderDatabricksReport } from '../server/databricks-report.ts'
import { applyUnityCatalog, buildEntityMap, summarizeEntityMap, unityQueries } from '../server/powerbi-entity-map.ts'
import { renderEntityMap } from '../server/powerbi-entity-map-html.ts'
import { compactPackage } from '../server/powerbi-package.ts'
import { buildPowerBIProject } from '../server/powerbi-project.ts'
import { POLICY_QUERY, policyArguments, windowsPowerShellEnv } from './powershell-policy.mjs'

const run = promisify(execFile)
const MAX_LOCAL_BYTES = 512 * 1024 * 1024
const runner = fileURLToPath(new URL('./powerbi-desktop.ps1', import.meta.url))

class UsageError extends Error {}

async function emptyFolder(path) {
  const folder = resolve(path)
  if (existsSync(folder) && (await readdir(folder)).length) throw new UsageError(`A pasta ${folder} já tem arquivos. Escolha outra, para nada ser sobrescrito.`)
  await mkdir(folder, { recursive: true })
  return folder
}

async function readBytes(path) {
  const file = resolve(path)
  if (!existsSync(file)) throw new UsageError(`Arquivo não encontrado: ${file}`)
  // Acima do limite, só o relatório e a descrição do modelo são lidos, por trechos; os dados das tabelas ficam no arquivo.
  if ((await stat(file)).size > MAX_LOCAL_BYTES) return await compactPackage(file)
  return new Uint8Array(await readFile(file))
}

async function zipFolder(root) {
  const files = {}
  async function visit(folder, prefix) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      // `.pbi` guarda cache com dados e preferências locais; não faz parte da definição.
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      if (entry.isDirectory()) await visit(join(folder, entry.name), `${prefix}${entry.name}/`)
      else if (entry.isFile()) files[prefix + entry.name] = new Uint8Array(await readFile(join(folder, entry.name)))
    }
  }
  await visit(root, '')
  return zipSync(files, { level: 0 })
}

/** Aceita PBIX, PBIT, ZIP, a pasta de um projeto PBIP ou o próprio arquivo .pbip. */
async function loadSource(path) {
  const target = resolve(path)
  if (!existsSync(target)) throw new UsageError(`Não encontrado: ${target}`)
  const folder = (await stat(target)).isDirectory() ? target : /\.pbip$/i.test(target) ? dirname(target) : undefined
  if (!folder) {
    const source = loadPowerBISource(await readBytes(target), basename(target), MAX_LOCAL_BYTES)
    source.spec.source.fileSize = (await stat(target)).size
    return { name: basename(target).replace(/\.\w+$/, ''), ...source }
  }
  const shortcut = (await readdir(folder)).find((name) => /\.pbip$/i.test(name))
  return { name: (shortcut || basename(folder)).replace(/\.pbip$/i, ''), ...loadPowerBISource(await zipFolder(folder), 'projeto.zip', MAX_LOCAL_BYTES) }
}

/** Os argumentos que respeitam a regra de scripts do computador. */
async function scriptPolicy(env) {
  try {
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', POLICY_QUERY], { windowsHide: true, env })
    return policyArguments(stdout)
  } catch (error) {
    throw new UsageError(`${error.stderr === undefined ? error.message : 'Não consegui ler a regra de scripts deste computador. Nada foi executado.'} Peça à TI a liberação deste arquivo: ${runner}`)
  }
}

async function desktop(mode, options = {}) {
  if (process.platform !== 'win32') throw new UsageError('A consulta aos modelos abertos funciona só no Windows, com o Power BI Desktop aberto.')
  const env = windowsPowerShellEnv(process.env), policy = await scriptPolicy(env)
  const folder = await mkdtemp(join(tmpdir(), 'powerbi-consulta-'))
  try {
    const output = join(folder, 'saida.json')
    const args = ['-NoProfile', '-NonInteractive', ...policy, '-File', runner, '-Mode', mode, '-Output', output]
    if (options.port) args.push('-Port', String(options.port))
    if (options.adomd) args.push('-Adomd', resolve(options.adomd))
    if (options.checks) {
      const plan = join(folder, 'plano.json')
      await writeFile(plan, JSON.stringify(options.checks.map(({ id, dax }) => ({ id, dax }))), 'utf8')
      args.push('-Plan', plan)
    }
    try { await run('powershell.exe', args, { windowsHide: true, env, maxBuffer: 16 * 1024 * 1024 }) } catch (error) {
      const detail = String(error.stderr || error.message)
      if (detail.includes('ADOMD_NOT_FOUND')) throw new UsageError(`Não encontrei a biblioteca de consulta da Microsoft (AdomdClient). Informe o caminho com --adomd. Detalhe: ${detail.replace(/\s+/g, ' ').slice(0, 600)}`)
      if (detail.includes('PORT_NOT_FOUND')) throw new UsageError('O modelo não está mais aberto no Power BI Desktop.')
      throw new Error(`O PowerShell não concluiu a consulta. Se a empresa bloqueia scripts, ou se o Windows marcou o arquivo como baixado da internet, peça a liberação deste arquivo: ${runner}\n${detail.slice(0, 1_500)}`)
    }
    return JSON.parse(await readFile(output, 'utf8'))
  } finally { await rm(folder, { recursive: true, force: true }) }
}

const titleOf = (value) => value.normalize('NFC').replace(/\s+[-–]\s+Power BI Desktop.*$/i, '').replace(/\.(?:pbix|pbip)$/i, '').replace(/^\*+|\*+$/g, '').trim().toLocaleLowerCase('pt-BR')

function chooseModel(models, name, port, role) {
  if (port) {
    const chosen = models.find((model) => model.port === Number(port))
    if (!chosen) throw new UsageError(`Nenhum modelo aberto na porta ${port}.`)
    return chosen
  }
  const matching = models.filter((model) => titleOf(model.title) === titleOf(name))
  if (matching.length === 1) return matching[0]
  const open = models.map((model) => `  porta ${model.port}: ${model.title || '(janela sem título)'}`).join('\n') || '  nenhum'
  throw new UsageError(`${matching.length ? 'Há mais de um modelo aberto' : 'Não encontrei aberto'} com o nome "${name}". Abra o arquivo no Power BI Desktop ou informe --porta-${role}.\nModelos abertos:\n${open}`)
}

const readJson = async (path) => JSON.parse((await readFile(resolve(path), 'utf8')).replace(/^\uFEFF/, ''))
const cell = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')

function report(evidence) {
  const label = { passed: 'igual', divergent: 'DIFERENTE', pending: 'não conferido' }
  return `${[
    '# Homologação por código', '',
    `- Original: ${evidence.original}`, `- Réplica: ${evidence.replica}`, `- Data: ${evidence.generatedAt}`, `- Resultado: **${evidence.summary}**`, '',
    'A aprovação final é de uma pessoa. Este relatório compara definição, filtros e números; ele não avalia a imagem desenhada na tela.', '',
    '## Filtros do original', '', ...(evidence.filters.length ? evidence.filters.map((filter) => `- ${filter}`) : ['- nenhum filtro ativo']), '',
    '## Valores', '', '| Visual | Resultado | Linhas | Observação |', '|---|---|---:|---|',
    ...evidence.values.map((item) => `| ${cell(item.title)} | ${label[item.status]} | ${item.rows} | ${cell(item.reason)} |`), '',
    '## Layout', '', ...(evidence.layout.length ? ['| Onde | O que mudou | Original | Réplica |', '|---|---|---|---|', ...evidence.layout.map((item) => `| ${cell(item.where)} | ${cell(item.what)} | ${cell(item.original)} | ${cell(item.replica)} |`)] : ['Páginas, posições, tipos, títulos, campos, filtros, tema e formatação são iguais.']),
  ].join('\n')}\n`
}

const scopeNames = { report: 'relatório inteiro', page: 'página', visual: 'visual', slicer: 'segmentação' }
function describeFilters(spec) {
  const pages = new Map(spec.report.pages.map((page) => [page.id, page]))
  return (spec.filterContext || []).map((filter) => {
    const page = pages.get(filter.page)
    const visual = page?.visuals.find((item) => item.id === filter.visual)
    return `${[scopeNames[filter.scope], page?.name, visual && (visual.title || visual.type)].filter(Boolean).join(' › ')}: ${filter.description}`
  })
}

const commands = {
  async extrair(positionals, options) {
    const source = positionals[0]
    if (!source) throw new UsageError('Informe o PBIX ou PBIT: npm run powerbi:extrair -- relatorio.pbix --saida pasta')
    const project = buildPowerBIProject(await readBytes(source), basename(source), MAX_LOCAL_BYTES)
    const folder = await emptyFolder(options.saida || join('artifacts', 'powerbi-replica', project.name))
    for (const [path, content] of project.files) {
      const file = join(folder, path)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, content)
    }
    const { summary } = project.spec
    console.log(`Projeto criado: ${join(folder, `${project.name}.pbip`)}`)
    console.log(`${summary.pages} página(s), ${summary.visuals} visual(is), ${summary.tables} tabela(s), ${summary.measures} medida(s), ${summary.relationships} relacionamento(s).`)
    const filters = describeFilters(project.spec)
    console.log(filters.length ? `Filtros ativos no original:\n${filters.map((filter) => `  ${filter}`).join('\n')}` : 'Nenhum filtro ativo no original.')
    for (const warning of project.warnings) console.log(`Atenção: ${warning}`)
  },

  /** Recebe só a lista de mudanças; a conferência da versão de partida é preenchida aqui. */
  async alterar(_positionals, options) {
    if (!options.projeto || !options.mudancas || !options.saida) throw new UsageError('Informe --projeto, --mudancas e --saida.')
    const sourceRoot = resolve(options.projeto), destinationRoot = resolve(options.saida)
    if (!existsSync(sourceRoot)) throw new UsageError(`Não encontrado: ${sourceRoot}`)
    if (existsSync(destinationRoot)) throw new UsageError(`${destinationRoot} já existe. Escolha outra pasta, para nada ser sobrescrito.`)
    const operations = JSON.parse((await readFile(resolve(options.mudancas), 'utf8')).replace(/^\uFEFF/, ''))
    if (!Array.isArray(operations)) throw new UsageError('O arquivo de mudanças precisa ser uma lista. Há um exemplo em docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md.')
    const { baselineId, sourceFingerprint } = await readPowerBIProject(sourceRoot)
    await mkdir(dirname(destinationRoot), { recursive: true })
    const evidence = await applyPowerBIChangeSet({ sourceRoot, destinationRoot, changeset: { kind: 'PowerBIChangeSet', version: 1, changesetId: `alteracao-${baselineId}`, baselineId, sourceFingerprint, operations } })
    console.log(`Cópia alterada: ${destinationRoot}\nMudanças aplicadas: ${evidence.operations.join(', ')}\nArquivos alterados:\n${evidence.changedFiles.map((file) => `  ${file}`).join('\n')}`)
    for (const warning of evidence.warnings) console.log(`Atenção: ${warning}`)
  },

  async modelos() {
    const models = await desktop('list')
    console.log(models.length ? models.map((model) => `porta ${model.port}: ${model.title || '(janela sem título)'}`).join('\n') : 'Nenhum modelo aberto no Power BI Desktop.')
  },

  async homologar(_positionals, options) {
    if (!options.original || !options.replica) throw new UsageError('Informe --original e --replica.')
    const [original, replica] = [await loadSource(options.original), await loadSource(options.replica)]
    const originalPlan = planPowerBIChecks(original), replicaPlan = planPowerBIChecks(replica)
    const layout = comparePowerBILayouts(original, replica)
    let values
    const id = original.spec.source.publishedModel?.id
    // Um relatório ligado a modelo publicado não abre modelo local; não há o que consultar neste computador.
    const sameModel = id && id === replica.spec.source.publishedModel?.id
    if (id && !sameModel && !options['so-definicao']) throw new UsageError('O original usa um modelo publicado e a réplica usa outro. A comparação de valores entre eles ainda não é feita por este comando; use --so-definicao.')
    if (sameModel || options['so-definicao']) values = [...originalPlan.checks, ...originalPlan.pending].map((item) => ({ id: item.id, title: item.title, status: 'pending', rows: 0, reason: item.reason || (sameModel ? 'usa o mesmo modelo publicado do original; confira os números na tela' : 'valores não consultados'), differences: [] }))
    else {
      const models = await desktop('list')
      const source = chooseModel(models, original.name, options['porta-original'], 'original')
      const target = chooseModel(models, replica.name, options['porta-replica'], 'replica')
      if (source.port === target.port) throw new UsageError('O original e a réplica apontam para o mesmo modelo aberto.')
      const query = (port) => desktop('query', { port, checks: originalPlan.checks, adomd: options.adomd })
      values = comparePowerBIResults({ original: originalPlan, replica: replicaPlan, originalResults: await query(source.port), replicaResults: await query(target.port), executionId: randomUUID() })
    }
    const count = (status) => values.filter((item) => item.status === status).length
    const divergent = count('divergent') > 0 || layout.length > 0
    const evidence = {
      kind: 'PowerBIReplicaEvidence', version: 1, generatedAt: new Date().toISOString(), original: original.name, replica: replica.name,
      status: divergent ? 'divergent' : count('pending') ? 'partial' : 'passed',
      summary: `${count('passed')} visual(is) com valores iguais, ${count('divergent')} diferente(s), ${count('pending')} não conferido(s); ${layout.length} diferença(s) de layout`,
      filters: describeFilters(original.spec), values, layout, queries: originalPlan.checks.map(({ id, dax }) => ({ id, dax })),
    }
    const folder = await emptyFolder(options.saida || join('artifacts', 'powerbi-homologacao', evidence.generatedAt.replace(/[:.]/g, '-')))
    await writeFile(join(folder, 'evidencia.json'), `${JSON.stringify(evidence, null, 2)}\n`, 'utf8')
    await writeFile(join(folder, 'relatorio.md'), report(evidence), 'utf8')
    console.log(`${evidence.summary}\nRelatório: ${join(folder, 'relatorio.md')}`)
    if (evidence.status !== 'passed') process.exitCode = 2
  },

  /** Tabelas, relacionamentos e linhagem até o Unity Catalog. Sem `--unity`, entrega as consultas que faltam rodar. */
  async mapa(_positionals, options) {
    if (!options.original || !options.saida) throw new UsageError('Informe --original e --saida.')
    const source = await loadSource(options.original), run = options.unity && await readJson(options.unity)
    if (run && (typeof run.engine !== 'string' || !Array.isArray(run.results))) throw new UsageError(`${options.unity} precisa informar "engine" (onde rodou) e "results".`)
    const base = buildEntityMap(source, source.name), map = run ? applyUnityCatalog(base, run) : base, queries = unityQueries(base)
    const folder = await emptyFolder(options.saida)
    await writeFile(join(folder, 'mapa.html'), renderEntityMap(map, new Date().toLocaleString('pt-BR')), 'utf8')
    await writeFile(join(folder, 'mapa.json'), `${JSON.stringify(map, null, 2)}\n`, 'utf8')
    if (queries.length) await writeFile(join(folder, 'conferir-no-unity-catalog.sql'), queries.map(({ id, title, sql }) => `-- ${title} (id: ${id})\n${sql};\n`).join('\n'), 'utf8')
    const total = summarizeEntityMap(map)
    console.log(`${total.tables} tabela(s): ${total.direct} do Unity Catalog, ${total.partial} em parte, ${total.derived} calculada(s) com dados de lá, ${total.none} de fora, ${total.unknown} sem origem identificada.\nMapa: ${join(folder, 'mapa.html')}`)
    for (const entity of map.entities.filter((item) => item.link === 'unknown')) console.log(`  ${entity.name}: ${entity.notes.join('; ')}`)
  },

  /** Só gera arquivos: nenhum comando é enviado ao Databricks. */
  async databricks(_positionals, options) {
    if (!options.original || !options.catalogo || !options.esquema || !options.saida) throw new UsageError('Informe --original, --catalogo, --esquema e --saida.')
    if (![options.catalogo, options.esquema].every((name) => /^\w+$/.test(name))) throw new UsageError('Catálogo e esquema aceitam só letras, números e sublinhado.')
    const groups = options.grupos ? await readJson(options.grupos) : {}
    const source = await loadSource(options.original)
    const plan = { ...planDatabricks(source.spec, planPowerBIChecks(source), { catalog: options.catalogo, schema: options.esquema, groups: groups.papeis, fullAccessGroup: groups.acessoTotal }), report: source.name }
    const folder = await emptyFolder(options.saida)
    const sql = (items) => `${items.join(';\n\n')}${items.length ? ';\n' : ''}`
    const write = (name, content) => writeFile(join(folder, name), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`, 'utf8')
    await write('plano.json', { ...plan, reportFilters: describeFilters({ ...source.spec, filterContext: (source.spec.filterContext || []).filter((filter) => filter.scope === 'report') }).map((item) => item.replace(/^relatório inteiro: /, '')) })
    await write('1-visoes-base.sql', sql(plan.baseViews.map((view) => view.sql ?? `-- ${view.base}: ${view.reason}`)))
    await write('2-metric-views.sql', sql(plan.metricViews.map((view) => view.sql)))
    await write('3-verificacoes-dos-dados.sql', sql(plan.integrity.map((check) => `-- ${check.title}: precisa dar 0\n${check.sql}`)))
    await write('4-linhagem-no-unity-catalog.sql', sql(plan.catalogChecks))
    await write('5-consultas-de-conferencia.sql', sql(plan.checks.map((check) => `-- ${check.title}\n${check.sql ?? `-- não convertida: ${check.reason}`}`)))
    await write('relatorio.html', renderDatabricksReport(plan, compareWithPowerBI(plan, {}), { engines: {}, generatedAt: new Date().toLocaleString('pt-BR') }))
    if (plan.missingFields.length) console.log(`Atenção: o relatório usa ${plan.missingFields.length} campo(s) que o modelo lido não tem. O relatório e o modelo podem ser de versões diferentes:\n${plan.missingFields.map((item) => `  ${item.field} (página ${item.page}, visual ${item.title})`).join('\n')}`)
    const count = (status) => plan.measures.filter((measure) => measure.status === status).length
    console.log(`Arquivos em ${folder}\n${count('converted')} medida(s) convertida(s), ${count('sql-only')} só em SQL, ${count('not-converted')} não convertida(s).`)
    for (const measure of plan.measures.filter((item) => item.reason)) console.log(`  ${measure.name}: ${measure.reason}`)
    for (const table of plan.tables.filter((item) => item.reason)) console.log(`Atenção: ${table.table}: ${table.reason}`)
  },

  async consultar(_positionals, options) {
    if (!options.plano || !options.original || !options.saida) throw new UsageError('Informe --plano, --original e --saida.')
    const plan = await readJson(options.plano)
    const output = resolve(options.saida)
    if (existsSync(output)) throw new UsageError(`${output} já existe. Escolha outro nome.`)
    const model = chooseModel(await desktop('list'), basename(options.original).replace(/\.\w+$/, ''), options['porta-original'], 'original')
    const results = await desktop('query', { port: model.port, checks: plan.checks, adomd: options.adomd })
    await writeFile(output, `${JSON.stringify({ engine: 'Power BI Desktop', plan: plan.id, results })}\n`, 'utf8')
    console.log(`${results.length} consulta(s), ${results.filter((item) => item.error).length} com erro: ${output}`)
  },

  async comparar(_positionals, options) {
    if (!options.plano || !options.powerbi || !options.saida) throw new UsageError('Informe --plano, --powerbi e --saida.')
    const plan = await readJson(options.plano)
    const runs = {}
    for (const [route, file] of [['powerbi', options.powerbi], ['sql', options.sql], ['metricView', options.metrica], ['genie', options.genie]]) if (file) {
      runs[route] = await readJson(file)
      if (typeof runs[route].engine !== 'string' || !Array.isArray(runs[route].results)) throw new UsageError(`${file} precisa informar "engine" (onde rodou) e "results".`)
    }
    const outcomes = compareWithPowerBI(plan, runs)
    const certified = certifiedChecks(plan, outcomes)
    const folder = await emptyFolder(options.saida)
    const write = (name, content) => writeFile(join(folder, name), `${JSON.stringify(content, null, 2)}\n`, 'utf8')
    const engines = Object.fromEntries(Object.entries(runs).map(([route, run]) => [route, run.engine]))
    const labels = runs.genie?.results.map((item) => ({ id: item.id, ...labelGenieAnswer(plan, certified, item.sql) }))
    const generatedAt = new Date().toISOString()
    await write('evidencia.json', { kind: 'PowerBIDatabricksEvidence', version: 1, generatedAt, report: plan.report, engines, outcomes, ...(labels ? { genieLabels: labels } : {}) })
    await write('genie-espaco.json', buildGenieSpace(plan, certified, plan.reportFilters || []))
    await write('genie-selo.json', buildGenieCertification(plan, certified, generatedAt))
    await write('genie-perguntas.json', certified.map((check) => ({ id: check.id, question: genieQuestion(check) })))
    await writeFile(join(folder, 'relatorio.html'), renderDatabricksReport(plan, outcomes, { engines, generatedAt: new Date(generatedAt).toLocaleString('pt-BR') }), 'utf8')
    let divergent = 0
    for (const [route, title] of [['sql', 'SQL'], ['metricView', 'Metric view'], ['genie', 'Genie']]) {
      const count = (status) => outcomes.filter((item) => item.routes[route].status === status).length
      divergent += count('divergent')
      console.log(`${title}: ${count('passed')} iguais, ${count('divergent')} diferentes, ${count('pending')} não conferidas, ${count('not-converted')} não convertidas`)
    }
    console.log(`Relatório: ${join(folder, 'relatorio.html')}`)
    if (divergent || outcomes.some((item) => item.routes.sql.status === 'pending')) process.exitCode = 2
  },
}

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { saida: { type: 'string' }, original: { type: 'string' }, replica: { type: 'string' }, projeto: { type: 'string' }, mudancas: { type: 'string' }, catalogo: { type: 'string' }, esquema: { type: 'string' }, grupos: { type: 'string' }, unity: { type: 'string' }, plano: { type: 'string' }, powerbi: { type: 'string' }, sql: { type: 'string' }, metrica: { type: 'string' }, genie: { type: 'string' }, 'porta-original': { type: 'string' }, 'porta-replica': { type: 'string' }, adomd: { type: 'string' }, 'so-definicao': { type: 'boolean' } },
  })
  const [command, ...rest] = positionals
  if (!Object.hasOwn(commands, command ?? '')) throw new UsageError('Comandos: extrair, alterar, modelos, homologar, mapa, databricks, consultar, comparar.')
  await commands[command](rest, values)
} catch (error) {
  console.error(error instanceof UsageError || error instanceof PowerBIImportError || error instanceof DatabricksPlanError || error?.code?.startsWith?.('ERR_PARSE_ARGS') ? error.message : error)
  process.exitCode = 1
}
