import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRestrictedMarkdown } from '../src/offline/markdown'

test('Markdown restrito reconhece negrito, itálico, código e quebras de linha', () => {
  assert.deepEqual(parseRestrictedMarkdown('**Total** e *margem* com `SUM(x)`\nsegunda linha'), [
    { type: 'bold', text: 'Total' },
    { type: 'text', text: ' e ' },
    { type: 'italic', text: 'margem' },
    { type: 'text', text: ' com ' },
    { type: 'code', text: 'SUM(x)' },
    { type: 'break', text: '\n' },
    { type: 'text', text: 'segunda linha' },
  ])
})

test('HTML bruto permanece texto e nunca vira token de elemento', () => {
  const input = '<img src=x onerror=alert(1)> **seguro**'
  const tokens = parseRestrictedMarkdown(input)
  assert.deepEqual(tokens[0], { type: 'text', text: '<img src=x onerror=alert(1)> ' })
  assert.deepEqual(tokens[1], { type: 'bold', text: 'seguro' })
  assert.equal(tokens.some((token) => !['text', 'bold', 'italic', 'code', 'link', 'break'].includes(token.type)), false)
})

test('somente links HTTPS sem credenciais viram links; esquemas inseguros ficam visíveis como texto', () => {
  const tokens = parseRestrictedMarkdown('[seguro](https://example.com/a?b=1) [xss](javascript:alert(1)) [dados](data:text/html,x) [credencial](https://u:p@example.com/)')
  assert.deepEqual(tokens[0], { type: 'link', text: 'seguro', href: 'https://example.com/a?b=1' })
  assert.equal(tokens.filter((token) => token.type === 'link').length, 1)
  assert.equal(tokens.some((token) => token.href?.startsWith('javascript:') || token.href?.startsWith('data:') || token.href?.includes('u:p@')), false)
  assert.match(tokens.map((token) => token.text).join(''), /\[xss\]\(javascript:alert\(1\)\)/)
  assert.match(tokens.map((token) => token.text).join(''), /\[dados\]\(data:text\/html,x\)/)
})

test('delimitadores incompletos não apagam conteúdo nem criam marcação', () => {
  assert.deepEqual(parseRestrictedMarkdown('**aberto e `incompleto'), [
    { type: 'text', text: '**aberto e `incompleto' },
  ])
})

test('código inline preserva marcação como conteúdo literal', () => {
  assert.deepEqual(parseRestrictedMarkdown('`**não é negrito**`'), [
    { type: 'code', text: '**não é negrito**' },
  ])
})
