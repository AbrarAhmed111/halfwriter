import type { Metadata, Viewport } from 'next'
import { Courier_Prime, Figtree, Literata } from 'next/font/google'
import { ReactNode } from 'react'
import { Toaster } from 'react-hot-toast'
import { NavProvider } from '@/components/shell/nav'
import Providers from '@/store/Providers'
import { STORAGE_KEY } from '@/utils/storage'
import '../assets/css/globals.css'

const ui = Figtree({ subsets: ['latin'], variable: '--font-ui' })
// Only used once the writer picks one of these for the page, so they load then.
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
    'Write your story with an AI co-writer that remembers everything in it. Free and open source.',
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f3f6' },
    { media: '(prefers-color-scheme: dark)', color: '#0f0f12' },
  ],
}

// Sets the saved theme before first paint so the page never flashes.
const themeScript = `try{document.documentElement.dataset.theme=JSON.parse(localStorage.getItem('${STORAGE_KEY}')||'{}').prefs?.theme||'light'}catch(e){}`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${ui.variable} ${story.variable} ${typewriter.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body suppressHydrationWarning className="antialiased">
        <Providers>
          <NavProvider>{children}</NavProvider>
        </Providers>
        <Toaster />
      </body>
    </html>
  )
}
