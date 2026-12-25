'use client'

import { useEffect, useRef } from 'react'
import { burst } from '@/components/ui/burst'
import { notifyDone } from '@/components/ui/toast'
import { crossed, num, projectWords } from '@/utils/text'
import type { Project } from '@/utils/types'

/**
 * Watches for the word counts worth celebrating. Writing is saved when the author
 * pauses, so nothing here cuts into the middle of a sentence.
 */
export function Milestones({ project }: { project: Project }) {
  const { today, dailyGoal, target, title } = project
  const words = projectWords(project)
  const before = useRef({ today, words })
  // Once each per visit, or cutting and rewriting a line would set it off again.
  const told = useRef({ today: false, words: false })

  useEffect(() => {
    const was = before.current
    before.current = { today, words }

    if (!told.current.words && crossed(was.words, words, target)) {
      told.current = { today: true, words: true }
      burst(null, 'large')
      notifyDone(`“${title}” has reached ${num(target)} words`)
      return
    }
    if (!told.current.today && crossed(was.today, today, dailyGoal)) {
      told.current.today = true
      const meters = [...document.querySelectorAll('[data-goal]')]
      burst(meters.find(m => m.getClientRects().length))
      notifyDone(`That’s today’s goal. ${num(today)} words`)
    }
  }, [today, words, dailyGoal, target, title])

  return null
}
