'use client'

import { Search, Trash2 } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { AskSummaries } from '@/components/story/ask-summaries'
import { Composer } from '@/components/story/composer'
import { Conversation, JumpDown, useConversation, useEnd } from '@/components/story/conversation'
import { StoryPage } from '@/components/story/story-page'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/ui/toast'
import { ask, stop } from '@/memory/converse'
import { useApp, useProject, useStore } from '@/store/hooks'
import { memory } from '@/store/memorySlice'
import { ago, uid } from '@/utils/text'
import type { Talk } from '@/utils/types'

const none: Talk[] = []
const starts = [
  'What would make the ending hit harder?',
  'Which characters don’t have a strong enough reason for what they do?',
  'What have I set up and not paid off yet?',
  'What could go wrong with my plan?',
]

/** Conversations about where the story goes. They are kept, and searched when they matter again. */
export default function TalkPage() {
  const project = useProject()!
  const app = useApp()
  const router = useRouter()
  const params = useSearchParams()
  const talks = useStore(s => s.memory.talks[project.id] ?? none)
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const open = params.get('open')
  const talk = talks.find(t => t.id === open)
  const base = `/projects/${project.id}/talk`
  const at = useMemo(() => ({ project: project.id, talk: open ?? '' }), [project.id, open])
  const { messages, busy, stage } = useConversation(at)
  const { end, away, jump } = useEnd(messages, talk?.id)

  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? talks.filter(t => t.title.toLowerCase().includes(q) || t.messages.some(m => m.text.join(' ').toLowerCase().includes(q))) : talks
  }, [talks, query])

  const send = (question: string) => {
    if (!question.trim()) return
    const id = talk?.id ?? uid('talk')
    ask({ project: project.id, talk: id }, question)
    if (!talk) router.push(`${base}?open=${id}`)
    setText('')
    jump()
  }

  const remove = (gone: Talk) => {
    stop({ project: project.id, talk: gone.id })
    app(memory.talkRemoved({ project: project.id, id: gone.id }))
    if (gone.id === open) router.push(base)
    notify('Conversation deleted', () => app(memory.talkPut({ project: project.id, talk: gone })))
  }

  const box = (
    <Composer
      project={project}
      value={text}
      onChange={setText}
      onSend={() => send(text)}
      onStop={() => stop(at)}
      busy={busy}
      label="What’s on your mind?"
      placeholder={talk ? 'Go on' : 'What if John survives the fire?'}
      box={field}
      rows={talk ? 1 : 2}
      className="rounded-xl"
    />
  )

  if (talk)
    return (
      <StoryPage
        project={project}
        tab="talk"
        actions={
          <>
            <Button look="quiet" onClick={() => router.push(base)}>
              All conversations
            </Button>
            <Button look="quiet" aria-label="Delete this conversation" onClick={() => remove(talk)}>
              <Trash2 className="h-[18px] w-[18px]" />
            </Button>
          </>
        }
      >
        <Conversation project={project} at={at} messages={messages} busy={busy} stage={stage} scene={project.current} />
        {!busy && (
          <div className="mt-8 max-w-[68ch]">
            <AskSummaries project={project} />
          </div>
        )}
        <div className="sticky bottom-4 z-10 mt-8">
          {away && (
            <div className="absolute inset-x-0 bottom-full flex justify-center pb-2">
              <JumpDown onClick={jump} />
            </div>
          )}
          {box}
        </div>
        {end}
      </StoryPage>
    )

  return (
    <StoryPage project={project} tab="talk">
      <p className="mb-5 max-w-[60ch] text-md text-ink-2">
        Talk through where your story is going. Nothing you say here changes it. When something is worth keeping, you
        decide whether it’s settled, just an idea, or ruled out.
      </p>
      {box}
      <div className="mt-4 flex flex-wrap gap-2">
        {starts.map(s => (
          <button key={s} type="button" onClick={() => send(s)} className="rounded-lg bg-pencil-wash px-4 py-2.5 text-left font-medium text-pencil transition-colors hover:bg-pencil-line/60">
            {s}
          </button>
        ))}
      </div>
      {talks.length > 0 && (
        <section className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold tracking-tight">Earlier conversations</h2>
            <label className="flex items-center gap-2 text-ink-3">
              <Search className="h-4 w-4" />
              <input className="field w-56" placeholder="Search them" aria-label="Search your conversations" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
          </div>
          <ul className="-mx-3 mt-3">
            {found.map(t => (
              <li key={t.id} className="flex items-center rounded-lg hover:bg-desk-soft">
                <button type="button" onClick={() => router.push(`${base}?open=${t.id}`)} className="min-w-0 flex-1 p-3 text-left">
                  <span className="flex items-center gap-2 text-md font-semibold">
                    <span className="truncate">{t.title}</span>
                  </span>
                  <span className="text-sm text-ink-3">{ago(t.at)}</span>
                </button>
                <button type="button" aria-label={`Delete ${t.title}`} onClick={() => remove(t)} className="mr-2 grid h-9 w-9 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink">
                  <Trash2 className="h-[18px] w-[18px]" />
                </button>
              </li>
            ))}
            {!found.length && <li className="p-3 text-ink-2">Nothing about that yet.</li>}
          </ul>
        </section>
      )}
    </StoryPage>
  )
}
