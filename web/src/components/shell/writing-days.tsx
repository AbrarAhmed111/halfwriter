'use client'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/overlay'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { dayName, paceOf, shiftDay, streakOf, wordsOn } from '@/utils/days'
import { cn, num, projectWords } from '@/utils/text'
import type { Project } from '@/utils/types'

const SHOWN = 14
const some = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`

/** What was written lately, and how much a day gets the story done in time. */
export function WritingDays({ project, today, open, onClose }: { project: Project; today: string; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Your writing days">
      <Lately project={project} today={today} />
      <Deadline project={project} today={today} />
    </Dialog>
  )
}

function Lately({ project, today }: { project: Project; today: string }) {
  const { dailyGoal } = project
  const days = Array.from({ length: SHOWN }, (_, i) => shiftDay(today, i + 1 - SHOWN))
  const counts = days.map(day => wordsOn(project, day))
  const top = Math.max(dailyGoal, ...counts)
  const total = counts.reduce((sum, n) => sum + n, 0)
  const streak = streakOf(project.days, today)
  return (
    <section>
      <p className="text-ink-2">
        {total ? `${some(total, 'word')} in the last two weeks.` : 'The words you write each day will show here.'}
        {streak > 1 && ` You’ve been writing for ${streak} days. A day off doesn’t break that.`}
      </p>
      <div className="relative mt-6 h-28">
        <div aria-hidden className="absolute inset-x-0 border-t border-dashed border-line-strong" style={{ bottom: `${(dailyGoal / top) * 100}%` }} />
        <ol className="absolute inset-0 flex items-stretch gap-0.5">
          {days.map((day, i) => {
            const said = `${day === today ? 'Today' : dayName(day)}: ${some(counts[i], 'word')}`
            return (
              <li key={day} tabIndex={0} aria-label={said} className="group relative flex flex-1 items-end justify-center rounded outline-offset-2 hover:bg-ink/[0.05]">
                <span
                  className={cn('w-full max-w-5 rounded-t-[4px]', counts[i] >= dailyGoal ? 'bg-good' : counts[i] ? 'bg-key' : 'bg-line-strong')}
                  style={{ height: counts[i] ? `max(4px, ${(counts[i] / top) * 100}%)` : 2 }}
                />
                <span
                  aria-hidden
                  className={cn(
                    'tnum pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-xs font-semibold text-paper group-hover:block group-focus-visible:block',
                    i < 3 ? 'left-0' : i > SHOWN - 4 && 'right-0',
                  )}
                >
                  {said}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <p aria-hidden className="tnum mt-2 flex justify-between gap-3 text-xs text-ink-3">
        <span>{dayName(days[0], { month: 'short', day: 'numeric' })}</span>
        <span>The line is your goal, {num(dailyGoal)} a day</span>
        <span>Today</span>
      </p>
    </section>
  )
}

function Deadline({ project, today }: { project: Project; today: string }) {
  const app = useApp()
  const pace = paceOf(project, today)
  const edit = (change: { due?: string; dailyGoal?: number }) => app(library.projectEdited({ project: project.id, change }))
  const left = Math.max(0, project.target - projectWords(project))
  return (
    <section className="mt-6 border-t border-line pt-5">
      <label className="flex items-center justify-between gap-4 font-medium">
        <span className="shrink-0">Finish by</span>
        <input
          type="date"
          className="field tnum"
          min={today}
          value={project.due ?? ''}
          onChange={e => edit({ due: e.target.value || undefined })}
        />
      </label>
      <p className="mt-3 text-ink-2">
        {!pace
          ? 'Pick a day if you have one in mind, and we’ll work out how much to write.'
          : pace.done
            ? `Your story has reached ${num(project.target)} words.`
            : pace.days < 1
              ? `That day has passed, with about ${some(left, 'word')} to go. Pick a new one whenever you like.`
              : pace.days === 1
                ? `That’s today, with about ${some(left, 'word')} to go.`
                : `About ${some(pace.words, 'word')} a day for ${pace.days} days gets you to ${num(project.target)}.`}
      </p>
      {project.due && (
        <div className="mt-4 flex flex-wrap gap-2">
          {pace && !pace.done && pace.days > 1 && pace.words !== project.dailyGoal && (
            <Button size="sm" onClick={() => edit({ dailyGoal: pace.words })}>
              Make {num(pace.words)} my daily goal
            </Button>
          )}
          <Button size="sm" look="quiet" onClick={() => edit({ due: undefined })}>
            Remove the date
          </Button>
        </div>
      )}
    </section>
  )
}
