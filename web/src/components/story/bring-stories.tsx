'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { bringStrays, strayStories } from '@/store/keep'
import { LEFT_KEY, readSaved, writeSaved } from '@/utils/storage'

/** Offers to move stories written before signing in. Shown only to a signed-in writer. */
export function BringStories() {
  const [ids, setIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const left = readSaved<string[]>(LEFT_KEY) ?? []
    void strayStories().then(all => setIds(all.map(s => s.id).filter(id => !left.includes(id))))
  }, [])

  if (!ids.length) return null
  const one = ids.length === 1

  const bring = async () => {
    setBusy(true)
    const ok = await bringStrays()
    setBusy(false)
    if (!ok) return notifyOops('We couldn’t reach your account. Try again.')
    setIds([])
    notifyDone(one ? 'Your story is in your account' : 'Your stories are in your account')
  }
  const leave = () => {
    writeSaved(LEFT_KEY, [...(readSaved<string[]>(LEFT_KEY) ?? []), ...ids])
    setIds([])
  }

  return (
    <section className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-paper p-5 shadow-sheet sm:px-8">
      <div>
        <p className="text-md font-semibold">
          {one ? 'A story' : `${ids.length} stories`} in this browser {one ? 'isn’t' : 'aren’t'} in
          your account
        </p>
        <p className="text-ink-2">Written here before you signed in.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" busy={busy} onClick={bring}>
          {busy ? 'Moving' : 'Move to my account'}
        </Button>
        <Button look="quiet" disabled={busy} onClick={leave}>
          Leave here
        </Button>
      </div>
    </section>
  )
}
