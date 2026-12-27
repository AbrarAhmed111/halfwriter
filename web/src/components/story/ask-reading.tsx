'use client'

import { useMemo } from 'react'
import { Progress } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { unreadScenes } from '@/ledger/read'
import { wordsToRead } from '@/ledger/run'
import { useReads } from '@/ledger/useReads'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { num } from '@/utils/text'
import type { Project } from '@/utils/types'

/**
 * Asks whether an AI may read each scene once, because that spends the author's tokens, and then says how far it is.
 * `again` also shows it to an author who said no, where the page is of little use without it.
 */
export function AskReading({ project, again }: { project: Project; again?: boolean }) {
  const app = useApp()
  const reads = useReads(project.id)
  const ready = useStore(s => anyConnected(s.ais))
  const run = useStore(s => s.reads.runs[project.id])
  const left = useMemo(() => unreadScenes(project, reads).length, [project, reads])
  const words = useMemo(() => (project.reading === 'auto' ? 0 : wordsToRead(project, reads)), [project, reads])
  const set = (reading: 'auto' | 'off') => app(library.projectEdited({ project: project.id, change: { reading } }))
  if (!ready) return null

  if (project.reading === 'auto') {
    if (!left) return null
    return (
      <div role="status" className="rounded-xl border border-line bg-raised p-4 text-sm">
        <p className="font-medium">
          {run?.problem ?? (run?.busy ? `Reading your story closely: scene ${Math.min(run.done + 1, run.total)} of ${run.total}.` : `${left} ${left === 1 ? 'scene is' : 'scenes are'} read as soon as you pause.`)}
        </p>
        {run?.busy && <div className="mt-3"><Progress value={run.done / run.total} label="Scenes read" /></div>}
        <p className="mt-2 text-ink-3">
          {run?.problem ? 'What was read is kept. We try again in a while.' : 'This goes on while the story is open. You can keep writing.'}{' '}
          <button type="button" className="font-semibold text-ink-2 hover:text-ink" onClick={() => set('off')}>Stop reading</button>
        </p>
      </div>
    )
  }
  if (!words || (project.reading === 'off' && !again)) return null
  return (
    <section aria-label="Reading your story" className="rounded-xl border border-line bg-raised p-4">
      <p className="font-semibold">May your AI read each scene once, to note who knows what?</p>
      <p className="mt-1 text-sm text-ink-2">
        Then characters know what they lived through and nothing else, and I can check your story for gaps. It reads about{' '}
        {num(Math.max(100, Math.round(words / 100) * 100))} words now, and a scene again after you change it. That uses your tokens.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button size="sm" look="primary" onClick={() => set('auto')}>Yes, read it</Button>
        {project.reading !== 'off' && <Button size="sm" look="quiet" onClick={() => set('off')}>No, thanks</Button>}
      </div>
    </section>
  )
}
