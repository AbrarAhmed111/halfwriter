'use client'

import { Square } from 'lucide-react'
import { askForAi } from '@/components/settings/connect'
import { Button } from '@/components/ui/button'
import { Caret } from '@/components/write/cowriter-bar'
import { findQuestions, questionsKey, stopQuestions } from '@/review/questions'
import { anyConnected } from '@/store/aisSlice'
import { useStore } from '@/store/hooks'
import type { Project } from '@/utils/types'

/** Has an AI list what the pages leave open. It connects one first when there is none. */
export function FindQuestions({ project }: { project: Project }) {
  const connected = useStore(s => anyConnected(s.ais))
  const busy = useStore(s => Boolean(s.desk.checks[questionsKey(project.id)]))
  const find = () => void findQuestions(project.id)
  if (busy)
    return (
      <div role="status" className="flex items-center gap-3 rounded-full bg-pencil-wash py-1.5 pl-5 pr-1.5 font-medium">
        <Caret busy /> Reading your story
        <Button size="sm" onClick={() => stopQuestions(project.id)}>
          <Square className="h-3 w-3 fill-current" /> Stop
        </Button>
      </div>
    )
  return (
    <Button look="cowriter" onClick={connected ? find : () => askForAi(find)}>
      Find open questions
    </Button>
  )
}
