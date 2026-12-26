/**
 * Diz quais colunas de um resultado podem ser somadas entre as linhas. Quem decide é a conta escrita na consulta:
 * somar médias, divisões ou contagens distintas dá um número errado, e o nome da coluna não revela isso.
 * Formato não reconhecido devolve falso, e o painel mostra a primeira linha em vez de um total.
 */
type Token = { text: string; name?: string }
type Column = { name: string; additive: boolean }
type Source = Column[] | null

const NAME = /^[\p{L}_][\p{L}\p{N}_$]*$/u

function tokenize(sql: string): Token[] {
  const clean = sql.replace(/\/\*[\s\S]*?\*\/|--[^\r\n]*|('(?:\\[\s\S]|''|[^'\\])*'|"(?:\\[\s\S]|""|[^"\\])*"|`(?:[^`]|``)+`)/g, (_all, kept?: string) => kept ?? ' ')
  return [...clean.matchAll(/'(?:\\[\s\S]|''|[^'\\])*'|"(?:\\[\s\S]|""|[^"\\])*"|`((?:[^`]|``)+)`|[\p{L}_][\p{L}\p{N}_$]*|\d[\w.]*|\S/gu)].map((match) => {
    if (match[1] !== undefined) return { text: '`', name: match[1].replaceAll('``', '`').toLowerCase() }
    return NAME.test(match[0]) ? { text: match[0].toUpperCase(), name: match[0].toLowerCase() } : { text: match[0] }
  })
}

/** Posição do parêntese que fecha o de `open`, ou -1. */
function closing(tokens: Token[], open: number): number {
  let depth = 0
  for (let index = open; index < tokens.length; index += 1) {
    if (tokens[index]!.text === '(') depth += 1
    if (tokens[index]!.text === ')') { depth -= 1; if (!depth) return index }
  }
  return -1
}

/** Posições, fora de parênteses, em que o teste é verdadeiro. */
function outside(tokens: Token[], matches: (text: string) => boolean): number[] {
  let depth = 0
  return tokens.flatMap(({ text }, index) => {
    if (text === ')') depth -= 1
    const found = !depth && matches(text)
    if (text === '(') depth += 1
    return found ? [index] : []
  })
}

function split(tokens: Token[]): Token[][] {
  const cuts = [-1, ...outside(tokens, (text) => text === ','), tokens.length]
  return cuts.slice(1).map((end, index) => tokens.slice(cuts[index]! + 1, end))
}

/** Nome de coluna, com ou sem o apelido da tabela na frente. */
function columnName(tokens: Token[]): string | undefined {
  return tokens.length % 2 && tokens.every((token, index) => index % 2 ? token.text === '.' : token.name !== undefined) ? tokens.at(-1)!.name : undefined
}

function additive(tokens: Token[], measures: ReadonlySet<string>, source: Source): boolean {
  const name = columnName(tokens)
  if (name !== undefined) return source?.find((column) => column.name === name)?.additive ?? false
  if (tokens[1]?.text !== '(' && tokens[0]?.text !== '(') return false
  const open = tokens[0]!.text === '(' ? 0 : 1, end = closing(tokens, open)
  if (end < 0) return false
  const inner = tokens.slice(open + 1, end), rest = tokens.slice(end + 1), args = split(inner)
  if (!open) return !rest.length && additive(inner, measures, source)
  const filtered = rest[0]?.text === 'FILTER' && rest[1]?.text === '(' && closing(rest, 1) === rest.length - 1
  if (rest.length && !filtered) return false
  switch (tokens[0]!.text) {
    case 'SUM': case 'TRY_SUM': case 'COUNT': return inner[0]?.text !== 'DISTINCT'
    case 'COUNT_IF': return inner[0]?.text !== 'DISTINCT'
    case 'MEASURE': return !filtered && measures.has(columnName(inner) ?? '')
    // Só trocam vazio por zero, casas ou tipo.
    case 'COALESCE': case 'NULLIF': return !filtered && args.length === 2 && args[1]!.length === 1 && args[1]![0]!.text === '0' && additive(args[0]!, measures, source)
    case 'ROUND': return !filtered && args.length <= 2 && additive(args[0]!, measures, source)
    case 'CAST': {
      const as = outside(inner, (text) => text === 'AS')[0]
      return !filtered && as !== undefined && additive(inner.slice(0, as), measures, source)
    }
    default: return false
  }
}

