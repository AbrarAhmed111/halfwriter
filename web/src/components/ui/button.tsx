'use client'

import { cva, type VariantProps } from 'class-variance-authority'
import { LoaderCircle } from 'lucide-react'
import Link from 'next/link'
import { forwardRef, type ButtonHTMLAttributes, type ComponentProps } from 'react'
import { cn } from '@/utils/text'

const button = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      look: {
        primary: 'bg-key text-key-ink hover:bg-key/85',
        // Blue buttons always belong to the co-writer.
        cowriter: 'bg-pencil text-pencil-ink hover:bg-pencil/90',
        pencil: 'bg-pencil-wash text-pencil hover:bg-pencil-line/60',
        outline: 'border border-line bg-raised text-ink hover:border-line-strong hover:bg-desk-soft',
        quiet: 'text-ink-2 hover:bg-ink/[0.06] hover:text-ink',
        danger: 'border border-proof-line bg-raised text-proof hover:bg-proof-wash',
      },
      size: {
        sm: 'tap h-8 px-3.5 text-sm',
        md: 'h-10 px-4 text-base',
        lg: 'h-12 px-6 text-md',
      },
    },
    defaultVariants: { look: 'outline', size: 'md' },
  },
)

type Looks = VariantProps<typeof button>

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> &
    Looks & {
      /** Shows a spinner and takes no clicks, while what it started is still going on. */
      busy?: boolean
    }
>(function Button(
  { look, size, className, type = 'button', busy, disabled, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(button({ look, size }), className)}
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && (
        <LoaderCircle
          aria-hidden
          className={cn('shrink-0 animate-spin', size === 'lg' ? 'h-[18px] w-[18px]' : 'h-4 w-4')}
        />
      )}
      {children}
    </button>
  )
})

export const LinkButton = ({
  look,
  size,
  className,
  ...rest
}: ComponentProps<typeof Link> & Looks) => (
  <Link className={cn(button({ look, size }), className)} {...rest} />
)
