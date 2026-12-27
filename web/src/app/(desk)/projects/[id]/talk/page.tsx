'use client'

import { ArrowUp, Search, Square, Trash2 } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/components/shell/nav'
import { NoteCard } from '@/components/story/note-card'
import { Refs } from '@/components/story/refs'
import { Source } from '@/components/story/source'
import { StoryPage } from '@/components/story/story-page'
import { AiMark } from '@/components/ui/ai-mark'
import { Button, LinkButton } from '@/components/ui/button'
import { notify } from '@/components/ui/toast'
import { chapters, historyOf } from '@/components/write/history'
import { takeCites, unlabelled } from '@/components/write/context'
import { bring } from '@/memory/bring'
import { splitNotes } from '@/memory/notes'
import { useApp, useProject, useStore } from '@/store/hooks'
import { memory } from '@/store/memorySlice'
import store from '@/store/store'
import { clip } from '@/utils/cowriter'
import { ago, cn, uid } from '@/utils/text'
import type { Message, Note, Talk } from '@/utils/types'
import { compose, WriterError } from '@/utils/writer'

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
  const [busy, setBusy] = useState(false)
  const run = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const open = params.get('open')
  const talk = talks.find(t => t.id === open)
  const base = `/projects/${project.id}/talk`

  useEffect(() => () => run.current?.abort(), [open])
  const count = talk?.messages.length
  useEffect(() => {
    // Some browsers answer with a promise, which an effect must not return.
    void end.current?.scrollIntoView({ block: 'end' })
  }, [count])

  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? talks.filter(t => t.title.toLowerCase().includes(q) || t.messages.some(m => m.text.join(' ').toLowerCase().includes(q))) : talks
  }, [talks, query])

  const say = useCallback(
    (id: string, message: Message) => app(memory.told({ project: project.id, talk: id, message })),
    [app, project.id],
  )

  const ask = async (question: string) => {
    const q = question.trim()
    if (!q || busy) return
    const before = talk?.messages ?? []
    const id = talk?.id ?? uid('talk')
    if (!talk) {
      app(memory.talkPut({ project: project.id, talk: { id, title: clip(q, 70), messages: [], at: Date.now() } }))
      router.push(`${base}?open=${id}`)
    }
    setText('')
    say(id, { id: uid('msg'), from: 'you', text: [q], cites: [] })
    const reply = uid('msg')
    const show = (raw: string, more: Partial<Message> = {}, done = false) => {
      const { text, notes } = splitNotes(raw)
      const { text: clean, cites, refs } = takeCites(text, project)
      say(id, {
        id: reply, from: 'ai', text: clean.trim().split(/\n+/),
        cites: done ? cites : [], ...(done && refs && { refs }), ...(done && notes.length && { notes }), ...more,
      })
    }
    // Set a step later, because opening the new conversation stops whatever ran before it.
    const control = new AbortController()
    setTimeout(() => (run.current = control), 0)
    setBusy(true)
    show('')
    try {
      const made = await compose(
        async () => ({
          task: 'plan',
          text: q,
          read: await bring(project, { job: 'plan', scene: project.current, text: [...before.slice(-2).map(m => clip(m.text.join(' '), 300)), q].join(' ') }),
          history: historyOf(before),
        }),
        {
          project: project.id,
          onText: (soFar, ai) => show(soFar, { ai }),
          signal: control.signal,
        },
      )
      if (made) show(made.text, { ai: made.ai }, true)
    } catch (error) {
      if (!control.signal.aborted) {
        show(error instanceof WriterError ? error.message : 'Something went wrong. Try again.', { failed: true, passing: !(error instanceof WriterError) || error.passing })
        setText(typed => typed || q)
      }
    }
    setBusy(false)
  }

  const settle = (message: Message, note: Note) => {
    // The answer may have changed since this was drawn.
    const now = store.getState().memory.talks[project.id]?.find(t => t.id === open)?.messages.find(m => m.id === message.id)
    if (now && open) say(open, { ...now, notes: now.notes?.map(n => (n.id === note.id ? note : n)) })
  }

  const remove = (gone: Talk) => {
    app(memory.talkRemoved({ project: project.id, id: gone.id }))
    if (gone.id === open) router.push(base)
    notify('Conversation deleted', () => app(memory.talkPut({ project: project.id, talk: gone })))
  }

  const box = (
    <form
      onSubmit={e => {
        e.preventDefault()
        void ask(text)
      }}
      className="flex items-end gap-1.5 rounded-xl border border-line bg-raised p-1.5 focus-within:border-pencil focus-within:ring-4 focus-within:ring-pencil/10"
    >
      <textarea
        rows={2}
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void ask(text)
          }
        }}
        aria-label="What’s on your mind?"
        placeholder={talk ? 'Go on' : 'What if John survives the fire?'}
        className="no-zoom min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-md placeholder:text-ink-3 focus:outline-none"
      />
      {busy ? (
        <button type="button" aria-label="Stop" onClick={() => run.current?.abort()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-key text-key-ink">
          <Square className="h-3 w-3 fill-current" />
        </button>
      ) : (
        <button type="submit" aria-label="Ask" disabled={!text.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pencil text-pencil-ink transition-opacity disabled:opacity-30">
          <ArrowUp className="h-5 w-5" />
        </button>
      )}
    </form>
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
        <div className="space-y-6" aria-live="polite" aria-busy={busy}>
          {talk.messages.map((m, i) =>
            m.from === 'you' ? (
              <p key={m.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-lg rounded-br-sm bg-key-wash px-4 py-2.5 font-medium">
                {m.text.join('\n')}
              </p>
            ) : (
              <div key={m.id} className="space-y-3">
                <AiMark made={m.ai} named className="flex" />
                {m.text.map((p, j) => (
                  <p key={j} className={cn('max-w-[68ch] text-md', busy && i === talk.messages.length - 1 && j === m.text.length - 1 && 'pencil-caret')}>
                    {unlabelled(p)}
                  </p>
                ))}
                {m.failed && !m.passing && (
                  <LinkButton href="/settings" size="sm">
                    Open Settings
                  </LinkButton>
                )}
                {(m.cites.length > 0 || m.refs) && (
                  <div className="flex flex-wrap gap-1.5">
                    {chapters(project, m.cites).map(c => (
                      <Source key={c} project={project} scene={c} />
                    ))}
                    <Refs project={project} ids={m.refs} />
                  </div>
                )}
                {m.notes?.map(n => (
                  <NoteCard key={n.id} project={project} note={n} onSettle={note => settle(m, note)} />
                ))}
              </div>
            ),
          )}
        </div>
        <div className="sticky bottom-4 mt-8">{box}</div>
        <div ref={end} />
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
          <button key={s} type="button" onClick={() => ask(s)} className="rounded-lg bg-pencil-wash px-4 py-2.5 text-left font-medium text-pencil transition-colors hover:bg-pencil-line/60">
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
