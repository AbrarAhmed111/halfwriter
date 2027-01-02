'use client'

import { ArrowRight, MessageCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { Origins } from '@/components/story/origins'
import { useDraft } from '@/components/story/useDraft'
import { Button } from '@/components/ui/button'
import { Tick } from '@/components/ui/done'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import type { Overview, Project } from '@/utils/types'

type Id = keyof Overview

const questions: { id: Id; label: string; hint: string }[] = [
  { id: 'premise', label: 'What is it about?', hint: 'The story in a sentence or two' },
  { id: 'themes', label: 'What is it really about?', hint: 'Loyalty, grief, what people owe each other' },
  { id: 'conflicts', label: 'Who wants what, and what is in the way?', hint: 'The main conflicts' },
  { id: 'direction', label: 'Where is it going?', hint: 'How things build from here' },
  { id: 'ending', label: 'How does it end?', hint: 'HalfWriter keeps this to itself' },
]

/** The next question without an answer, going round from the one just left. */
export function nextOpen(overview: Overview | undefined, after?: Id): Id | undefined {
  const from = questions.findIndex(q => q.id === after) + 1
  return [...questions.slice(from), ...questions.slice(0, from)].find(q => q.id !== after && !overview?.[q.id]?.trim())?.id
}

/** What the whole story is, asked one question at a time. Every answer is kept as it is typed. */
export function WholeStory({ project }: { project: Project }) {
  const app = useApp()
  const router = useRouter()
  const { overview } = project
  const [open, setOpen] = useState(() => nextOpen(overview))
  const [draft, setDraft] = useDraft(project.id, 'new')
  const box = useRef<HTMLTextAreaElement>(null)
  // The cursor follows the writer's own click, never the page opening.
  const moved = useRef(false)
  useEffect(() => {
    if (moved.current) box.current?.focus()
  }, [open])
  const show = (id?: Id) => {
    moved.current = true
    setOpen(id)
  }
  const answered = questions.filter(q => overview?.[q.id]?.trim()).length

  const help = (question: string) => {
    const ask = `Help me answer this about my story: “${question}” Ask me one thing at a time. When it’s clear, suggest an answer I can save.`
    // What was typed there and not sent stays.
    setDraft(draft.includes(ask) ? draft : draft ? `${draft}\n\n${ask}` : ask)
    router.push(`/projects/${project.id}/talk`)
  }

  return (
    <>
      <p className="tnum mb-3 text-sm text-ink-3" role="status">
        {answered === questions.length ? 'All answered' : `${answered} of ${questions.length} answered`}
      </p>
      <ol className="divide-y divide-line border-y border-line">
        {questions.map(q => {
          const answer = overview?.[q.id] ?? ''
          const next = nextOpen(overview, q.id)
          if (q.id !== open)
            return (
              <li key={q.id}>
                <button
                  type="button"
                  aria-expanded={false}
                  onClick={() => show(q.id)}
                  className="group flex min-h-12 w-full items-start gap-3 py-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold group-hover:text-pencil">{q.label}</span>
                    {answer.trim() && <span className="mt-0.5 line-clamp-2 break-words text-ink-2">{answer}</span>}
                  </span>
                  {answer.trim() ? (
                    <Tick className="mt-1 text-good" />
                  ) : (
                    <span className="text-sm font-semibold text-pencil">Answer</span>
                  )}
                </button>
              </li>
            )
          return (
            <li key={q.id} className="py-5">
              <label className="block">
                <span className="text-lg font-bold tracking-tight">{q.label}</span>
                <textarea
                  ref={box}
                  rows={3}
                  className="field mt-2 text-md leading-relaxed"
                  placeholder={q.hint}
                  value={answer}
                  onChange={e =>
                    app(library.projectEdited({ project: project.id, change: { overview: { ...overview, [q.id]: e.target.value } } }))
                  }
                />
              </label>
              <Origins project={project} id={`overview:${q.id}`} className="mt-1.5" />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button look="primary" onClick={() => show(next)}>
                  {!next ? 'Done' : answer.trim() ? 'Next question' : 'Skip for now'}
                  {next && <ArrowRight className="h-4 w-4" />}
                </Button>
                <Button look="pencil" onClick={() => help(q.label)}>
                  <MessageCircle className="h-[18px] w-[18px]" /> Help me answer
                </Button>
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}
