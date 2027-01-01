'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { dayOf, daysBetween } from '@/utils/days'
import { chaptersOf, locate, toParagraphs } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Days away after which a writer may have lost the thread. */
const AWAY = 3

/** Where the story was left, for someone who comes back after some days. It goes once they write again. */
export function SinceLast({ project }: { project: Project }) {
  const path = usePathname()
  const [gone, setGone] = useState(false)
  const last = Object.entries(project.days ?? {}).filter(([, n]) => n).map(([d]) => d).sort().pop()
  const away = last ? daysBetween(last, dayOf()) : 0
  if (gone || away < AWAY) return null
  const at = locate(project, project.current)
  const ends = at && toParagraphs(at.scene.html).filter(p => p.trim()).pop()
  const before = at && chaptersOf(project)[at.chapterNo - 2]
  const next = (project.plans ?? []).filter(p => at && p.chapter !== undefined && p.chapter >= at.chapterNo && p.status !== 'rejected' && p.status !== 'proposed')
    .sort((a, b) => a.chapter! - b.chapter!)[0]
  const open = project.issues.filter(i => i.status === 'open').length
  const waiting = project.facts.filter(f => f.status === 'proposed').length + (project.updates?.length ?? 0)
  const base = path.split('/').slice(0, 3).join('/')
  return (
    <section className="rounded-lg bg-desk-soft p-4">
      <h3 className="font-bold">You last wrote {away} days ago</h3>
      <div className="mt-2 space-y-2 text-ink-2">
        {before?.summary && <p><span className="font-semibold">Before this chapter: </span>{before.summary}</p>}
        {ends && <p><span className="font-semibold">You stopped at: </span>“{ends.length > 220 ? `…${ends.slice(-220).replace(/^\S*\s/, '')}` : ends}”</p>}
        {next && <p><span className="font-semibold">You planned for chapter {next.chapter}: </span>{next.text}</p>}
        {open > 0 && <p><Link className="font-semibold hover:text-ink hover:underline" href={`${base}/continuity`}>{open === 1 ? 'One thing doesn’t' : `${open} things don’t`} match</Link></p>}
        {waiting > 0 && <p><Link className="font-semibold hover:text-ink hover:underline" href={`${base}/bible`}>{waiting === 1 ? 'One suggestion waits' : `${waiting} suggestions wait`} for your answer</Link></p>}
      </div>
      <Button size="sm" className="mt-3" onClick={() => setGone(true)}>Got it</Button>
    </section>
  )
}
