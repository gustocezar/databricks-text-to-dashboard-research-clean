import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_STARTER_QUESTIONS, parseStarterQuestions } from './starter-questions'

test('aceita de três a cinco perguntas configuradas para o espaço conectado', () => {
  const questions = parseStarterQuestions(JSON.stringify([
    'Quais são os cinco produtos com maior receita de vendas?',
    'Quais são as cinco franquias com maior receita de vendas?',
    'Quais são os cinco clientes que geraram maior receita em compras?',
    'Qual é a receita total de vendas por trimestre para os produtos?',
  ]))
  assert.equal(questions.length, 4)
  assert.match(questions[0], /produtos/)
  assert.match(questions[1], /franquias/)
})

test('limita sugestões, remove duplicatas e ignora valores inválidos', () => {
  const questions = parseStarterQuestions(JSON.stringify(['ab', ' Vendas por mês? ', 'Vendas por mês?', 'Clientes por região?', 'Produtos por receita?', 'Franquias por receita?', 'Receita por trimestre?', 'Estoque por fornecedor?']))
  assert.deepEqual(questions, ['Vendas por mês?', 'Clientes por região?', 'Produtos por receita?', 'Franquias por receita?', 'Receita por trimestre?'])
})

test('usa sugestões genéricas quando a configuração não é válida', () => {
  assert.deepEqual(parseStarterQuestions(''), DEFAULT_STARTER_QUESTIONS)
  assert.deepEqual(parseStarterQuestions('json inválido'), DEFAULT_STARTER_QUESTIONS)
  assert.deepEqual(parseStarterQuestions('{}'), DEFAULT_STARTER_QUESTIONS)
  assert.deepEqual(parseStarterQuestions('[]'), DEFAULT_STARTER_QUESTIONS)
})
