export type RestrictedMarkdownToken = {
  type: 'text' | 'bold' | 'italic' | 'code' | 'link' | 'break'
  text: string
  href?: string
}

function safeHttpsUrl(value: string): string | null {
  const hasControlCharacter = Array.from(value).some((char) => {
    const code = char.charCodeAt(0)
    return code <= 31 || code === 127
  })
  if (value.length > 2048 || hasControlCharacter) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.href
  } catch {
    return null
  }
}

/**
 * Parser deliberadamente pequeno: não aceita HTML, imagens, títulos ou Markdown arbitrário.
 * Delimitadores incompletos e links inseguros permanecem como texto visível.
 */
export function parseRestrictedMarkdown(input: string): RestrictedMarkdownToken[] {
  const tokens: RestrictedMarkdownToken[] = []
  let plain = ''
  let index = 0

  const flush = () => {
    if (!plain) return
    tokens.push({ type: 'text', text: plain })
    plain = ''
  }
  const delimited = (delimiter: string, type: 'bold' | 'italic' | 'code'): boolean => {
    if (!input.startsWith(delimiter, index)) return false
    const end = input.indexOf(delimiter, index + delimiter.length)
    if (end < 0 || end === index + delimiter.length) return false
    const content = input.slice(index + delimiter.length, end)
    if (content.includes('\n') || (type !== 'code' && content.includes(delimiter[0]))) return false
    flush()
    tokens.push({ type, text: content })
    index = end + delimiter.length
    return true
  }

  while (index < input.length) {
    const char = input[index]
    if (char === '\n') {
      flush()
      if (tokens.at(-1)?.type !== 'break') tokens.push({ type: 'break', text: '\n' })
      index += 1
      continue
    }
    if (delimited('**', 'bold') || delimited('`', 'code') || delimited('*', 'italic')) continue
    if (char === '[') {
      const labelEnd = input.indexOf('](', index + 1)
      const urlEnd = labelEnd >= 0 ? input.indexOf(')', labelEnd + 2) : -1
      if (labelEnd > index + 1 && urlEnd > labelEnd + 2) {
        const raw = input.slice(index, urlEnd + 1)
        const label = input.slice(index + 1, labelEnd)
        const href = safeHttpsUrl(input.slice(labelEnd + 2, urlEnd))
        if (href) {
          flush()
          tokens.push({ type: 'link', text: label, href })
          index = urlEnd + 1
          continue
        }
        plain += raw
        index = urlEnd + 1
        continue
      }
    }
    plain += char
    index += 1
  }
  flush()
  return tokens
}
