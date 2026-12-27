import type { ReactNode } from 'react'
import { cn } from '@/utils/text'
import type { Entity } from '@/utils/types'
import { namesOnce, said, untagged } from './said'

export interface Item {
  /** The number it was given. A bullet has none. */
  no?: string
  text: string
  /** How far it is set in, below the item before it. */
  deep: number
}
export type Block =
  | { kind: 'text' | 'heading' | 'quote'; text: string }
  | { kind: 'list'; items: Item[] }

const ITEM = /^(\s*)(?:[-*•]|(\d{1,3})[.)])\s+(\S.*)$/
const HEADING = /^\s*#{1,6}\s+(\S.*)$/
const QUOTE = /^\s*>\s?(.*)$/
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/

/** What an item is about, like “Mara: mends nets”. All of them in bold, so a list can be skimmed. */
const led = (text: string) => text.replace(/^([^*:.!?]{1,60}):(?=\s)/, '**$1**:')

/** An answer sorted into what its lines are, because AIs write lists and headings with signs. */
export function blocksOf(paragraphs: string[]): Block[] {
  const blocks: Block[] = []
  for (const line of paragraphs.flatMap(p => untagged(p).split('\n'))) {
    if (!line.trim() || RULE.test(line)) continue
    const last = blocks[blocks.length - 1]
    const item = line.match(ITEM)
    if (item) {
      const next = { ...(item[2] && { no: item[2] }), text: item[3], deep: Math.min(2, Math.floor(item[1].replace(/\t/g, '  ').length / 2)) }
      if (last?.kind === 'list') last.items.push(next)
      else blocks.push({ kind: 'list', items: [next] })
      continue
    }
    const heading = line.match(HEADING)
    const quote = line.match(QUOTE)
    if (heading) blocks.push({ kind: 'heading', text: heading[1].replace(/\s+#+$/, '') })
    else if (quote) quote[1].trim() && blocks.push({ kind: 'quote', text: quote[1] })
    else blocks.push({ kind: 'text', text: line })
  }
  return blocks
}

/** Closes stars that are still open while words come in, so they never flash up as signs. */
export function closed(text: string) {
  const bare = text.replace(/(^|\s)(?:\*{1,2}|#{1,6}|[-•])$/, '$1')
  if (bare !== text) return bare
  if (/(?<![\w*])\*\*(?=\S)[^*]+\*$/.test(text)) return `${text}*`
  const open = text.match(/(?<![\w*])(\*{1,2})(?=[^\s*])[^*]*$/)
  return open ? text.trimEnd() + open[1] : text
}

/**
 * The words of an answer, set as they were meant. `writing` puts the co-writer's caret behind the last of them, and
 * `cast` is who and what gets its name in bold.
 */
export function Prose({ text, writing, cast, className }: { text: string[]; writing?: boolean; cast?: Entity[]; className?: string }) {
  const lines = writing && text.length ? [...text.slice(0, -1), closed(text[text.length - 1])] : text
  const blocks = blocksOf(lines)
  const names = cast && namesOnce(cast)
  const caret = (last: boolean) => (writing && last ? 'pencil-caret' : undefined)
  const block = (b: Block, i: number): ReactNode => {
    const last = i === blocks.length - 1
    if (b.kind === 'list')
      return (
        <ul key={i} className="space-y-2">
          {b.items.map((item, j) => (
            <li key={j} className="flex gap-2.5" style={item.deep ? { marginLeft: `${item.deep * 1.25}rem` } : undefined}>
              <span className={cn('shrink-0 text-ink-3', item.no ? 'min-w-[1.25rem]' : 'w-2 text-center')}>{item.no ? `${item.no}.` : '•'}</span>
              <span className={cn('min-w-0 break-words', caret(last && j === b.items.length - 1))}>{said(led(item.text), names)}</span>
            </li>
          ))}
        </ul>
      )
    if (b.kind === 'heading') return <p key={i} className={cn('break-words pt-1 font-bold', caret(last))}>{said(b.text)}</p>
    if (b.kind === 'quote') return <blockquote key={i} className={cn('break-words rounded bg-desk-soft px-3.5 py-2 text-ink-2', caret(last))}>{said(b.text, names)}</blockquote>
    return <p key={i} className={cn('break-words', caret(last))}>{said(b.text, names)}</p>
  }
  return <div className={cn('max-w-[68ch] space-y-3.5 text-md', className)}>{blocks.map(block)}</div>
}
