'use client'

import { ArrowLeft, Lock, Square } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Page } from '@/components/shell/page'
import { useGo } from '@/components/shell/useGo'
import { AiMark } from '@/components/ui/ai-mark'
import { Keys, Segmented } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { Menu, type MenuItem } from '@/components/ui/overlay'
import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { bare } from '@/edit/format'
import { modeOf } from '@/edit/modes'
import { accept, goOn, leave, refuse, reopen, reword, stopEdit, tryAgain, turn } from '@/edit/run'
import type { Change, EditSession } from '@/edit/types'
import { useStore } from '@/store/hooks'
import { locate } from '@/utils/text'
import type { Project } from '@/utils/types'
import { ChangeCard, type Doing, type View } from './change-card'
import { Report } from './report'
import { rich } from './rich'
import { Whole } from './whole'

const easy = (c: Change) => c.state === 'open' && !c.checking && !c.warnings.length

export function Review({ project, doc }: { project: Project; doc: EditSession }) {
  const { id } = doc
  const router = useRouter()
  const go = useGo(project.id)
  const run = useStore(s => s.edits.runs[id])
  const unsaved = useStore(s => s.edits.unsaved[id])
  const [view, setView] = useState<View | 'whole'>('whole')
  const [at, setAt] = useState<string | null>(null)
  const busy = Boolean(run?.busy)
  const open = doc.changes.filter(c => c.state === 'open')
  const ready = open.filter(easy)
  const kept = doc.changes.filter(c => c.state === 'kept')
  const current = open.find(c => c.id === at) ?? open[0]
  const opinion = doc.mode === 'develop'

  const show = useCallback((change: string) => {
    setAt(change)
    setView(v => (v === 'whole' ? 'changes' : v))
    // The changes may only be drawn with the next picture.
    requestAnimationFrame(() => document.getElementById(`change-${change}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }, [])
  const step = useCallback((by: 1 | -1, from = current) => {
    const i = open.findIndex(c => c.id === from?.id)
    const next = open[i + by] ?? (by > 0 ? open.find(c => c.id !== from?.id) : undefined)
    if (next) show(next.id)
  }, [current, open, show])

  const doing: Doing = useMemo(() => {
    const undo = (ids: string[]) => {
      if (!reopen(id, ids)) notifyOops('You changed some of that since, so it stays as it is now.')
    }
    return {
      keep: ids => {
        const { done, gone } = accept(id, ids)
        if (gone.length)
          notify(`${gone.length === 1 ? 'One paragraph has' : `${gone.length} paragraphs have`} changed since, so ${gone.length === 1 ? 'it was' : 'they were'} left alone`)
        else if (done.length > 1 || (done.length && view === 'whole')) notifyDone(done.length === 1 ? 'The change is in your story' : `${done.length} changes are in your story`, () => undo(done))
      },
      refuse: ids => refuse(id, ids),
      reopen: undo,
      turn: (change, hunk) => turn(id, change, hunk),
      again: (change, wish) => void tryAgain(id, change, wish),
      reword: (change, to) => reword(id, change, to),
      leave: (para, on) => leave(id, para, on),
    }
  }, [id, view])

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, select, dialog, [role=menu], [contenteditable=true]')) return
      const key = e.key.toLowerCase()
      if (key === 'j') step(1)
      else if (key === 'k') step(-1)
      else if ((key === 'a' || key === 'x') && current && !current.checking && view !== 'whole') {
        step(1)
        if (key === 'a') doing.keep([current.id])
        else doing.refuse([current.id])
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [current, doing, step, view])

  const byId = useMemo(() => new Map(doc.paras.map(p => [p.id, p])), [doc.paras])
  const texts = useMemo(() => new Map(doc.paras.map(p => [p.id, [p.text]])), [doc.paras])
  const starts = new Map(doc.changes.map(c => [c.paras[0], c]))
  const inside = new Set(doc.changes.flatMap(c => c.paras.slice(1)))
  const showPara = (para: string) => {
    const change = doc.changes.find(c => c.paras.includes(para))
    if (change) return show(change.id)
    if (!opinion) {
      setView(v => (v === 'whole' ? 'changes' : v))
      return requestAnimationFrame(() => document.getElementById(`para-${para}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
    }
    const p = byId.get(para)
    if (p) go(p.scene, bare(p.text).trim().split('\n')[0].slice(0, 80))
  }
  const all = (label: string, list: Change[]): MenuItem => ({
    label: `${label} (${list.length})`, onSelect: () => doing.keep(list.map(c => c.id)), disabled: !list.length,
  })
  const several: (MenuItem | 'divider')[] = [
    all('Everything without a warning', ready),
    all('Mistakes only', ready.filter(c => c.kind === 'mistake')),
    'divider',
    { label: `Keep mine for the rest (${open.length})`, onSelect: () => doing.refuse(open.map(c => c.id)) },
  ]
  const unread = doc.parts.some(p => p.unread)

  return (
    <Page
      title={doc.name}
      lead={
        <>
          <AiMark made={doc.ai} className="mr-1.5 align-[-0.15em]" />
          {doc.asked ? 'What you asked for in the chat' : modeOf(doc.mode).label}.{' '}
          {opinion ? 'Nothing in your story was changed.'
            : open.length ? `${open.length} ${open.length === 1 ? 'suggestion' : 'suggestions'} to look at. Your story only changes when you accept one.`
              : !busy && !run?.problem && doc.status === 'finished'
                ? doc.changes.length ? `All looked at. ${kept.length} accepted.` : 'Nothing needs to change here.'
                : ''}
        </>
      }
      className="max-w-4xl"
      actions={
        <>
          <Button look="quiet" onClick={() => router.push(`/projects/${project.id}/edit`)}>
            <ArrowLeft className="h-4 w-4" /> All edits
          </Button>
          {busy && <Button onClick={() => stopEdit(id)}><Square className="h-3 w-3 fill-current" /> Stop</Button>}
          {open.length > 1 && (
            <Menu
              label="Accept several"
              items={several}
              trigger={<Button look="primary">Accept several</Button>}
            />
          )}
        </>
      }
    >
      {busy && (
        <p role="status" className="mb-6 flex items-center gap-3 rounded-xl bg-pencil-wash px-5 py-4 font-medium">
          <Caret busy />
          {run!.total > 1 ? `Reading part ${Math.min(run!.done + 1, run!.total)} of ${run!.total}. You can decide about what is here, or keep writing.` : 'Reading closely. You can keep writing.'}
        </p>
      )}
      {!busy && doc.parts.some(p => !p.done) && (
        <div role="status" className="mb-6 rounded-xl bg-draft-wash px-5 py-4">
          <p className="font-medium">{run?.problem ?? 'This edit isn’t finished.'} {doc.changes.length > 0 && 'What it has so far is kept.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" look="primary" onClick={() => void goOn(id)}>Go on</Button>
            {run?.stuck && <Button size="sm" onClick={() => void goOn(id, { another: true })}>Go on with any of my AIs</Button>}
          </div>
        </div>
      )}
      {unsaved && <p role="status" className="mb-6 text-draft">This edit isn’t saved yet. We keep trying, so leave this page open.</p>}
      {unread && <p className="mb-6 text-draft">The second reading didn’t work for a part of this. Look at those changes more closely.</p>}

      <Report doc={doc} onShow={showPara} />

      {!opinion && (
        <>
          <div className="sticky top-0 z-10 -mx-2 flex flex-wrap items-center justify-between gap-3 bg-paper px-2 py-3">
            <Segmented
              label="View"
              value={view}
              onChange={setView}
              options={[{ id: 'whole', label: 'New version' }, { id: 'changes', label: 'Changes' }, { id: 'both', label: 'Side by side' }]}
            />
            {open.length > 0 && view !== 'whole' && (
              <p className="flex items-center gap-4 text-sm text-ink-3 max-md:hidden">
                <span><Keys keys="J" /> next</span>
                <span><Keys keys="K" /> back</span>
                <span><Keys keys="A" /> accept</span>
                <span><Keys keys="X" /> keep mine</span>
              </p>
            )}
          </div>
          {view === 'whole' ? (
            <Whole project={project} doc={doc} open={open.length} warned={open.length - ready.length} busy={busy || !ready.length} onUse={() => doing.keep(ready.map(c => c.id))} onShow={show} />
          ) : <div>
            {doc.paras.map((p, i) => {
              const change = starts.get(p.id)
              const scene = i > 0 && doc.paras[i - 1].scene !== p.scene && locate(project, p.scene)?.scene.title
              return (
                <div key={p.id}>
                  {scene && <h2 className="mb-3 mt-10 text-lg font-bold">{scene}</h2>}
                  {change ? (
                    <ChangeCard
                      change={change}
                      was={change.paras.length === 1 ? texts.get(p.id)! : change.paras.map(x => byId.get(x)!.text)}
                      view={view}
                      current={change.id === current?.id}
                      busy={busy}
                      doing={doing}
                    />
                  ) : null}
                  {p.leave && (
                    <p className="-mt-2 mb-4 flex items-center gap-3 px-5 text-sm text-ink-3 sm:px-6">
                      <Lock aria-hidden className="h-3.5 w-3.5" /> No edit will touch this
                      <button type="button" className="font-semibold text-ink-2 hover:text-ink" onClick={() => doing.leave(p.id, false)}>Allow edits again</button>
                    </p>
                  )}
                  {!change && (
                    !inside.has(p.id) && <p id={`para-${p.id}`} className="my-4 px-5 text-[1.125rem] leading-[1.75] text-ink-2 sm:px-6">{rich(p.text)}</p>
                  )}
                </div>
              )
            })}
          </div>}
        </>
      )}
    </Page>
  )
}
