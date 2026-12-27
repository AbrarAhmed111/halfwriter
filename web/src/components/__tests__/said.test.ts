import { describe, expect, it } from '@jest/globals'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { said, untagged } from '../story/said'

const shown = (text: string) => renderToStaticMarkup(createElement(Fragment, null, ...said(text)))

describe('an answer with formatting in it', () => {
  it('shows no tags, and stars as italics or bold', () => {
    expect(shown('<span style="font-size:0.8em">*He drops his pen, jaw tight.*</span>')).toBe('<em>He drops his pen, jaw tight.</em>')
    expect(shown('That is **not** *it*.')).toBe('That is <strong>not</strong> <em>it</em>.')
  })

  it('keeps line breaks', () => {
    expect(untagged('One<br>two<br/>three')).toBe('One\ntwo\nthree')
    expect(untagged('<p>One</p><p>Two</p>')).toBe('One\nTwo\n')
  })

  it('hides a tag that is still on its way in', () => {
    for (const half of ['<', '<sp', '<span style="font', '</spa']) expect(untagged(`Hello ${half}`)).toBe('Hello ')
  })

  it('leaves other signs alone', () => {
    for (const text of ['I <3 you', '2 < 3 and 5 > 4', '2 * 3 * 4', '<Tide> is the title'])
      expect(untagged(text)).toBe(text)
    expect(shown('2 * 3 * 4')).toBe('2 * 3 * 4')
  })
})
