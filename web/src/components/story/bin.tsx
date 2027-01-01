'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { notifyDone } from '@/components/ui/toast'
import { BIN_DAYS, daysLeft, inBin, outdated } from '@/store/bin'
import { useApp, useStore } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { num, projectWords } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Deleted stories, for as long as they can be taken back. */
export function Bin() {
  const app = useApp()
  const projects = useStore(s => s.library.projects)
  const [ending, setEnding] = useState<Project | null>(null)
  const binned = inBin(projects)

  useEffect(() => {
    outdated(projects).forEach(p => app(library.projectRemoved(p.id)))
  }, [app, projects])

  if (!binned.length) return null
  return (
    <section aria-labelledby="bin" className="mt-14">
      <h2 id="bin" className="text-xl font-bold tracking-tight">Deleted stories</h2>
      <p className="mt-1 text-ink-2">You can take a story back for {BIN_DAYS} days. After that it is gone.</p>
      <ul className="mt-4 divide-y divide-line rounded-2xl bg-paper px-5 shadow-sheet sm:px-8">
        {binned.map(p => {
          const left = daysLeft(p)
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
              <div className="min-w-0">
                <p className="truncate font-semibold">{p.title}</p>
                <p className="tnum text-sm text-ink-3">
                  {num(projectWords(p))} words, {left <= 1 ? 'gone tomorrow' : `gone in ${left} days`}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  aria-label={`Take back ${p.title}`}
                  onClick={() => {
                    app(library.projectBinned({ id: p.id }))
                    notifyDone(`“${p.title}” is back`)
                  }}
                >
                  Take it back
                </Button>
                <Button size="sm" look="quiet" aria-label={`Delete ${p.title} for good`} onClick={() => setEnding(p)}>
                  Delete for good
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      <Dialog open={ending !== null} onClose={() => setEnding(null)} title={`Delete “${ending?.title ?? ''}” for good?`}>
        <p className="text-md text-ink-2">Its pages, notes, older versions and conversations are deleted. You can’t undo it.</p>
        <div className="mt-7 flex justify-end gap-2">
          <Button look="quiet" onClick={() => setEnding(null)}>Keep it</Button>
          <Button
            look="danger"
            onClick={() => {
              if (ending) app(library.projectRemoved(ending.id))
              setEnding(null)
            }}
          >
            Delete for good
          </Button>
        </div>
      </Dialog>
    </section>
  )
}
