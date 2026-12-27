import { cn } from '@/utils/text'

export const kindLook = {
  mistake: ['Mistake', 'bg-proof-wash text-proof'],
  craft: ['Craft', 'bg-pencil-wash text-pencil'],
  taste: ['Matter of taste', 'bg-ink/[0.07] text-ink-2'],
  good: ['Works well', 'bg-good-wash text-good'],
} as const

export const KindTag = ({ kind }: { kind: keyof typeof kindLook }) => (
  <span className={cn('whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold', kindLook[kind][1])}>
    {kindLook[kind][0]}
  </span>
)
