'use client'

import { useEffect, useRef } from 'react'
import { burst } from '@/components/ui/burst'
import { notifyDone } from '@/components/ui/toast'
import { useStore } from '@/store/hooks'
import { wordsOn } from '@/utils/days'
import { met, type Count } from '@/utils/goals'
import { readSaved, TOLD_KEY, writeSaved } from '@/utils/storage'
import { num, projectWords } from '@/utils/text'
import type { Project } from '@/utils/types'
import { useToday } from './useToday'

type Told = Record<string, { day?: string; length?: number }>

/**
 * Watches for the word counts worth celebrating. Writing is saved when the author
 * pauses, so nothing here cuts into the middle of a sentence.
 */
export function Milestones({ project }: { project: Project }) {
  const { id, dailyGoal, target, title } = project
  const day = useToday()
  // Goes up only when someone writes here, not when text comes from elsewhere.
  const wrote = useStore(s => s.library.wrote ?? 0)
  const today = wordsOn(project, day)
  const words = projectWords(project)
  const before = useRef<Count>({ day, today, words, wrote })

  useEffect(() => {
    const was = before.current
    const now = { day, today, words, wrote }
    before.current = now
    const reached = met(was, now, { dailyGoal, target })
    if (!reached) return
    // Once a day for each goal, or cutting and rewriting a line would set it off again.
    const all = readSaved<Told>(TOLD_KEY) ?? {}
    const goal = `${day} ${dailyGoal}`
    if (reached === 'length' ? all[id]?.length === target : all[id]?.day === goal) return
    writeSaved(TOLD_KEY, { ...all, [id]: { ...all[id], day: goal, ...(reached === 'length' && { length: target }) } })

    if (reached === 'length') {
      burst(null, 'large')
      notifyDone(`“${title}” has reached ${num(target)} words`)
      return
    }
    const meters = [...document.querySelectorAll('[data-goal]')]
    burst(meters.find(m => m.getClientRects().length))
    notifyDone(`That’s today’s goal. ${num(today)} words`)
  }, [day, today, words, wrote, dailyGoal, target, title, id])

  return null
}
