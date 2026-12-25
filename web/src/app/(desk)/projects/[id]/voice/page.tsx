'use client'

import { Plus, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Chips } from '@/components/story/editable'
import { StoryPage } from '@/components/story/story-page'
import { Segmented, Toggle } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { useApp, useProject } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { Caret } from '@/components/write/cowriter-bar'
import { cn, uid } from '@/utils/text'
import type { StyleBible } from '@/utils/types'

const tellers = [
  { id: 'First person', label: 'I walked' },
  { id: 'Third person limited', label: 'She walked' },
  { id: 'Omniscient', label: 'All-knowing' },
]
const lengths = [
  { id: 'short', label: 'Short', value: 20 },
  { id: 'medium', label: 'Medium', value: 55 },
  { id: 'long', label: 'Long', value: 85 },
]

/** The same small moment, told the way the settings ask for. */
function sampleFor({ pov, tense, sentence }: StyleBible) {
  const first = pov === 'First person'
  const past = tense === 'Past'
  const S = first ? 'I' : 'She'
  const s = first ? 'I' : 'she'
  const her = first ? 'my' : 'her'
  const v = (was: string, is: string, am = is) => (past ? was : first ? am : is)
  const door = v('stopped', 'stops', 'stop')
  const count = v('counted', 'counts', 'count')
  const hear = v('heard', 'hears', 'hear')
  const put = v('put', 'puts', 'put')
  const knew = v('knew', 'knows', 'know')
  const was = past ? 'was' : 'is'
  const all =
    pov === 'Omniscient'
      ? past
        ? ' On the other side, somebody was counting too.'
        : ' On the other side, somebody is counting too.'
      : ''
  if (sentence < 34)
    return `${S} ${door} at the door. ${S} ${count} to three. Nothing. ${S} ${put} ${her} hand on the iron. It ${was} warm.${all}`
  if (sentence < 67)
    return `${S} ${door} at the door and ${count} to three. When ${s} ${hear} nothing, ${s} ${put} ${her} hand flat on the iron. It ${was} warm, and ${s} ${knew} it should not have been.${all}`
  return `${S} ${door} at the door and ${count} to three, listening for anything that might be listening back, and when nothing came ${s} ${put} ${her} hand flat on the iron, which ${was} warm in a way that ${s} ${knew}, without being able to say how, had to do with somebody else’s hand.${all}`
}

