'use client'

import { Ellipsis, Eraser, Eye } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AskSummaries } from '@/components/story/ask-summaries'
import { Composer } from '@/components/story/composer'
import { Conversation, JumpDown, useConversation, useEnd } from '@/components/story/conversation'
import { Dialog, Menu } from '@/components/ui/overlay'
import { notify } from '@/components/ui/toast'
import { ask, CHAT, CHECK, onPage, stop, talkOf } from '@/memory/converse'
import { desk } from '@/store/deskSlice'
import { useApp, useStore } from '@/store/hooks'
import { memory } from '@/store/memorySlice'
import store from '@/store/store'
import { suggestions } from '@/utils/cowriter'
import { cn, projectWords, type Place } from '@/utils/text'
import type { Project } from '@/utils/types'
import { Reads } from './reads'
import { SidePanel } from './side-panel'

export function ChatPanel({
  project,
  place,
  opened,
  save,
}: {
  project: Project
  place: Place
  /** The writer opened it just now, so they are about to type. */
  opened?: boolean
  /** Puts what was just typed into the story. */
  save: () => void
}) {
  const app = useApp()
  const at = useMemo(() => ({ project: project.id, talk: CHAT }), [project.id])
  const { messages, busy, stage } = useConversation(at)
  const quoted = useStore(s => s.desk.quoted)
  const asked = useStore(s => s.desk.asked)
  const [text, setText] = useState('')
  const [reads, setReads] = useState(false)
  // Other questions each time the panel opens, and after every answer.
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31))
  const { end, away, jump } = useEnd(messages, project.id)
  const box = useRef<HTMLTextAreaElement>(null)
  const scene = place.scene.id

  // An answer can suggest changes to the scene, also after this panel is closed.
  useEffect(() => {
    onPage.save = save
  }, [save])

  useEffect(() => {
    // On a phone this would bring up the keyboard over half of the answer.
    if (opened && !matchMedia('(pointer: coarse)').matches) box.current?.focus()
    // Only what was true when the panel opened matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (quoted) box.current?.focus()
  }, [quoted])

  const send = useCallback(
    (question: string) => {
      if (!question.trim()) return
      ask(at, question, { about: store.getState().desk.quoted, scene })
      app(desk.quotedSet(''))
      jump()
    },
    [app, at, jump, scene],
  )

  // A question typed under the page opens this panel and gets its answer here.
  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(() => {
      app(desk.askedSet(''))
      send(asked)
    }, 0)
    return () => clearTimeout(timer)
  }, [app, asked, send])

  const clear = () => {
    stop(at)
    const talk = talkOf(at)
    if (!talk) return
    app(memory.talkRemoved({ project: project.id, id: CHAT }))
    notify('Chat cleared', () => app(memory.talkPut({ project: project.id, talk })))
  }

  const ideas = quoted
    ? [CHECK]
    : suggestions(
        project,
        place,
        seed + messages.length,
        messages.filter(m => m.from === 'you' && !m.about).map(m => m.text[0]),
        messages.length ? 2 : 3,
      )

  return (
    <SidePanel
      title="Chat"
      tools={
        <Menu
          label="Chat options"
          items={[
            {
              label: 'What your co-writer reads',
              icon: <Eye />,
              onSelect: () => setReads(true),
            },
            {
              label: 'Clear chat',
              icon: <Eraser />,
              disabled: !messages.length,
              onSelect: clear,
            },
          ]}
          trigger={
            <button
              type="button"
              aria-label="Chat options"
              className="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink coarse:h-10 coarse:w-10"
            >
              <Ellipsis className="h-[18px] w-[18px]" />
            </button>
          }
        />
      }
    >
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-2">
          {!messages.length && (
            <p className="mb-5 text-md text-ink-2">
              {projectWords(project)
                ? 'Ask me anything about your story, or tell me what to change, in a scene or in your notes. You see every change to a scene before it counts.'
                : 'Write a few lines first. Then you can ask me anything about your story.'}
            </p>
          )}
          <Conversation project={project} at={at} messages={messages} busy={busy} stage={stage} scene={scene} />
          {!busy && ideas.length > 0 && (
            <div className={cn('flex flex-col items-start gap-2', messages.length > 0 && 'mt-7')}>
              {ideas.map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-lg bg-pencil-wash px-4 py-2.5 text-left font-medium text-pencil transition-colors hover:bg-pencil-line/60"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {!busy && (
            <div className="mt-7">
              <AskSummaries project={project} />
            </div>
          )}
          {end}
        </div>

        <div className="relative shrink-0 p-3">
          {away && (
            <div className="absolute inset-x-0 bottom-full flex justify-center pb-1">
              <JumpDown onClick={jump} />
            </div>
          )}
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
            label="Your question"
            placeholder={quoted ? 'What about it?' : 'Ask, or tell me what to change'}
            quoted={quoted}
            onUnquote={() => app(desk.quotedSet(''))}
            box={box}
          />
        </div>
      </div>
      <Dialog open={reads} onClose={() => setReads(false)} title="What your co-writer reads">
        <Reads project={project} place={place} />
      </Dialog>
    </SidePanel>
  )
}
