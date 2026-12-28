// Regras da comparação visual do kit: o que não foi visto por inteiro nunca sai como aprovado. Só dados fictícios.
import test from 'node:test'
import assert from 'node:assert/strict'
import { consultaVisual, temTotal } from '../../kit-databricks/fonte/visual/react/dax.js'
import { compararConsultas, compararTextos, conferirLinhas, conferirSegmentacao, fimSoNaTela, parecer } from '../../kit-databricks/fonte/visual/motor.js'

const r = (estado, mais = {}) => ({ estado, motivo: '', detalhes: [], ...mais })
const medidas = [{ expr: '[M1]', nome: 'v1' }, { expr: '[M2]', nome: 'v2' }]
const c = { a: { id: 'a', chavesDax: ["'D'[r]"], medidas, nomes: ['M1', 'M2'], filtros: [] }, b: [] }
const modelo = (...linhas) => ({ a: { linhas: linhas.map(([k, a, b]) => ({ 'D[r]': k, '[v1]': a, '[v2]': b })) } })
const tela = (...textos) => textos.map((t, i) => ({ t, x: 0, y: i * 20, l: 10, a: 10 }))

test('parecer: filtro ilegível e réplica escolhida que não pôde ser lida não são aprovados', () => {
  const base = { consultas: r('ok'), tela: r('ok'), textos: r('ok'), posicao: r('ok'), posicaoHtml: r('ok'), imagem: r('ok') }
  assert.equal(parecer(base, true, false).estado, 'ok')
  const { consultas: _c, tela: _t, textos: _x, ...filtro } = base
  assert.equal(parecer({ ...filtro, filtro: r('falta') }, false, false).estado, 'falta')
  assert.equal(parecer({ ...base, textosReplica: r('falta'), imagemReplica: r('falta') }, true, false).estado, 'falta')
  assert.equal(parecer({ ...base, textosReplica: r('falta'), imagemReplica: r('ok') }, true, false).estado, 'ok')
  assert.equal(parecer({ ...base, imagemReplica: r('falta') }, true, false).estado, 'falta')
  // Texto lido e incompleto não é coberto pela foto.
  assert.equal(parecer({ ...base, textos: r('falta', { parcial: true }) }, true, false).estado, 'falta')
  assert.equal(parecer({ ...base, imagemReplica: r('diverge') }, true, false).estado, 'diverge')
})

test('gráfico: rótulo de valor trocado ou ausente não passa só porque as categorias batem', () => {
  const comparar = (a, b, m = modelo(['Sul', 100, null])) => compararTextos('clusteredBarChart', tela(...a), tela(...b), c, m, 'HTML').estado
  assert.equal(comparar(['Sul', '100'], ['Sul', '100']), 'ok')
  assert.equal(comparar(['Sul', '100'], ['Sul', '999999']), 'diverge')
  assert.equal(comparar(['Sul', '100'], ['Sul']), 'falta')
  assert.equal(comparar(['Sul'], ['Sul']), 'ok')
})

test('tabela: só a linha cortada na borda pode faltar', () => {
  const m = modelo(['Sul', 10, 1], ['Norte', 20, 2], ['Leste', 30, 3])
  const comparar = (b) => compararTextos('tableEx', tela('Sul', '10', '1', 'Norte', '20', '2', 'Leste', '30', '3'), tela(...b), c, m, 'HTML')
  assert.equal(comparar(['Sul', '10', '1', 'Norte', '20', '2']).estado, 'ok')
  const curta = comparar(['Sul', '10', '1'])
  assert.equal(curta.estado, 'falta'); assert.equal(curta.parcial, true)
})

