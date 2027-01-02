import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { planDatabricks } from '../server/databricks-plan.ts'
import { useServiceDay } from '../server/powerbi-filters.ts'
import { loadPowerBISource, planPowerBIChecks } from '../server/powerbi-homologation.ts'
import { gravarMandato, lerMandato, relatoriosDaEntrada } from './autorizar-entrega.mjs'
import { ciclo } from './ciclo-entrega.mjs'
import { criarMascara } from './mascarar-dax.mjs'

const raizDoRepo = fileURLToPath(new URL('../../', import.meta.url))
const SEGREDO = 'NomeSigiloso', QUANDO = new Date('2027-01-02T12:00:00Z'), ALVO = { catalog: 'loja', schema: 'power_bi' }

/** O mesmo pacote que o kit guarda: páginas do relatório e definição do modelo, só com dados fictícios. */
function pacote(mudar = () => {}) {
  const paginas = Object.fromEntries(Object.entries(unzipSync(new Uint8Array(readFileSync(join(raizDoRepo, 'app/fixtures/powerbi-pbix/LojaFicticia.pbix'))))).filter(([n]) => /^Report\/definition\/.+\.json$/.test(n)))
  const modelo = JSON.parse(readFileSync(join(raizDoRepo, 'kit-databricks/fonte/teste/dados/model.bim'), 'utf8').replace(/^\uFEFF/, ''))
  mudar(modelo.model)
  return zipSync({ ...paginas, 'Modelo.SemanticModel/model.bim': strToU8(JSON.stringify(modelo)) })
}
const planejar = (zip) => { useServiceDay(QUANDO); try { const f = loadPowerBISource(zip, 'x.zip'); return planDatabricks(f.spec, planPowerBIChecks(f), ALVO) } finally { useServiceDay(null) } }
const medidaNova = (expression) => (model) => { model.tables.find((t) => t.measures?.length).measures.push({ name: SEGREDO, expression }) }

/** Uma pasta com o mínimo do projeto. `codigo` faz o papel do conversor que o agente corrige. */
function projeto({ formulas = true, rodadas = 3 } = {}) {
  const raiz = mkdtempSync(join(tmpdir(), 'ciclo-')), escrever = (nome, texto) => { mkdirSync(join(raiz, nome, '..'), { recursive: true }); writeFileSync(join(raiz, nome), texto) }
  for (const nome of ['app/server/a.ts', 'app/shared/b.ts', 'kit-databricks/fonte/c.ts', 'kit-databricks/homologar.ps1']) escrever(nome, '1')
  escrever(`kit-databricks/entrada/${SEGREDO}/r.pbix`, 'pbix'); escrever(`kit-databricks/entrada/${SEGREDO}/m.bim`, 'bim')
  gravarMandato(raiz, relatoriosDaEntrada(raiz)[0], { rodadas, formulas }, QUANDO)
  let hora = 10
  const execucao = (zip, { rota = () => 'passed', tela = 'ok', concluido = true, plano = planejar(zip) } = {}) => {
    const pasta = `kit-databricks/resultados/2027-01-02_${hora++}-00-00/${SEGREDO}/`, outcomes = plano.checks.map((c) => ({ id: c.id, title: SEGREDO, routes: Object.fromEntries([['sql', c.sql], ['metricView', c.metricView], ['genie', c.metricView]].map(([k, sql]) => [k, { status: sql ? rota(k, c) : 'not-converted', reason: SEGREDO }])) }))
    const valores = (n) => ({ results: plano.checks.map((c) => ({ id: c.id, rows: [[SEGREDO, n]] })) })
    for (const [nome, x] of Object.entries({ 'plano.json': plano, 'evidencia.json': { generatedAt: QUANDO.toISOString(), outcomes }, 'parcial.json': { concluido }, 'valores-powerbi.json': valores(1), 'valores-sql.json': valores(2), 'prova-por-visual.json': { visuals: [{ id: 'p/v', title: SEGREDO, status: tela === 'ok' ? 'ok' : 'diverge' }] },
      'comparacao-visual.json': { itens: [{ paginaId: 'p', id: 'v', titulo: SEGREDO, tipo: 'card', caminhos: { imagemReplica: { estado: 'ok' }, textos: { estado: tela, detalhes: [SEGREDO] } }, parecer: { estado: tela } }] } })) escrever(pasta + nome, JSON.stringify(x))
    for (const nome of ['replica-power-bi.zip', 'relatorio-em-html.html', 'projeto-react.zip']) escrever(pasta + nome, '')
    writeFileSync(join(raiz, pasta, 'conversao.zip'), zip)
  }
  let vezes = 0
  const passo = async (kit = () => { throw new Error('o kit não devia rodar') }, mais = {}) => {
    const r = await ciclo({ raiz, agora: QUANDO, montar: () => {}, kit: async () => { vezes++; return await kit() ?? { codigo: 0 } }, ...mais }), texto = r.linhas.join('\n')
    assert.ok(!texto.includes(SEGREDO), `mostrou um nome: ${texto}`)
    return { ...r, texto }
  }
  return { raiz, escrever, execucao, passo, vezes: () => vezes, fim: () => rmSync(raiz, { recursive: true, force: true }) }
}

