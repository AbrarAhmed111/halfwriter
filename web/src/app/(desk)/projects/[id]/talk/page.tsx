'use client'

import { ArrowLeft, Plus, Search, Trash2 } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { AskSummaries } from '@/components/story/ask-summaries'
import { Composer } from '@/components/story/composer'
import { Conversation, useConversation } from '@/components/story/conversation'
import { Starters } from '@/components/story/starters'
import { StoryPage } from '@/components/story/story-page'
import { useDraft } from '@/components/story/useDraft'
import { JumpDown, useEnd } from '@/components/story/useEnd'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { notify } from '@/components/ui/toast'
import { Caret } from '@/components/write/cowriter-bar'
import { present } from '@/components/write/history'
import { ask, stop, talkOf } from '@/memory/converse'
import { useApp, useProject, useStore } from '@/store/hooks'
import { liveKey, memory } from '@/store/memorySlice'
import { examplesFor } from '@/utils/examples'
import { ago, uid } from '@/utils/text'
import type { Talk } from '@/utils/types'

const none: Talk[] = []
const starts = [
  'What would make the ending hit harder?',
  'Which characters don’t have a strong enough reason for what they do?',
  'What have I set up and not paid off yet?',
]

const counted = (talk: Talk) => {
  const n = present(talk.messages).filter(m => m.from === 'you').length
  return n > 0 && `${n} ${n === 1 ? 'question' : 'questions'}`
}

/** Conversations about where the story goes. They are kept, and searched when they matter again. */
export default function TalkPage() {
  const project = useProject()!
  const examples = useMemo(() => examplesFor(project), [project])
  const app = useApp()
  const router = useRouter()
  const params = useSearchParams()
  const talks = useStore(s => s.memory.talks[project.id] ?? none)
  const [query, setQuery] = useState('')
  /** The writer asked for a new one, so its box takes the cursor. */
  const [fresh, setFresh] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const live = useStore(s => s.memory.live)
  const open = params.get('open')
  const talk = talks.find(t => t.id === open)
  const [text, setText] = useDraft(project.id, talk?.id ?? 'new')
  const base = `/projects/${project.id}/talk`
  const at = useMemo(() => ({ project: project.id, talk: open ?? '' }), [project.id, open])
  const { messages, busy, stage } = useConversation(at)
  const { end, away, jump } = useEnd(messages, talk?.id)

  // Asking or opening a conversation puts the writer in its box, ready to go on.
  const opened = talk?.id
  useEffect(() => {
    if (!opened && !fresh) return
    setFresh(false)
    if (!matchMedia('(pointer: coarse)').matches) field.current?.focus({ preventScroll: true })
    // Only a change of conversation moves the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened])

  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? talks.filter(t => t.title.toLowerCase().includes(q) || t.messages.some(m => m.text.join(' ').toLowerCase().includes(q))) : talks
  }, [talks, query])

  const send = (question: string) => {
    if (!question.trim()) return
    const id = talk?.id ?? uid('talk')
    ask({ project: project.id, talk: id }, question)
    if (!talk) router.push(`${base}?open=${id}`)
    jump()
  }

  const remove = (gone: Talk) => {
    const where = { project: project.id, talk: gone.id }
    stop(where)
    // With what had come in of an answer that was on its way.
    const whole = talkOf(where) ?? gone
    app(memory.talkRemoved({ project: project.id, id: gone.id }))
    if (gone.id === open) router.push(base)
    notify('Conversation deleted', () => app(memory.talkPut({ project: project.id, talk: whole })))
  }

  const box = (
    <Composer
      project={project}
      value={text}
      onChange={setText}
      onSend={() => {
        send(text)
        setText('')
      }}
      onStop={() => stop(at)}
      busy={busy}
      label="What’s on your mind?"
      placeholder={talk ? 'Say more, or ask something else' : examples.whatIf}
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
        dock={
          <div className="relative">
            {away && (
              <div className="absolute inset-x-0 bottom-full flex justify-center pb-3">
                <JumpDown onClick={jump} />
              </div>
            )}
            {box}
          </div>
        }
      >
        <div className="-ml-3 mb-7 flex items-center gap-1">
          <Button size="sm" look="quiet" className="mr-auto px-3" onClick={() => router.push(base)}>
            <ArrowLeft aria-hidden className="h-4 w-4" /> All conversations
          </Button>
          <Button size="sm" look="quiet" className="px-3" onClick={() => {
            router.push(base)
            setFresh(true)
          }}>
            <Plus aria-hidden className="h-4 w-4" /> New
          </Button>
          <IconButton label="Delete this conversation" onClick={() => remove(talk)}>
            <Trash2 />
          </IconButton>
        </div>
        <Conversation project={project} at={at} messages={messages} busy={busy} stage={stage} scene={project.current} />
        {!busy && (
          <div className="mt-8 max-w-[68ch]">
            <AskSummaries project={project} />
          </div>
        )}
        {end}
      </StoryPage>
    )

  return (
    <StoryPage project={project} tab="talk">
      {open && (
        <p role="status" className="mb-5 max-w-[60ch] rounded-lg bg-desk-soft px-4 py-3 text-ink-2">
          That conversation isn’t here. It may have been deleted, or it is still on its way from your account.
        </p>
      )}
      <p className="mb-5 max-w-[60ch] text-md text-ink-2">
        Talk through where your story is going. These conversations are kept. Nothing you say changes your story, and when
        you tell something new, you’re asked whether to save it.
      </p>
      {box}
      <Starters ideas={[examples.ask ?? 'What could go wrong with my plan?', ...starts]} onPick={send} className="mt-4" />
      {talks.length > 0 && (
        <section className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold tracking-tight">Earlier conversations</h2>
            <label className="relative w-full text-ink-3 sm:w-64">
              <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" />
              <input type="search" className="field pl-10" placeholder="Search them" aria-label="Search your conversations" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
          </div>
          <ul className="-mx-3 mt-3">
            {found.map(t => (
              <li key={t.id} className="flex items-center rounded-lg hover:bg-desk-soft">
                <button type="button" onClick={() => router.push(`${base}?open=${t.id}`)} className="min-w-0 flex-1 p-3 text-left">
                  <span className="block truncate text-md font-semibold">{t.title}</span>
                  {live[liveKey(project.id, t.id)] ? (
                    <span className="flex items-center gap-2 text-sm font-medium text-pencil">
                      <Caret busy className="!h-3.5" /> Answering
                    </span>
                  ) : (
                    <span className="tnum text-sm text-ink-3">{[ago(t.at), counted(t)].filter(Boolean).join(', ')}</span>
                  )}
                </button>
                <IconButton label="Delete" aria-label={`Delete ${t.title}`} onClick={() => remove(t)} className="mr-2 text-ink-3">
                  <Trash2 />
                </IconButton>
              </li>
            ))}
            {!found.length && <li className="p-3 text-ink-2">None of them mention “{query.trim()}”.</li>}
          </ul>
        </section>
      )}
    </StoryPage>
  )
}
