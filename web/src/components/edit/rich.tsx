import { Fragment, type ReactNode } from 'react'
import { cn } from '@/utils/text'

const LOOK: Record<string, string> = { i: 'italic', b: 'font-bold', u: 'underline', s: 'line-through' }
const TAG = /<(\/?)(b|i|u|s|br)>/g

/** Shows words with the formatting their tags stand for. `open` carries on from one stretch to the next. */
export function rich(text: string, open: string[] = []): ReactNode[] {
  const out: ReactNode[] = []
  const put = (words: string) => {
    const shown = words.replace(/&lt;/g, '<')
    if (shown) out.push(open.length ? <span key={out.length} className={cn(open.map(t => LOOK[t]))}>{shown}</span> : <Fragment key={out.length}>{shown}</Fragment>)
  }
  let at = 0
  for (const tag of text.matchAll(TAG)) {
    put(text.slice(at, tag.index))
    at = tag.index + tag[0].length
    if (tag[2] === 'br') out.push(<br key={out.length} />)
    else if (tag[1]) open.splice(open.lastIndexOf(tag[2]), open.includes(tag[2]) ? 1 : 0)
    else open.push(tag[2])
  }
  put(text.slice(at))
  return out
}
