'use client'

import { LazyMotion, MotionConfig } from 'framer-motion'
import { ReactNode, useEffect, useState } from 'react'
import { Provider } from 'react-redux'
import { ais, cleaned } from './aisSlice'
import { desk, type Prefs } from './deskSlice'
import created from './store'
import { AIS_KEY, readSaved, STORAGE_KEY, writeSaved } from '@/utils/storage'

const motion = () => import('@/components/ui/motion').then(m => m.default)

const Providers = ({ children }: { children: ReactNode }) => {
  // Hot reload re-creates the store module. Holding the first one keeps the
  // open manuscript instead of swapping in a store that was never hydrated.
  const [store] = useState(() => created)

  useEffect(() => {
    // The stories themselves are opened by the desk pages, in keep.ts.
    store.dispatch(desk.prefsRestored(readSaved<{ prefs?: Prefs }>(STORAGE_KEY)?.prefs))
    const openKeys = () => store.dispatch(ais.restored(cleaned(readSaved(AIS_KEY))))
    openKeys()
    // A key removed in one tab must not come back from another.
    const follow = (e: StorageEvent) => {
      if (e.key === AIS_KEY) openKeys()
    }
    window.addEventListener('storage', follow)
    let kept = store.getState().ais
    const unsubscribe = store.subscribe(() => {
      const next = store.getState()
      if (next.ais !== kept) {
        kept = next.ais
        writeSaved(AIS_KEY, kept)
      }
      const root = document.documentElement
      if (next.desk.prefs.theme !== root.dataset.theme) {
        // Swap every colour at once instead of letting each element fade on its own.
        root.classList.add('swapping')
        root.dataset.theme = next.desk.prefs.theme
        void root.offsetHeight
        requestAnimationFrame(() => root.classList.remove('swapping'))
      }
    })
    return () => {
      unsubscribe()
      window.removeEventListener('storage', follow)
    }
  }, [store])

  return (
    <Provider store={store}>
      <LazyMotion features={motion}>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </LazyMotion>
    </Provider>
  )
}

export default Providers
