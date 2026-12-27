import { getSchema } from '@tiptap/core'
import { DOMParser, DOMSerializer, type Node } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'

/** The same page the editor has, so what is saved from here reads the same there. */
export const schema = getSchema([StarterKit.configure({ link: false, codeBlock: false, code: false })])

export function pageOf(html: string): Node {
  const box = document.createElement('div')
  box.innerHTML = html
  return DOMParser.fromSchema(schema).parse(box)
}

export function htmlOf(page: Node) {
  const box = document.createElement('div')
  box.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(page.content))
  return box.innerHTML
}