export default function StylePage() {
  const app = useApp()
  const project = useProject()!
  const { style, rules, intents, decisions } = project
  const at = { project: project.id }
  const set = (change: Partial<StyleBible>) =>
    app(library.styleEdited({ ...at, change }))
  const people = project.entities.filter(e => e.kind === 'character')

  return (
    <StoryPage project={project} tab="style">
      <Block title="How should it sound?">
        <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
          <Choice label="Who tells it?">
            <Segmented
              label="Who tells it?"
              value={style.pov}
              onChange={pov => set({ pov })}
              options={tellers}
            />
          </Choice>
          <Choice label="When does it happen?">
            <Segmented
              label="When does it happen?"
              value={style.tense}
              onChange={tense => set({ tense })}
              options={[
                { id: 'Past', label: 'In the past' },
                { id: 'Present', label: 'Right now' },
              ]}
            />
          </Choice>
          <Choice label="How long are the sentences?">
            <Segmented
              label="How long are the sentences?"
              value={
                style.sentence < 34
                  ? 'short'
                  : style.sentence < 67
                    ? 'medium'
                    : 'long'
              }
              onChange={id =>
                set({ sentence: lengths.find(l => l.id === id)!.value })
              }
              options={lengths}
            />
          </Choice>
          <Choice label="What’s the mood?">
            <Chips
              items={style.tone}
              onChange={tone => set({ tone })}
              add="Add a mood"
            />
          </Choice>
        </div>
        <div className="mt-7 flex gap-4 rounded-xl bg-pencil-wash p-5 sm:p-6">
          <Caret className="mt-1" />
          <div>
            <p className="text-sm font-semibold text-ink-2">
              Your co-writer would sound like this
            </p>
            <p className="mt-1.5 max-w-[60ch] text-lg" aria-live="polite">
              {sampleFor(style)}
            </p>
          </div>
        </div>
      </Block>

      <Block
        title="Show it how you write"
        hint="Paste a paragraph you’re proud of. Your co-writer copies its rhythm, only in this story."
      >
        <textarea
          rows={5}
          aria-label="A paragraph you wrote"
          className="field text-md leading-relaxed"
          placeholder="Paste a paragraph here"
          defaultValue={style.sample}
          onBlur={e => set({ sample: e.target.value.trim() })}
        />
      </Block>

      <Block title="Rules for your co-writer">
        <ul>
          {rules.map(r => (
            <Item
              key={r.id}
              label={r.text}
              onRemove={() => app(library.ruleRemoved({ ...at, id: r.id }))}
            >
              <span className={cn('flex-1 text-md', !r.on && 'text-ink-3')}>
                {r.text}
              </span>
              <Toggle
                label={r.text}
                on={r.on}
                onChange={() => app(library.ruleToggled({ ...at, id: r.id }))}
              />
            </Item>
          ))}
        </ul>
        <AddLine
          placeholder="Add a rule, like: Don’t use “suddenly”"
          onAdd={text => app(library.ruleAdded({ ...at, text }))}
        />
      </Block>

      <Block
        title="Secrets"
        hint="Things you know and your reader doesn’t yet. Your co-writer won’t give them away."
      >
        <ul>
          {intents.map(i => (
            <Item
              key={i.id}
              label={i.text}
              onRemove={() => app(library.intentRemoved({ ...at, id: i.id }))}
            >
              <span className="flex-1">
                <span className="block text-md">{i.text}</span>
                <span className="tnum block text-sm text-ink-3">
                  {i.until ? `Until chapter ${i.until}` : 'For the whole story'}
                </span>
              </span>
            </Item>
          ))}
        </ul>
        <AddLine
          placeholder="What should stay secret?"
          chapter
          onAdd={(text, until) => {
            const about =
              people.find(p => p.aliases.some(a => text.includes(a)))?.id ?? ''
            app(
              library.intentPut({
                ...at,
                intent: { id: uid('intent'), text, until, about },
              }),
            )
          }}
        />
      </Block>

      <Block
        title="Already decided"
        hint="So your co-writer stops suggesting things you’ve said no to."
      >
        <ul>
          {decisions.map(d => (
            <Item
              key={d.id}
              label={d.text}
              onRemove={() => app(library.decisionRemoved({ ...at, id: d.id }))}
            >
              <span className="flex-1">
                <span className="block text-md">{d.text}</span>
                {d.reason && (
                  <span className="block text-ink-2">{d.reason}</span>
                )}
              </span>
            </Item>
          ))}
        </ul>
        <AddLine
          placeholder="What have you decided?"
          onAdd={text =>
            app(
              library.decisionPut({
                ...at,
                decision: {
                  id: uid('decision'),
                  text,
                  reason: '',
                  date: new Date().toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                  }),
                },
              }),
            )
          }
        />
      </Block>
    </StoryPage>
  )
}

const Block = ({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: ReactNode
}) => (
  <section className="mb-14">
    <h2 className="text-xl font-bold tracking-tight">{title}</h2>
    {hint && <p className="mt-1 text-md text-ink-2">{hint}</p>}
    <div className="mt-5">{children}</div>
  </section>
)

const Choice = ({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) => (
  <div>
    <p className="mb-2 font-semibold">{label}</p>
    {children}
  </div>
)

const Item = ({
  label,
  onRemove,
  children,
}: {
  label: string
  onRemove: () => void
  children: ReactNode
}) => (
  <li className="group flex items-center gap-3 border-b border-line py-3">
    {children}
    <button
      type="button"
      aria-label={`Remove ${label}`}
      onClick={onRemove}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
    >
      <X className="h-[18px] w-[18px]" />
    </button>
  </li>
)

function AddLine({
  placeholder,
  chapter,
  onAdd,
}: {
  placeholder: string
  chapter?: boolean
  onAdd: (text: string, until?: number) => void
}) {
  const [text, setText] = useState('')
  const [until, setUntil] = useState('')
  return (
    <form
      className="mt-4 flex flex-wrap gap-2"
      onSubmit={e => {
        e.preventDefault()
        if (!text.trim()) return
        onAdd(text.trim(), until ? Number(until) : undefined)
        setText('')
        setUntil('')
      }}
    >
      <input
        className="field min-w-0 flex-1 basis-56"
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      {chapter && (
        <input
          className="field tnum w-40"
          type="number"
          min={1}
          value={until}
          onChange={e => setUntil(e.target.value)}
          placeholder="Until chapter"
          aria-label="Until chapter"
        />
      )}
      <Button type="submit" disabled={!text.trim()} className="h-11">
        <Plus className="h-[18px] w-[18px]" />
        Add
      </Button>
    </form>
  )
}
