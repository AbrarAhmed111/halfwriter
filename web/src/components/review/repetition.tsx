'use client'

import { ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Page } from '@/components/shell/page'
import { useGo } from '@/components/shell/useGo'
import { Quoted } from '@/components/story/source'
import { Empty, Segmented } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import { notify } from '@/components/ui/toast'
import { around, repeatsOf, type Repeat, type RepeatKind } from '@/review/repeats'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { cn, num, projectWords } from '@/utils/text'
import type { Project } from '@/utils/types'
import { Sorted } from './sorted'
import { CheckTabs } from './tabs'
import { useCounted } from './useCounted'

const kinds: { id: RepeatKind; label: string; hint: string; none: string }[] = [
  { id: 'word', label: 'Words', hint: 'Words that come back often, in all their forms. Names and everyday words are left out.', none: 'No word stands out.' },
  { id: 'phrase', label: 'Phrases', hint: 'The same words in the same order, three times or more.', none: 'No phrase comes back often.' },
  { id: 'near', label: 'Close together', hint: 'A word that comes back while readers still have it in their ear.', none: 'No word follows itself too closely.' },
  { id: 'opening', label: 'Openings', hint: 'Three or more in a row that begin with the same word. Dialogue doesn’t count.', none: 'No row of paragraphs or sentences begins alike.' },
]
const FEW = 8

export default function Repetition({ project }: { project: Project }) {
  const app = useApp()
  const [kind, setKind] = useState<RepeatKind>('word')
  const counted = useCounted(project, repeatsOf)
  const list = project.review?.meant
  const meant = useMemo(() => new Set(list), [list])
  const picked = kinds.find(k => k.id === kind)!
  const all = counted?.found[kind] ?? []
  const open = all.filter(r => !meant.has(r.key))
  const sorted = Object.values(counted?.found ?? {}).flat().filter(r => meant.has(r.key))

  const set = (keys: string[]) => app(library.reviewSet({ project: project.id, change: { meant: keys } }))
  const mean = (r: Repeat) => {
    const before = list ?? []
    set([...before, r.key])
    notify('Got it, that’s on purpose', () => set(before))
  }

  return (
    <Page
      title="Check"
      lead="Counted in your text, without an AI. A repetition can be exactly right, so you decide."
      className="max-w-4xl"
      tabs={<CheckTabs />}
    >
      {!projectWords(project) ? (
        <Empty
          title="Nothing to count yet"
          action={<LinkButton look="primary" href={`/projects/${project.id}/write`}>Start writing</LinkButton>}
        >
          Once there is something on the page, you can see which words and phrases come back.
        </Empty>
      ) : (
        <>
          <div className="no-scroll -mx-5 overflow-x-auto px-5">
            <Segmented label="What comes back" value={kind} onChange={setKind} options={kinds} className="w-max" />
          </div>
          <p className="mt-4 text-ink-2">{picked.hint}</p>
          {!counted ? (
            <p role="status" className="mt-8 text-ink-3">Counting</p>
          ) : open.length ? (
            // Keyed, so that nothing stays unfolded from the other list.
            <ul key={kind} className="mt-4 divide-y divide-line">
              {open.map(r => <Row key={r.key + r.places[0]?.from} project={project} repeat={r} words={counted.words} onMean={() => mean(r)} />)}
            </ul>
          ) : (
            <p className="mt-8 font-semibold">{all.length ? 'You’ve looked at all of these.' : picked.none}</p>
          )}
          <Sorted title="On purpose" count={sorted.length}>
            {sorted.map(r => (
              <li key={r.key} className="flex items-center gap-4 border-b border-line py-3">
                <span className="min-w-0 flex-1 font-medium">{r.label} <span className="font-normal text-ink-3">{kinds.find(k => k.id === r.kind)!.label}</span></span>
                <Button size="sm" onClick={() => set((list ?? []).filter(k => k !== r.key))}>Bring back</Button>
              </li>
            ))}
          </Sorted>
        </>
      )}
    </Page>
  )
}

function Row({ project, repeat, words, onMean }: { project: Project; repeat: Repeat; words: number; onMean: () => void }) {
  const go = useGo(project.id)
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const { places, count, kind } = repeat
  const chapters = new Set(places.map(p => p.chapter))
  const [first] = places
  const told =
    kind === 'word' || kind === 'phrase'
      ? `${num(count)} times, once every ${num(Math.round(words / count))} words, in ${chapters.size} ${chapters.size === 1 ? 'chapter' : 'chapters'}`
      : kind === 'near'
        ? `${count} times within a few lines, chapter ${first.chapter}`
        : `${count} ${repeat.of} in a row, chapter ${first.chapter}`

  return (
    <li className="py-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-ink/[0.04]"
        >
          <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-4">
            <span className="text-md font-semibold">{repeat.label}</span>
            <span className="tnum text-ink-2">{told}</span>
          </span>
        </button>
        <Button size="sm" onClick={onMean} aria-label={`${repeat.label} is on purpose`}>On purpose</Button>
      </div>
      {open && (
        <div className="pop-in pb-3 pl-7">
          <ul>
            {(all ? places : places.slice(0, FEW)).map(place => {
              const text = around(project, place)
              return text && (
                <li key={`${place.scene}-${place.para}-${place.from}`}>
                  <button
                    type="button"
                    onClick={() => go(place.scene, text.before + text.mark + text.after)}
                    className="flex w-full items-baseline gap-4 rounded-lg px-2 py-2 text-left transition-colors hover:bg-ink/[0.04]"
                  >
                    <span className="tnum w-20 shrink-0 text-sm font-semibold text-ink-3">Chapter {place.chapter}</span>
                    <Quoted excerpt={text} className="min-w-0" />
                  </button>
                </li>
              )
            })}
          </ul>
          {!all && places.length > FEW && (
            <Button size="sm" look="quiet" className="mt-1" onClick={() => setAll(true)}>Show all {num(places.length)}</Button>
          )}
        </div>
      )}
    </li>
  )
}
