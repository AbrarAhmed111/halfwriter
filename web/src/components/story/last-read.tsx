'use client'

import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { AiMark } from '@/components/ui/ai-mark'
import type { Run } from '@/store/memorySlice'
import type { AiId } from '@/utils/ais'
import { actions } from '@/utils/cowriter'
import { ago, cn, num } from '@/utils/text'

const jobs: Record<string, string> = {
  chat: 'Answered a question',
  plan: 'Planned with you',
  lines: 'Wrote the next lines',
  draft: 'Wrote a draft',
  check: 'Checked a passage',
  conflicts: 'Checked your story',
  review: 'Read your book as an editor',
  summary: 'Summed up a chapter',
  scene: 'Read a scene',
  notice: 'Looked for changes to your notes',
  verify: 'Checked an edit',
  meet: 'Spoke as a character',
  read: 'Read your story',
  bible: 'Read a story bible',
  match: 'Matched names',
  veil: 'Looked for secrets', sift: 'Sorted a story bible',
  compare: 'Compared something new with your story',
  told: 'Looked at what you told it',
  ...Object.fromEntries(actions.map(a => [a.id, a.label])),
}
const reasons: Record<string, string> = {
  room: 'Less relevant, and the space was full',
  repeat: 'Says the same as something above',
}

/** One answer: what the co-writer was given of the story, why, and what it took. */
export function LastRead({ run, start }: { run: Run; start?: boolean }) {
  const [open, setOpen] = useState(Boolean(start))
  return (
    <div className="border-b border-line py-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-center gap-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{jobs[run.job] ?? run.job}</span>
          <span className="tnum block text-sm text-ink-3">
            {[
              ago(run.at),
              run.outcome === 'stopped' && 'stopped, so this is an estimate',
              run.outcome === 'broken' && 'broke off, so this is an estimate',
              `${num(run.input)} tokens read`,
              run.cached > 0 && `${num(run.cached)} of them reused`,
              `${num(run.output)} written`,
              run.cost !== null && `$${run.cost.toFixed(run.cost < 0.1 ? 4 : 2)}`,
            ].filter(Boolean).join(', ')}
          </span>
        </span>
        <AiMark made={{ provider: run.provider as AiId, model: run.model }} />
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="pop-in mt-3 rounded-lg bg-desk-soft p-4 text-sm">
          {run.sent.length > 0 && (
            <p className="tnum mb-2 text-ink-2">
              Used {num(run.context)} of the {num(run.budget)} tokens set aside for your story in this kind of work.
              {run.saved > 0 && ` Sending all of it would have taken about ${num(run.saved)} more.`}
            </p>
          )}
          <ul className="space-y-1.5">
            {run.sent.map(s => (
              <li key={s.id} className="flex gap-3">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{s.name}</span>
                  {s.short && <span className="text-ink-3"> (shortened)</span>}
                  {s.why && <span className="block text-ink-3">{s.why}</span>}
                </span>
                <span className="tnum shrink-0 text-ink-3">{num(s.tokens)}</span>
              </li>
            ))}
          </ul>
          {run.left.length > 0 && (
            <>
              <p className="mb-1.5 mt-4 font-semibold">Left out</p>
              <ul className="space-y-1.5 text-ink-3">
                {run.left.map(l => (
                  <li key={l.id}>
                    {l.name}
                    <span className="block">{reasons[l.why] ?? l.why}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!run.sent.length && <p className="text-ink-3">It needed nothing else from your story.</p>}
        </div>
      )}
    </div>
  )
}
