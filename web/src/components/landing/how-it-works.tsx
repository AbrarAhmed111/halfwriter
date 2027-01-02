import Image, { type StaticImageData } from 'next/image'
import { cn } from '@/utils/text'
import checkDark from '@/assets/images/check-dark.webp'
import checkLight from '@/assets/images/check-light.webp'
import talkDark from '@/assets/images/talk-dark.webp'
import talkLight from '@/assets/images/talk-light.webp'
import writeDark from '@/assets/images/write-dark.webp'
import writeLight from '@/assets/images/write-light.webp'

const steps: { title: string; text: string; alt: string; light: StaticImageData; dark: StaticImageData }[] = [
  {
    title: 'Write, or bring in what you have',
    text: 'Start with one sentence or a whole draft. When you’re stuck, ask for the next lines. They only stay if you keep them.',
    alt: 'The writing page. HalfWriter has suggested the next lines in blue, with a button to keep them.',
    light: writeLight,
    dark: writeDark,
  },
  {
    title: 'Talk to your characters',
    text: 'Ask them anything. They answer from what they have lived through so far, and never from what they can’t know.',
    alt: 'A talk with Wren, a character. She says when she first suspected something, in her own voice.',
    light: talkLight,
    dark: talkDark,
  },
  {
    title: 'Check it before anyone reads it',
    text: 'HalfWriter finds the places that don’t match and shows them side by side. You choose which one is right.',
    alt: 'The Check page. Wren can’t swim in chapter 1, and swims in chapter 5.',
    light: checkLight,
    dark: checkDark,
  },
]

/** The real app with the sample story in it, in the look the page has. Only the picture on show is ever loaded. Phones see the page without its side menu. */
export const HowItWorks = () => (
  <ol className="mt-12 space-y-16 sm:space-y-24">
    {steps.map(({ title, text, alt, light, dark }, i) => (
      <li key={title} className={cn('grid items-center gap-x-14 gap-y-6', i % 2 ? 'lg:grid-cols-[3fr_2fr]' : 'lg:grid-cols-[2fr_3fr]')}>
        <div className={cn(i % 2 === 1 && 'lg:col-start-2')}>
          <h3 className="text-balance text-2xl font-bold tracking-tight">{title}</h3>
          <p className="mt-3 max-w-[44ch] text-lg text-ink-2">{text}</p>
        </div>
        <div className={cn('overflow-hidden rounded-xl border border-line shadow-sheet', i % 2 === 1 && 'lg:col-start-1 lg:row-start-1')}>
          {[
            { src: light, look: 'dark:hidden' },
            { src: dark, look: 'hidden dark:block' },
          ].map(({ src, look }) => (
            <Image key={look} src={src} alt={alt} sizes="(min-width: 1024px) 660px, 100vw" className={cn('h-auto w-full max-sm:aspect-[10/9] max-sm:object-cover max-sm:object-right', look)} />
          ))}
        </div>
      </li>
    ))}
  </ol>
)
