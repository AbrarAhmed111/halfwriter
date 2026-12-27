'use client'

import { useEffect } from 'react'

/** Keeps the record of an open story level with its pages. The author agreed to it. */
export function KeepReads({ id }: { id: string }) {
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    void import('@/ledger/run').then(m => {
      if (!gone) stop = m.keepReads(id)
    })
    return () => {
      gone = true
      stop?.()
    }
  }, [id])
  return null
}