test('sem autorização, vencida ou com o arquivo trocado, o ciclo para e não abre o kit', async () => {
  const p = projeto()
  try {
    assert.ok(lerMandato(p.raiz, QUANDO).mandato)
    assert.match(lerMandato(p.raiz, new Date('2027-02-01')).falta, /venceu/)
    p.escrever(`kit-databricks/entrada/${SEGREDO}/r.pbix`, 'outro')
    const r = await p.passo()
    assert.equal(r.saida, 3); assert.match(r.texto, /mudou depois da autorização/)
    rmSync(join(p.raiz, 'artifacts'), { recursive: true })
    assert.match((await p.passo()).texto, /Ainda não há autorização/)
  } finally { p.fim() }
})

test('um agente não consegue dar a autorização', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./autorizar-entrega.mjs', import.meta.url))], { input: '1\ns\n\ns\nAUTORIZO\n', encoding: 'utf8' })
  assert.equal(r.status, 1); assert.match(r.stderr, /Um agente não pode/)
})

test('roda o kit sozinho e, com tudo igual, só pede o aceite', async () => {
  const p = projeto()
  try {
    const r = await p.passo(() => p.execucao(pacote()))
    assert.equal(r.saida, 0, r.texto); assert.match(r.texto, /não homologa/); assert.equal(p.vezes(), 1)
    assert.equal((await p.passo()).saida, 0)
  } finally { p.fim() }
})

test('medida sem tradução vai ao agente com apelidos, a correção é conferida sem o kit, e só então ele roda', async () => {
  const p = projeto(), ruim = pacote(medidaNova("PATHITEM(\"NomeSigiloso|9731\", 2) // NomeSigiloso")), plano = planejar(ruim)
  try {
    assert.ok(plano.measures.some((m) => m.status === 'not-converted'))
    p.execucao(ruim)
    let r = await p.passo()
    assert.equal(r.saida, 2, r.texto); assert.match(r.texto, /Tentativa 1 de 3/); assert.match(r.texto, /PATHITEM\("texto1", 1001\)/); assert.doesNotMatch(r.texto, /9731/)
    // Sem mudança no código, repetir o comando não gasta tentativa.
    assert.match((await p.passo()).texto, /Tentativa 1 de 3/)
    p.escrever('app/server/a.ts', '2')
    assert.match((await p.passo()).texto, /Tentativa 2 de 3/)
    // A correção de mentira: o mesmo relatório agora converte, e as consultas ficam diferentes das gravadas.
    const pasta = join(p.raiz, 'kit-databricks/resultados/2027-01-02_10-00-00', SEGREDO)
    writeFileSync(join(pasta, 'conversao.zip'), pacote(medidaNova('1 + 1')))
    p.escrever('app/server/a.ts', '3')
    r = await p.passo(() => p.execucao(pacote(medidaNova('1 + 1'))))
    assert.equal(r.saida, 0, r.texto); assert.equal(p.vezes(), 1)
  } finally { p.fim() }
})

test('depois de três tentativas sem resolver, o caso vai para a pessoa junto com o resto', async () => {
  const p = projeto(), ruim = pacote(medidaNova('PATHITEM("a|b", 2)'))
  try {
    p.execucao(ruim)
    for (let n = 1; n <= 3; n++) { const r = await p.passo(); assert.equal(r.saida, 2); assert.match(r.texto, new RegExp(`Tentativa ${n} de 3`)); p.escrever('app/server/a.ts', `v${n}`) }
    const r = await p.passo()
    assert.equal(r.saida, 3, r.texto); assert.match(r.texto, /ficaram sem solução/); assert.equal(p.vezes(), 0)
  } finally { p.fim() }
})

