import { MessageCircle } from 'lucide-react'
import Link from 'next/link'
import { Avatar } from '@/components/ui/avatar'
import { firstName } from '@/utils/text'
import type { Entity } from '@/utils/types'

/** The one tie that says most about someone: their own first, or else what someone else feels about them. */
export function tieOf(entity: Entity, all: Entity[]) {
  const named = (id: string) => all.find(e => e.id === id)?.name
  const own = entity.relationships?.find(r => named(r.to))
  if (own) return `${firstName(entity.name)} ${own.verb} ${firstName(named(own.to)!)}`
  for (const other of all)
    for (const r of other.relationships ?? [])
      if (r.to === entity.id) return `${firstName(other.name)} ${r.verb} ${firstName(entity.name)}`
  return ''
}

/** Someone or something of the story at a glance: who they are, where they were last, and who matters to them. */
export function PersonCard({
  entity: e,
  all,
  onOpen,
  talk,
}: {
  entity: Entity
  all: Entity[]
  onOpen: (id: string) => void
  /** Where to talk to them, for people. */
  talk?: string
}) {
  const first = firstName(e.name)
  const tie = e.kind === 'character' ? tieOf(e, all) : ''
  const last = e.appears.length ? Math.max(...e.appears) : 0
  const role = e.role || (e.from ? e.from[0].role || `From “${e.from[0].title}”` : '')
  return (
    <li className="group relative flex gap-4 rounded-xl border border-line p-4 transition-colors hover:border-line-strong hover:bg-desk-soft">
      <Avatar entity={e} size="card" />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpen(e.id)}
          className="block max-w-full truncate text-left text-lg font-bold tracking-tight after:absolute after:inset-0 after:rounded-xl"
        >
          {e.name}
        </button>
        {role && <p className="truncate font-medium text-ink-2">{role}</p>}
        {e.summary ? (
          <p className="mt-1.5 line-clamp-2 break-words">{e.summary}</p>
        ) : (
          !role && <p className="text-ink-2">Tap to describe</p>
        )}
        {(tie || last > 0) && (
          <p className="tnum mt-2 break-words text-sm text-ink-2">
            {tie && <span className="block">{tie}</span>}
            {last > 0 && <span className="block">Last seen in chapter {last}</span>}
          </p>
        )}
      </div>
      {talk && (
        <Link
          href={talk}
          aria-label={`Talk to ${first}`}
          title={`Talk to ${first}`}
          className="relative z-10 -mr-1.5 -mt-1.5 grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-ink/[0.06] hover:text-ink"
        >
          <MessageCircle aria-hidden className="h-[18px] w-[18px]" />
        </Link>
      )}
    </li>
  )
}
