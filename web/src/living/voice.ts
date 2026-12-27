import { namedIn } from '@/memory/chunks'
import { scanOf, speechIn } from '@/review/scan'
import type { Entity, Scene } from '@/utils/types'

/** Who says something in a paragraph and what, as far as the page makes it plain. */
export function lineIn(people: Entity[], text: string): { who: string; said: string } | undefined {
  const speech = speechIn(text)
  if (!speech.length) return undefined
  let told = ''
  let at = 0
  for (const [from, to] of speech) {
    told += `${text.slice(at, from)} `
    at = to
  }
  told += text.slice(at)
  // With two people around, or a long description, it could be anyone.
  if (!told.trim() || told.length > 200) return undefined
  const [who, other] = namedIn(people, told)
  // The first stretch is one piece of the text as written, so it can be quoted back.
  const said = text.slice(...speech[0]).replace(/^[“"«„‘'\s]+|[”"»’'\s]+$/g, '')
  return who && !other && !said.includes('\n') ? { who, said } : undefined
}

const kept = new WeakMap<Scene, { people: Entity[]; lines: { who: string; said: string }[] }>()

export function linesIn(people: Entity[], scene: Scene) {
  const known = kept.get(scene)
  if (known && known.people.length === people.length && known.people.every((p, i) => p === people[i])) return known.lines
  const lines = scanOf(scene).paragraphs.flatMap(text => lineIn(people, text) ?? [])
  kept.set(scene, { people, lines })
  return lines
}
