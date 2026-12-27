'use client'

import { Check, CornerUpLeft, Lock, PenLine, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { memo, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { isWhole, wordingOf } from '@/edit/apply'
import { hunksOf, withoutSome } from '@/edit/hunks'
import { bare } from '@/edit/format'
import type { Change } from '@/edit/types'
import { cn } from '@/utils/text'
import { rich } from './rich'

export type View = 'changes' | 'both' | 'clean'

export const kindLook = {
  mistake: ['Mistake', 'bg-proof-wash text-proof'],
  craft: ['Craft', 'bg-pencil-wash text-pencil'],
  taste: ['Matter of taste', 'bg-ink/[0.07] text-ink-2'],
  good: ['Works well', 'bg-good-wash text-good'],
} as const

export const KindTag = ({ kind }: { kind: keyof typeof kindLook }) => (
  <span className={cn('whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold', kindLook[kind][1])}>
    {kindLook[kind][0]}
  </span>
)

const settled = {
  kept: 'Changed in your story',
  refused: 'Left as it was',
  gone: 'You changed this paragraph since, so it was left alone',
}

export interface Doing {
  keep: (ids: string[]) => void
  refuse: (ids: string[]) => void
  reopen: (ids: string[]) => void
  turn: (id: string, hunk: number) => void
  again: (id: string, wish: string) => void
  reword: (id: string, to: string[]) => void
  leave: (para: string, on: boolean) => void
}

/** One suggestion, with the paragraph it is about. */
export const ChangeCard = memo(function ChangeCard({
  change,
  was,
  view,
  current,
  busy,
  doing,
}: {
  change: Change
  was: string[]
  view: View
  current: boolean
  /** The co-writer is at work, so nothing new can be asked of it. */
  busy: boolean
  doing: Doing
}) {
  const [asking, setAsking] = useState<'again' | 'mine' | null>(null)
  const [words, setWords] = useState('')
  const open = change.state === 'open'
  const single = was.length === 1 && change.to.length === 1
  const hunks = useMemo(() => (single ? hunksOf(was[0], change.to[0]) : []), [single, was, change.to])
  const now = wordingOf(change, was)
  const shown = change.state === 'kept' ? now : open ? now : was
  const edits = hunks.filter(h => h.was !== h.now).length

  const turned = (i: number) => {
    const without = change.without ?? []
    const next = without.includes(i) ? without.filter(x => x !== i) : [...without, i]
    // Half of a pair of tags can't be taken on its own.
    return isWhole(withoutSome(hunks, next))
  }
  const start = (what: 'again' | 'mine') => {
    setAsking(what)
    setWords(what === 'mine' ? now.join('\n') : '')
  }
  const send = () => {
    const text = words.trim()
    if (asking === 'again') doing.again(change.id, text)
    else {
      const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
      if (!lines.length || !lines.every(isWhole)) return
      doing.reword(change.id, single ? [lines.join(' ')] : lines)
    }
    setAsking(null)
  }

  const inline = () => {
    const tags: string[] = []
    return hunks.map((h, i) => {
      if (h.was === h.now) return <span key={i}>{rich(h.now, tags)}</span>
      const off = change.without?.includes(i)
      const cut = h.was && <del className={cn('text-ink-3 decoration-ink-3/70', h.now.trim() && 'mr-[0.25em]', off && 'no-underline text-ink')}>{rich(h.was, [...tags])}</del>
      const add = h.now && <ins className={cn('text-pencil no-underline', off && 'line-through opacity-50')}>{rich(h.now, tags)}</ins>
      return open && edits > 1 ? (
        <button
          key={i}
          type="button"
          aria-pressed={!off}
          aria-label={`${off ? 'Use' : 'Leave out'} this one: ${bare(h.was).trim() || 'nothing'} becomes ${bare(h.now).trim() || 'nothing'}`}
          disabled={change.checking || !turned(i)}
          onClick={() => doing.turn(change.id, i)}
          className="inline rounded text-left transition-colors enabled:hover:bg-pencil-wash"
        >
          {cut}{add}
        </button>
      ) : (
        <span key={i}>{cut}{add}</span>
      )
    })
  }
  const texts = (list: string[], className?: string) => (
    <div className={cn('space-y-3', className)}>{list.map((t, i) => <p key={i}>{rich(t)}</p>)}</div>
  )

  return (
    <section
      id={`change-${change.id}`}
      aria-label="Suggestion"
      aria-current={current || undefined}
      className={cn(
        'my-5 scroll-m-28 rounded-xl border border-line bg-raised px-5 py-4 transition-colors sm:px-6',
        current && open && 'border-pencil',
        !open && 'border-transparent bg-transparent',
      )}
    >
      <div className="text-[1.125rem] leading-[1.75]">
        {!open || view === 'clean' ? texts(shown)
          : view === 'both' || !single ? (
            <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-ink-3">Yours</h3>
                {texts(was, 'text-ink-2')}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-pencil">Suggested</h3>
                {single ? <p>{inline()}</p> : texts(change.to)}
              </div>
            </div>
          ) : <p>{inline()}</p>}
      </div>

      {open && change.warnings.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-lg bg-draft-wash px-4 py-3 text-draft">
          {change.warnings.map(w => (
            <li key={w} className="flex gap-2.5">
              <TriangleAlert aria-hidden className="mt-1 h-4 w-4 shrink-0" /> {w}
            </li>
          ))}
        </ul>
      )}

      {open ? (
        <>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
            <KindTag kind={change.kind} /> {change.why}
          </p>
          {asking ? (
            <form className="mt-4" onSubmit={e => (e.preventDefault(), send())}>
              <label className="block text-sm font-semibold text-ink-2">
                {asking === 'again' ? 'What should be different? You can leave this empty.' : 'Your version'}
                <textarea
                  autoFocus
                  rows={asking === 'again' ? 2 : 5}
                  maxLength={asking === 'again' ? 300 : undefined}
                  value={words}
                  onChange={e => setWords(e.target.value)}
                  onKeyDown={e => e.key === 'Escape' && setAsking(null)}
                  className="mt-1.5 block w-full resize-y rounded-lg border border-line bg-paper px-3.5 py-2.5 text-base font-normal text-ink"
                />
              </label>
              <div className="mt-3 flex gap-2">
                <Button type="submit" size="sm" look="primary">{asking === 'again' ? 'Ask again' : 'Use my version'}</Button>
                <Button size="sm" look="quiet" onClick={() => setAsking(null)}>Cancel</Button>
              </div>
            </form>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button size="sm" look="primary" busy={change.checking} onClick={() => doing.keep([change.id])}>
                {!change.checking && <Check className="h-4 w-4" />} {change.checking ? 'Comparing with yours' : 'Accept'}
              </Button>
              <Button size="sm" onClick={() => doing.refuse([change.id])}><X className="h-4 w-4" /> Keep mine</Button>
              <Button size="sm" look="quiet" disabled={busy} onClick={() => start('again')}><RefreshCw className="h-4 w-4" /> Try again</Button>
              <Button size="sm" look="quiet" disabled={change.checking} onClick={() => start('mine')}><PenLine className="h-4 w-4" /> Edit</Button>
              {single && <Button size="sm" look="quiet" onClick={() => doing.leave(change.paras[0], true)}><Lock className="h-4 w-4" /> Never change this</Button>}
            </div>
          )}
        </>
      ) : (
        <p className="mt-2 flex items-center gap-3 text-sm text-ink-3">
          {settled[change.state as keyof typeof settled]}
          {change.state !== 'gone' && (
            <button type="button" className="flex items-center gap-1 font-semibold text-ink-2 hover:text-ink" onClick={() => doing.reopen([change.id])}>
              <CornerUpLeft className="h-3.5 w-3.5" /> Undo
            </button>
          )}
        </p>
      )}
    </section>
  )
})
