import type { Metadata } from 'next'
import { Logo } from '@/components/shell/logo'
import { LinkButton } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col bg-desk px-6 py-7 sm:px-12">
      <Logo />
      <div className="m-auto max-w-md py-16">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">This page doesn’t exist</h1>
        <p className="mt-2 text-md text-ink-2">
          The link may be old, or there’s a typo in the address. Your stories are safe.
        </p>
        <LinkButton href="/projects" look="primary" size="lg" className="mt-7">
          Go to your stories
        </LinkButton>
      </div>
    </main>
  )
}
