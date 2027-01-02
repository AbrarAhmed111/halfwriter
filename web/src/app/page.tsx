import type { Metadata } from 'next'
import Link from 'next/link'
import { FirstLine } from '@/components/landing/first-line'
import { HowItWorks } from '@/components/landing/how-it-works'
import { KnownNames } from '@/components/landing/known-names'
import { LiveSheet } from '@/components/landing/live-sheet'
import { TwoTruths } from '@/components/landing/two-truths'
import { Written } from '@/components/shell/door'
import { Logo } from '@/components/shell/logo'
import { LinkButton } from '@/components/ui/button'
import { SAMPLE } from '@/utils/storage'

export const metadata: Metadata = {
  title: 'HalfWriter, a writing app that writes with you',
}

const TRY = `/projects/${SAMPLE}/write`
const CODE = 'https://github.com/AbrarAhmed111/halfwriter'

const promises = [
  [
    'It’s free',
    'No word limits and nothing locked. The code is open, so anyone can check it.',
  ],
  [
    'Your story stays yours',
    'It’s kept in your browser, or in your account if you sign in. You choose which AI helps with it.',
  ],
  [
    'You choose the AI',
    'Use Claude, ChatGPT or Gemini, or a free one on your own computer.',
  ],
  [
    'You can always leave',
    'Download your story and all your notes whenever you like.',
  ],
]

export default function Home() {
  return (
    <div className="bg-desk">
      <header className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <nav aria-label="Main" className="flex items-center sm:gap-1">
          <LinkButton href="#features" look="quiet" className="max-md:hidden">
            Features
          </LinkButton>
          <LinkButton href="#how-it-works" look="quiet" className="max-md:hidden">
            How it works
          </LinkButton>
          <LinkButton href={CODE} look="quiet" className="max-md:hidden">
            GitHub
          </LinkButton>
          <LinkButton href="/signin" look="quiet" className="max-sm:px-2.5">
            Sign in
          </LinkButton>
          <LinkButton href="/projects" look="primary" className="max-sm:px-3.5">
            Start writing
          </LinkButton>
        </nav>
      </header>

      <main>
        <section className="px-3 sm:px-5">
          <div className="overflow-clip rounded-2xl bg-wall pb-8 pt-12 text-white sm:py-16">
            <div className="mx-auto grid max-w-6xl items-center gap-x-16 px-3 sm:px-8 gap-y-12 lg:grid-cols-[5fr_6fr]">
              <div className="max-sm:px-2">
                <h1 className="text-[2.75rem] font-bold leading-[1.05] tracking-[-0.03em] sm:text-6xl">
                  <span className="block text-balance">
                    You write the story.
                  </span>{' '}
                  <span className="block text-balance">
                    <Written text="It helps when you’re stuck." after={250} />
                  </span>
                </h1>
                <p className="mt-6 max-w-[44ch] text-lg text-white/90">
                  HalfWriter is a free writing app that writes with you.
                  It knows your characters, suggests the next line and checks
                  your story when you ask. You decide what stays.
                </p>
                <div className="mt-9 flex flex-wrap gap-2">
                  <LinkButton
                    href="/projects"
                    look="primary"
                    size="lg"
                    className="max-sm:px-5"
                  >
                    Start writing
                  </LinkButton>
                  <LinkButton
                    href={TRY}
                    look="quiet"
                    size="lg"
                    className="border border-white/45 text-white hover:border-white hover:bg-white/10 hover:text-white max-sm:px-5"
                  >
                    Look around a sample story
                  </LinkButton>
                </div>
                <p className="mt-5 max-w-[44ch] text-white/90">
                  Free, and no account needed. To get its help, connect a key from an AI company.
                  Gemini and Groq have free ones to begin with.
                </p>
              </div>
              <LiveSheet />
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-16 sm:px-8 sm:py-24">
          <h2 className="text-3xl font-bold tracking-[-0.025em] sm:text-4xl">
            It remembers everyone in your story
          </h2>
          <p className="mb-12 mt-3 max-w-[52ch] text-lg text-ink-2">
            People and places are noted down as you write. Tap a name to see
            what it knows.
          </p>
          <KnownNames />
        </section>

        <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-6 px-5 pb-20 pt-4 sm:px-8 sm:pb-28">
          <h2 className="text-3xl font-bold tracking-[-0.025em] sm:text-4xl">How it works</h2>
          <p className="mt-3 max-w-[52ch] text-lg text-ink-2">
            These pages are from our sample story.{' '}
            <Link href={TRY} className="font-semibold text-ink underline decoration-line-strong hover:decoration-ink">
              Open it and look around
            </Link>
          </p>
          <HowItWorks />
        </section>

        <section className="bg-paper">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <h2 className="text-3xl font-bold tracking-[-0.025em] sm:text-4xl">
              It catches the mistakes you miss
            </h2>
            <p className="mt-3 max-w-[52ch] text-lg text-ink-2">
              Two parts of your story don’t match? It shows you both and asks
              which one is right.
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
                  <dd className="mt-1 max-w-[42ch] text-lg text-ink-2">
                    {text}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="px-3 py-3 sm:px-5 sm:py-5">
          <FirstLine />
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-9 sm:px-8">
        <Logo />
        <nav aria-label="More" className="flex flex-wrap gap-x-6 gap-y-2 font-medium text-ink-2">
          <Link href="/projects" className="tap hover:text-ink">
            Your stories
          </Link>
          <Link href="/import" className="tap hover:text-ink">
            Bring in your writing
          </Link>
          <Link href={CODE} className="tap hover:text-ink">
            The code on GitHub
          </Link>
          <Link href="/privacy" className="tap hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="tap hover:text-ink">
            Terms
          </Link>
        </nav>
      </footer>
    </div>
  )
}
