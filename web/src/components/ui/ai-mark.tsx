import type { AiId } from '@/utils/ais'
import { lookOf } from '@/utils/aiIcons'
import { cn } from '@/utils/text'

/** Shows which AI made something: its icon, and its name when there is room. */
export function AiMark({
  made,
  named,
  says,
  className,
}: {
  made?: { provider: AiId; model?: string }
  named?: boolean
  /** Words before the name, such as “Noticed by”. */
  says?: string
  className?: string
}) {
  const look = made && lookOf(made)
  if (!look) return null
  return (
    <span
      title={look.title}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 text-sm text-ink-3',
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={look.src}
        alt={named ? '' : look.name}
        className={cn('h-4 w-4', look.className)}
      />
      {named && (says ? `${says} ${look.name}` : look.name)}
    </span>
  )
}
