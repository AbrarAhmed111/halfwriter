'use client'

import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { anyConnected } from '@/store/aisSlice'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { mayAsk, wantSummary, wordsToRead } from '@/memory/summaries'
import { num } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Asks once for each story, because it spends the author's tokens. */
export function AskSummaries({ project }: { project: Project }) {
  const app = useApp()
  const ready = useStore(s => anyConnected(s.ais))
  const ask = useMemo(() => project.summaries === undefined && ready && mayAsk(project), [project, ready])
  const words = useMemo(() => (ask ? wordsToRead(wantSummary(project)) : 0), [ask, project])
  if (!ask) return null
  const set = (summaries: 'auto' | 'off') => app(library.projectEdited({ project: project.id, change: { summaries } }))
  return (
    <section aria-label="Chapter summaries" className="rounded-xl border border-line bg-raised p-4">
      <p className="font-semibold">Shall I keep a short summary of each chapter?</p>
      <p className="mt-1 text-sm text-ink-2">
        With them I can talk about your whole book, not just a few pages. Your AI reads about {num(Math.round(words / 100) * 100)} words
        now, and a chapter again after you change it. That uses your tokens.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button size="sm" look="primary" onClick={() => set('auto')}>
          Yes, keep them
        </Button>
        <Button size="sm" look="quiet" onClick={() => set('off')}>
          No, thanks
        </Button>
      </div>
    </section>
  )
}
