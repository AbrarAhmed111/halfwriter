'use client'

import { useEffect } from 'react'

/** Keeps the summaries of an open story up to date. The author agreed to it. */
export function KeepSummaries({ id }: { id: string }) {
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    void import('@/memory/summaries').then(m => {
      if (!gone) stop = m.keepSummaries(id)
    })
    return () => {
      gone = true
      stop?.()
    }
  }, [id])
  return null
}
