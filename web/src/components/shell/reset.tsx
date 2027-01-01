'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Button, LinkButton } from '@/components/ui/button'
import { notifyDone } from '@/components/ui/toast'
import { authMessage, looksLikeEmail, resetUrl } from '@/lib/auth'
import { supabase } from '@/lib/supabaseClient'
import { AuthShell, Field } from './auth'

/** A new heading after the form that had the focus is gone, so screen readers go on from there. */
function Heading({ children, here }: { children: string; here?: boolean }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (here) title.current?.focus()
  }, [here])
  return (
    <h1 ref={title} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
      {children}
    </h1>
  )
}

/** Before the page has loaded, the browser would send a form itself and put its words in the address. */
function useLoaded() {
  const [loaded, setLoaded] = useState(false)
  useEffect(() => setLoaded(true), [])
  return loaded
}

/** Asks for a link to choose a new password. */
export function ForgotPage() {
  const loaded = useLoaded()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)

  const send = async () => {
    setTries(n => n + 1)
    const to = email.trim()
    if (!looksLikeEmail(to)) return setError('Enter an email address, like name@example.com.')
    setError('')
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(to, { redirectTo: resetUrl() })
    setBusy(false)
    if (error) return setError(authMessage(error))
    if (sent) notifyDone('We sent a new link')
    setSent(true)
  }

  if (sent)
    return (
      <AuthShell line="A letter was already on its way." open={42}>
        <Heading here>Check your email</Heading>
        <p className="mt-2 text-md text-ink-2">
          If there is an account for{' '}
          <strong className="break-words font-semibold text-ink">{email.trim()}</strong>, a link to
          choose a new password is on its way.
        </p>
        <p className="mt-3 text-ink-2">
          Nothing there? Look in your spam folder. If you signed up with Google, go back and continue
          with Google instead.
        </p>
        {error && (
          <p key={tries} role="alert" className="nudge mt-5 text-sm text-proof">
            {error}
          </p>
        )}
        <div className="mt-7 flex flex-wrap gap-2">
          <Button look="primary" size="lg" busy={busy} onClick={() => void send()}>
            Send a new link
          </Button>
          <Button look="quiet" size="lg" onClick={() => setSent(false)}>
            Use another email
          </Button>
        </div>
      </AuthShell>
    )

  return (
    <AuthShell line="“I had a key,” she said. “Once.”" open={looksLikeEmail(email.trim()) ? 60 : 42}>
      <Heading>Forgot your password?</Heading>
      <p className="mt-2 text-md text-ink-2">
        Enter the email you signed up with. We’ll send you a link to choose a new one.
      </p>
      <form
        noValidate
        method="post"
        className="mt-8 space-y-4"
        onSubmit={e => {
          e.preventDefault()
          void send()
        }}
      >
        <Field
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          error={error}
          tries={tries}
        />
        <Button type="submit" look="primary" size="lg" className="w-full" busy={busy} disabled={!loaded}>
          Send me a link
        </Button>
      </form>
      <p className="mt-6 text-ink-2">
        Remembered it?{' '}
        <Link href="/signin" className="font-semibold text-pencil hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

/** Where the link in that email lands. The client reads the session from the address. */
export function ResetPage() {
  const router = useRouter()
  const [state, setState] = useState<'opening' | 'ready' | 'failed'>('opening')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let left = false
    const open = async () => {
      const { error } = await supabase.auth.initialize()
      const { data } = await supabase.auth.getSession()
      if (!left) setState(error || !data.session ? 'failed' : 'ready')
    }
    void open()
    return () => {
      left = true
    }
  }, [])

  const save = async (password: string) => {
    setTries(n => n + 1)
    if (password.length < 8) return setError('Use at least 8 characters.')
    setError('')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(authMessage(error))
    notifyDone('Your password is changed')
    router.replace('/projects')
  }

  if (state === 'failed')
    return (
      <AuthShell line="The key turned, but the lock didn’t." open={10}>
        <div role="alert">
          <Heading>This link didn’t work</Heading>
          <p className="mt-2 text-md text-ink-2">
            It may be too old, or already used. Ask for a new one and open it on this device.
          </p>
        </div>
        <LinkButton href="/forgot" look="primary" size="lg" className="mt-7 w-full">
          Send me a new link
        </LinkButton>
      </AuthShell>
    )

  if (state === 'opening')
    return (
      <AuthShell line="She broke the seal and held the letter to the light." open={42}>
        <div role="status">
          <Heading>Opening your link</Heading>
          <p className="mt-2 text-md text-ink-2">This only takes a moment.</p>
        </div>
      </AuthShell>
    )

  return (
    <AuthShell line="“Choose a word. Tell nobody.”" open={78}>
      <Heading>Choose a new password</Heading>
      <p className="mt-2 text-md text-ink-2">You’re signed in with it from now on.</p>
      <form
        noValidate
        method="post"
        className="mt-8 space-y-4"
        onSubmit={e => {
          e.preventDefault()
          void save(String(new FormData(e.currentTarget).get('password')))
        }}
      >
        <Field
          name="password"
          label="New password"
          type="password"
          autoComplete="new-password"
          error={error}
          tries={tries}
        />
        <Button type="submit" look="primary" size="lg" className="w-full" busy={busy}>
          Save my password
        </Button>
      </form>
    </AuthShell>
  )
}
