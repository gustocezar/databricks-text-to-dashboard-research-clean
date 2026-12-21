import { parseRestrictedMarkdown } from './markdown'

export function appendRestrictedMarkdown(parent: HTMLElement, input: string): void {
  for (const token of parseRestrictedMarkdown(input)) {
    if (token.type === 'break') {
      parent.append(document.createElement('br'))
      continue
    }
    if (token.type === 'text') {
      parent.append(document.createTextNode(token.text))
      continue
    }
    const tag = token.type === 'bold'
      ? 'strong'
      : token.type === 'italic'
        ? 'em'
        : token.type === 'code'
          ? 'code'
          : 'a'
    const child = document.createElement(tag)
    child.textContent = token.text
    if (token.type === 'link') {
      const link = child as HTMLAnchorElement
      link.href = token.href!
      link.target = '_blank'
      link.rel = 'noopener noreferrer nofollow'
    }
    parent.append(child)
  }
}
