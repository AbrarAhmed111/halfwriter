import Link from 'next/link'
import { AccountMenu } from './account'
import { Logo } from './logo'

/** Top bar for pages that aren’t inside one story. */
export const DeskBar = () => (
  <header className="mx-auto flex h-[4.5rem] max-w-5xl items-center justify-between px-5 sm:px-8">
    <Link href="/projects" className="tap rounded-full">
      <Logo />
    </Link>
    <AccountMenu />
  </header>
)
