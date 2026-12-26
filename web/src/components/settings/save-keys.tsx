'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { notifyDone, notifyOops } from '@/components/ui/toast'
import { useStore } from '@/store/hooks'
import { keys } from '@/store/keys'
import store from '@/store/store'
import { browserKeys, type Ais } from '@/utils/ais'
import { LEFT_KEYS_KEY, readSaved, writeSaved } from '@/utils/storage'
import { cn } from '@/utils/text'

const keysLeftHere = () => readSaved<string[]>(LEFT_KEYS_KEY) ?? []

/** The ids of browser keys the writer hasn't chosen to keep here. */
export const keysToOffer = (ais: Ais, left: string[]) =>
  browserKeys(ais)
    .map(({ key }) => key.id)
    .filter(id => !left.includes(id))

/** What to tell the writer after saving these keys. Null when there is nothing true to say. */
export function howItWent({
  ids,
  already,
  isStill,
  ais,
}: {
  ids: string[]
  /** Those the account had before, under another id. */
  already: string[]
  /** The writer who asked is still here. */
  isStill: boolean
  ais: Ais
}) {
  if (!isStill) return null
  const asked = Object.values(ais).flatMap(({ keys }) => keys.filter(k => ids.includes(k.id)))
  if (asked.some(k => !k.saved)) return 'failed'
  // With neither, the writer removed the keys on the way.
  return asked.length || already.length ? 'done' : null
}

/** How long a failed save may take to find out whether it worked after all. */
const DOUBT = 2_000

// Outside the card, because it is on two pages and a writer can walk between them mid-save.
// The next writer must not see it, so it only counts while the one who asked is here.
let saving: { ids: string[]; isStill: () => boolean } | undefined
const idsSaving = () => (saving?.isStill() ? saving.ids : undefined)
// What went wrong last, shown until the next try. A toast alone is easy to miss.
let problem: { text: string; ids: string[]; isStill: () => boolean } | undefined
const problemNow = () => (problem?.isStill() ? problem : undefined)
const watchers = new Set<() => void>()
const watch = (watcher: () => void) => {
  watchers.add(watcher)
  return () => void watchers.delete(watcher)
}
function setSaving(next: typeof saving) {
  saving = next
  if (next) problem = undefined
  watchers.forEach(watcher => watcher())
}

async function save(ids: string[]) {
  if (idsSaving()) return
  const isStill = keys.stay()
  const mine = { ids, isStill }
  setSaving(mine)
  const { ok, already } = await keys.saveBrowserKeys(ids)
  // Only the reply may have been lost. The account's list, already on its way, shows it.
  if (!ok && isStill())
    await Promise.race([keys.refresh(), new Promise(done => setTimeout(done, DOUBT))])
  const one = ids.length === 1
  const result = howItWent({ ids, already, isStill: isStill(), ais: store.getState().ais })
  const text = `We couldn’t save ${one ? 'your key' : 'all your keys'}. Try again.`
  if (saving === mine) {
    if (result === 'failed') problem = { text, ids, isStill }
    setSaving(undefined)
  }
  if (result === 'done')
    notifyDone(one ? 'Your key is in your account' : 'Your keys are in your account')
  if (result === 'failed') notifyOops(text)
}

/** Offers to move this browser's keys to the account. Shown only to a signed-in writer. */
export function SaveKeys({ className }: { className?: string }) {
  const mine = useStore(s => s.ais)
  const [left, setLeft] = useState(keysLeftHere)
  const busy = useSyncExternalStore(watch, idsSaving, () => undefined)
  const failed = useSyncExternalStore(watch, problemNow, () => undefined)

  useEffect(() => {
    // The writer may have answered in another tab.
    const follow = (e: StorageEvent) => {
      if (e.key === LEFT_KEYS_KEY) setLeft(keysLeftHere())
    }
    window.addEventListener('storage', follow)
    return () => window.removeEventListener('storage', follow)
  }, [])

  // Keys leave the browser one by one, and the words shouldn't change on the way.
  const ids = busy ?? keysToOffer(mine, left)
  if (!ids.length) return null
  const one = ids.length === 1

  const leave = () => {
    const all = browserKeys(mine).map(({ key }) => key.id)
    writeSaved(LEFT_KEYS_KEY, all)
    setLeft(all)
  }

  return (
    <section className={cn('flex flex-wrap items-center justify-between gap-4', className)}>
      <div>
        <p className="text-md font-semibold">
          Save your {one ? 'key' : 'keys'} to your account?
        </p>
        <p className="text-ink-2">
          {one ? 'It’ll' : 'They’ll'} be encrypted, and ready on any device you sign in on.
        </p>
        {failed?.ids.some(id => ids.includes(id)) && (
          <p role="alert" className="mt-2 text-sm text-proof">
            {failed.text}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" busy={Boolean(busy)} onClick={() => save(ids)}>
          {busy ? 'Saving' : 'Save to my account'}
        </Button>
        <Button look="quiet" disabled={Boolean(busy)} onClick={leave}>
          Keep here
        </Button>
      </div>
    </section>
  )
}
