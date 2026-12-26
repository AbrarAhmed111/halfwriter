import type { Config } from 'tailwindcss'
import plugin from 'tailwindcss/plugin'

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`

const config: Config = {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: [
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // The app around the page.
        desk: { DEFAULT: token('desk'), soft: token('desk-soft') },
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        // The page, and the author's own words.
        paper: token('paper'),
        raised: token('raised'),
        ink: {
          DEFAULT: token('ink'),
          2: token('ink-2'),
          3: token('ink-3'),
        },
        // Key: the main action on a screen.
        key: {
          DEFAULT: token('key'),
          ink: token('key-ink'),
          wash: token('key-wash'),
        },
        // Pencil: the co-writer. Anything this colour came from it.
        pencil: {
          DEFAULT: token('pencil'),
          wash: token('pencil-wash'),
          line: token('pencil-line'),
          ink: token('pencil-ink'),
        },
        // Wall: the big blue scenes on the landing and account pages. Its text is always white.
        wall: { DEFAULT: token('wall'), soft: token('wall-soft') },
        // Proof: deleting things.
        proof: {
          DEFAULT: token('proof'),
          wash: token('proof-wash'),
          line: token('proof-line'),
        },
        // Draft: something worth a second look.
        draft: {
          DEFAULT: token('draft'),
          wash: token('draft-wash'),
        },
        // Flag: the small mark on words and chapters that need that look.
        flag: token('flag'),
        // Good: done, saved, all clear.
        good: {
          DEFAULT: token('good'),
          wash: token('good-wash'),
        },
      },
      fontFamily: {
        sans: ['var(--font-ui)', 'system-ui', 'sans-serif'],
        serif: ['var(--font-story)', 'Georgia', 'serif'],
        typewriter: ['var(--font-typewriter)', 'Courier New', 'monospace'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1.1rem' }],
        sm: ['0.84375rem', { lineHeight: '1.25rem' }],
        base: ['0.9375rem', { lineHeight: '1.45rem' }],
        md: ['1rem', { lineHeight: '1.55rem' }],
        lg: ['1.125rem', { lineHeight: '1.65rem' }],
        xl: ['1.3125rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.75rem', { lineHeight: '2.1rem' }],
        '3xl': ['2.125rem', { lineHeight: '2.45rem' }],
        '4xl': ['2.75rem', { lineHeight: '3rem' }],
      },
      borderRadius: {
        sm: '8px',
        DEFAULT: '12px',
        md: '12px',
        lg: '16px',
        xl: '20px',
        '2xl': '28px',
      },
      boxShadow: {
        pop: '0 0 0 1px rgb(var(--shade) / 0.05), 0 4px 8px -2px rgb(var(--shade) / 0.06), 0 20px 40px -12px rgb(var(--shade) / 0.2)',
        sheet: '0 0 0 1px rgb(var(--shade) / 0.05), 0 1px 3px rgb(var(--shade) / 0.05)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [
    // Fingers need more room than a mouse pointer does.
    plugin(({ addVariant }) => addVariant('coarse', '@media (pointer: coarse)')),
  ],
}

export default config
