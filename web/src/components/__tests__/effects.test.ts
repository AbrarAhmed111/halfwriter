import { describe, expect, it } from '@jest/globals'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { dryingWords } from '@/components/write/pencil'
import { crossed } from '@/utils/text'

const schema = getSchema([StarterKit])
const page = (...paragraphs: string[]) =>
  schema.node(
    'doc',
    null,
    paragraphs.map(p =>
      schema.node('paragraph', null, p ? [schema.text(p)] : []),
    ),
  )

describe('kept words drying', () => {
  it('starts each word after the one before it, across paragraphs', () => {
    const doc = page('She ran.', 'Nobody followed.')
    const words = dryingWords(doc, { from: 1, to: doc.content.size })
    expect(words.map(w => doc.textBetween(w.from, w.to))).toEqual([
      'She',
      'ran.',
      'Nobody',
      'followed.',
    ])
    expect(words.map(w => w.delay)).toEqual([0, 45, 90, 135])
  })

  it('leaves the author’s own words alone', () => {
    const doc = page('Mine. Theirs too. Mine.')
    const words = dryingWords(doc, { from: 7, to: 18 })
    expect(words.map(w => doc.textBetween(w.from, w.to))).toEqual([
      'Theirs',
      'too.',
    ])
  })

  it('takes no longer over a long passage', () => {
    const doc = page(Array(400).fill('word').join(' '))
    const words = dryingWords(doc, { from: 1, to: doc.content.size })
    expect(words).toHaveLength(400)
    expect(words[399].delay).toBe(900)
  })
})

describe('crossing a goal', () => {
  it('counts only the step that reaches it', () => {
    expect(crossed(990, 1000, 1000)).toBe(true)
    expect(crossed(990, 1200, 1000)).toBe(true)
    expect(crossed(980, 990, 1000)).toBe(false)
    expect(crossed(1000, 1100, 1000)).toBe(false)
    expect(crossed(1100, 990, 1000)).toBe(false)
  })

  it('has nothing to reach without a goal', () => {
    expect(crossed(0, 10, 0)).toBe(false)
  })
})
