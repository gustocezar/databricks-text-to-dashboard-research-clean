/** Cálculo de uma coluna do Power Query (`each …`), traduzido para SQL. Só entram formas em que os dois lados dão o mesmo valor. */
export type MKind = 'int' | 'text' | 'date' | 'boolean' | 'null' | 'any'
export interface MValue { sql: string; kind: MKind }
export class MUntranslated extends Error {}

/** `DateTime.LocalNow()` já como data. No Power BI é o dia da última atualização; no Databricks, o dia da consulta. */
export const TODAY = /^(?:Date\.From|DateTime\.Date)\(\s*DateTime\.(?:LocalNow|FixedLocalNow)\(\s*\)\s*\)$/
export const TODAY_NOTE = 'usa a data de hoje: o Power BI guarda a do dia da última atualização (em UTC, no serviço), e o Databricks calcula na hora da consulta; compare no mesmo dia da atualização'

const TOKEN = /\s*(?:("(?:[^"]|"")*")|(\d+)(?![\w.])|\[([^\][]+)\]|(#date|[A-Za-z_][\w.]*)|(<>|<=|>=|[-+*&=<>(),{}]))/y
const PARTS: Record<string, string> = { 'Date.Year': 'YEAR', 'Date.Month': 'MONTH', 'Date.Day': 'DAY', 'Date.QuarterOfYear': 'QUARTER' }

