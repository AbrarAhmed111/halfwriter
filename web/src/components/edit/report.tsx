'use client'

import { CircleHelp } from 'lucide-react'
import type { EditSession, Note } from '@/edit/types'
import { KindTag } from '@/components/ui/kind-tag'

const areas: Record<string, string> = {
  strength: 'Strength', language: 'Language', wording: 'Wording', repetition: 'Repetition', dialogue: 'Dialogue',
  pacing: 'Pacing', tone: 'Tone', clarity: 'Clarity', continuity: 'Continuity', structure: 'Structure',
  character: 'People', tension: 'Tension',
}
const order: Note['kind'][] = ['good', 'mistake', 'craft', 'taste']

/** What the editor thinks of the passage, apart from single changes. Mistakes, craft and taste are kept apart. */
export function Report({ doc, onShow }: { doc: EditSession; onShow: (para: string) => void }) {
  if (!doc.notes.length && !doc.flags.length) return null
  const notes = doc.mode === 'develop' ? doc.notes : [...doc.notes].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  return (
    <section aria-label="Report" className="mb-10 space-y-8">
      {doc.flags.length > 0 && (
        <div>
          <h2 className="text-lg font-bold">Questions for you</h2>
          <ul className="mt-3 space-y-2">
            {doc.flags.map(f => (
              <li key={f.text} className="flex gap-3 rounded-xl bg-draft-wash px-5 py-3.5">
                <CircleHelp aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-draft" />
                <span>
                  {f.text}{' '}
                  {f.para && <Where onClick={() => onShow(f.para!)} />}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {notes.length > 0 && (
        <div>
          <h2 className="text-lg font-bold">What your editor thinks</h2>
          <ul className="mt-3 divide-y divide-line">
            {notes.map(n => (
              <li key={n.text} className="py-4">
                <p className="flex flex-wrap items-center gap-3 font-semibold">
                  {areas[n.area] ?? 'Wording'} <KindTag kind={n.kind} />
                </p>
                {n.quote && <blockquote className="mt-2 border-l-2 border-line-strong pl-4 text-ink-2">{n.quote}</blockquote>}
                <p className="mt-2 max-w-[70ch]">{n.text} {n.para && <Where onClick={() => onShow(n.para!)} />}</p>
                {n.idea && <p className="mt-2 max-w-[70ch] text-ink-2"><span className="font-semibold">To think about:</span> {n.idea}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

const Where = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} className="whitespace-nowrap font-semibold text-pencil hover:underline">
    Show me
  </button>
)
