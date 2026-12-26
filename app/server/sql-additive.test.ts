import test from 'node:test'
import assert from 'node:assert/strict'
import { additiveColumns, isAdditiveExpression } from './sql-additive'

const can = (expression: string) => additiveColumns(`SELECT mes, ${expression} AS x FROM a.b.c GROUP BY mes`, ['mes', 'x'], ['receita'])[1]

test('soma entre linhas só quando a conta da consulta permite, qualquer que seja o nome', () => {
  for (const item of ['SUM(valor)', 'sum(v.preco * v.qtd)', 'SUM(valor) FILTER (WHERE canal = \'(\')', 'COUNT(*)', 'COUNT(1)', 'COALESCE(SUM(valor), 0)', 'ROUND(SUM(valor), 2)', 'CAST(SUM(valor) AS DECIMAL(18, 2))', 'MEASURE(receita)', 'MEASURE(m.`receita`)']) assert.equal(can(item), true, item)
  for (const item of ['AVG(valor)', 'COUNT(DISTINCT cliente)', 'SUM(DISTINCT valor)', 'SUM(valor) / COUNT(*)', 'try_divide(SUM(a), SUM(b))', 'MAX(valor)', 'SUM(SUM(valor)) OVER (ORDER BY mes)', 'SUM(valor) OVER ()', 'approx_count_distinct(cliente)', 'MEASURE(ticket_medio)', 'valor', 'COALESCE(SUM(valor), 1)', '(SELECT SUM(valor) FROM a.b.c)']) assert.equal(can(item), false, item)
})

test('segue a coluna por consultas internas e recusa o que repetiria linhas', () => {
  const sum = 'SELECT mes, SUM(v) AS total, AVG(v) media_mes FROM t GROUP BY mes'
  assert.deepEqual(additiveColumns(`WITH x AS (${sum}) SELECT x.mes, x.total AS r, x.media_mes FROM x ORDER BY 1 LIMIT 5;`, ['mes', 'r', 'media_mes']), [false, true, false])
  assert.deepEqual(additiveColumns(`SELECT * FROM (${sum}) q WHERE total IS NOT NULL`, ['mes', 'total', 'media_mes']), [false, true, false])
  assert.deepEqual(additiveColumns('SELECT mes, SUM(v) -- AVG(v)\nFROM t GROUP BY ALL', ['mes', 'sum(v)']), [false, true])
  for (const sql of [
    `WITH x AS (${sum}) SELECT x.mes, x.total FROM x JOIN y ON x.mes = y.mes`, `WITH x AS (${sum}) SELECT x.mes, x.total FROM x, y`, `WITH x AS (${sum}) SELECT mes, total FROM x GROUP BY mes, total`,
    'SELECT mes, SUM(v) AS total FROM t GROUP BY ROLLUP (mes)', 'SELECT mes, SUM(v) AS total FROM t GROUP BY mes UNION ALL SELECT NULL, SUM(v) FROM t',
    'SELECT DISTINCT mes, SUM(v) AS total FROM t GROUP BY mes', 'SELECT mes, total FROM t', 'SELECT * FROM t', 'isto não é SQL', '',
  ]) assert.deepEqual(additiveColumns(sql, ['mes', 'total']), [false, false], sql)
  assert.deepEqual(additiveColumns('SELECT SUM(v) AS outra FROM t', ['total']), [false])
})

test('medida da metric view é aditiva pela própria fórmula', () => {
  assert.equal(isAdditiveExpression('SUM(`vendas_valor`)'), true)
  assert.equal(isAdditiveExpression('NULLIF(COUNT(1), 0)'), true)
  assert.equal(isAdditiveExpression('CAST(SUM(`v`) AS DOUBLE) / NULLIF(COUNT(1), 0)'), false)
  assert.equal(isAdditiveExpression('COUNT(DISTINCT `cliente`)'), false)
})
