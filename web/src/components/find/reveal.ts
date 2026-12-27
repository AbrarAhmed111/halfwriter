import { mark } from '@/components/write/pencil'
import { linesOf, type Hit } from '@/find/doc'
import { pageOf, whenOpen } from '@/find/page'

const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Marks a match on the page and brings it into view, once its scene is open. */
export function reveal(hit: Hit) {
  whenOpen(hit.scene, ({ editor }) => {
    const lines = linesOf(editor.state.doc)
    // The editor drops doubled spaces when it opens a scene.
    const line = lines.find(l => l.key === hit.line.key) ?? lines.find(l => flat(l.text) === flat(hit.line.text))
    if (!line) return
    const end = line.at + line.text.length
    const from = Math.min(line.at + hit.from, end)
    const to = Math.min(line.at + hit.to, end)
    editor.commands.setTextSelection(to)
    mark(editor.view, { held: { from, to } })
    editor.view.dom.querySelector('.held')?.scrollIntoView({ block: 'center' })
  })
}

export function unmark() {
  const view = pageOf()?.editor.view
  if (view) mark(view, { held: null })
}
