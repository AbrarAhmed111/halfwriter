import type { Metadata, Viewport } from 'next'
import { Courier_Prime, Figtree, Literata } from 'next/font/google'
import { ReactNode } from 'react'
import { Toaster } from 'react-hot-toast'
import { NavProvider } from '@/components/shell/nav'
import Providers from '@/store/Providers'
import { SAID } from '@/utils/said-id'
import { STORAGE_KEY } from '@/utils/storage'
import { themeScript } from '@/utils/theme-script'
import '../assets/css/globals.css'

const ui = Figtree({ subsets: ['latin'], variable: '--font-ui' })
// The author’s own words are set in these. They load where such words are shown, and not with every page.
const story = Literata({
  preload: false,
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-story',
  axes: ['opsz'],
})
const typewriter = Courier_Prime({
  preload: false,
  subsets: ['latin'],
  weight: ['400', '700'],
  style: ['normal', 'italic'],
  variable: '--font-typewriter',
})

export const metadata: Metadata = {
  title: { default: 'HalfWriter', template: '%s | HalfWriter' },
  description:
    'Write your story with an AI that remembers everything in it. Free and open source.',
  openGraph: { type: 'website', siteName: 'HalfWriter' },
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f3f6' },
    { media: '(prefers-color-scheme: dark)', color: '#0f0f12' },
  ],
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${ui.variable} ${story.variable} ${typewriter.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript(STORAGE_KEY) }} />
      </head>
      <body suppressHydrationWarning className="antialiased">
        <Providers>
          <NavProvider>{children}</NavProvider>
        </Providers>
        <Toaster />
        <p id={SAID} role="status" className="sr-only" />
      </body>
    </html>
  )
}
