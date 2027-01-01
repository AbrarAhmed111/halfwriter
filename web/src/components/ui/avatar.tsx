import { Gem, MapPin, Scroll, Shield } from 'lucide-react'
import { cn, firstName } from '@/utils/text'
import type { Entity } from '@/utils/types'

// Blue is left out: on screen it always means the co-writer.
const hues = [74, 300, 338, 12, 268, 128, 168, 36]

// From the first name alone, so “Marcus” and “Marcus Vane” are one colour.
const hueOf = (name: string) =>
  hues[
    Math.imul(
      [...firstName(name)].reduce((sum, c) => (Math.imul(sum, 39) + c.charCodeAt(0)) >>> 0, 4),
      2654435761,
    ) >>> 29
  ]

const icons = { location: MapPin, item: Gem, faction: Shield, lore: Scroll }

const sizes = {
  sm: 'h-8 w-8 text-xs [&_svg]:h-4 [&_svg]:w-4',
  md: 'h-11 w-11 text-base [&_svg]:h-5 [&_svg]:w-5',
  card: 'h-14 w-14 text-lg [&_svg]:h-6 [&_svg]:w-6',
  lg: 'h-16 w-16 text-xl [&_svg]:h-7 [&_svg]:w-7',
}

/** A picture of them when there is one. Or else people get their initial in a colour of their own. Places and things get an icon. */
export function Avatar({
  entity,
  size = 'md',
}: {
  entity: Pick<Entity, 'kind' | 'name' | 'portrait'>
  size?: keyof typeof sizes
}) {
  if (entity.portrait)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- it is already small, and kept in the story
      <img src={entity.portrait} alt="" className={cn('shrink-0 rounded-full object-cover', sizes[size])} />
    )
  const hue = hueOf(entity.name)
  const Icon = entity.kind === 'character' ? null : icons[entity.kind]
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center rounded-full font-bold', sizes[size])}
      style={{
        background: `hsl(${hue} 70% var(--tint-bg))`,
        color: `hsl(${hue} 55% var(--tint-ink))`,
      }}
    >
      {Icon ? <Icon /> : firstName(entity.name).charAt(0)}
    </span>
  )
}
