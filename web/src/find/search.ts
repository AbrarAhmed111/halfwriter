import type { Node } from '@tiptap/pm/model'
import type { Scene } from '@/utils/types'
import { linesOf, readDoc, type Hit, type Line } from './doc'
import type { Span } from './match'
import { pageOf } from './page'

/** Longest the search works before it lets the page draw and answer. */
const SLICE = 8

/** Lets clicks, typing and drawing go first. */
const breathe = () =>
  new Promise<void>(done => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      done()
    }
    port2.postMessage(null)
  })

/** Searches scenes again and again. Remembers those it has read, so only changed ones are read twice. */
export function createSearch() {
  const read = new Map<string, { html: string; doc: Node; lines: Line[] }>()

  const open = ({ id, html }: Scene) => {
    const known = read.get(id)
    if (known?.html === html) return known
    const doc = readDoc(html)
    const fresh = { html, doc, lines: linesOf(doc) }
    read.set(id, fresh)
    return fresh
  }
  const lines = (scene: Scene) => {
    const page = pageOf(scene.id)
    return page ? linesOf(page.editor.state.doc) : open(scene).lines
  }

  /** Every match in page order, or null when it was stopped. */
  const search = async (scenes: Scene[], find: (line: string) => Span[], signal: AbortSignal) => {
    const hits: Hit[] = []
    let until = performance.now() + SLICE
    for (const scene of scenes) {
      for (const line of lines(scene)) {
        for (const span of find(line.text)) hits.push({ ...span, scene: scene.id, line })
        if (performance.now() < until) continue
        await breathe()
        if (signal.aborted) return null
        until = performance.now() + SLICE
      }
    }
    return hits
  }
  return { search, docOf: (scene: Scene) => open(scene).doc }
}
