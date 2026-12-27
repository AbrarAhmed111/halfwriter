import { describe, expect, it } from '@jest/globals'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { blocksOf, closed, Prose } from '../story/prose'

describe('an answer sorted into what its lines are', () => {
  it('puts items that follow each other into one list, with their numbers', () => {
    expect(blocksOf(['Try this:', '- One', '* Two', 'Then:', '1. Go', '2) Stay'])).toEqual([
      { kind: 'text', text: 'Try this:' },
      { kind: 'list', items: [{ text: 'One', deep: 0 }, { text: 'Two', deep: 0 }] },
      { kind: 'text', text: 'Then:' },
      { kind: 'list', items: [{ no: '1', text: 'Go', deep: 0 }, { no: '2', text: 'Stay', deep: 0 }] },
    ])
  })

  it('keeps items below an item set in', () => {
    expect(blocksOf(['1. Mara', '   - lies', '2. John'])).toEqual([
      { kind: 'list', items: [{ no: '1', text: 'Mara', deep: 0 }, { text: 'lies', deep: 1 }, { no: '2', text: 'John', deep: 0 }] },
    ])
  })

  it('knows headings and quotes, and drops rules and empty lines', () => {
    expect(blocksOf(['## The fire ##', '---', '', '> She ran.', '>'])).toEqual([
      { kind: 'heading', text: 'The fire' },
      { kind: 'quote', text: 'She ran.' },
    ])
  })

  it('leaves ordinary sentences alone', () => {
    for (const text of ['*He drops his pen.*', '**Bold** start', '1984. What a year', '-5 degrees', '#hashtag', '3.5 miles'])
      expect(blocksOf([text])).toEqual([{ kind: 'text', text }])
  })
})

describe('words on their way in', () => {
  it('never shows a star that is still open', () => {
    expect(closed('It is **not')).toBe('It is **not**')
    expect(closed('It is **not ')).toBe('It is **not**')
    expect(closed('It is **not*')).toBe('It is **not**')
    expect(closed('It is *not')).toBe('It is *not*')
    expect(closed('It is **')).toBe('It is ')
    expect(closed('-')).toBe('')
  })

  it('leaves what is whole as it is', () => {
    for (const text of ['It is **not** it', 'It is *not*', '**All of it**', '2 * 3 * 4', 'Plain.', '- An item']) expect(closed(text)).toBe(text)
  })

  it('puts the caret behind the last words only', () => {
    const shown = renderToStaticMarkup(createElement(Prose, { text: ['One', '- Two', '- Three'], writing: true }))
    expect(shown.match(/pencil-caret/g)).toHaveLength(1)
    expect(shown).toMatch(/pencil-caret">Three/)
  })
})
