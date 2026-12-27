'use client'

import { useEffect, useState } from 'react'
import type { Project } from '@/utils/types'

/** Something counted from the story, once the page is on screen. The last count stays while a new one is made. */
export function useCounted<T>(project: Project, count: (project: Project) => Promise<T>) {
  const [counted, setCounted] = useState<T>()
  const { parts, entities } = project
  useEffect(() => {
    let wanted = true
    count(project)
      .then(result => wanted && setCounted(result))
      .catch(error => console.error('The story could not be counted:', error))
    return () => void (wanted = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Nothing else in the story changes a count.
  }, [parts, entities, count])
  return counted
}
