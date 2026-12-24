import { Fragment } from 'react'
import { parseRestrictedMarkdown } from '../offline/markdown'

/** Mesmo parser restrito do HTML offline: sem HTML arbitrário e somente links HTTPS. */
export function RestrictedMarkdown({ text }: { text: string }) {
  return <>{parseRestrictedMarkdown(text).map((token, index) => {
    if (token.type === 'break') return <br key={index} />
    if (token.type === 'bold') return <strong key={index}>{token.text}</strong>
    if (token.type === 'italic') return <em key={index}>{token.text}</em>
    if (token.type === 'code') return <code key={index}>{token.text}</code>
    if (token.type === 'link') return <a key={index} href={token.href} target="_blank" rel="noopener noreferrer nofollow">{token.text}</a>
    return <Fragment key={index}>{token.text}</Fragment>
  })}</>
}
