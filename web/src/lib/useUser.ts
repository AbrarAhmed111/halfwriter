'use client'

import type { User } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'

/** The signed-in writer, null when signed out, undefined until that is known. */
export function useUser() {
  const [user, setUser] = useState<User | null>()
  useEffect(() => {
    let left = false
    let stop = () => {}
    // Every page asks who is here, and this client is bigger than most pages,
    // so it loads once the page is already on screen.
    import('./supabaseClient').then(({ supabase }) => {
      if (left) return
      const { data } = supabase.auth.onAuthStateChange((_event, session) =>
        setUser(session?.user ?? null),
      )
      stop = () => data.subscription.unsubscribe()
    })
    return () => {
      left = true
      stop()
    }
  }, [])
  return user
}