test('sem permissão para fórmulas, só as funções aparecem', async () => {
  const p = projeto({ formulas: false })
  try { p.execucao(pacote(medidaNova('PATHITEM("a|b", 2)'))); const r = await p.passo(); assert.equal(r.saida, 2); assert.doesNotMatch(r.texto, /Fórmula com apelidos/) } finally { p.fim() }
})

test('número e tela diferentes vão ao agente; criar visões fica para a pessoa', async () => {
  const p = projeto()
  try {
    p.execucao(pacote(), { rota: (k) => k === 'sql' ? 'divergent' : 'passed' })
    let r = await p.passo()
    assert.equal(r.saida, 2); assert.match(r.texto, /número diferente no SQL/); assert.match(r.texto, /mesmas linhas, com valores diferentes/)
    // Não é a tradução: o agente passa o caso adiante sem mudar o conversor.
    const antes = r.texto.match(/Caso (\w+)/)[1]; r = await p.passo(undefined, { passar: true })
    assert.notEqual(r.texto.match(/Caso (\w+)/)?.[1], antes)
    p.execucao(pacote(), { tela: 'diverge' })
    r = await p.passo()
    assert.equal(r.saida, 2); assert.match(r.texto, /visual card, diferente em: textos/)
    p.execucao(pacote(), { rota: (k) => k === 'metricView' ? 'pending' : 'passed' })
    r = await p.passo()
    assert.equal(r.saida, 3); assert.match(r.texto, /Criar as visões depende de autorização/)
    // A pessoa resolveu fora daqui: o kit roda de novo só quando pedem.
    r = await p.passo(() => p.execucao(pacote()), { deNovo: true })
    assert.equal(r.saida, 0, r.texto)
  } finally { p.fim() }
})

test('leitura interrompida é retomada uma vez; o limite de rodadas e o pedido do kit param o ciclo', async () => {
  const p = projeto({ rodadas: 2 })
  try {
    p.execucao(pacote(), { concluido: false })
    const r = await p.passo(() => p.execucao(pacote(), { concluido: false }))
    assert.equal(r.saida, 3); assert.equal(p.vezes(), 1)
    const parado = await p.passo(() => ({ codigo: 3, texto: SEGREDO }), { deNovo: true })
    assert.equal(parado.saida, 3); assert.match(parado.texto, /só você pode responder/)
    assert.match((await p.passo(undefined, { deNovo: true })).texto, /é o limite autorizado/)
  } finally { p.fim() }
})

test('uma execução que falhou não faz o resultado antigo valer para o código novo', async () => {
  const p = projeto()
  try {
    assert.equal((await p.passo(() => p.execucao(pacote()))).saida, 0)
    p.escrever('kit-databricks/fonte/c.ts', '2')
    assert.equal((await p.passo(() => ({ codigo: 1 }))).saida, 3)
    assert.equal((await p.passo(() => p.execucao(pacote()))).saida, 0); assert.equal(p.vezes(), 3)
  } finally { p.fim() }
})

test('a máscara esconde nomes, textos, números e comentários, e mantém a forma', () => {
  const m = criarMascara(['Receita Líquida'])
  assert.equal(m.mascarar("VAR corte = 37 /* Maria */\nRETURN CALCULATE([receita líquida], 'Clientes VIP'[Nome] = \"Maria\", DATEADD(Datas[Dia], -1, YEAR)) + corte"),
    "VAR v1 = 1001\nRETURN CALCULATE([Medida1], 'Tabela1'[Campo1] = \"texto1\", DATEADD('Tabela2'[Campo2], -1, YEAR)) + v1".replace('1001  \n', '1001\n'))
  assert.equal(m.mascarar('COUNTROWS(Salarios) + MinhaFuncao(Year) + 1'), "COUNTROWS('Tabela3') + FuncaoDesconhecida1('Tabela4') + 1")
  assert.doesNotMatch(m.mascarar('SUM(x) § Segredo'), /Segredo/)
})
