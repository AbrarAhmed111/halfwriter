'use client'

import { useCallback } from 'react'
import { desk } from '@/store/deskSlice'
import { useApp } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { usePlace, useRouter } from './nav'

/** Opens a scene in the editor, optionally at a passage. */
export function useGo(project: string) {
  const app = useApp()
  const router = useRouter()
  const path = usePlace()
  return useCallback(
    (scene: string, text = '') => {
      app(library.projectEdited({ project, change: { current: scene } }))
      app(desk.jumpSet(text ? { scene, text } : null))
      app(desk.drawerSet(false))
      const target = `/projects/${project}/write`
      if (path !== target) router.push(target)
    },
    [app, path, project, router],
  )
}
