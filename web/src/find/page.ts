import type { Editor } from '@tiptap/react'
import { useEffect, useRef } from 'react'

/** The scene in the editor. It may hold typing the store doesn’t have yet. */
export interface OpenPage {
  scene: string
  editor: Editor
  /** Hands that typing to the store. */
  flush: () => void
}

let open: OpenPage | null = null
let waiting: { scene: string; run: (page: OpenPage) => void } | null = null

export const pageOf = (scene?: string) =>
  open && !open.editor.isDestroyed && (!scene || open.scene === scene) ? open : null

/** Does something with a scene as soon as it is in the editor. Only the last one asked for counts. */
export function whenOpen(scene: string, run: (page: OpenPage) => void) {
  const page = pageOf(scene)
  waiting = page ? null : { scene, run }
  if (page) run(page)
}

/** Lets find and replace reach the scene in the editor. */
export function useOpenPage(editor: Editor | null, scene: string, flush: () => void) {
  const latest = useRef(flush)
  latest.current = flush
  useEffect(() => {
    if (!editor) return
    const page = { scene, editor, flush: () => latest.current() }
    open = page
    if (waiting?.scene === scene) {
      waiting.run(page)
      waiting = null
    }
    return () => {
      if (open === page) open = null
    }
  }, [editor, scene])
}
