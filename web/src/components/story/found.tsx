'use client'

import { BookmarkPlus, Check, Pencil, TriangleAlert, Undo2 } from 'lucide-react'
import { memo, useState } from 'react'
import { blockedBy } from '@/bible/adopt'
import type { Proposal } from '@/bible/types'
import { Ask, Clash, Part } from '@/components/bible/card'
import { kindOf, titleOf } from '@/components/bible/words'
import { Button } from '@/components/ui/button'
import { Diff } from '@/components/write/diff'
import type { Where } from '@/memory/converse'
import { useStore } from '@/store/hooks'
import { canTakeBack, change, ignore, isUnclear, look, reply, save, takeBack } from '@/told/run'
import type { Found } from '@/told/types'
import type { Project } from '@/utils/types'

/** What the author told that the story doesn't hold yet. Nothing of it is saved before they say so. */
export const FoundCard = memo(function FoundCard({ project, at, id, found }: { project: Project; at: Where; id: string; found: Found }) {
  const busy = useStore(s => Boolean(s.memory.looking[id]))
  if (found.state === 'nothing')
    return <p className="text-sm text-ink-3">Your Story Bible has this already. There was nothing new to save.</p>
  if (found.state === 'ignored')
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-3">
        Not saved to your Story Bible.
        <Button size="sm" look="quiet" onClick={() => void save(at, id)}>Save it after all</Button>
      </p>
    )
  return (
    <section className="rounded-lg border border-line px-4 py-3.5" aria-label="For your Story Bible">
      {Boolean(found.saved?.length) && <SavedList found={found} id={id} />}
      {found.state === 'open' && <Open project={project} at={at} id={id} found={found} busy={busy} />}
    </section>
  )
})

function SavedList({ found, id }: { found: Found; id: string }) {
  return (
    <div>
      <p className="flex items-center gap-2 font-semibold"><Check aria-hidden className="h-4 w-4 shrink-0 text-good" /> Saved to your Story Bible</p>
      <dl className="mt-2 space-y-2.5 pl-6">
        {found.saved!.map((s, i) => (
          <div key={i}>
            <dt className="text-sm text-ink-3">{s.title}{s.label !== 'Text' && `: ${s.label}`}</dt>
            <dd className="break-words text-base"><Diff was={s.was} now={s.now} /></dd>
          </div>
        ))}
      </dl>
      {canTakeBack(id) && (
        <button type="button" onClick={() => takeBack(id)} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-pencil hover:underline">
          <Undo2 className="h-4 w-4" /> Undo
        </button>
      )}
    </div>
  )
}

function Open({ project, at, id, found, busy }: { project: Project; at: Where; id: string; found: Found; busy: boolean }) {
  const open = found.proposals?.filter(p => p.verdict !== 'same')
  const asks = found.asks?.filter(a => !a.answer) ?? []
  const waits = (p: Proposal) => isUnclear(p) || p.conflicts.some(c => !c.choice || (c.choice === 'own' && !c.own?.trim()))
  const ready = open?.some(p => p.state === 'waiting' && !waits(p) && (!blockedBy(project, p) || p.kind === 'bond' || p.kind === 'belief'))
  const unanswered = asks.length > 0 || open?.some(p => p.state === 'waiting' && waits(p))
  const again = Boolean(found.saved?.length)
  // It was asked for already, so it is only a matter of time. After a reload nothing is running any more.
  const saving = busy && Boolean(found.saving)
  return (
    <div className={again ? 'mt-4 border-t border-line pt-4' : ''}>
      <p className="flex gap-2 font-semibold">
        <BookmarkPlus aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-pencil" />
        {again ? 'Something is still waiting for your answer:' : found.points.length ? 'I detected some important story information in this conversation:' : busy ? 'Looking at what you told me' : 'This is what I found in your message:'}
      </p>
      {!again && found.points.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-10">
          {found.points.map(p => <li key={p} className="break-words">{p}</li>)}
        </ul>
      )}
      {busy && <p role="status" className="mt-3 text-sm text-ink-3">Comparing it with your Story Bible…</p>}
      {found.problem && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-2">
          <span className="flex min-w-0 gap-2"><TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-draft" /> {found.problem}</span>
          <Button size="sm" onClick={() => void look(at, id)}>Try again</Button>
        </p>
      )}
      {asks.map(a => <Ask key={a.question} question={a.question} busy={busy} name="Answer" onAnswer={text => void reply(at, id, a.question, text)} />)}
      {open && open.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {open.map(p => <Change key={p.id} project={project} at={at} id={id} proposal={p} busy={busy} />)}
        </ul>
      )}
      <p className="mt-4 font-medium">{again ? 'Save this too?' : 'Would you like me to save this information to your Story Bible?'}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Button look="primary" busy={saving} disabled={Boolean(open) && !busy && !ready} onClick={() => void save(at, id)}>
          {saving ? 'Saving' : 'Save Information'}
        </Button>
        <Button look="quiet" onClick={() => ignore(at, id)}>Ignore</Button>
        {unanswered && !busy && (
          <p className="text-sm text-ink-3">{ready ? 'What isn’t answered yet waits. The rest is saved.' : 'Answer the question first.'}</p>
        )}
      </div>
    </div>
  )
}

