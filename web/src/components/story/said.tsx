import { Fragment, type ReactNode } from 'react'

const NAMES = 'span|div|p|br|hr|em|i|strong|b|u|s|del|ins|mark|small|sub|sup|font|center|blockquote|q|cite|code|pre|ul|ol|li|h[1-6]|a|details|summary'
const BREAK = /<br\s*\/?>/gi
const BLOCK_END = /<\/(?:p|div|li|blockquote|h[1-6])\s*>/gi
const TAG = new RegExp(`</?(?:${NAMES})(?:\\s[^<>]*)?/?>`, 'gi')
/** A tag still on its way in. */
const HALF = new RegExp(`<(?:/?[a-z]*[1-6]?|(?:${NAMES})\\s[^<>]*)$`, 'i')
const STRESS = /(?<![\w*])(?:\*\*(\S(?:[^*]*[^\s*])?)\*\*|\*(\S(?:[^*]*[^\s*])?)\*)(?![\w*])/g

/** An answer without the HTML that some AIs put in. Signs that are no tag, like “<3”, stay. */
export const untagged = (text: string) =>
  text.includes('<')
    ? text.replace(BREAK, '\n').replace(BLOCK_END, '\n').replace(TAG, '').replace(HALF, '').replace(/\n{3,}/g, '\n\n')
    : text

/** Shows an answer as it was meant: no tags, and words between stars in italics or bold. */
export function said(text: string): ReactNode[] {
  const clean = untagged(text)
  const out: ReactNode[] = []
  let at = 0
  for (const m of clean.matchAll(STRESS)) {
    out.push(<Fragment key={out.length}>{clean.slice(at, m.index)}</Fragment>)
    out.push(m[1] ? <strong key={out.length}>{m[1]}</strong> : <em key={out.length}>{m[2]}</em>)
    at = m.index + m[0].length
  }
  out.push(<Fragment key={out.length}>{clean.slice(at)}</Fragment>)
  return out
}
