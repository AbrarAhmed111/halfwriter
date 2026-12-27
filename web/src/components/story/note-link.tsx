'use client'

import Link from 'next/link'
import { cn } from '@/utils/text'
import type { Issue, Project } from '@/utils/types'
import { whereIs } from './refs'

/** The note that a page goes against. Opens it where it can be changed. */
export function NoteLink({ project, note, className }: { project: Project; note: NonNullable<Issue['note']>; className?: string }) {
  const at = whereIs(project, note.id)
  const look = cn('inline-flex h-7 max-w-full items-center rounded-full bg-ink/[0.06] px-3 text-sm font-semibold text-ink-2', className)
  const name = <span className="truncate">Your notes{at || note.name ? `: ${at?.name ?? note.name}` : ''}</span>
  return at ? <Link href={`/projects/${project.id}/${at.path}`} className={cn(look, 'transition-colors hover:bg-ink/10 hover:text-ink')}>{name}</Link> : <span className={look}>{name}</span>
}