test('tabela: a linha de Total é comparada à parte, com qualquer quantidade de linhas à vista', () => {
  const m = modelo(['Sul', 10, 1], ['Norte', 20, 2], ['Leste', 30, 3])
  const grade = (...linhas) => linhas.flatMap((l, i) => l.map((t, k) => ({ t, x: k * 50, y: i * 20, l: 10, a: 10 })))
  const comparar = (a, b) => compararTextos('tableEx', grade(...a), grade(...b), c, m, 'HTML')
  const corpo = [['Sul', '10', '1'], ['Norte', '20', '2'], ['Leste', '30', '3']], total = ['Total', '60', '4']
  assert.equal(comparar([...corpo, total], [...corpo, total]).estado, 'ok')
  assert.equal(comparar([...corpo, total], [...corpo.slice(0, 2), total]).estado, 'ok')
  // A soma das linhas não serve quando a medida é média ou contagem distinta.
  assert.equal(comparar([...corpo, total], [...corpo, ['Total', '60', '6']]).estado, 'diverge')
  assert.match(comparar([...corpo, total], corpo).motivo, /não mostra a linha de Total/)
  assert.equal(comparar(corpo, [...corpo, total]).estado, 'falta')
})

test('tabela: o Total é uma consulta sem categorias, e respeita o filtro por valor de medida', () => {
  const coluna = { tipo: 'coluna', tabela: 'Lojas', campo: 'Loja', ref: 'a' }, medida = { tipo: 'medida', tabela: 'Vendas', campo: 'Pedidos', ref: 'b' }
  const v = { id: 't', tipo: 'tableEx', o: {}, papeis: { Values: [coluna, medida] }, filtros: [], parametros: [] }, rel = { paginas: [] }, pagina = { visuais: [v] }
  const total = (x) => consultaVisual(rel, pagina, { ...v, ...x }, {}, 0, 0)
  assert.doesNotMatch(total({}).dax, /'Lojas'/)
  assert.equal(total({ papeis: { Values: [medida] } }), null)
  assert.equal(temTotal(v), true)
  assert.equal(temTotal({ ...v, o: { total: { base: { totals: false } } } }), false)
  const filtrada = total({ filtros: [{ campo: medida, predicado: '[Pedidos] > 5' }] }).dax
  assert.match(filtrada, /VAR __f1 = FILTER\(SUMMARIZECOLUMNS\('Lojas'\[Loja\], "f0"/)
  assert.doesNotMatch(filtrada.split('EVALUATE')[1], /FILTER/)
})

test('exportação: valor onde o modelo está vazio diverge, e linhas a menos não são aprovadas', () => {
  const conferir = (cabecalho, linhas, ...m) => conferirLinhas(cabecalho, linhas, c, modelo(...m), 'exportação').estado
  assert.equal(conferir(['r', 'M1', 'M2'], [['Sul', '10', '']], ['Sul', 10, null]), 'ok')
  assert.equal(conferir(['r', 'M1', 'M2'], [['Sul', '10', '999999']], ['Sul', 10, null]), 'diverge')
  assert.equal(conferir(['r', 'x', 'y'], [['Sul', '10', '999999']], ['Sul', 10, null]), 'falta')
  assert.equal(conferir(['r', 'M1', 'M2'], [['Sul', '10', '1']], ['Sul', 10, 1], ['Norte', 5, 1]), 'falta')
})

test('filtro de período: fim que só existe no publicado precisa ser o limite dos dados', () => {
  const seg = { periodo: true, salvo: { de: '2026-01-01', ate: null } }
  const estado = { filters: [{ conditions: [{ operator: 'GreaterThanOrEqual', value: '2026-01-01' }, { operator: 'LessThanOrEqual', value: '2026-01-31' }] }] }
  assert.equal(fimSoNaTela(seg, estado), '2026-01-31')
  assert.equal(conferirSegmentacao(seg, estado).estado, 'falta')
  assert.equal(conferirSegmentacao(seg, estado, '2026-12-31').estado, 'falta')
  assert.equal(conferirSegmentacao(seg, estado, '2026-01-31').estado, 'ok')
})

test('consultas: resultado cortado pelo limite não é aprovado', () => {
  const linhas = (n) => ({ linhas: Array.from({ length: n }, (_, i) => ({ 'D[r]': `x${i}`, '[v1]': i, '[v2]': 1 })) })
  const duas = { ...c, b: [{ id: 'b', chaves: ["'D'[r]"], avisos: [], filtros: [], medidas }] }
  assert.equal(compararConsultas(duas, { a: linhas(700), b: linhas(700) }, {}).estado, 'ok')
  assert.equal(compararConsultas(duas, { a: linhas(700), b: linhas(500) }, {}).estado, 'falta')
})
