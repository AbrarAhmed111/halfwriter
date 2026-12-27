import type { Entity } from '@/utils/types'
import type { Hit } from './doc'
import { finder } from './match'

/** An entry whose name was just replaced on the page, as it is and as it could be. */
export interface Rename {
  was: Entity
  now: Entity
}

const capital = (text: string) => {
  const first = text.match(/[\p{L}\p{N}]/u)?.[0]
  return Boolean(first) && first!.toUpperCase() === first
}

/** Entries that go by the replaced words. Their old names stay as other names. */
export function renames(entities: Entity[], hits: Hit[], words: string): Rename[] {
  const to = words.trim()
  // “will” in the middle of a sentence is not Will, and “she” is nobody’s name.
  const names = [...new Set(hits.map(h => h.line.text.slice(h.from, h.to).trim()))].filter(capital)
  if (!capital(to) || !names.length) return []
  const swap = (name: string) => {
    for (const old of names) {
      const spans = finder({ text: old, caps: true, whole: true })!(name)
      if (!spans.length) continue
      return spans.reduceRight((text, s) => text.slice(0, s.from) + to + text.slice(s.to), name)
    }
    return name
  }
  return entities.flatMap(was => {
    if (was.kind === 'lore') return []
    const name = swap(was.name)
    const aliases = [...new Set([...was.aliases.map(swap), was.name, ...was.aliases])].filter(a => a !== name)
    if (name === was.name && aliases.length === was.aliases.length) return []
    return [{ was, now: { ...was, name, aliases } }]
  })
}

/** Takes a rename back, and leaves alone what else the writer changed in that entry since. */
export function renameBack(entity: Entity, { was, now }: Rename): Entity {
  const added = now.aliases.filter(a => !was.aliases.includes(a))
  const name = entity.name === now.name ? was.name : entity.name
  return { ...entity, name, aliases: entity.aliases.filter(a => !added.includes(a) && a !== name) }
}
