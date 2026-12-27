import { describe, expect, it } from '@jest/globals'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { EditorState } from '@tiptap/pm/state'
import { bare, blocksIn, losesMarks, putBack } from '../format'

const schema = getSchema([StarterKit.configure({ link: false, codeBlock: false, code: false })])
const t = (text: string, ...marks: string[]) => schema.text(text, marks.map(m => schema.marks[m].create()))
const p = (...content: ReturnType<typeof t>[]) => schema.node('paragraph', null, content)
const br = () => schema.node('hardBreak')
const page = (...content: ReturnType<typeof p>[]) => schema.node('doc', null, content)

const rich = page(
  schema.node('heading', { level: 2 }, [t('The letter')]),
  p(t('She was '), t('never', 'italic'), t(' coming '), t('back', 'bold', 'italic'), t('.')),
  p(t('Line one'), br(), t('line two')),
  schema.node('horizontalRule'),
  p(),
  schema.node('blockquote', null, [p(t('Dear Mara'))]),
  p(t('End <3 & <i> stays.')),
)
const all = (doc: typeof rich) => ({ from: 1, to: doc.content.size - 1 })
const sent = (doc: typeof rich, range = all(doc)) => blocksIn(doc, range).map(b => b.text)
const put = (doc: typeof rich, text: string, range = all(doc)) => {
  const tr = EditorState.create({ doc }).tr
  return { ok: putBack(tr, range, text), doc: tr.doc }
}

describe('sending a page and putting it back', () => {
  it('changes nothing when the same words come back', () => {
    const back = put(rich, sent(rich).join('\n'))
    expect(back.ok).toBe(true)
    expect(back.doc.toJSON()).toEqual(rich.toJSON())
  })

  it('keeps breaks, headings, quotes, dividers and empty lines around changed words', () => {
    const back = put(rich, sent(rich).map(l => l.replace('coming', 'going').replace('one', 'uno').replace('Dear', 'Dearest')).join('\n'))
    expect(back.doc.childCount).toBe(rich.childCount)
    expect(back.doc.toString()).toBe(
      rich.toString().replace('coming', 'going').replace('one', 'uno').replace('Dear', 'Dearest'))
  })

  it('leaves the page alone when the layout would suffer', () => {
    for (const text of ['One line for all of it.', sent(rich).join('\n').replace('</i>', '')])
      expect(put(rich, text)).toMatchObject({ ok: false, doc: rich })
    expect(put(rich, '  \n').ok).toBe(false)
  })

  it('lets plain paragraphs become more or fewer', () => {
    const doc = page(p(t('One.')), p(t('Two.')), p(t('Three.')))
    const range = { from: 1, to: 11 }
    expect(sent(doc, range)).toEqual(['One.', 'Two.'])
    expect(put(doc, 'A.\nB <i>b</i>.\nC.', range).doc.toString()).toBe(
      'doc(paragraph("A."), paragraph("B ", italic("b"), "."), paragraph("C."), paragraph("Three."))')
    expect(put(doc, 'All.', range).doc.toString()).toBe('doc(paragraph("All."), paragraph("Three."))')
  })

  it('changes only the part of a paragraph that was picked, and its spaces stay', () => {
    const doc = page(p(t('She ran home fast.')))
    const range = { from: 4, to: 14 }
    expect(sent(doc, range)).toEqual([' ran home '])
    expect(put(doc, 'walked home', range).doc.textContent).toBe('She walked home fast.')
  })
})

it('shows words without tags, even while they arrive', () => {
  expect(bare('a <i>b</i><br>c')).toBe('a b\nc')
  expect(bare('a <i')).toBe('a ')
  expect(bare('I <3 you')).toBe('I <3 you')
})

it('notices lost italics', () => {
  expect(losesMarks('a <i>b</i>', 'a b')).toBe(true)
  expect(losesMarks('a <i>b</i>', '<i>a</i> b')).toBe(false)
  expect(losesMarks('a<br>b', 'a b')).toBe(true)
})
