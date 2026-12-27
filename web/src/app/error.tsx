'use client'

import { useEffect } from 'react'
import { Logo } from '@/components/shell/logo'
import { Button, LinkButton } from '@/components/ui/button'
import { useStore } from '@/store/hooks'
import { report } from '@/utils/report'

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const saved = useStore(s => s.desk.keeping === 'safe')
  useEffect(() => {
    console.error(error)
    report('page', error)
  }, [error])

  return (
    <main className="flex min-h-dvh flex-col bg-desk px-6 py-7 sm:px-12">
      <Logo />
      <div className="m-auto max-w-md py-16">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Something went wrong</h1>
        <p className="mt-2 text-md text-ink-2">
          {saved
            ? 'Your writing is saved. Try again, or go back to your stories.'
            : 'Your latest writing isn’t saved yet. Keep this tab open and try again.'}
        </p>
        <div className="mt-7 flex gap-2">
          <Button look="primary" size="lg" onClick={reset}>
            Try again
          </Button>
          <LinkButton href="/projects" size="lg">
            Your stories
          </LinkButton>
        </div>
        {process.env.NODE_ENV === 'development' && (
          <pre className="mt-8 overflow-auto rounded bg-raised p-4 text-sm text-proof">
            {error.message}
          </pre>
        )}
      </div>
    </main>
  )
}
