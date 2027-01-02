import type { Made } from './ais'
import { readFinds, type Find } from './learn'
import type { Found } from './import'
import { toPlain } from './text'
import { compose } from './writer'

/** Letters sent at once. Longer stories are read in turns, so each fits what an AI can hold. */
const TURN = 200_000

function turnsOf(found: Pick<Found, 'parts'>) {
  const turns: string[] = []
  let held = ''
  found.parts
    .flatMap(p => p.chapters)
    .forEach((chapter, i) => {
      const heading = `## Chapter ${i + 1}: ${chapter.title}\n\n`
      const text = chapter.scenes
        .map(s => toPlain(s.html))
        .join('\n\n* * *\n\n')
      for (let at = 0; at === 0 || at < text.length; at += TURN) {
        const piece = `${heading}${text.slice(at, at + TURN)}\n\n`
        if (held && held.length + piece.length > TURN) {
          turns.push(held)
          held = ''
        }
        held += piece
      }
    })
  return held ? [...turns, held] : turns
}

/** Has the writer's own AI read a story, handing over each thing as soon as it is noticed. */
export async function readStory(
  found: Pick<Found, 'parts'>,
  onFinds: (finds: Find[], ai?: Made) => void,
  signal: AbortSignal,
) {
  for (const context of turnsOf(found)) {
    let read = 0
    const take = (soFar: string, ai?: Made, finished = false) => {
      // Another AI took over and starts from the top.
      if (!finished && soFar.length < read) read = 0
      const upTo = finished ? soFar.length : soFar.lastIndexOf('\n') + 1
      if (upTo <= read) return
      const finds = readFinds(soFar.slice(read, upTo))
      read = upTo
      if (finds.length) onFinds(finds, ai)
    }
    const reply = await compose(
      { task: 'read', context },
      { project: '', onText: take, signal },
    )
    if (!reply) return
    take(reply.text, reply.ai, true)
  }
}
