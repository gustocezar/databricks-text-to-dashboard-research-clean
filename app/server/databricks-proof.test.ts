import test from 'node:test'
import assert from 'node:assert/strict'
import type { DatabricksPlan, ThreeWayOutcome } from './databricks-plan'
import { proveVisuals, renderVisualProof, type ScreenItem } from './databricks-proof'

const check = (id: string) => ({ id, title: id, kind: 'visual' as const, dax: 'EVALUATE', filters: [], keys: [{ id: 'mes', name: 'Mês' }], values: [{ id: 'receita', name: 'Receita' }], sql: 'SELECT' })
const plan = { checks: [check('p/a')], visuals: [{ id: 'p/a', title: 'a' }] } as unknown as DatabricksPlan
const rows = [['jan', 10], ['fev', 20]] as [string, number][]
const powerbi = { engine: 'teste', results: [{ id: 'p/a', columns: 2, rows }] }
const answer = (values = rows) => ({ q: { results: [{ tables: [{ rows: values.map(([mes, v1]) => ({ 'C[Mês]': mes, '[v1]': v1 })) }] }] } })
const outcome = (status: string) => [{ id: 'p/a', title: 'a', reference: null, routes: { sql: { status } } }] as unknown as ThreeWayOutcome[]
const item = (change: Partial<ScreenItem> = {}): ScreenItem => ({ paginaId: 'p', pagina: 'Página', id: 'a', titulo: 'A <b>', tipo: 'barChart', cenario: 'salvo', comNumeros: true, consultas: ['q'], parecer: { estado: 'ok' }, ...change })
const status = (...[outcomes, items, answers = answer()]: [ThreeWayOutcome[], ScreenItem[], Parameters<typeof proveVisuals>[4]?]) => proveVisuals(plan, outcomes, powerbi, items, answers)[0]!

test('visual só é aprovado com as duas partes iguais e os mesmos números do Power BI', () => {
  assert.equal(status(outcome('passed'), [item()]).status, 'ok')
  // A ordem das linhas não importa.
  assert.equal(status(outcome('passed'), [item()], answer([...rows].reverse())).status, 'ok')
  assert.equal(status(outcome('divergent'), [item()]).status, 'diverge')
  assert.equal(status(outcome('passed'), [item({ parecer: { estado: 'diverge' } })]).status, 'diverge')
  for (const state of ['pending', 'not-converted']) assert.equal(status(outcome(state), [item()]).status, 'falta')
  assert.equal(status(outcome('passed'), [item({ parecer: { estado: 'falta' } })]).status, 'falta')
  assert.match(status(outcome('passed'), [item()], answer([['jan', 10], ['fev', 21]])).reason, /mudaram entre as duas comparações/)
  assert.equal(status(outcome('passed'), [item()], {}).status, 'falta')
  assert.match(status(outcome('passed'), []).reason, /não apareceu/)
  // Visual sem consulta montada continua na lista, com o motivo, mesmo quando a tela não o viu.
  const pending = { checks: [], visuals: [{ id: 'p/a', title: 'a', reason: 'filtro não lido' }] } as unknown as DatabricksPlan
  for (const items of [[item()], []]) { const [proof] = proveVisuals(pending, [], powerbi, items, answer()); assert.equal(proof!.status, 'falta'); assert.match(proof!.reason, /filtro não lido/) }
})

test('matriz só é aprovada com os totais provados no Databricks e iguais aos do HTML', () => {
  const total = { ...check('p/a/nivel-0-0'), kind: 'level' as const, visual: 'p/a', columns: [], keys: [] }
  const matrix = { ...plan, checks: [check('p/a'), total] } as unknown as DatabricksPlan
  const both = { ...powerbi, results: [...powerbi.results, { id: total.id, columns: 1, rows: [[30]] }] }
  const run = (verdict: string, shown = 30, levels = [{ id: 't', chaves: [], medidas: ['[m0]'] }]) => proveVisuals(matrix, [...outcome('passed'), { ...outcome(verdict)[0]!, id: total.id }], both,
    [item({ niveis: levels })], { ...answer(), t: { results: [{ tables: [{ rows: [{ '[m0]': shown }] }] }] } })
  assert.equal(run('passed').length, 1)
  assert.equal(run('passed')[0]!.status, 'ok')
  assert.equal(run('divergent')[0]!.status, 'diverge')
  assert.match(run('pending')[0]!.reason, /1 de 1 totais/)
  for (const proof of [run('passed', 31)[0]!, run('passed', 30, [])[0]!]) { assert.equal(proof.status, 'falta'); assert.match(proof.reason, /totais da matriz no HTML/) }
})

test('a pior situação da tela decide, e textos sem números ficam fora', () => {
  const period = item({ cenario: 'periodo', consultas: ['outra'], parecer: { estado: 'diverge' } })
  assert.equal(status(outcome('passed'), [period, item()]).status, 'diverge')
  assert.equal(proveVisuals(plan, outcome('passed'), powerbi, [item(), item({ id: 'titulo', comNumeros: false })], answer()).length, 1)
  const page = renderVisualProof('Loja', [status(outcome('passed'), [item()])], 'hoje')
  assert.match(page, /1 de 1 visuais/)
  assert.doesNotMatch(page, /A <b>/)
})
