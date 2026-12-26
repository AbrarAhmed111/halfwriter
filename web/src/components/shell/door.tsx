import type { CSSProperties } from 'react'
import { cn } from '@/utils/text'

const letters = ['“', 'a', '&', '?', 'g', ';']

/**
 * A book that stands like a door, with a lit page behind the cover.
 * Its size follows the font size, and `open` is how far the cover has turned, in degrees.
 */
export const Door = ({
  open,
  className,
}: {
  open: number
  className?: string
}) => (
  <div
    aria-hidden
    className={cn('door', className)}
    style={{ '--open': open } as CSSProperties}
  >
    <div className="door-light" />
    <div className="door-page">
      {[72, 100, 94, 100, 58].map((width, i) => (
        <i key={i} style={{ width: `${width}%` }} />
      ))}
    </div>
    <div className="door-letters">
      {letters.map((letter, i) => (
        <span key={letter} style={{ '--i': i } as CSSProperties}>
          {letter}
        </span>
      ))}
    </div>
    <div className="door-leaf">
      <div className="door-cover" />
      <div className="door-lining" />
    </div>
  </div>
)

/** A sentence that arrives a word at a time, the way the co-writer writes. */
export const Written = ({
  text,
  after = 0,
}: {
  text: string
  after?: number
}) => (
  <>
    {text.split(/(?<=\s)/).map((word, i) => (
      <span
        key={i}
        className="written"
        style={{ animationDelay: `${after + i * 60}ms` }}
      >
        {word}
      </span>
    ))}
  </>
)
