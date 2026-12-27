'use client'

import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Page } from '@/components/shell/page'
import { useGo } from '@/components/shell/useGo'
import { Empty } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { measure, sentenceLength, spread, talkShare, type ChapterPace, type Pace } from '@/review/pace'
import { cn, num, projectWords } from '@/utils/text'
import type { Project } from '@/utils/types'
import { CheckTabs } from './tabs'
import { useCounted } from './useCounted'

const percent = (n: number) => `${Math.round(n * 100)}%`
const lengths = (p: Pace) => `${Math.round(sentenceLength(p))} ± ${Math.round(spread(p))}`

export default function Pacing({ project }: { project: Project }) {
  const book = useCounted(project, measure)
  const whole = book?.whole
  const most = {
    words: Math.max(1, ...(book?.chapters.map(c => c.pace.words) ?? [])),
    sentence: Math.max(1, ...(book?.chapters.flatMap(c => c.scenes.map(s => sentenceLength(s.pace))) ?? [])),
  }
  return (
    <Page
      title="Check"
      lead="Measured in your text, without an AI. These are numbers, not marks: a short chapter or a page without dialogue can be just right."
      className="max-w-4xl"
      tabs={<CheckTabs />}
    >
      {!projectWords(project) ? (
        <Empty
          title="Nothing to measure yet"
          action={<LinkButton look="primary" href={`/projects/${project.id}/write`}>Start writing</LinkButton>}
        >
          Once there is something on the page, you can see how your chapters compare.
        </Empty>
      ) : !book || !whole ? (
        <p role="status" className="text-ink-3">Measuring</p>
      ) : (
        <>
          <p className="tnum max-w-[62ch] text-md">
            Your story has {num(whole.words)} words in {book.chapters.length} {book.chapters.length === 1 ? 'chapter' : 'chapters'}.
            {' '}{percent(talkShare(whole))} of them are dialogue. A sentence has {Math.round(sentenceLength(whole))} words on average,
            {' '}and most are within {Math.round(spread(whole))} words of that. The longest has {num(whole.longest)}.
          </p>
          <table className="tnum mt-8 w-full table-fixed text-left">
            <caption className="sr-only">Words, dialogue and sentence length of each chapter</caption>
            <colgroup>
              <col className="w-[31%]" />
              <col className="w-[23%]" />
              <col className="w-[21%]" />
              <col className="w-[25%]" />
            </colgroup>
            <thead className="align-bottom text-sm text-ink-2">
              <tr className="border-b border-line-strong">
                {['Chapter', 'Words', 'Dialogue', 'Words in a sentence'].map(h => (
                  <th key={h} scope="col" className="pb-2 pr-3 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            {book.chapters.map(c => <Chapter key={c.id} project={project} chapter={c} most={most} />)}
          </table>
          <p className="mt-6 max-w-[62ch] text-sm text-ink-3">
            The number after ± is the spread: how far sentences usually are from the average. A small one means they are all about as long.
            Dialogue is what stands between quotation marks, or after a dash at the start of a paragraph.
          </p>
        </>
      )}
    </Page>
  )
}

type Most = { words: number; sentence: number }

function Chapter({ project, chapter, most }: { project: Project; chapter: ChapterPace; most: Most }) {
  const go = useGo(project.id)
  const [open, setOpen] = useState(false)
  const scenes = chapter.scenes.filter(s => s.pace.words > 0)
  const name = <span className="min-w-0"><span className="font-semibold">{chapter.no}</span> <span className="text-ink-2 max-sm:hidden">{chapter.title}</span></span>
  const look = 'flex w-full min-w-0 items-center gap-1.5 rounded-lg py-1 text-left transition-colors hover:text-pencil'
  return (
    <tbody className="border-b border-line">
      <tr>
        <th scope="row" className="py-1.5 pr-3 font-normal">
          {scenes.length > 1 ? (
            <button type="button" aria-expanded={open} aria-label={`Scenes of chapter ${chapter.no}`} onClick={() => setOpen(o => !o)} className={look}>
              <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} />
              {name}
            </button>
          ) : (
            <button type="button" title="Open this chapter" onClick={() => go(scenes[0].id)} className={cn(look, 'pl-[22px]')}>{name}</button>
          )}
        </th>
        <Measures pace={chapter.pace} most={most} />
      </tr>
      {open && scenes.map(s => (
        <tr key={s.id} className="text-sm text-ink-2">
          <th scope="row" className="py-1 pl-[22px] pr-3 font-normal">
            <button type="button" title="Open this scene" onClick={() => go(s.id)} className={look}><span className="truncate">{s.title}</span></button>
          </th>
          <Measures pace={s.pace} most={most} />
        </tr>
      ))}
    </tbody>
  )
}

const Measures = ({ pace, most }: { pace: Pace; most: Most }) => (
  <>
    <Bar share={pace.words / most.words} text={num(pace.words)} width="w-12" />
    <Bar share={talkShare(pace)} text={percent(talkShare(pace))} width="w-10" />
    <Bar share={sentenceLength(pace) / most.sentence} text={lengths(pace)} width="w-14" />
  </>
)

/** The number, and a bar to compare it with the rows around it. */
const Bar = ({ share, text, width }: { share: number; text: string; width: string }) => (
  <td className="py-1.5 pr-3">
    <span className="flex items-center gap-2">
      <span className={cn('shrink-0 whitespace-nowrap', width)}>{text}</span>
      <span aria-hidden className="h-2 min-w-0 flex-1 max-sm:hidden">
        <span className="block h-full rounded-r bg-ink-3" style={{ width: `${Math.min(1, share) * 100}%` }} />
      </span>
    </span>
  </td>
)
