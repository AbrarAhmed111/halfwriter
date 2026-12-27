'use client'

import { Check, RefreshCw, Square, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { AiMark } from '@/components/ui/ai-mark'
import { Button } from '@/components/ui/button'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { changesOf, freshScenes } from '@/living/notice'
import { findOuts } from '@/living/findouts'
import { acceptUpdate, noticeStory, refuseUpdate, startFromHere, stopNotice } from '@/living/run'
import { anyConnected } from '@/store/aisSlice'
import { useReads } from '@/ledger/useReads'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { clip } from '@/utils/cowriter'
import { cn } from '@/utils/text'
import type { NoteUpdate, Project } from '@/utils/types'
import { Source } from './source'

/** Keeps the notes in step with the pages. What is new gets read when the author asks, and every change waits for a yes. */
export function Updates({ project }: { project: Project }) {
  const run = useStore(s => s.living.notices[project.id])
  const connected = useStore(s => anyConnected(s.ais))
  const fresh = useMemo(() => freshScenes(project).length, [project])
  const waiting = project.updates ?? []
  const app = useApp()
  const reads = useReads(project.id)
  const found = useMemo(() => findOuts(project, reads), [project, reads])
  const first = !project.noticed

  if (!run && !waiting.length && !found.length && (!fresh || !connected || !project.entities.length)) return null
  return (
    <section className="mb-10 rounded-xl border border-line p-5 sm:p-6" aria-label="Keep your notes up to date">
      {run ? (
        <div role="status" className="flex flex-wrap items-center gap-4">
          <Caret busy />
          <p className="flex-1 basis-56 font-medium">
            {run.total > 1 ? `Reading what is new, part ${run.done + 1} of ${run.total}.` : 'Reading what is new.'} You can keep writing.
          </p>
          <Button onClick={() => stopNotice(project.id)}><Square className="h-3 w-3 fill-current" /> Stop</Button>
        </div>
      ) : fresh > 0 && connected ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-lg font-bold tracking-tight">Do your notes still match your story?</h2>
            <p className="mt-1 text-ink-2">
              {fresh} {fresh === 1 ? 'scene is' : 'scenes are'} new or different since your co-writer last looked. It reads them, and you decide what changes.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {first && fresh > 3 && (
              <Button look="quiet" onClick={() => startFromHere(project.id)}>They’re up to date</Button>
            )}
            <Button look="cowriter" onClick={() => void noticeStory(project.id)}><RefreshCw className="h-4 w-4" /> Take a look</Button>
          </div>
        </div>
      ) : null}
      {!run && found.length > 0 && (
        <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', fresh > 0 && connected && 'mt-5')}>
          <p className="min-w-0 flex-1 basis-64 text-ink-2">
            On your pages, people find out {found.length === 1 ? 'something' : `${found.length} things`} your notes don’t have yet.
          </p>
          <Button onClick={() => app(library.updatesFound({ project: project.id, updates: found }))}>Show {found.length === 1 ? 'it' : 'them'}</Button>
        </div>
      )}
      {waiting.length > 0 && (
        <>
          <h3 className={run || (fresh > 0 && connected) ? 'mt-6 font-semibold' : 'text-lg font-bold tracking-tight'}>
            {waiting.length === 1 ? 'Your notes could say 1 thing' : `Your notes could say ${waiting.length} things`}
          </h3>
          <ul className="mt-2 divide-y divide-line">
            {waiting.map(u => <Suggestion key={u.id} project={project} update={u} />)}
          </ul>
        </>
      )}
    </section>
  )
}

function Suggestion({ project, update }: { project: Project; update: NoteUpdate }) {
  const [saving, setSaving] = useState(false)
  const about = project.entities.find(e => e.id === update.who)
  const changes = useMemo(() => changesOf(project, update), [project, update])
  const name = about?.name ?? String((update.ask as { name?: string } | undefined)?.name ?? update.who)

  const accept = () => {
    setSaving(true)
    const undo = acceptUpdate(project.id, update)
    if (undo) notifyDone(`Your notes about ${name} are changed`, undo)
    else notifyOops('That doesn’t fit your notes anymore')
    setSaving(false)
  }

  return (
    <li className="py-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 className="text-md font-semibold">{about ? name : `New: ${name}`}</h4>
        <AiMark made={update.ai} />
      </div>
      {changes.length ? (
        <dl className="mt-2 space-y-2">
          {changes.map(c => (
            <div key={c.label}>
              <dt className="text-sm font-semibold text-ink-2">{c.label}</dt>
              {c.was && <dd className="text-ink-3"><del>{c.was}</del></dd>}
              <dd>{c.now || <span className="text-ink-3">Nothing</span>}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-ink-2">Your notes changed since, so this doesn’t apply anymore.</p>
      )}
      <blockquote className="mt-3 border-l-2 border-line-strong pl-4 text-ink-2">{clip(update.excerpt.mark, 240)}</blockquote>
      {update.why && <p className="mt-2 text-sm text-ink-2">{update.why}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {changes.length > 0 && (
          <Button size="sm" look="primary" disabled={saving} onClick={accept}><Check className="h-4 w-4" /> Change my notes</Button>
        )}
        <Button size="sm" onClick={() => refuseUpdate(project.id, update)}><X className="h-4 w-4" /> No</Button>
        <Source project={project} scene={update.excerpt.scene} text={update.excerpt.mark} />
      </div>
    </li>
  )
}
