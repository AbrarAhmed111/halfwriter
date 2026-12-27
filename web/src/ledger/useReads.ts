import { useEffect } from 'react'
import { useStore } from '@/store/hooks'
import { loadReads } from './run'
import type { Reads } from './types'

const NONE: Reads = {}

/** What an AI has read of a story so far. Fetched when somebody first needs it. */
export function useReads(project: string): Reads {
  const owner = useStore(s => s.memory.owner)
  const reads = useStore(s => s.reads.of[project])
  useEffect(() => {
    if (owner !== undefined && !reads) loadReads(project).catch(error => console.error('What was read of the story couldn’t be fetched:', error))
  }, [owner, project, reads])
  return reads ?? NONE
}
