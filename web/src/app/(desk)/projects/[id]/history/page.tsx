'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Page } from '@/components/shell/page'
import { SidebarButton } from '@/components/shell/sidebar'
import { useGo } from '@/components/shell/useGo'
import { AiMark } from '@/components/ui/ai-mark'
import { Empty, Segmented } from '@/components/ui/bits'
import { Example, VersionsExample } from '@/components/ui/example'
import { Button, LinkButton } from '@/components/ui/button'
import { notifyDone } from '@/components/ui/toast'
import { useApp, useProject } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { diffWords } from '@/utils/diff'
import {
  clock,
  cn,
  countWords,
  locate,
  toParagraphs,
  toPlain,
} from '@/utils/text'
import { lookOf } from '@/utils/aiIcons'
import type { Snapshot } from '@/utils/types'

const dayOf = (at: number) => {
  const then = new Date(at).toDateString()
  const now = Date.now()
  if (then === new Date(now).toDateString()) return 'Today'
  if (then === new Date(now - 86_400_000).toDateString()) return 'Yesterday'
  return new Date(at).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
  })
}

export default function HistoryPage() {
  const app = useApp()
  const project = useProject()!
  const go = useGo(project.id)
  const [picked, setPicked] = useState<string | null>(null)
  const [view, setView] = useState<'changes' | 'clean'>('changes')
  const snapshots = useMemo(
    () => [...project.snapshots].sort((a, b) => b.at - a.at),
    [project.snapshots],
  )
  const shown = snapshots.find(s => s.id === picked) ?? snapshots[0]
  const before =
    // By place, not by time: the page before a change is filed in the same moment as the one after it.
    shown && snapshots.slice(snapshots.indexOf(shown) + 1).find(s => s.scene === shown.scene)
  const spans = useMemo(
    () =>
      shown
        ? diffWords(before ? toPlain(before.html) : '', toPlain(shown.html))
        : [],
    [shown, before],
  )

  // Open each version on its first change, not on the unchanged top of the scene.
  const page = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = page.current
    if (!box) return
    const change = view === 'changes' && box.querySelector('ins, del')
    const top = change
      ? change.getBoundingClientRect().top -
        box.getBoundingClientRect().top +
        box.scrollTop
      : 0
    box.scrollTop =
      top > box.clientHeight * 0.75 ? top - box.clientHeight * 0.4 : 0
  }, [shown?.id, view])

  if (!shown)
    return (
      <Page title="Older versions">
        <Empty
          title="No versions yet"
          action={
            <LinkButton look="primary" href={`/projects/${project.id}/write`}>
              Start writing
            </LinkButton>
          }
        >
          Your story is saved here as you write, so you can always go back.
        </Empty>
        <Example>
          <VersionsExample />
        </Example>
      </Page>
    )

  const place = locate(project, shown.scene)
  const current = place?.scene.html === shown.html
  const restore = (snap: Snapshot) => {
    if (!place) return
    const old = place.scene.html
    const write = (html: string) =>
      app(
        library.sceneWritten({ project: project.id, scene: snap.scene, html, counts: false }),
      )
    app(
      library.snapshotTaken({
        project: project.id,
        scene: snap.scene,
        by: 'you',
        label: `Before going back to ${clock(snap.at)}`,
        html: old,
      }),
    )
    write(snap.html)
    notifyDone('You’re back on that version', () => write(old))
  }

  const groups: { day: string; items: Snapshot[] }[] = []
  snapshots.forEach(s => {
    const day = dayOf(s.at)
    const last = groups[groups.length - 1]
    if (last?.day === day) last.items.push(s)
    else groups.push({ day, items: [s] })
  })

  return (
    <main className="flex h-full flex-col md:flex-row">
      <aside className="max-h-52 shrink-0 overflow-y-auto overscroll-contain border-line p-3 max-md:border-b md:max-h-none md:w-72 md:border-r">
        <div className="flex items-center gap-1 pb-1 pt-1.5">
          <SidebarButton />
          <h1 className="px-2.5 text-xl font-bold tracking-tight">
            Older versions
          </h1>
        </div>
        {groups.map(g => (
          <section key={g.day} className="mt-3">
            <h2 className="px-2.5 pb-1 text-sm text-ink-3">{g.day}</h2>
            {g.items.map(s => {
              const at = locate(project, s.scene)
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={s.id === shown.id || undefined}
                  onClick={() => setPicked(s.id)}
                  className={cn(
                    'flex w-full gap-3 rounded px-2.5 py-2 text-left transition-colors hover:bg-ink/[0.05]',
                    s.id === shown.id && 'bg-ink/[0.08]',
                  )}
                >
                  <span className="tnum w-14 shrink-0 whitespace-nowrap pt-px text-sm text-ink-3">
                    {clock(s.at)}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={cn(
                        'block font-medium leading-snug',
                        s.by === 'ai' && 'text-pencil',
                      )}
                    >
                      <AiMark made={s.ai} className="mr-1.5 align-[-0.15em]" />
                      {s.label}
                    </span>
                    <span className="block truncate text-sm text-ink-3">
                      {at?.scene.title ?? 'Deleted scene'}
                    </span>
                  </span>
                </button>
              )
            })}
          </section>
        ))}
      </aside>

      <div ref={page} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-3xl px-6 pb-24 sm:px-10">
          <div className="sticky top-0 z-10 -mx-2 flex flex-wrap items-start justify-between gap-4 bg-paper px-2 pb-4 pt-6 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-6 after:bg-gradient-to-b after:from-paper after:to-transparent max-md:pt-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                {place?.scene.title ?? 'Deleted scene'}
              </h2>
              <p className="tnum mt-1 text-ink-3">
                {dayOf(shown.at)}, {clock(shown.at)}.{' '}
                {countWords(toPlain(shown.html))} words.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { id: 'changes', label: 'What changed' },
                  { id: 'clean', label: 'Full text' },
                ]}
              />
              {current ? (
                <Button onClick={() => go(shown.scene)}>Open chapter</Button>
              ) : (
                <Button
                  look="primary"
                  disabled={!place}
                  onClick={() => restore(shown)}
                >
                  Go back to this version
                </Button>
              )}
            </div>
          </div>

          {view === 'changes' ? (
            <>
              <p className="mt-4 text-sm text-ink-3">
                {before
                  ? spans.every(s => s.type === 'same')
                    ? 'No change from the version before.'
                    : `Compared with ${clock(before.at)}. ${shown.by === 'ai' ? `Blue words came from ${(shown.ai && lookOf(shown.ai)?.name) ?? 'your co-writer'}.` : 'Underlined words are new.'}`
                  : 'The first version.'}
              </p>
              <div className="mt-5 whitespace-pre-line text-[1.125rem] leading-[1.75]">
                {before
                  ? spans.map((s, i) =>
                      s.type === 'same' ? (
                        <span key={i}>{s.text}</span>
                      ) : s.type === 'add' ? (
                        <ins
                          key={i}
                          className={cn(
                            'no-underline',
                            shown.by === 'ai'
                              ? 'text-pencil'
                              : 'underline decoration-key decoration-2 underline-offset-4',
                          )}
                        >
                          {s.text}
                        </ins>
                      ) : (
                        <del
                          key={i}
                          className="mr-[0.25em] text-ink-3 decoration-ink-3/70"
                        >
                          {s.text}
                        </del>
                      ),
                    )
                  : toPlain(shown.html)}
              </div>
            </>
          ) : (
            <div className="mt-7 space-y-4 text-[1.125rem] leading-[1.75]">
              {toParagraphs(shown.html).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
