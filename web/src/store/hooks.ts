'use client'

import { useParams } from 'next/navigation'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from './store'

export const useApp = useDispatch.withTypes<AppDispatch>()
export const useStore = useSelector.withTypes<RootState>()

export const usePrefs = () => useStore(s => s.desk.prefs)

/** The project named in the URL. Pages under /projects/[id] always have one. */
export function useProject() {
  const { id } = useParams<{ id: string }>()
  return useStore(s => s.library.projects[id])
}
