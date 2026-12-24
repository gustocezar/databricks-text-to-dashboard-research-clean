/** Leitor de expressões DAX: devolve a árvore da fórmula, sem calcular nada. */
export type DaxNode =
  | { kind: 'number'; value: string }
  | { kind: 'string'; value: string }
  | { kind: 'table'; name: string }
  | { kind: 'column'; table: string; name: string }
  /** `[Nome]` sem tabela: medida, ou coluna da linha atual dentro de um iterador. */
  | { kind: 'reference'; name: string }
  | { kind: 'call'; name: string; args: DaxNode[] }
  | { kind: 'binary'; operator: string; left: DaxNode; right: DaxNode }
  | { kind: 'unary'; operator: '-' | 'NOT'; value: DaxNode }
  | { kind: 'list'; rows: DaxNode[][] }
  | { kind: 'block'; variables: { name: string; value: DaxNode }[]; result: DaxNode }

export class DaxSyntaxError extends Error {}

type Token = { type: 'number' | 'string' | 'quoted' | 'bracket' | 'word' | 'symbol' | 'end'; value: string; start: number; end: number }

const PATTERNS: [Token['type'] | 'skip', RegExp][] = [
  ['skip', /\s+|\/\/[^\r\n]*|--[^\r\n]*|\/\*[\s\S]*?\*\//y],
  ['string', /"(?:[^"]|"")*"/y],
  ['quoted', /'(?:[^']|'')*'/y],
  ['bracket', /\[(?:[^\]]|\]\])*\]/y],
  ['number', /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy],
  ['word', /[\p{L}_][\p{L}\p{N}_.]*/uy],
  ['symbol', /&&|\|\||<>|<=|>=|==|[-+*/^&=<>(),{}]/y],
]

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let position = 0
  while (position < source.length) {
    const start = position
    for (const [type, pattern] of PATTERNS) {
      pattern.lastIndex = start
      const match = pattern.exec(source)
      if (!match) continue
      position = pattern.lastIndex
      if (type !== 'skip') tokens.push({ type, value: match[0], start, end: position })
      break
    }
    if (position === start) throw new DaxSyntaxError(`caractere não reconhecido na posição ${start + 1}: ${source[start]}`)
  }
  tokens.push({ type: 'end', value: '', start: position, end: position })
  return tokens
}

const COMPARISONS = new Set(['=', '==', '<>', '<', '<=', '>', '>='])
const LEVELS = [new Set(['||']), new Set(['&&'])]
const ARITHMETIC = [new Set(['&']), new Set(['+', '-']), new Set(['*', '/'])]
const MAX_DEPTH = 200

export function parseDax(source: string): DaxNode {
  const tokens = tokenize(source)
  let index = 0, depth = 0
  const peek = () => tokens[index]!
  const word = (value: string) => peek().type === 'word' && peek().value.toUpperCase() === value
  const symbol = (value: string) => peek().type === 'symbol' && peek().value === value
  const take = (value: string) => { if (!symbol(value)) throw new DaxSyntaxError(`esperava "${value}" e encontrei "${peek().value || 'o fim'}"`); index += 1 }

  function expression(): DaxNode {
    if (++depth > MAX_DEPTH) throw new DaxSyntaxError('fórmula aninhada demais')
    try {
      if (!word('VAR')) return logical(0)
      const variables: { name: string; value: DaxNode }[] = []
      while (word('VAR')) {
        index += 1
        const name = peek()
        if (name.type !== 'word') throw new DaxSyntaxError('VAR sem nome')
        index += 1
        take('=')
        variables.push({ name: name.value, value: expression() })
      }
      if (!word('RETURN')) throw new DaxSyntaxError('VAR sem RETURN')
      index += 1
      return { kind: 'block', variables, result: expression() }
    } finally { depth -= 1 }
  }
  function chain(next: () => DaxNode, operators: Set<string>): DaxNode {
    let left = next()
    while (peek().type === 'symbol' && operators.has(peek().value)) {
      const operator = tokens[index++]!.value
      left = { kind: 'binary', operator, left, right: next() }
    }
    return left
  }
  function logical(level: number): DaxNode { return level === LEVELS.length ? negation() : chain(() => logical(level + 1), LEVELS[level]!) }
  function negation(): DaxNode {
    if (!word('NOT')) return comparison()
    index += 1
    if (++depth > MAX_DEPTH) throw new DaxSyntaxError('fórmula aninhada demais')
    const value = negation()
    depth -= 1
    return { kind: 'unary', operator: 'NOT', value }
  }
  function comparison(): DaxNode {
    let left = arithmetic(0)
    while ((peek().type === 'symbol' && COMPARISONS.has(peek().value)) || word('IN')) {
      const operator = tokens[index++]!.value.toUpperCase()
      left = { kind: 'binary', operator, left, right: arithmetic(0) }
    }
    return left
  }
  function arithmetic(level: number): DaxNode { return level === ARITHMETIC.length ? sign() : chain(() => arithmetic(level + 1), ARITHMETIC[level]!) }
  function sign(): DaxNode {
    if (symbol('+')) { index += 1; return sign() }
    if (symbol('-')) { index += 1; return { kind: 'unary', operator: '-', value: sign() } }
    const base = primary()
    if (!symbol('^')) return base
    index += 1
    return { kind: 'binary', operator: '^', left: base, right: sign() }
  }
  function list(close: string): DaxNode[] {
    const items: DaxNode[] = []
    if (symbol(close)) { index += 1; return items }
    for (;;) {
      items.push(expression())
      if (symbol(close)) { index += 1; return items }
      take(',')
    }
  }
  const bracketName = (value: string) => value.slice(1, -1).replaceAll(']]', ']')
  function primary(): DaxNode {
    const token = peek()
    index += 1
    if (token.type === 'number') return { kind: 'number', value: token.value }
    if (token.type === 'string') return { kind: 'string', value: token.value.slice(1, -1).replaceAll('""', '"') }
    if (token.type === 'bracket') return { kind: 'reference', name: bracketName(token.value) }
    if (token.type === 'quoted' || token.type === 'word') {
      const name = token.type === 'quoted' ? token.value.slice(1, -1).replaceAll("''", "'") : token.value
      if (peek().type === 'bracket') return { kind: 'column', table: name, name: bracketName(tokens[index++]!.value) }
      if (token.type === 'word' && symbol('(')) { index += 1; return { kind: 'call', name: name.toUpperCase(), args: list(')') } }
      return { kind: 'table', name }
    }
    if (token.type === 'symbol' && token.value === '(') {
      const items = list(')')
      if (items.length === 1) return items[0]!
      return { kind: 'list', rows: [items] }
    }
    if (token.type === 'symbol' && token.value === '{') return { kind: 'list', rows: list('}').map((item) => item.kind === 'list' && item.rows.length === 1 ? item.rows[0]! : [item]) }
    throw new DaxSyntaxError(`não esperava "${token.value || 'o fim da fórmula'}"`)
  }

  const result = expression()
  if (peek().type !== 'end') throw new DaxSyntaxError(`sobrou texto depois da fórmula: "${source.slice(peek().start, peek().start + 40)}"`)
  return result
}

export function walkDax(node: DaxNode, visit: (node: DaxNode) => void): void {
  visit(node)
  const children = node.kind === 'call' ? node.args
    : node.kind === 'binary' ? [node.left, node.right]
      : node.kind === 'unary' ? [node.value]
        : node.kind === 'list' ? node.rows.flat()
          : node.kind === 'block' ? [...node.variables.map((item) => item.value), node.result] : []
  for (const child of children) walkDax(child, visit)
}
