import test from 'node:test'
import assert from 'node:assert/strict'
import { MODEL_IDS, recommendModels, type ModelId } from '../shared/dashboard'

const intentCases: [string, ModelId][] = [
  ['Prepare um resumo para diretoria com o resultado consolidado', 'executivo'],
  ['Quero uma visão executiva dos KPIs', 'executivo'],
  ['Mostre o funil de vendas e a conversão de oportunidades', 'comercial'],
  ['Quais são os maiores clientes por receita?', 'comercial'],
  ['Acompanhe o SLA de atendimento e a fila em tempo real', 'operacional'],
  ['Mostre incidentes operacionais e disponibilidade do serviço', 'operacional'],
  ['Quero uma análise de coorte e retenção de clientes', 'analitico'],
  ['Detectar outliers na distribuição por segmento', 'analitico'],
  ['Compare realizado versus orçamento e margem EBITDA', 'financeiro'],
  ['Mostre o fluxo de caixa e a composição de despesas', 'financeiro'],
  ['Audite a qualidade dos dados e a linhagem dos dados', 'governanca'],
  ['Mostre permissões de acesso e cobertura de testes', 'governanca'],
]

test('AF-05: intenções distintas recomendam os seis modelos sem alterar seus IDs', () => {
  for (const [question, expected] of intentCases) assert.equal(recommendModels(question)[0], expected, question)
  assert.deepEqual([...MODEL_IDS], ['executivo', 'comercial', 'operacional', 'analitico', 'financeiro', 'governanca'])
})

test('AF-05: recomendação retorna três opções únicas e fallback executivo auditável', () => {
  for (const [question] of intentCases) {
    const result = recommendModels(question)
    assert.equal(result.length, 3)
    assert.equal(new Set(result).size, 3)
    assert.ok(result.every((id) => MODEL_IDS.includes(id)))
  }
  assert.deepEqual(recommendModels('Analise isto'), ['executivo', 'comercial', 'operacional'])
  assert.equal(recommendModels('vendas')[0], 'comercial')
  assert.equal(recommendModels('VENDAS')[0], 'comercial')
})
