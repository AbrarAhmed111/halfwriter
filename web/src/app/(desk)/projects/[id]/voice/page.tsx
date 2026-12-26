'use client'

import type { ReactNode } from 'react'
import { Chips } from '@/components/story/editable'
import { AddLine, Block, Item } from '@/components/story/parts'
import { StoryPage } from '@/components/story/story-page'
import { Segmented, Toggle } from '@/components/ui/bits'
import { useApp, useProject } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { Caret } from '@/components/write/cowriter-bar'
import { cn } from '@/utils/text'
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
  const { style, rules } = project
  const at = { project: project.id }
  const set = (change: Partial<StyleBible>) =>
    app(library.styleEdited({ ...at, change }))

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
    </StoryPage>
  )
}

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
