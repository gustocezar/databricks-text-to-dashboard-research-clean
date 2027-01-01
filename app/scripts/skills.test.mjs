import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const raiz = new URL('../../', import.meta.url), pasta = new URL('.claude/skills/', raiz)
const ler = (caminho) => readFileSync(new URL(caminho, raiz), 'utf8').replaceAll('\r\n', '\n')
const nomes = readdirSync(pasta).sort()
const comandos = JSON.parse(ler('app/package.json')).scripts
const skills = nomes.map((nome) => {
  const texto = ler(`.claude/skills/${nome}/SKILL.md`), partes = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(texto)
  assert.ok(partes, `${nome}: falta o cabeçalho`)
  return { nome, texto, corpo: partes[2], campos: Object.fromEntries(partes[1].split('\n').map((linha) => [linha.slice(0, linha.indexOf(':')), linha.slice(linha.indexOf(':') + 1).trim()])) }
})

test('cada skill tem o cabeçalho que o Copilot e o Claude exigem, e nenhuma libera ferramentas sozinha', () => {
  assert.deepEqual(nomes, ['conduzir-entrega', 'converter-relatorio', 'corrigir-erro', 'entender-relatorio', 'entregar-relatorio', 'preparar-ambiente', 'provar-numeros'])
  for (const { nome, campos } of skills) {
    assert.deepEqual(Object.keys(campos), ['name', 'description'], nome)
    assert.equal(campos.name, nome)
    assert.match(nome, /^[a-z]+(?:-[a-z]+)*$/)
    assert.ok(campos.description.length <= 1024, `${nome}: descrição longa`)
    // Dois-pontos seguido de espaço quebra o YAML sem aspas.
    assert.doesNotMatch(campos.description, /: |[<>]/, nome)
    assert.match(campos.description, /\bUse\b/, `${nome}: falta dizer quando usar`)
  }
})

test('skills só citam comandos, arquivos e outras skills que existem', () => {
  for (const { nome, texto, corpo } of skills) {
    for (const [, comando] of texto.matchAll(/npm run ([\w:-]+)/g)) assert.ok(Object.hasOwn(comandos, comando), `${nome}: npm run ${comando}`)
    for (const [, caminho] of texto.matchAll(/((?:docs|app|kit-databricks|melhoria-continua)\/[\w./-]+\.(?:md|json|mjs|cmd|pbix))/g)) assert.ok(existsSync(new URL(caminho, raiz)), `${nome}: ${caminho}`)
    for (const [, caminho] of texto.matchAll(/ (fixtures\/\S+)/g)) assert.ok(existsSync(new URL(`app/${caminho}`, raiz)), `${nome}: ${caminho}`)
    for (const [, outra] of corpo.matchAll(/`((?:conduzir|preparar|entender|converter|provar|entregar|corrigir)-[a-z]+)`/g)) assert.ok(nomes.includes(outra), `${nome}: skill ${outra}`)
  }
})
