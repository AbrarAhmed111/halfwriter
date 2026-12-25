'use client'

import { AnimatePresence } from 'framer-motion'
import { useState } from 'react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { notifyDone } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { useFacts } from '@/components/write/useFacts'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { cn } from '@/utils/text'
import type { Fact, Project } from '@/utils/types'
import { Answered, Saved } from './answered'
import { Source } from './source'

/** What the co-writer picked up while reading. The author says yes or no to each. */
export function Noticed({ project }: { project: Project }) {
  const waiting = project.facts.filter(f => f.status === 'proposed')
  return (
    <AnimatePresence initial={false}>
      {waiting.length > 0 && (
        <Answered
          key="noticed"
          project={project.id}
          ids={waiting.map(f => f.id)}
        >
          {() => <Waiting project={project} waiting={waiting} />}
        </Answered>
      )}
    </AnimatePresence>
  )
}

function Waiting({ project, waiting }: { project: Project; waiting: Fact[] }) {
  const app = useApp()
  const { keep, drop } = useFacts(project)
  const [open, setOpen] = useState(false)
  const known = waiting.filter(f => !f.entity.startsWith('new:'))

  return (
    <section className="mb-10 rounded-xl bg-pencil-wash p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Caret />
        <h2 className="flex-1 basis-56 text-lg font-bold tracking-tight">
          {waiting.length === 1
            ? 'I noticed 1 new thing in your story'
            : `I noticed ${waiting.length} new things in your story`}
        </h2>
        <div className="flex gap-1.5">
          {open && known.length > 1 && (
            <Button
              look="quiet"
              onClick={() => {
                const ids = known.map(f => f.id)
                app(
                  library.factsSet({
                    project: project.id,
                    ids,
                    status: 'canon',
                  }),
                )
                notifyDone(`Saved ${ids.length} things`, () =>
                  app(
                    library.factsSet({
                      project: project.id,
                      ids,
                      status: 'proposed',
                    }),
                  ),
                )
              }}
            >
              Save all
            </Button>
          )}
          <Button
            look={open ? 'outline' : 'cowriter'}
            onClick={() => setOpen(o => !o)}
          >
            {open ? 'Close' : 'Take a look'}
          </Button>
        </div>
      </div>
      {open && (
        <div className="-mb-2 mt-5" role="list">
          <AnimatePresence initial={false}>
            {waiting.map((f, i) => {
              const about = project.entities.find(e => e.id === f.entity) ?? {
                kind: 'character' as const,
                name: f.entity.replace('new:', ''),
              }
              return (
                <Answered
                  key={f.id}
                  project={project.id}
                  ids={[f.id]}
                  order={i}
                >
                  {saved => (
                    <div className="pb-2" role="listitem">
                      <div
                        className={cn(
                          'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-raised p-4 transition-colors duration-200',
                          saved && 'bg-good-wash',
                        )}
                      >
                        <Avatar entity={about} />
                        <div className="min-w-0 flex-1 basis-40 sm:basis-60">
                          <p className="text-md font-semibold">{f.text}</p>
                          <p className="mt-0.5 text-sm text-ink-2">
                            “{f.quote.replace(/^“|”$/g, '')}”
                          </p>
                        </div>
                        <Source
                          project={project}
                          scene={f.scene}
                          text={f.quote}
                        />
                        <div className="flex gap-1">
                          {saved ? (
                            <Saved />
                          ) : (
                            <>
                              <Button
                                size="sm"
                                look="pencil"
                                onClick={() => keep(f)}
                              >
                                Save
                              </Button>
                              <Button
                                size="sm"
                                look="quiet"
                                onClick={() => drop(f)}
                              >
                                Not right
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </Answered>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </section>
  )
}
