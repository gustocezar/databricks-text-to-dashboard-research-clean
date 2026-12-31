import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./conferir-entrega.mjs', import.meta.url))
const SEGREDO = 'NomeSigiloso'

/** Um relatório com tudo aprovado, com um nome sigiloso em cada lugar em que o kit grava nomes. */
function completo() {
  const rota = { status: 'passed', reason: SEGREDO }
  return {
    'plano.json': {
      id: 'aaaabbbbccccdddd', report: SEGREDO, source: { report: '1111222233334444', model: '5555666677778888' }, missingFields: [],
      measures: [{ name: SEGREDO, status: 'converted' }, { name: SEGREDO, status: 'sql-only', reason: `ALLSELECTED em ${SEGREDO}` }],
      checks: [{ id: 'p/v', title: SEGREDO, kind: 'visual', sql: 'SELECT 1' }, { id: 'm', title: SEGREDO, kind: 'measure', reason: `só no total ou por ${SEGREDO}` }],
      visuals: [{ id: 'p/v', title: SEGREDO }], tables: [{ table: SEGREDO }], baseViews: [{ name: SEGREDO }],
    },
    'evidencia.json': { outcomes: [{ id: 'p/v', title: SEGREDO, routes: { sql: { ...rota }, metricView: { ...rota }, genie: { status: 'pending', reason: SEGREDO } } }, { id: 'm', routes: { sql: { status: 'not-converted' }, metricView: { status: 'not-converted' }, genie: { status: 'not-converted' } } }] },
    'parcial.json': { concluido: true },
    'comparacao-visual.json': { nome: SEGREDO, itens: [{ paginaId: 'p', id: 'v', titulo: SEGREDO, caminhos: { imagemReplica: { estado: 'ok' } }, parecer: { estado: 'ok' } }] },
    'prova-por-visual.json': { visuals: [{ id: 'p/v', title: SEGREDO, status: 'ok' }] },
    'replica-power-bi.zip': '', 'relatorio-em-html.html': '', 'projeto-react.zip': '',
  }
}

function rodar(execucoes) {
  const raiz = mkdtempSync(join(tmpdir(), 'entrega-'))
  try {
    for (const [execucao, relatorios] of Object.entries(execucoes)) for (const [nome, arquivos] of Object.entries(relatorios)) {
      mkdirSync(join(raiz, execucao, nome), { recursive: true })
      for (const [arquivo, conteudo] of Object.entries(arquivos)) writeFileSync(join(raiz, execucao, nome, arquivo), typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo))
    }
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, '--resultados', raiz], { encoding: 'utf8' })
    assert.ok(!`${stdout}${stderr}`.includes(SEGREDO), `mostrou um nome: ${stdout}${stderr}`)
    return { status, texto: stdout + stderr }
  } finally { rmSync(raiz, { recursive: true, force: true }) }
}
const um = (mudar = () => {}) => { const r = completo(); mudar(r); return rodar({ '2026-01-02_10-00-00': { [SEGREDO]: r } }) }

test('relatório com todos os passos aprovados pede só o aceite humano', () => {
  const { status, texto } = um()
  assert.equal(status, 0, texto)
  assert.match(texto, /aceite do responsável/)
  assert.match(texto, /Este comando não homologa/)
})

test('cada pendência para no passo certo e nunca passa por aprovada', () => {
  const casos = [
    [(r) => { r['plano.json'].missingFields = [{ field: SEGREDO }] }, /\[CORRIGIR\] Mesma versão/],
    [(r) => { Object.assign(r['plano.json'].measures[0], { status: 'not-converted', reason: `usa ALLEXCEPT em ${SEGREDO}[FORMATO]` }) }, /1 de 2 medidas.*ALLEXCEPT \(1\)/],
    [(r) => { delete r['plano.json'].checks[0].sql }, /1 de 1 consultas dos visuais/],
    [(r) => { r['evidencia.json'].outcomes[0].routes.sql.status = 'divergent' }, /\[CORRIGIR\] Databricks igual ao Power BI/],
    [(r) => { r['evidencia.json'].outcomes[0].routes.sql.status = 'pending' }, /\[FALTA\] +Databricks igual ao Power BI/],
    [(r) => { r['parcial.json'].concluido = false }, /parou antes do fim/],
    [(r) => { delete r['projeto-react.zip'] }, /faltam: React/],
    [(r) => { delete r['comparacao-visual.json'].itens[0].caminhos.imagemReplica }, /réplica publicada não foi comparada/],
    [(r) => { r['comparacao-visual.json'].itens.push({ paginaId: 'p', id: 'v', caminhos: {}, parecer: { estado: 'diverge' } }) }, /\[CORRIGIR\] Tela igual/],
    [(r) => { r['prova-por-visual.json'].visuals[0].status = 'falta' }, /\[FALTA\] +Prova por visual: 0 de 1/],
    [(r) => { delete r['prova-por-visual.json'] }, /\[FALTA\] +Prova por visual: não existe/],
    [(r) => { delete r['plano.json']; r['pedido-ao-administrador.md'] = SEGREDO }, /Fabric não entregou o modelo/],
    [(r) => { r['plano.json'] = '{"id":' }, /plano\.json está cortado/],
    [(r) => { r['plano.json'] = {} }, /formato inesperado/],
  ]
  for (const [mudar, esperado] of casos) {
    const { status, texto } = um(mudar)
    assert.equal(status, 2, texto)
    assert.match(texto, esperado)
    assert.match(texto, /0 de 1 relatório/)
  }
})

test('vale só a execução mais recente de cada relatório', () => {
  const novo = completo()
  novo['evidencia.json'].outcomes[0].routes.sql.status = 'divergent'
  const { status, texto } = rodar({ '2026-01-02_10-00-00': { a: completo(), b: completo() }, '2026-01-03_10-00-00': { a: novo } })
  assert.equal(status, 2)
  assert.match(texto, /Relatório 1 .*2026-01-03/)
  assert.match(texto, /Relatório 2 .*2026-01-02/)
  assert.match(texto, /1 de 2 relatório/)
})

test('sem resultados, diz para rodar o kit', () => {
  const { status, texto } = rodar({})
  assert.equal(status, 1)
  assert.match(texto, /Rode o kit primeiro/)
})
