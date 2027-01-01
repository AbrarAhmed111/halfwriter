'use client'

import { Check, CornerUpLeft, Square, TriangleAlert, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { useGo } from '@/components/shell/useGo'
import { Button } from '@/components/ui/button'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { wordingOf } from '@/edit/apply'
import { bare } from '@/edit/format'
import { accept, goOn, refuse, reopen, stopEdit } from '@/edit/run'
import type { Change } from '@/edit/types'
import { useStore } from '@/store/hooks'
import { locate } from '@/utils/text'
import type { PageChange as Asked, Project } from '@/utils/types'
import { Diff } from './diff'

/** A whole chapter can have a hundred changes, and the chat is narrow. */
const SHOWN = 4

const link = 'font-semibold text-pencil hover:underline'

/** What the co-writer suggests for a scene, word for word. The story changes when the author says so, and not before. */
export function PageChange({ project, asked, save }: { project: Project; asked: Asked; save: () => void }) {
  const doc = useStore(s => s.edits.docs[asked.edit])
  const run = useStore(s => s.edits.runs[asked.edit])
  const go = useGo(project.id)
  const [all, setAll] = useState(false)
  const at = locate(project, asked.scene)
  if (!doc || !at) return <p className="text-sm text-ink-3">These changes aren’t here anymore.</p>

  const { id, changes } = doc
  const busy = Boolean(run?.busy)
  const open = changes.filter(c => c.state === 'open')
  const kept = changes.filter(c => c.state === 'kept')
  const wasOf = (c: Change) => c.paras.map(p => doc.paras.find(x => x.id === p)?.text ?? '')
  const undo = (ids: string[]) => {
    save()
    if (!reopen(id, ids)) notifyOops('You changed some of that since, so it stays as it is now.')
  }
  const keep = (list: Change[]) => {
    // Typing the story doesn't have yet would write over this a moment later.
    save()
    const { done, gone } = accept(id, list.map(c => c.id))
    if (gone.length) notify(`${gone.length === 1 ? 'One paragraph has' : `${gone.length} paragraphs have`} changed since, so ${gone.length === 1 ? 'it was' : 'they were'} left alone`)
    else if (done.length) notifyDone('It’s in your story now', () => undo(done))
  }
  const unfinished = !busy && doc.parts.some(p => !p.done)
  const whole = new Set(doc.paras.map(p => p.scene)).size > 1
  const title = whole ? `Chapter ${at.chapterNo}` : `Chapter ${at.chapterNo}, ${at.scene.title}`
  const hidden = all ? 0 : Math.max(0, changes.length - SHOWN)

  return (
    <section aria-label={`Changes to ${title}`} className="rounded-lg border border-line px-4 py-3">
      <h3 className="text-sm font-semibold">
        <button type="button" className="text-left hover:underline" onClick={() => go(asked.scene)}>{title}</button>
      </h3>
      <p role="status" className="mt-0.5 text-sm text-ink-3">
        {busy ? `Working on the ${whole ? 'chapter' : 'scene'}${run && run.total > 1 ? `, part ${Math.min(run.done + 1, run.total)} of ${run.total}` : ''}. You can keep writing.`
          : open.length ? `${open.length} ${open.length === 1 ? 'change' : 'changes'} to look at. Nothing in your story has moved yet.`
            : kept.length ? `${kept.length} of ${changes.length} ${changes.length === 1 ? 'change is' : 'changes are'} in your story.`
              : changes.length ? `Your ${whole ? 'chapter' : 'scene'} stays as it was.`
                : unfinished ? '' : `Nothing was changed in this ${whole ? 'chapter' : 'scene'}.`}
      </p>

      {changes.length > 0 && (
        <ol className="mt-3 space-y-3">
          {changes.slice(0, changes.length - hidden).map(c => {
            const was = wasOf(c)
            const now = wordingOf(c, was)
            return (
              <li key={c.id} className="border-t border-line pt-3 text-base">
                {c.state === 'refused' || c.state === 'gone'
                  ? <p className="line-clamp-2 text-ink-3">{bare(was.join('\n'))}</p>
                  : <Diff was={was.join('\n')} now={now.join('\n')} />}
                {c.state === 'open' && c.why && <p className="mt-1.5 text-sm text-ink-2">{c.why}</p>}
                {c.state === 'open' && c.warnings.map(w => (
                  <p key={w} className="mt-1.5 flex gap-2 text-sm text-draft"><TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> {w}</p>
                ))}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  {c.state === 'open' ? (
                    changes.length > 1 && (
                      <>
                        <button type="button" className={link} onClick={() => keep([c])}>Use this one</button>
                        <button type="button" className="font-semibold text-ink-2 hover:underline" onClick={() => refuse(id, [c.id])}>Keep mine</button>
                      </>
                    )
                  ) : (
                    <>
                      <span className="flex items-center gap-1.5 text-ink-3">
                        {c.state === 'kept' && <Check aria-hidden className="h-4 w-4 text-good" />}
                        {c.state === 'kept' ? 'In your story' : c.state === 'refused' ? 'Left as it was' : 'You changed this since, so it was left alone'}
                      </span>
                      {c.state === 'kept' && (
                        <button type="button" className={link} onClick={() => go(doc.paras.find(p => p.id === c.paras[0])?.scene ?? asked.scene, bare(now[0]).trim().split('\n')[0].slice(0, 80))}>Show me</button>
                      )}
                      {c.state !== 'gone' && (
                        <button type="button" className="flex items-center gap-1 font-semibold text-ink-2 hover:underline" onClick={() => undo([c.id])}>
                          <CornerUpLeft aria-hidden className="h-3.5 w-3.5" /> Undo
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {hidden > 0 && <button type="button" className={`mt-3 text-sm ${link}`} onClick={() => setAll(true)}>Show {hidden} more {hidden === 1 ? 'change' : 'changes'}</button>}
      {doc.flags.map(f => <p key={f.text} className="mt-3 text-base">{f.text}</p>)}

      {busy ? (
        <Button size="sm" className="mt-3" onClick={() => stopEdit(id)}><Square aria-hidden className="h-3 w-3 fill-current" /> Stop</Button>
      ) : unfinished ? (
        <div className="mt-3">
          <p className="text-sm text-draft">{run?.problem ?? 'It stopped before it was finished.'}</p>
          <Button size="sm" className="mt-2" onClick={() => void goOn(id, { another: run?.stuck })}>Go on</Button>
        </div>
      ) : null}
      {!busy && open.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button size="sm" look="primary" onClick={() => keep(open)}><Check aria-hidden className="h-4 w-4" /> {open.length > 1 ? 'Use all' : 'Use it'}</Button>
          <Button size="sm" onClick={() => refuse(id, open.map(c => c.id))}><X aria-hidden className="h-4 w-4" /> Keep mine</Button>
          <Link href={`/projects/${project.id}/edit?doc=${id}`} className="px-1 text-sm font-semibold text-ink-2 hover:underline">Open larger</Link>
        </div>
      )}
    </section>
  )
}