const CLAUSES = new Set(['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'QUALIFY', 'WINDOW', 'SORT', 'CLUSTER', 'DISTRIBUTE'])

function query(tokens: Token[], measures: ReadonlySet<string>, known: Map<string, Source>): Source {
  if (tokens[0]?.text === '(' && closing(tokens, 0) === tokens.length - 1) return query(tokens.slice(1, -1), measures, known)
  let body = tokens
  const scope = new Map(known)
  if (body[0]?.text === 'WITH') {
    let index = 1
    for (;;) {
      const name = body[index]?.name
      if (name === undefined || body[index + 1]?.text !== 'AS' || body[index + 2]?.text !== '(') return null
      const end = closing(body, index + 2)
      if (end < 0) return null
      scope.set(name, query(body.slice(index + 3, end), measures, scope))
      index = end + 1
      if (body[index]?.text !== ',') break
      index += 1
    }
    body = body.slice(index)
  }
  // Uma união pode trazer a linha de total junto com as parcelas.
  if (body[0]?.text !== 'SELECT' || body[1]?.text === 'DISTINCT' || outside(body, (text) => ['UNION', 'INTERSECT', 'EXCEPT', 'MINUS'].includes(text)).length) return null
  const from = outside(body, (text) => text === 'FROM')[0] ?? body.length
  const after = body.slice(from + 1), cut = outside(after, (text) => CLAUSES.has(text))[0] ?? after.length
  const tables = after.slice(0, cut), clauses = after.slice(cut)

  // Só dá para seguir uma coluna já calculada quando a consulta lê uma única origem e não reagrupa as linhas.
  let source: Source = null
  if (!outside(clauses, (text) => text === 'GROUP').length) {
    const end = tables[0]?.text === '(' ? closing(tables, 0) : 0
    const alias = tables.slice(end + 1)
    if (end >= 0 && (alias.length < 2 || (alias.length === 2 && alias[0]!.text === 'AS'))) source = tables[0]?.text === '(' ? query(tables.slice(1, end), measures, scope) : scope.get(tables[0]?.name ?? '') ?? null
  }

  const columns: Column[] = []
  for (const item of split(body.slice(1, from))) {
    if (item.at(-1)?.text === '*' && (item.length === 1 || (item.length === 3 && item[1]!.text === '.'))) {
      if (!source) return null
      columns.push(...source)
      continue
    }
    const as = outside(item, (text) => text === 'AS').at(-1)
    const last = item.at(-1)
    const bare = as === undefined && item.length > 1 && last?.name !== undefined && item.at(-2)!.text !== '.'
    const expression = as !== undefined ? item.slice(0, as) : bare ? item.slice(0, -1) : item
    columns.push({ name: as !== undefined || bare ? last?.name ?? '' : columnName(item) ?? '', additive: additive(expression, measures, source) })
  }
  return columns
}

/** A conta inteira pode ser somada entre recortes que não se repetem, como `SUM(x)`. */
export const isAdditiveExpression = (sql: string) => additive(tokenize(sql), new Set(), null)

/** Para cada coluna do resultado, na ordem, diz se a soma das linhas tem sentido. `measures` são as medidas aditivas conhecidas. */
export function additiveColumns(sql: string | undefined, names: string[], measures: readonly string[] = []): boolean[] {
  const none = names.map(() => false)
  if (!sql) return none
  let tokens = tokenize(sql)
  while (tokens.at(-1)?.text === ';') tokens = tokens.slice(0, -1)
  // Subtotais no mesmo resultado seriam contados duas vezes.
  if (tokens.some(({ text }) => ['ROLLUP', 'CUBE', 'GROUPING', ';'].includes(text))) return none
  const columns = query(tokens, new Set(measures.map((name) => name.toLowerCase())), new Map())
  if (columns?.length !== names.length) return none
  return columns.map((column, index) => column.additive && (!column.name || column.name === names[index]!.toLowerCase()))
}
