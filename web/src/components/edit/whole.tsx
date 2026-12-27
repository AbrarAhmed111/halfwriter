'use client'

import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { KindTag } from '@/components/ui/kind-tag'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { wordingOf } from '@/edit/apply'
import { bare } from '@/edit/format'
import type { EditSession } from '@/edit/types'
import { locate } from '@/utils/text'
import type { Project } from '@/utils/types'
import { rich } from './rich'

/** Every paragraph as the co-writer would have it. What the author refused or changed since stays theirs. */
export function wholeOf(doc: EditSession): { scene: string; id: string; text: string; new: boolean }[] {
  const byId = new Map(doc.paras.map(p => [p.id, p]))
  const starts = new Map(doc.changes.map(c => [c.paras[0], c]))
  const inside = new Set(doc.changes.flatMap(c => c.paras.slice(1)))
  return doc.paras.flatMap(p => {
    const change = starts.get(p.id)
    if (change) {
      const was = change.paras.map(id => byId.get(id)!.text)
      const theirs = change.state === 'open' || change.state === 'kept'
      return (theirs ? wordingOf(change, was) : was).map((text, i) => ({ scene: p.scene, id: `${p.id}-${i}`, text, new: theirs }))
    }
    return inside.has(p.id) ? [] : [{ scene: p.scene, id: p.id, text: p.text, new: false }]
  })
}

/** The complete improved text, to read as readers would. The story stays as it is until the author takes it over. */
export function Whole({ project, doc, open, warned, busy, onUse, onShow }: {
  project: Project
  doc: EditSession
  /** Suggestions without an answer, and how many of them come with a warning. */
  open: number
  warned: number
  busy: boolean
  onUse: () => void
  /** Opens one change beside the original. */
  onShow: (change: string) => void
}) {
  const all = wholeOf(doc)
  const reasons = doc.changes.filter(c => c.state === 'open' && c.why)
  const copy = () => navigator.clipboard.writeText(all.map(p => bare(p.text)).join('\n\n')).then(() => notifyDone('The new version is copied'), () => notifyOops('Your browser didn’t let me copy that'))
  return (
    <section aria-label="The new version">
      <div className="flex flex-wrap items-center gap-2 pb-2">
        {open > 0 && <Button size="sm" look="primary" disabled={busy} onClick={onUse}>Use this version</Button>}
        <Button size="sm" onClick={copy}><Copy className="h-4 w-4" /> Copy</Button>
        <p className="min-w-0 flex-1 basis-56 text-sm text-ink-3">
          {open > 0 ? 'Your story stays as it is until you use this.' : 'This is how it reads now.'}
          {warned > 0 && ` ${warned} ${warned === 1 ? 'change has a warning. It is' : 'changes have a warning. They are'} in this text, but only taken over one by one under Changes.`}
        </p>
      </div>
      {all.map((p, i) => {
        const scene = i > 0 && all[i - 1].scene !== p.scene && locate(project, p.scene)?.scene.title
        return (
          <div key={p.id}>
            {scene && <h2 className="mb-3 mt-10 text-lg font-bold">{scene}</h2>}
            <p className="my-4 max-w-[68ch] text-[1.125rem] leading-[1.75]">{rich(p.text)}</p>
          </div>
        )
      })}
      {reasons.length > 0 && (
        <section className="mt-12 border-t border-line pt-6">
          <h2 className="text-lg font-bold tracking-tight">What is different, and why</h2>
          <ul className="mt-2 divide-y divide-line">
            {reasons.map(c => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <KindTag kind={c.kind} />
                <span className="min-w-0 flex-1 basis-56 text-ink-2">{c.why}</span>
                <Button size="sm" look="quiet" onClick={() => onShow(c.id)}>Show</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}
