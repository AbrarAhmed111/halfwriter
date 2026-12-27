import { Fragment, type ReactNode } from 'react'
import { firstNamed } from '@/memory/chunks'
import type { Entity } from '@/utils/types'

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

/** Finds the names to set in bold in the next words of an answer. */
export type Names = (text: string) => { at: number; name: string }[]

/**
 * People, places and groups stand out where an answer first names them. In bold every time, nothing would.
 * Makes a new one for each answer, because it remembers who was named.
 */
export function namesOnce(entities: Entity[]): Names {
  let left = entities.filter(e => e.kind === 'character' || e.kind === 'location' || e.kind === 'faction')
  return text => {
    const found = left
      .flatMap(e => {
        const first = firstNamed(e, text)
        // “The Harbour” is a name, “the harbour” may be any.
        return first && /\p{Lu}/u.test(first.name) ? [{ ...first, e }] : []
      })
      .sort((a, b) => a.at - b.at || b.name.length - a.name.length)
    const named = new Set(found.map(f => f.e))
    left = left.filter(e => !named.has(e))
    let end = 0
    return found.filter(f => {
      if (f.at < end) return false
      end = f.at + f.name.length
      return true
    })
  }
}

/** Shows an answer as it was meant: no tags, words between stars in italics or bold, and names in bold. */
export function said(text: string, names?: Names): ReactNode[] {
  const clean = untagged(text)
  const out: ReactNode[] = []
  let at = 0
  const plain = (words: string) => {
    let from = 0
    for (const { at, name } of names?.(words) ?? []) {
      out.push(<Fragment key={out.length}>{words.slice(from, at)}</Fragment>)
      out.push(<strong key={out.length}>{name}</strong>)
      from = at + name.length
    }
    out.push(<Fragment key={out.length}>{words.slice(from)}</Fragment>)
  }
  for (const m of clean.matchAll(STRESS)) {
    plain(clean.slice(at, m.index))
    // A name that the AI set in bold itself needs it no second time.
    if (m[1]) names?.(m[1])
    out.push(m[1] ? <strong key={out.length}>{m[1]}</strong> : <em key={out.length}>{m[2]}</em>)
    at = m.index + m[0].length
  }
  plain(clean.slice(at))
  return out
}
