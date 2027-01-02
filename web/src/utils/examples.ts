import { firstName } from './text'
import type { Entity, Project } from './types'

const inMost = (a: Entity, b: Entity) => b.appears.length - a.appears.length
/** One that was added and not named yet makes a poor example. */
const named = (e: Entity) => e.name.trim() && !/^New (person|place|thing)$/.test(e.name)

/** Examples in empty boxes, about the writer's own story. In general words until there is someone to name. */
export function examplesFor(project: Pick<Project, 'entities'>) {
  const of = (kind: Entity['kind']) => project.entities.filter(e => e.kind === kind && named(e)).sort(inMost)
  const [a, b] = [...new Set(of('character').map(e => firstName(e.name)))]
  return {
    whatIf: b ? `What if ${a} finds out what ${b} is hiding?` : a ? `What if ${a} is wrong about everything?` : 'What if someone isn’t telling the truth?',
    ask: b ? `What do ${a} and ${b} want from each other?` : a ? `What does ${a} want, and what is in the way?` : undefined,
    place: of('location')[0]?.name ?? 'An old lighthouse',
    clue: of('item')[0]?.name ?? 'The key in the piano',
    keep: a ? `Keep the way ${a} talks` : 'Keep the long sentences in the storm scene',
  }
}
