'use client'

import { Check, FileText, Pencil, X } from 'lucide-react'
import { memo, useState } from 'react'
import { blockedBy } from '@/bible/adopt'
import { finalFields, movedOn } from '@/bible/compare'
import { approve, compareAgain, editProposal, reject } from '@/bible/run'
import { placeOf } from '@/bible/source'
import type { BibleFact, Change, Choice, Conflict, Fields, Proposal, Section } from '@/bible/types'
import { Source } from '@/components/story/source'
import { Button } from '@/components/ui/button'
import { cn } from '@/utils/text'
import type { Project } from '@/utils/types'
import { kindOf, labelOf, natures, sentences, shown, titleOf, verdicts } from './words'

const hows: Record<Change['how'], string> = { added: 'Added', clarified: 'Clarified', changed: 'Changed', kept: 'Kept' }

/** One change to the story, with what it does, why, and where it comes from. */
export const ProposalCard = memo(function ProposalCard({
  project, doc, proposal: p, facts, sections,
}: {
  project: Project
  /** The import it belongs to. */
  doc: string
  proposal: Proposal
  facts: Map<string, BibleFact>
  sections: Map<string, Section>
}) {
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const set = (change: Partial<Proposal>) => editProposal(doc, [p.id], change)
  const again = async (answer?: string) => {
    setAsking(true)
    await compareAgain(doc, p, answer)
    setAsking(false)
  }
  const fields = Object.keys(p.after)
  const moved = movedOn(project, p)
  const blocked = blockedBy(project, p)
  const nothing = !p.conflicts.length && fields.every(f => p.skip?.includes(f))
  const { name, look } = verdicts[p.verdict]
  const title = titleOf(p)
  const kind = kindOf(p)
  const from = p.facts.flatMap(id => facts.get(id) ?? [])

  return (
    <li className="rounded-xl border border-line bg-raised p-5 sm:p-6" aria-label={`${title}: ${name}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="text-lg font-bold tracking-tight">{title}</h3>
        {kind !== title && <span className="text-ink-3">{kind}</span>}
        <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold', look)}>{name}</span>
        <span className="tnum ml-auto text-sm text-ink-3">{Math.round(p.sure * 100)}% sure</span>
      </header>

      {moved && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-draft-wash px-4 py-3">
          <p>Your story has changed here since I compared the two.</p>
          <Button size="sm" busy={asking} onClick={() => again()}>Compare again</Button>
        </div>
      )}
      {p.conflicts.map((c, i) => (
        <Clash
          key={c.field}
          project={project}
          proposal={p}
          conflict={c}
          onChange={change => set({ conflicts: p.conflicts.map((o, n) => (n === i ? { ...o, ...change } : o)) })}
        />
      ))}

      {fields.length > 0 && (
        <div className="mt-4 space-y-4">
          {fields.map(f => (
            <Part
              key={f}
              proposal={p}
              field={f}
              editing={editing}
              choice={fields.length + p.conflicts.length > 1}
              onSkip={() => set({ skip: p.skip?.includes(f) ? p.skip.filter(s => s !== f) : [...(p.skip ?? []), f] })}
              onEdit={value => set({ after: { ...p.after, [f]: value }, edited: true })}
            />
          ))}
        </div>
      )}

      {p.changes.length > 0 && !p.edited && (
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {p.changes.map((c, i) => (
            <li key={i}><span className="font-semibold">{hows[c.how]}:</span> <span className="text-ink-2">{c.text}</span></li>
          ))}
        </ul>
      )}
      {p.why && <p className="mt-3 text-sm text-ink-2"><span className="font-semibold text-ink">Why:</span> {p.why}</p>}
      {p.ask && <Ask question={p.ask} answer={p.answer} busy={asking} onAnswer={again} />}

      {from.length > 0 && (
        <details className="mt-3 text-sm text-ink-2">
          <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded text-ink-3 hover:text-ink">
            <FileText className="h-4 w-4" /> Where the story bible says so
          </summary>
          <ul className="mt-2 space-y-2 border-l-2 border-line pl-3">
            {from.map(f => (
              <li key={f.id}>
                <span className="font-semibold">{placeOf(sections.get(f.section))}</span>
                <span className="block">{f.quote ? `“${f.quote}”` : `${f.text} (I couldn’t find the exact words.)`}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <footer className="mt-5 flex flex-wrap items-center gap-2">
        <Button look="primary" disabled={Boolean(blocked) || nothing || asking} onClick={() => approve(doc, [p.id])}>
          <Check className="h-[18px] w-[18px]" /> {moved ? 'Approve anyway' : 'Approve'}
        </Button>
        <Button disabled={asking} onClick={() => reject(doc, [p.id])}>
          <X className="h-[18px] w-[18px]" /> Reject
        </Button>
        {fields.length > 0 && (
          <Button look="quiet" aria-pressed={editing} onClick={() => setEditing(e => !e)}>
            <Pencil className="h-4 w-4" /> {editing ? 'Done editing' : 'Edit'}
          </Button>
        )}
        {blocked && <p className="text-sm text-ink-3">{blocked}</p>}
      </footer>
    </li>
  )
})

/** One part of a record, as it is and as it would be. */
export function Part({
  proposal: p, field, editing, choice, onSkip, onEdit,
}: {
  proposal: Proposal
  field: string
  editing: boolean
  /** There are several, so each can be left out. */
  choice: boolean
  onSkip: () => void
  onEdit: (value: Fields[string]) => void
}) {
  const value = p.after[field]
  const before = shown(field, p.before[field])
  const after = shown(field, value)
  const label = labelOf(field, p.kind)
  const off = p.skip?.includes(field)
  const only = field === 'text' && !before
  return (
    <div className={cn(off && 'opacity-50')}>
      {(!only || choice) && (
        <label className={cn('mb-1.5 flex w-fit items-center gap-2 text-sm font-semibold', choice && 'cursor-pointer')}>
          {choice && <input type="checkbox" checked={!off} onChange={onSkip} className="h-4 w-4 accent-[rgb(var(--key))]" />}
          {label}
        </label>
      )}
      {editing && !off ? (
        <Edit label={label} field={field} value={value} onEdit={onEdit} />
      ) : before ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Side title="In your story"><Marked text={before} other={after} look="bg-ink/[0.07] text-ink-3" /></Side>
          <Side title="With this change" fresh><Marked text={after} other={before} look="bg-pencil-line/50" /></Side>
        </div>
      ) : (
        <p className="text-md">{after}</p>
      )}
    </div>
  )
}

const Side = ({ title, fresh, children }: { title: string; fresh?: boolean; children: React.ReactNode }) => (
  <div className={cn('rounded-lg px-4 py-3', fresh ? 'bg-pencil-wash' : 'bg-desk-soft')}>
    <p className="mb-1 text-xs font-semibold text-ink-3">{title}</p>
    <p className="break-words">{children}</p>
  </div>
)

/** Marks the sentences the other side doesn't have. */
const Marked = ({ text, other, look }: { text: string; other: string; look: string }) => (
  <>
    {sentences(text, other).map((s, i) =>
      s.fresh ? <mark key={i} className={cn('rounded-[4px] text-inherit', look)}>{s.text}</mark> : s.text,
    )}
  </>
)

function Edit({ label, field, value, onEdit }: { label: string; field: string; value: Fields[string]; onEdit: (value: Fields[string]) => void }) {
  const [text, setText] = useState(Array.isArray(value) ? value.join('\n') : String(value ?? ''))
  const number = typeof value === 'number'
  const save = () => {
    const next = Array.isArray(value) ? text.split('\n').map(t => t.trim()).filter(Boolean) : number ? parseInt(text, 10) : text.trim()
    if (number && Number.isNaN(next)) return setText(String(value))
    if (JSON.stringify(next) !== JSON.stringify(value)) onEdit(next)
  }
  if (number)
    return <input type="number" min={field === 'reveal' ? 0 : undefined} aria-label={label} className="field tnum w-36" value={text} onChange={e => setText(e.target.value)} onBlur={save} />
  return (
    <>
      <textarea
        aria-label={label}
        rows={Math.min(12, Math.max(2, Array.isArray(value) ? value.length + 1 : Math.ceil(text.length / 75)))}
        className="field leading-relaxed"
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={save}
      />
      {Array.isArray(value) && <p className="mt-1 text-sm text-ink-3">One on each line.</p>}
    </>
  )
}

/** Two versions that can't both be true, and what the author can do about it. */
export function Clash({
  project, proposal, conflict: c, onChange, talk,
}: {
  project: Project
  proposal: Proposal
  conflict: Conflict
  onChange: (change: Partial<Conflict>) => void
  /** It was said in a conversation, and not in a story bible. */
  talk?: boolean
}) {
  const options: { id: Choice; name: string }[] = [
    { id: 'use', name: talk ? 'Use what I said now' : 'Use the story bible’s' },
    { id: 'keep', name: talk ? 'Keep what’s in my notes' : 'Keep what’s in my story' },
    ...(c.both ? [{ id: 'both' as const, name: 'Combine both' }] : []),
    { id: 'open', name: 'Decide later' },
    { id: 'own', name: 'Write it myself' },
  ]
  const label = labelOf(c.field, proposal.kind)
  const result = shown(c.field, finalFields(proposal)[c.field])
  return (
    <section className="mt-4 rounded-lg border border-draft/40 p-4" aria-label={`Contradiction in ${label}`}>
      <p className="text-sm font-semibold text-draft">{c.field !== 'text' && `${label}. `}{talk && c.nature === 'outdated' ? 'Your notes may be out of date' : natures[c.nature]}.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Side title={talk && !c.scene ? 'Your notes say' : 'Your story says'}>
          {c.existing}
          {c.scene && <Source project={project} scene={c.scene} className="ml-2" />}
        </Side>
        <Side title={talk ? 'You said now' : 'The story bible says'} fresh>{c.imported}</Side>
      </div>
      <p className="mt-3 font-semibold">{c.question}</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Which one is right?">
        {options.map(o => (
          <Button
            key={o.id}
            size="sm"
            look={c.choice === o.id ? 'primary' : 'outline'}
            aria-pressed={c.choice === o.id}
            onClick={() => onChange({ choice: o.id, ...(o.id === 'own' && !c.own && { own: c.both || c.keep }) })}
          >
            {o.name}
          </Button>
        ))}
      </div>
      {c.choice === 'own' ? (
        <textarea
          autoFocus
          aria-label={`${label}, in your own words`}
          rows={3}
          className="field mt-3 leading-relaxed"
          value={c.own ?? ''}
          onChange={e => onChange({ own: e.target.value })}
        />
      ) : c.choice === 'open' ? (
        <p className="mt-3 text-sm text-ink-2">Your story stays as it is. The question goes to your decisions as not settled, so your co-writer takes neither side.</p>
      ) : (
        c.choice && <p className="mt-3 text-sm text-ink-2"><span className="font-semibold text-ink">It will read:</span> {result}</p>
      )}
    </section>
  )
}

export function Ask({ question, answer, busy, onAnswer, name = 'Compare again' }: { question: string; answer?: string; busy: boolean; name?: string; onAnswer: (text: string) => void }) {
  const [text, setText] = useState(answer ?? '')
  return (
    <form
      className="mt-4 rounded-lg bg-draft-wash p-4"
      onSubmit={e => {
        e.preventDefault()
        if (text.trim()) onAnswer(text.trim())
      }}
    >
      <p className="font-semibold">{question}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input className="field min-w-0 flex-1 basis-56" aria-label="Your answer" placeholder="Your answer" value={text} onChange={e => setText(e.target.value)} />
        <Button type="submit" className="h-11" busy={busy} disabled={!text.trim()}>{busy ? 'Comparing' : name}</Button>
      </div>
    </form>
  )
}
