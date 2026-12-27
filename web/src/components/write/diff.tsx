import { bare } from '@/edit/format'
import { hunksOf, type Hunk } from '@/edit/hunks'

const letters = (hunks: Hunk[], of: (h: Hunk) => string) => hunks.reduce((n, h) => n + of(h).trim().length, 0)

/** The middle of a long stretch where nothing changed is only in the way. */
function around(text: string, first: boolean, last: boolean) {
  const SHOWN = 90
  if (text.length < SHOWN * 2.5) return text
  const start = first ? '' : text.slice(0, SHOWN).replace(/\S*$/, '')
  const end = last ? '' : text.slice(-SHOWN).replace(/^\S*/, '')
  return `${start}…${end}`
}

const cut = 'text-ink-3 line-through decoration-ink-3/70'
const added = 'rounded-sm bg-good-wash text-good no-underline'

/** Two versions of some words, with what went and what came. Nothing is left to guess, and nothing long is repeated. */
export function Diff({ was, now }: { was: string; now: string }) {
  const [before, after] = [bare(was).trim(), bare(now).trim()]
  const hunks = hunksOf(before, after)
  const same = letters(hunks.filter(h => h.was === h.now), h => h.was)
  // Word by word, a sentence that was written anew reads like a riddle.
  const anew = before && after && same < Math.max(before.length, after.length) * 0.45
  if (!before || !after || anew)
    return (
      <div className="space-y-1.5 whitespace-pre-line">
        {before && <p><del className={cut}><span className="sr-only">Before: </span>{before}</del></p>}
        {after && <p><ins className={added}><span className="sr-only">Now: </span>{after}</ins></p>}
      </div>
    )
  return (
    <p className="whitespace-pre-line">
      {hunks.map((h, i) =>
        h.was === h.now ? (
          <span key={i}>{around(h.now, i === 0, i === hunks.length - 1)}</span>
        ) : (
          <span key={i}>
            {h.was && <del className={cut}>{h.was}</del>}
            {h.was.trim() && h.now.trim() && ' '}
            {h.now && <ins className={added}>{h.now}</ins>}
          </span>
        ),
      )}
    </p>
  )
}
