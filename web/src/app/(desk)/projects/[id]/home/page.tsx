'use client'

import { ArrowRight, CircleAlert, CircleHelp } from 'lucide-react'
import Link from 'next/link'
import { useMemo, type ReactNode } from 'react'
import { Page } from '@/components/shell/page'
import { useToday } from '@/components/shell/useToday'
import { Cover } from '@/components/story/cover'
import { useDraft } from '@/components/story/useDraft'
import { Avatar } from '@/components/ui/avatar'
import { Progress } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { usePrefs, useProject } from '@/store/hooks'
import { dayName, wordsOn } from '@/utils/days'
import { pageFont } from '@/utils/fonts'
import { comingUp, looseEnds, stoppedAt, weekOf } from '@/utils/home'
import { ago, cn, firstName, locate, num, projectWords } from '@/utils/text'
import type { Issue, Project } from '@/utils/types'

/** Where was I, and what now? All of it comes from what the story already holds, so no AI is asked. */
export default function HomePage() {
  const project = useProject()!
  const base = `/projects/${project.id}`
  const words = projectWords(project)
  const { place, lines, people } = useMemo(() => stoppedAt(project), [project])

  return (
    <Page title={project.title} lead={project.author && `by ${project.author}`} className="max-w-4xl">
      <section aria-label="Where you stopped" className="flex gap-10">
        <Cover project={project} className="w-44 shrink-0 self-start max-sm:hidden" />
        <div className="flex min-w-0 flex-1 flex-col items-start">
          {words > 0 && place && (
            <p className="text-ink-2">
              You stopped in chapter {place.chapterNo}
              {place.chapter.title && `, ${place.chapter.title}`}, {ago(project.editedAt)}
            </p>
          )}
          <Stopped lines={lines} fresh={!words} />
          <LinkButton href={`${base}/write`} look="primary" size="lg" className="mt-7">
            {words ? 'Continue writing' : 'Start writing'}
          </LinkButton>
          {words > 0 && project.target > 0 && (
            <div className="mt-7 w-full max-w-md">
              <Progress value={words / project.target} label="How far along your story is" />
              <p className="tnum mt-2.5 text-sm text-ink-3">
                {num(words)} of about {num(project.target)} words
              </p>
            </div>
          )}
        </div>
      </section>

      <div className="mt-14 grid gap-x-12 gap-y-12 empty:hidden md:grid-cols-2">
        <Week project={project} />
        <Next project={project} />
      </div>
      <Open project={project} />

      {words > 0 && people.length > 0 && (
        <Section title="In your last scene" className="mt-12">
          <ul className="flex flex-wrap gap-x-10 gap-y-5">
            {people.map(p => (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar entity={p} />
                <div>
                  <Link href={`${base}/bible?entry=${p.id}`} className="font-semibold hover:underline">
                    {p.name}
                  </Link>
                  <Link href={`${base}/meet?who=${p.id}`} className="block text-sm font-semibold text-pencil hover:underline coarse:py-2">
                    Talk to {firstName(p.name)}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Page>
  )
}

const Section = ({ title, aside, className, children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={className}>
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="text-lg font-bold tracking-tight">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
)

/** The last thing on the page, in the face the writer writes in. */
function Stopped({ lines, fresh }: { lines: string[]; fresh: boolean }) {
  const { font } = usePrefs()
  if (!lines.length) return <p className="mt-2 text-lg text-ink-2">{fresh ? 'Your first page is waiting.' : 'This scene is still empty.'}</p>
  return (
    <div className="mt-3 max-w-[60ch] space-y-3 text-xl leading-[1.65]" style={{ fontFamily: `${pageFont[font]}, system-ui, sans-serif` }}>
      {lines.map((line, i) => (
        <p key={i} className={cn('break-words', i < lines.length - 1 && 'text-ink-2')}>
          {line}
        </p>
      ))}
    </div>
  )
}

function Week({ project }: { project: Project }) {
  const today = useToday()
  const week = weekOf(project, today)
  if (!week.length) return null
  const top = Math.max(...week.map(d => d.words))
  return (
    <Section title="This week" className="md:only:col-span-2">
      <p className="tnum text-ink-2">
        {num(wordsOn(project, today))} of {num(project.dailyGoal)} words today
      </p>
      <ol className="mt-5 flex h-32 gap-2">
        {week.map(({ day, words }, i) => (
          <li key={day} title={`${num(words)} words`} className="flex flex-1 flex-col items-center justify-end gap-2">
            <span className="sr-only">
              {day === today ? 'Today' : dayName(day, { weekday: 'long' })}: {num(words)} {words === 1 ? 'word' : 'words'}
            </span>
            <span
              aria-hidden
              className={cn('grow w-full rounded-[4px]', !words ? 'bg-line-strong' : words >= project.dailyGoal ? 'bg-good' : 'bg-key')}
              style={{ height: words ? `max(4px, ${(words / top) * 75}%)` : 2, animationDelay: `${i * 35}ms` }}
            />
            <span aria-hidden className={cn('text-xs', day === today ? 'font-bold text-ink' : 'text-ink-3')}>
              {day === today ? 'Today' : dayName(day, { weekday: 'short' })}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  )
}

const row = 'border-t border-line py-3.5'

function Next({ project }: { project: Project }) {
  const { empty, plans } = useMemo(() => comingUp(project), [project])
  const [draft, setDraft] = useDraft(project.id, 'new')
  if (!empty && !plans.length) return null
  const base = `/projects/${project.id}`
  return (
    <Section title="What comes next" className="md:only:col-span-2" aside={<More href={`${base}/plan`}>Your plan</More>}>
      <ul>
        {empty && (
          <li className={cn(row, 'flex gap-4')}>
            <When chapter={empty} />
            <p className="min-w-0">
              Nothing planned yet.{' '}
              <Link
                href={`${base}/talk`}
                // The question waits in the box. What the writer was typing there stays.
                onClick={() => !draft.trim() && setDraft(`What could happen in chapter ${empty}?`)}
                className="font-semibold text-pencil hover:underline"
              >
                Think it through
              </Link>
            </p>
          </li>
        )}
        {plans.map(p => (
          <li key={p.id} className={cn(row, 'flex gap-4')}>
            <When chapter={p.chapter} />
            <p className="min-w-0 break-words">{p.text}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

const When = ({ chapter }: { chapter?: number }) => (
  <span className="tnum w-24 shrink-0 text-ink-3">{chapter ? `Chapter ${chapter}` : 'Some day'}</span>
)

const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="text-sm font-semibold text-ink-2 hover:text-ink hover:underline coarse:py-2">
    {children}
  </Link>
)

/** The chapters an issue is between, or the note one of them goes against. */
function between(project: Project, { earlier, now, note }: Issue) {
  const at = locate(project, now.scene)?.chapterNo
  const was = locate(project, earlier.scene)?.chapterNo
  if (note) return at ? `Chapter ${at} doesn’t match your notes` : 'Doesn’t match your notes'
  if (!at || !was) return 'Two places don’t match'
  return at === was ? `Two places in chapter ${at} don’t match` : `Chapters ${was} and ${at} don’t match`
}

function Open({ project }: { project: Project }) {
  const { shown, issues, questions } = useMemo(() => looseEnds(project), [project])
  if (!shown.length) return null
  const base = `/projects/${project.id}`
  const more = issues + questions > shown.length
  return (
    <Section
      title="Still open"
      className="mt-12"
      aside={
        more && (
          <span className="flex gap-4">
            {issues > 0 && <More href={`${base}/continuity?view=contradictions`}>{num(issues)} to check</More>}
            {questions > 0 && <More href={`${base}/threads`}>{num(questions)} {questions === 1 ? 'question' : 'questions'}</More>}
          </span>
        )
      }
    >
      <ul>
        {shown.map(l => {
          const issue = l.kind === 'issue'
          const Icon = issue ? CircleAlert : CircleHelp
          return (
            <li key={issue ? l.issue.id : l.thread.id} className="border-t border-line">
              <Link
                href={issue ? `${base}/continuity?view=contradictions&issue=${encodeURIComponent(l.issue.id)}` : `${base}/threads?thread=${encodeURIComponent(l.thread.id)}`}
                className="group -mx-3 flex items-start gap-3.5 rounded px-3 py-3.5 transition-colors hover:bg-desk-soft"
              >
                <Icon aria-hidden className={cn('mt-0.5 h-5 w-5 shrink-0', issue ? 'text-draft' : 'text-ink-3')} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{issue ? l.issue.title : l.thread.question || l.thread.name}</span>
                  <span className="tnum mt-0.5 block text-sm text-ink-3">
                    {issue ? between(project, l.issue) : l.last ? `Last came up in chapter ${l.last}` : 'Not on a page yet'}
                  </span>
                </span>
                <ArrowRight aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
