'use client'

import type { Editor } from '@tiptap/react'
import { ChevronDown, Italic, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { Floating, type Anchor } from '@/components/ui/overlay'
import { actions, type ActionId } from '@/utils/cowriter'
import { cn } from '@/utils/text'

const item =
  'h-9 whitespace-nowrap rounded-full px-3.5 font-semibold transition-colors hover:bg-pencil-wash hover:text-pencil'

/** What the co-writer can do with the words that are selected. */
export function SelectionMenu({
  editor,
  anchor,
  onAction,
  onAsk,
  onEdit,
  onClose,
}: {
  editor: Editor
  anchor: Anchor
  onAction: (action: ActionId) => void
  onAsk: () => void
  /** Opens the editor's desk, where every change is decided one by one. */
  onEdit: () => void
  onClose: () => void
}) {
  const [more, setMore] = useState(false)
  const keep = (e: React.MouseEvent) => e.preventDefault()

  return (
    <Floating
      anchor={anchor}
      align="center"
      prefer="above"
      minLeft={editor.view.dom.getBoundingClientRect().left - 16}
      onClose={onClose}
      label="Change this text"
      className="rounded-[26px]"
    >
      <div className="flex items-center gap-0.5 p-1.5" onMouseDown={keep}>
        {actions.slice(0, 3).map((a, i) => (
          <button
            key={a.id}
            type="button"
            className={cn(
              item,
              i === 0 && 'text-pencil',
              i === 2 && 'max-sm:hidden',
            )}
            onClick={() => onAction(a.id)}
          >
            {a.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMore(m => !m)}
          aria-expanded={more}
          className={cn(
            item,
            'flex items-center gap-1 pr-2.5',
            more && 'bg-pencil-wash text-pencil',
          )}
        >
          More
          <ChevronDown
            className={cn('h-4 w-4 transition-transform', more && 'rotate-180')}
          />
        </button>
        <span className="mx-1 h-5 w-px bg-line" />
        <button
          type="button"
          className={cn(item, 'flex items-center gap-2')}
          onClick={onAsk}
        >
          <MessageCircle className="h-[17px] w-[17px]" />
          Ask
        </button>
        <button
          type="button"
          aria-label="Italic"
          aria-pressed={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={cn(
            'grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-ink/[0.06] max-sm:hidden',
            editor.isActive('italic') && 'bg-key-wash',
          )}
        >
          <Italic className="h-[17px] w-[17px]" />
        </button>
      </div>
      {more && (
        <div
          className="flex max-w-[26rem] flex-wrap gap-0.5 px-1.5 pb-1.5"
          onMouseDown={keep}
        >
          {actions.slice(2).map((a, i) => (
            <button
              key={a.id}
              type="button"
              className={cn(item, i === 0 && 'sm:hidden')}
              onClick={() => onAction(a.id)}
            >
              {a.label}
            </button>
          ))}
          <button type="button" className={item} onClick={onEdit}>
            Edit change by change
          </button>
        </div>
      )}
    </Floating>
  )
}
