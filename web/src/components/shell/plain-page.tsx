import Link from 'next/link'
import type { ReactNode } from 'react'
import { Logo } from '@/components/shell/logo'

/** A page of plain text for everyone, signed in or not. */
export const PlainPage = ({ title, changed, children }: { title: string; changed: string; children: ReactNode }) => (
  <div className="min-h-dvh bg-desk px-6 py-7 sm:px-12">
    <header>
      <Link href="/" className="tap inline-block rounded-full">
        <Logo />
      </Link>
    </header>
    <main className="mx-auto max-w-2xl py-14">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-2 text-sm text-ink-3">Last changed {changed}</p>
      <div className="mt-8 space-y-4 text-md text-ink-2 [&_h2]:pt-5 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">
        {children}
      </div>
      <p className="mt-12 flex gap-6 font-semibold text-ink-2">
        <Link href="/" className="tap hover:text-ink">Home</Link>
        <Link href="/privacy" className="tap hover:text-ink">Privacy</Link>
        <Link href="/terms" className="tap hover:text-ink">Terms</Link>
      </p>
    </main>
  </div>
)
