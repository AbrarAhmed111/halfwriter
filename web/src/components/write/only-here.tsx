'use client'

import Link from 'next/link'
import { X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { LinkButton } from '@/components/ui/button'
import { IconButton } from '@/components/ui/tip'
import { readSaved, SAMPLE, WARNED_KEY, writeSaved } from '@/utils/storage'
import { projectWords } from '@/utils/text'
import type { Project } from '@/utils/types'

/** Words after which losing a story would hurt. */
const ENOUGH = 500

const Strip = ({ children, onClose }: { children: ReactNode; onClose: () => void }) => (
  <section aria-label="Good to know" className="mx-3 mb-1 flex shrink-0 items-start gap-2 rounded-xl bg-desk-soft py-2.5 pl-4 pr-2 sm:mx-4">
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 py-1">{children}</div>
    <IconButton label="Close" onClick={onClose}>
      <X />
    </IconButton>
  </section>
)

/** Above the page: what a writer should know about where this story is. Each is said once. */
export function OnlyHere({ project, signedOut }: { project: Project; signedOut: boolean }) {
  const sample = project.id === SAMPLE
  const key = sample ? `${WARNED_KEY}-${SAMPLE}` : WARNED_KEY
  const [told, setTold] = useState(() => Boolean(readSaved(key)))
  const close = () => {
    writeSaved(key, true)
    setTold(true)
  }
  const to = (page: string) => `/projects/${project.id}/${page}`
  if (told) return null
  if (sample)
    return (
      <Strip onClose={close}>
        <p className="min-w-0 max-sm:basis-full">This is a sample story. Change what you like, and look around:</p>
        {[
          ['What doesn’t match', 'continuity'],
          ['Who knows what', 'continuity?view=knowledge'],
          ['Timeline', 'timeline'],
          ['Talk to Wren', 'meet?who=wren'],
        ].map(([label, page]) => (
          <Link key={page} href={to(page)} className="font-semibold text-pencil hover:underline coarse:py-2">
            {label}
          </Link>
        ))}
      </Strip>
    )
  if (!signedOut || projectWords(project) < ENOUGH) return null
  return (
    <Strip onClose={close}>
      <p className="min-w-0 flex-1 basis-64">
        <strong className="font-semibold">This story is only in this browser.</strong> Clearing the browser’s data deletes it.
      </p>
      <span className="flex gap-2">
        <LinkButton size="sm" look="primary" href="/signin">
          Sign in to keep it
        </LinkButton>
        <LinkButton size="sm" href={to('export')}>
          Download a copy
        </LinkButton>
      </span>
    </Strip>
  )
}
