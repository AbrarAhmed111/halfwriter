import type { Metadata } from 'next'
import Link from 'next/link'
import { FirstLine } from '@/components/landing/first-line'
import { KnownNames } from '@/components/landing/known-names'
import { LiveSheet } from '@/components/landing/live-sheet'
import { TwoTruths } from '@/components/landing/two-truths'
import { Logo } from '@/components/shell/logo'
import { LinkButton } from '@/components/ui/button'

export const metadata: Metadata = {
  title: 'HalfWriter, a writing app with a co-writer built in',
}

const promises = [
  ['It’s free', 'No word limits and nothing locked. The code is open, so anyone can check it.'],
  ['Your story stays yours', 'It’s kept in your browser, or in your account if you sign in. You choose which AI helps with it.'],
  ['You choose the AI', 'Use Claude, ChatGPT or Gemini, or a free one on your own computer.'],
  ['You can always leave', 'Download your story and all your notes whenever you like.'],
]

export default function Home() {
  return (
    <div className="bg-desk">
      <header className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <LinkButton href="/signin" look="quiet" className="-mr-3">
          Sign in
        </LinkButton>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-x-14 gap-y-12 px-5 pb-12 pt-8 sm:px-8 lg:grid-cols-[5fr_6fr] lg:pt-12">
          <div>
            <h1 className="text-[2.75rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-6xl">
              <span className="block text-balance">You write the story.</span>{' '}
              <span className="block text-balance">It helps when you’re stuck.</span>
            </h1>
            <p className="mt-6 max-w-[44ch] text-lg text-ink-2">
              HalfWriter is a free writing app with a{' '}
              <span className="whitespace-nowrap">co-writer</span> built in. It knows your characters,
              suggests the next line and spots mistakes. You decide what stays.
            </p>
            <div className="mt-9 flex flex-wrap gap-2">
              <LinkButton href="/projects" look="primary" size="lg" className="max-sm:px-5">
                Start writing
              </LinkButton>
              <LinkButton
                href="/projects/the-ashen-crown/write"
                size="lg"
                className="max-sm:px-5"
              >
                See an example story
              </LinkButton>
            </div>
          </div>
          <LiveSheet />
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
          <h2 className="text-3xl font-bold tracking-[-0.025em] sm:text-4xl">
            It remembers everyone in your story
          </h2>
          <p className="mb-12 mt-3 max-w-[52ch] text-lg text-ink-2">
            People and places are noted down as you write. Tap a name to see what it knows.
          </p>
          <KnownNames />
        </section>

        <section className="bg-paper">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <h2 className="text-3xl font-bold tracking-[-0.025em] sm:text-4xl">
              It catches the mistakes you miss
            </h2>
            <p className="mt-3 max-w-[52ch] text-lg text-ink-2">
              Two parts of your story don’t match? It shows you both and asks which one is right.
            </p>
            <TwoTruths />
          </div>

          <div className="mx-auto max-w-6xl px-5 pb-24 sm:px-8 sm:pb-32">
            <h2 className="text-3xl font-bold tracking-[-0.025em] sm:text-4xl">
              Free, and always yours
            </h2>
            <dl className="mt-10 grid gap-x-16 gap-y-9 sm:grid-cols-2">
              {promises.map(([title, text]) => (
                <div key={title}>
                  <dt className="text-xl font-bold tracking-tight">{title}</dt>
                  <dd className="mt-1 max-w-[42ch] text-lg text-ink-2">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="px-3 py-3 sm:px-5 sm:py-5">
          <div className="rounded-2xl bg-pencil px-5 py-20 text-pencil-ink sm:px-8 sm:py-28">
            <div className="mx-auto max-w-3xl">
              <h2 className="text-balance text-4xl font-bold tracking-[-0.03em] sm:text-[3.5rem] sm:leading-[1.05]">
                Every story starts with one sentence. What’s yours?
              </h2>
              <FirstLine />
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-9 sm:px-8">
        <Logo />
        <nav aria-label="More" className="flex gap-6 font-medium text-ink-2">
          <Link href="/projects" className="hover:text-ink">
            Your stories
          </Link>
          <Link href="/import" className="hover:text-ink">
            Bring in your writing
          </Link>
        </nav>
      </footer>
    </div>
  )
}