export function translateM(source: string, column: (name: string) => string, text: (value: string) => string, list: (name: string) => string[] | undefined = () => undefined): MValue & { columns: string[]; today: boolean } {
  const tokens: { type: 'text' | 'number' | 'column' | 'word' | 'symbol'; value: string }[] = []
  const columns = new Set<string>()
  let today = false, index = 0, depth = 0
  const body = source.trim().replace(/^each\s+/, '')
  for (TOKEN.lastIndex = 0; body.slice(TOKEN.lastIndex).trim();) {
    const start = TOKEN.lastIndex, match = TOKEN.exec(body)
    if (!match) throw new MUntranslated(`cálculo não traduzido: ${body.slice(start).trim().slice(0, 60)}`)
    const found = match.slice(1).findIndex((item) => item !== undefined)
    tokens.push({ type: (['text', 'number', 'column', 'word', 'symbol'] as const)[found]!, value: match[found + 1]! })
  }
  const fail = (): never => { throw new MUntranslated(`cálculo não traduzido: ${body.slice(0, 80)}`) }
  const is = (value: string) => tokens[index]?.value === value && ['word', 'symbol'].includes(tokens[index]!.type)
  const accept = (value: string) => is(value) && Boolean(++index)
  const need = (value: string) => { if (!accept(value)) fail() }
  const expect = (value: MValue, ...kinds: MKind[]) => { if (!kinds.includes(value.kind)) fail(); return value.sql }

  function expression(): MValue {
    if (++depth > 40) fail()
    try {
      if (!accept('if')) return either()
      const condition = expect(expression(), 'boolean')
      need('then'); const yes = expression()
      need('else'); const no = expression()
      if (yes.kind !== no.kind && yes.kind !== 'null' && no.kind !== 'null') fail()
      // Condição sem valor dá erro na linha, e o Power BI carrega o campo vazio.
      return { sql: `CASE WHEN ${condition} THEN ${yes.sql} WHEN NOT (${condition}) THEN ${no.sql} END`, kind: yes.kind === 'null' ? no.kind : yes.kind }
    } finally { depth -= 1 }
  }
  const joined = (next: () => MValue, word: 'and' | 'or') => {
    let left = next()
    while (accept(word)) left = { sql: `(${expect(left, 'boolean')} ${word.toUpperCase()} ${expect(next(), 'boolean')})`, kind: 'boolean' }
    return left
  }
  const either = (): MValue => joined(both, 'or')
  const both = (): MValue => joined(comparison, 'and')
  function comparison(): MValue {
    const left = concatenation(), operator = ['=', '<>', '<=', '>=', '<', '>'].find(is)
    if (!operator) return left
    index += 1
    const right = concatenation()
    if (left.kind !== right.kind && ![left.kind, right.kind].some((kind) => kind === 'any' || kind === 'null')) fail()
    // No Power Query, null é um valor em = e <>; em < e >, o resultado também fica sem valor.
    if (operator === '=' || operator === '<>') return { sql: operator === '=' ? `(${left.sql} <=> ${right.sql})` : `(NOT (${left.sql} <=> ${right.sql}))`, kind: 'boolean' }
    if ([left, right].some((item) => ['null', 'text', 'boolean'].includes(item.kind)) || (left.kind === 'any' && right.kind === 'any')) fail()
    return { sql: `(${left.sql} ${operator} ${right.sql})`, kind: 'boolean' }
  }
  function concatenation(): MValue {
    let left = sum()
    while (accept('&')) left = { sql: `CONCAT(${expect(left, 'text', 'any')}, ${expect(sum(), 'text', 'any')})`, kind: 'text' }
    return left
  }
  function arithmetic(next: () => MValue, operators: string[]): MValue {
    let left = next()
    for (let operator = operators.find(is); operator; operator = operators.find(is)) { index += 1; left = { sql: `(${expect(left, 'int')} ${operator} ${expect(next(), 'int')})`, kind: 'int' } }
    return left
  }
  const sum = (): MValue => arithmetic(product, ['+', '-'])
  const product = (): MValue => arithmetic(primary, ['*'])
  function primary(): MValue {
    const token = tokens[index++]
    if (!token) return fail()
    if (token.type === 'text') return { sql: text(token.value.slice(1, -1).replaceAll('""', '"')), kind: 'text' }
    if (token.type === 'number') return { sql: token.value, kind: 'int' }
    if (token.type === 'column') { const name = token.value.replace(/^#"([\s\S]*)"$/, '$1'); columns.add(name); const sql = column(name); return { sql, kind: /^CAST\(.* AS BIGINT\)$/.test(sql) ? 'int' : 'any' } }
    if (token.value === '(') { const inner = expression(); need(')'); return inner }
    if (token.value === 'null') return { sql: 'NULL', kind: 'null' }
    if (token.value === 'true' || token.value === 'false') return { sql: token.value.toUpperCase(), kind: 'boolean' }
    // Lista de textos escrita em uma etapa anterior, lida pela posição a partir de zero.
    const items = token.type === 'word' && is('{') ? list(token.value) : undefined
    if (items) { need('{'); const place = expect(expression(), 'int'); need('}'); return { sql: `ELEMENT_AT(ARRAY(${items.map(text).join(', ')}), CAST(${place} + 1 AS INT))`, kind: 'text' } }
    if (token.type !== 'word' || !accept('(')) return fail()
    const args: MValue[] = []
    if (/^DateTime\.(?:Fixed)?LocalNow$/.test(token.value)) { need(')'); today = true; return { sql: 'CURRENT_TIMESTAMP()', kind: 'date' } }
    if (!is(')')) do args.push(expression()); while (accept(','))
    need(')')
    const [first] = args
    if (!first) return fail()
    if (token.value === '#date') {
      if (args.length !== 3 || args.some((item) => !/^\d+$/.test(item.sql))) return fail()
      return { sql: `DATE'${args.map((item, part) => item.sql.padStart(part ? 2 : 4, '0')).join('-')}'`, kind: 'date' }
    }
    if (token.value === 'Text.PadStart' && args.length === 3) {
      const size = Number(expect(args[1]!, 'int')), value = expect(first, 'text')
      if (!Number.isInteger(size) || !/^'[^'\\]'$/.test(args[2]!.sql)) return fail()
      return { sql: `LPAD(${value}, GREATEST(${size}, LENGTH(${value})), ${args[2]!.sql})`, kind: 'text' }
    }
    if (args.length !== 1) return fail()
    if (PARTS[token.value]) return { sql: `${PARTS[token.value]}(${expect(first, 'date', 'any')})`, kind: 'int' }
    if (token.value === 'Date.From' || token.value === 'DateTime.Date') return first.sql === 'CURRENT_TIMESTAMP()' ? { sql: 'CURRENT_DATE()', kind: 'date' } : { sql: `CAST(${expect(first, 'date', 'any')} AS DATE)`, kind: 'date' }
    if (token.value === 'Date.StartOfMonth') return { sql: `CAST(TRUNC(${expect(first, 'date', 'any')}, 'MONTH') AS DATE)`, kind: 'date' }
    if (['Text.From', 'Number.ToText'].includes(token.value)) return { sql: `CAST(${expect(first, 'int')} AS STRING)`, kind: 'text' }
    return fail()
  }

  const result = expression()
  if (index < tokens.length) fail()
  return { ...result, columns: [...columns], today }
}
