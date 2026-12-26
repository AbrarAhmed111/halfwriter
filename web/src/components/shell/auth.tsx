'use client'

import { LoaderCircle } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, LinkButton } from '@/components/ui/button'
import { Tick } from '@/components/ui/done'
import { notifyDone } from '@/components/ui/toast'
import { authMessage, confirmUrl } from '@/lib/auth'
import { supabase } from '@/lib/supabaseClient'
import { useUser } from '@/lib/useUser'
import { cn } from '@/utils/text'
import { Logo } from './logo'

const copy = {
  in: {
    title: 'Welcome back',
    lead: 'Your story is where you left it.',
    action: 'Sign in',
    busy: 'Signing in',
    done: 'You’re in',
    other: 'New here?',
    link: 'Create an account',
    href: '/signup',
  },
  up: {
    title: 'Create your account',
    lead: 'It’s free, and lets you write on any device.',
    action: 'Create account',
    busy: 'Creating account',
    done: 'Welcome to HalfWriter',
    other: 'Already have an account?',
    link: 'Sign in',
    href: '/signin',
  },
}

export function AuthPage({ kind }: { kind: 'in' | 'up' }) {
  const router = useRouter()
  const text = copy[kind]
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [tries, setTries] = useState(0)
  const [step, setStep] = useState<'action' | 'busy' | 'google' | 'done'>('action')
  const [unconfirmed, setUnconfirmed] = useState('')
  const user = useUser()
  // Before the page has loaded, the browser would send the form itself and put
  // the password in the address. Nothing can be sent until we can do it properly.
  const [loaded, setLoaded] = useState(false)
  useEffect(() => setLoaded(true), [])

  // Also runs when the email is confirmed in another tab of this browser.
  useEffect(() => {
    if (!user) return
    setStep('done')
    router.replace('/projects')
  }, [user, router])

  // Google puts the session, or what went wrong, in the address it returns to.
  useEffect(() => {
    if (!/[#&](access_token|error)=/.test(window.location.hash)) return
    let left = false
    setStep('google')
    supabase.auth.initialize().then(({ error }) => {
      // With a session, the effect above opens the next page.
      if (left || !error) return
      setStep('action')
      setErrors({ form: authMessage(error) })
      setTries(n => n + 1)
      // Reloading should not bring the same error back.
      window.history.replaceState(null, '', window.location.pathname)
    })
    return () => {
      left = true
    }
  }, [])

  // Going back from Google can restore this page as it was left, still busy.
  useEffect(() => {
    const wake = (e: PageTransitionEvent) => {
      if (e.persisted) setStep('action')
    }
    window.addEventListener('pageshow', wake)
    return () => window.removeEventListener('pageshow', wake)
  }, [])

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const email = String(data.get('email')).trim()
    const password = String(data.get('password'))
    const next: Record<string, string> = {}
    if (kind === 'up' && !String(data.get('name')).trim())
      next.name = 'Add your name.'
    if (!/^\S+@\S+\.\S+$/.test(email))
      next.email = 'Enter an email address, like name@example.com.'
    if (!password) next.password = 'Enter your password.'
    if (kind === 'up' && password.length < 8)
      next.password = 'Use at least 8 characters.'
    setErrors(next)
    setTries(n => n + 1)
    if (Object.keys(next).length) {
      e.currentTarget
        .querySelector<HTMLInputElement>(`[name=${Object.keys(next)[0]}]`)
        ?.focus()
      return
    }
    setStep('busy')
    const { data: account, error } =
      kind === 'up'
        ? await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { name: String(data.get('name')).trim() },
              emailRedirectTo: confirmUrl(),
            },
          })
        : await supabase.auth.signInWithPassword({ email, password })
    // With a session, the effect above opens the next page.
    if (account.session) return
    setStep('action')
    if (!error || error.code === 'email_not_confirmed') setUnconfirmed(email)
    else setErrors({ form: authMessage(error) })
  }

  // Google sends the writer back to /signin, where the effect above takes over.
  const google = async () => {
    setErrors({})
    setStep('google')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/signin` },
    })
    if (!error) return
    setStep('action')
    setErrors({ form: authMessage(error) })
  }

  return (
    <AuthShell>
      {unconfirmed ? (
        <CheckEmail
          email={unconfirmed}
          fresh={kind === 'up'}
          onBack={() => setUnconfirmed('')}
        />
      ) : (
        <>
          <h1 className="text-3xl font-bold tracking-tight">{text.title}</h1>
          <p className="mt-2 text-md text-ink-2">{text.lead}</p>
          <form noValidate method="post" onSubmit={submit} className="mt-7 space-y-4">
            {kind === 'up' && (
              <Field
                name="name"
                label="Your name"
                autoComplete="name"
                error={errors.name}
                tries={tries}
              />
            )}
            <Field
              name="email"
              label="Email"
              type="email"
              autoComplete="email"
              error={errors.email}
              tries={tries}
            />
            <Field
              name="password"
              label="Password"
              type="password"
              autoComplete={kind === 'in' ? 'current-password' : 'new-password'}
              error={errors.password}
              tries={tries}
            />
            {errors.form && (
              <p key={tries} role="alert" className="nudge text-sm text-proof">
                {errors.form}
              </p>
            )}
            <Button
              type="submit"
              look="primary"
              size="lg"
              className={cn(
                'w-full',
                step === 'done' && 'bg-good text-paper disabled:opacity-100',
                !loaded && 'disabled:opacity-100',
              )}
              disabled={!loaded || step !== 'action'}
            >
              {step === 'busy' && (
                <LoaderCircle className="h-[18px] w-[18px] animate-spin" />
              )}
              {step === 'done' && <Tick className="h-5 w-5" />}
              {text[step === 'google' ? 'action' : step]}
            </Button>
          </form>
          <Button
            size="lg"
            className="mt-3 w-full"
            disabled={step !== 'action'}
            onClick={google}
          >
            {step === 'google' ? (
              <LoaderCircle className="h-[18px] w-[18px] animate-spin" />
            ) : (
              <GoogleIcon />
            )}
            Continue with Google
          </Button>
          <p className="mt-6 border-t border-line pt-6 text-ink-2">
            {text.other}{' '}
            <Link href={text.href} className="font-semibold text-pencil hover:underline">
              {text.link}
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  )
}

/** Google's own mark, in the colours its brand rules ask for. */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

/** The page around every account form. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-desk px-5">
      <header className="mx-auto flex h-[4.5rem] w-full max-w-6xl items-center sm:px-3">
        <Link href="/" className="rounded-full">
          <Logo />
        </Link>
      </header>
      <main className="m-auto w-full max-w-md pb-20 pt-6">
        <div className="rounded-2xl bg-paper p-7 shadow-sheet sm:p-9">
          {children}
        </div>
        <div className="mt-6 text-center">
          <LinkButton href="/projects" look="quiet" size="lg">
            Skip this and start writing
          </LinkButton>
        </div>
      </main>
    </div>
  )
}

/** The account exists, but its email has to be confirmed before signing in. */
function CheckEmail({
  email,
  fresh,
  onBack,
}: {
  email: string
  /** True right after signing up, false when signing in too early. */
  fresh: boolean
  onBack: () => void
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // The form that had focus is gone, so screen readers continue from here.
  useEffect(() => title.current?.focus(), [])

  const resend = async () => {
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: confirmUrl() },
    })
    setBusy(false)
    if (error) setError(authMessage(error))
    else notifyDone('We sent a new link')
  }

  return (
    <>
      <h1
        ref={title}
        tabIndex={-1}
        className="text-3xl font-bold tracking-tight outline-none"
      >
        {fresh ? 'Check your email' : 'Confirm your email first'}
      </h1>
      <p className="mt-2 text-md text-ink-2">
        {fresh ? 'Open the link we sent to ' : 'Open the link we sent when you signed up as '}
        <strong className="break-words font-semibold text-ink">{email}</strong>.
      </p>
      <p className="mt-3 text-ink-2">
        Nothing there? Look in your spam folder, or get a new link.
      </p>
      {error && (
        <p role="alert" className="nudge mt-5 text-sm text-proof">
          {error}
        </p>
      )}
      <div className="mt-7 flex flex-wrap gap-2">
        <Button look="primary" size="lg" disabled={busy} onClick={resend}>
          {busy && <LoaderCircle className="h-[18px] w-[18px] animate-spin" />}
          Send a new link
        </Button>
        <Button look="quiet" size="lg" onClick={onBack}>
          Use another email
        </Button>
      </div>
      <p className="mt-6 border-t border-line pt-6 text-ink-2">
        Already have an account, or confirmed on another device?{' '}
        <Link
          href="/signin"
          onClick={onBack}
          className="font-semibold text-pencil hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  )
}

function Field({
  name,
  label,
  error,
  tries,
  ...rest
}: {
  name: string
  label: string
  error?: string
  /** Counts submits, so the same mistake twice still gets noticed twice. */
  tries: number
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${name}-error` : undefined}
        className={`field h-12 text-md ${error ? 'border-proof' : ''}`}
        {...rest}
      />
      {error && (
        <p
          key={tries}
          id={`${name}-error`}
          className="nudge mt-1.5 text-sm text-proof"
        >
          {error}
        </p>
      )}
    </div>
  )
}
