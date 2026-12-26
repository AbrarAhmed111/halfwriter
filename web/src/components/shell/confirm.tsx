'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { LinkButton } from '@/components/ui/button'
import { notifyDone } from '@/components/ui/toast'
import { supabase } from '@/lib/supabaseClient'
import { AuthShell } from './auth'

/** Where the link in the confirmation email lands. The client reads the session from the URL. */
export function ConfirmPage() {
  const router = useRouter()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let left = false
    const finish = async () => {
      const { error } = await supabase.auth.initialize()
      const { data } = await supabase.auth.getSession()
      if (left) return
      if (error || !data.session) return setFailed(true)
      notifyDone('Your email is confirmed')
      router.replace('/projects')
    }
    finish()
    return () => {
      left = true
    }
  }, [router])

  return (
    <AuthShell
      line={
        failed
          ? 'The key turned, but the lock didn’t.'
          : 'She broke the seal and held the letter to the light.'
      }
      open={failed ? 10 : 60}
    >
      {failed ? (
        <div role="alert">
          <h1 className="text-3xl font-bold tracking-tight">
            This link didn’t work
          </h1>
          <p className="mt-2 text-md text-ink-2">
            It may be too old, or already used. Try signing in. If your email
            still needs confirming, we can send you a new link from there.
          </p>
          <LinkButton
            href="/signin"
            look="primary"
            size="lg"
            className="mt-7 w-full"
          >
            Sign in
          </LinkButton>
        </div>
      ) : (
        <div role="status">
          <h1 className="text-3xl font-bold tracking-tight">
            Confirming your email
          </h1>
          <p className="mt-2 text-md text-ink-2">This only takes a moment.</p>
        </div>
      )}
    </AuthShell>
  )
}
