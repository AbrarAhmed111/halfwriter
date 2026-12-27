'use client'

import { Check, Copy, Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useGo } from '@/components/shell/useGo'
import { Button } from '@/components/ui/button'
import { notifyOops } from '@/components/ui/toast'
import { proseOf } from '@/memory/draft'
import { cn, countWords, locate, num } from '@/utils/text'
import type { Message, Project } from '@/utils/types'
import { said, untagged } from './said'

/** New text for the book, as it would read there. It becomes part of the story when the author says so. */
export function DraftCard({ project, message, busy, onKeep }: { project: Project; message: Message; busy: boolean; onKeep: () => void }) {
  const go = useGo(project.id)
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  const draft = message.draft!
  const text = proseOf(message.text)
  const at = locate(project, draft.scene)
  if (!text.length) return null
  const chapter = at?.chapterNo ?? draft.chapter
  const kept = draft.state === 'kept'

  const copy = () =>
    navigator.clipboard.writeText(untagged(text.join('\n\n')).replace(/(?<![\w*])\*(\S(?:[^*\n]*[^\s*])?)\*(?![\w*])/g, '$1')).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2_000)
    }, () => notifyOops('Your browser didn’t let me copy that'))

  return (
    <section aria-label={`Draft for chapter ${chapter}`} className="rounded-lg border border-line px-4 py-3">
      <h3 className="text-sm font-semibold">Draft for chapter {chapter}</h3>
      <p className="tnum mt-0.5 text-sm text-ink-3">
        {busy ? 'Writing. ' : ''}{num(countWords(text.join(' ')))} words. {kept ? 'In your story.' : 'Not in your story yet.'}
      </p>
      <div className="mt-3 max-w-[68ch] space-y-3 text-md">
        {text.map((p, i) => <p key={i} className={cn('break-words', busy && i === text.length - 1 && 'pencil-caret')}>{said(p)}</p>)}
      </div>
      {!busy && draft.warning && !kept && (
        <p className="mt-3 flex gap-2 text-sm text-draft"><TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> {draft.warning}</p>
      )}
      {!busy && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {kept ? (
            at && <Button size="sm" onClick={() => go(draft.scene, untagged(text[0]).replace(/\*/g, '').slice(0, 80))}>Show me</Button>
          ) : (
            <Button size="sm" look="primary" onClick={onKeep}><Plus aria-hidden className="h-4 w-4" /> Add to chapter {chapter}</Button>
          )}
          <Button size="sm" onClick={copy}>
            {copied ? <Check aria-hidden className="h-4 w-4 text-good" /> : <Copy aria-hidden className="h-4 w-4" />} {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      )}
    </section>
  )
}
