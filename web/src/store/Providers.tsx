'use client'

import { LazyMotion, MotionConfig } from 'framer-motion'
import { ReactNode, useEffect, useState } from 'react'
import { Provider } from 'react-redux'
import { desk, type Prefs } from './deskSlice'
import { keyKeeper } from './keyKeeper'
import created from './store'
import { readSaved, STORAGE_KEY } from '@/utils/storage'
import { lookOf, onDevice } from '@/utils/theme'

const motion = () => import('@/components/ui/motion').then(m => m.default)

const Providers = ({ children }: { children: ReactNode }) => {
  // Hot reload re-creates the store module. Holding the first one keeps the
  // open manuscript instead of swapping in a store that was never hydrated.
  const [store] = useState(() => created)

  useEffect(() => {
    // The stories themselves are opened by the desk pages, in keep.ts.
    store.dispatch(desk.prefsRestored(readSaved<{ prefs?: Prefs }>(STORAGE_KEY)?.prefs))
    const stopKeeper = keyKeeper.start()
    const paint = () => {
      const look = lookOf(store.getState().desk.prefs.theme)
      const root = document.documentElement
      if (look === root.dataset.theme) return
      // Swap every colour at once instead of letting each element fade on its own.
      root.classList.add('swapping')
      root.dataset.theme = look
      void root.offsetHeight
      requestAnimationFrame(() => root.classList.remove('swapping'))
    }
    const unsubscribe = store.subscribe(paint)
    const unheard = onDevice(paint)
    return () => {
      unsubscribe()
      unheard()
      stopKeeper()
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
