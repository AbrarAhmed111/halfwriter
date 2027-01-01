'use client'

import { useEffect } from 'react'
import { Dialog } from '@/components/ui/overlay'
import { useUser } from '@/lib/useUser'
import { usePrefs, useStore } from '@/store/hooks'
import { aiOf, usableOf } from '@/utils/ais'
import { AiChoices } from './ai-choices'
import { AiRow } from './ai-row'
import { closeAsk } from './connect'

/** Connects an AI on top of whatever the writer was doing, and closes as soon as one is there. */
export function ConnectAi() {
  const open = useStore(s => s.desk.connecting)
  const { localOnly } = usePrefs()
  const connected = useStore(s => usableOf(s.ais, [], localOnly).length > 0)
  const user = useUser()

  useEffect(() => {
    if (open && connected) closeAsk(true)
  }, [open, connected])

  return (
    <Dialog
      open={open}
      onClose={() => open && closeAsk(false)}
      title="Connect an AI"
      className="w-[min(34rem,calc(100vw-2rem))]"
    >
      <p className="max-w-[56ch] text-md text-ink-2">
        {localOnly
          ? 'You keep your writing away from online AIs, so your co-writer needs one that runs on your computer.'
          : 'Your co-writer thinks with an AI you choose. HalfWriter is free, so you only pay the AI company, if anything.'}
      </p>
      <div className="mt-5">
        <AiChoices only={id => !localOnly || Boolean(aiOf(id).start)}>
          {id => <AiRow ai={aiOf(id)} blocked={false} inUse={false} onUse={() => {}} />}
        </AiChoices>
      </div>
      <p className="mt-5 border-t border-line pt-4 text-ink-2">
        {user
          ? 'Your key is encrypted and saved to your account.'
          : 'Your key is kept in this browser.'}{' '}
        You can change or remove it in Settings.
      </p>
    </Dialog>
  )
}