/** One record that would change, with what it says now and what it would say. */
function Change({ project, at, id, proposal: p, busy }: { project: Project; at: Where; id: string; proposal: Proposal; busy: boolean }) {
  const [editing, setEditing] = useState(false)
  const set = (next: Partial<Proposal>) => change(at, id, p.id, next)
  const fields = Object.keys(p.after).filter(f => !(p.kind === 'plan' && p.sort === 'secret' && (f === 'reveal' || f === 'knows')))
  const title = titleOf(p)
  const kind = kindOf(p)
  const off = p.state === 'rejected'
  return (
    <li className="py-3.5" aria-label={title}>
      <div className="flex items-start gap-2.5">
        <input
          type="checkbox" checked={!off} disabled={busy} aria-label={`Save ${title}`} className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--key))]"
          onChange={() => set({ state: off ? 'waiting' : 'rejected' })}
        />
        <p className="min-w-0 flex-1 break-words font-semibold">
          {title} <span className="font-normal text-ink-3">{[kind !== title && kind, p.verdict === 'new' && 'new'].filter(Boolean).join(', ')}</span>
        </p>
        {!off && fields.length > 0 && (
          <Button size="sm" look="quiet" aria-pressed={editing} disabled={busy} onClick={() => setEditing(e => !e)}>
            <Pencil className="h-3.5 w-3.5" /> {editing ? 'Done' : 'Edit'}
          </Button>
        )}
      </div>
      {!off && (
        <div className="mt-2 space-y-3 sm:pl-[26px]">
          {p.conflicts.map((c, i) => (
            <Clash
              key={c.field} talk project={project} proposal={p} conflict={c}
              onChange={next => set({ conflicts: p.conflicts.map((o, n) => (n === i ? { ...o, ...next } : o)) })}
            />
          ))}
          {fields.map(f => (
            <Part
              key={f} proposal={p} field={f} editing={editing} choice={fields.length > 1}
              onSkip={() => set({ skip: p.skip?.includes(f) ? p.skip.filter(s => s !== f) : [...(p.skip ?? []), f] })}
              onEdit={value => set({ after: { ...p.after, [f]: value }, edited: true })}
            />
          ))}
          {isUnclear(p) && <Ask question={p.ask || 'I’m not sure how you mean this. Can you say it in other words?'} answer={p.answer} busy={busy} name="Answer" onAnswer={text => void reply(at, id, p.ask || p.name, text)} />}
          {p.kind === 'plan' && p.sort === 'secret' && <Secrecy proposal={p} set={set} />}
        </div>
      )}
    </li>
  )
}

/** Who knows a secret, and when readers learn it. What the author didn't say is asked here, and never guessed. */
function Secrecy({ proposal: p, set }: { proposal: Proposal; set: (next: Partial<Proposal>) => void }) {
  const knows = [p.after.knows ?? p.before.knows ?? []].flat().map(String)
  const reveal = (p.after.reveal ?? p.before.reveal) as number | undefined
  const readers = (value?: number) => {
    const { reveal: _, ...rest } = p.after
    set({ after: value === undefined ? rest : { ...rest, reveal: value } })
  }
  return (
    <div className="space-y-2.5 text-sm">
      {knows.length ? (
        <p><span className="font-semibold">Who knows it:</span> {knows.map(n => (p.from?.[n] ? `${n} from chapter ${p.from[n]}` : n)).join(', ')}</p>
      ) : (
        <label className="flex w-fit items-center gap-2">
          <input type="checkbox" checked={Boolean(p.nobody)} onChange={e => set({ nobody: e.target.checked || undefined })} className="h-4 w-4 accent-[rgb(var(--key))]" />
          Nobody in the story knows it yet
        </label>
      )}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Do readers know?">
        <span className="mr-1 font-semibold">Do readers know?</span>
        <Button size="sm" aria-pressed={reveal === undefined} look={reveal === undefined ? 'primary' : 'outline'} onClick={() => readers()}>Not yet</Button>
        <Button size="sm" aria-pressed={reveal === 1} look={reveal === 1 ? 'primary' : 'outline'} onClick={() => readers(1)}>From the start</Button>
        <label className="ml-1 flex items-center gap-2">
          From chapter
          <input
            type="number" min={1} max={999} className="field tnum h-8 w-20 px-3 text-sm" value={reveal && reveal > 1 ? reveal : ''}
            onChange={e => readers(Number(e.target.value) >= 1 ? Math.round(Number(e.target.value)) : undefined)}
          />
        </label>
      </div>
    </div>
  )
}
