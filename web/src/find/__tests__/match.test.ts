import { describe, expect, it } from '@jest/globals'
import { finder } from '../match'

const found = (line: string, text: string, options: { caps?: boolean; whole?: boolean } = {}) =>
  finder({ text, caps: false, whole: false, ...options })!(line).map(s => line.slice(s.from, s.to))

describe('finding words', () => {
  it('has nothing to look for without words', () => {
    expect(finder({ text: '', caps: false, whole: false })).toBeNull()
  })

  it('minds capitals only when asked', () => {
    expect(found('Mara and MARA', 'mara')).toEqual(['Mara', 'MARA'])
    expect(found('Mara and MARA', 'Mara', { caps: true })).toEqual(['Mara'])
  })

  it('lets straight and curly quotes find each other', () => {
    expect(found('“Don’t,” she said. "Don\'t."', "don't")).toEqual(['Don’t', "Don't"])
    expect(found('“Don’t,” she said. "Don\'t."', 'don’t')).toEqual(['Don’t', "Don't"])
    expect(found('“No.” "No."', '"No."')).toEqual(['“No.”', '"No."'])
    expect(found('“No.” "No."', '“No.”')).toEqual(['“No.”', '"No."'])
  })

  it('treats signs as plain letters', () => {
    expect(found('What? (Yes.) a+b [1] x-y /z', '(yes.)')).toEqual(['(Yes.)'])
    expect(found('What? a+b', 'a+b')).toEqual(['a+b'])
    expect(found('x-y', 'x-y')).toEqual(['x-y'])
    expect(found('a/b\\c^$|', '\\c^$|')).toEqual(['\\c^$|'])
  })

  it('knows where words end in any alphabet', () => {
    expect(found('Ann, Anna, Ann’s, Joann', 'ann', { whole: true })).toEqual(['Ann', 'Ann'])
    expect(found('Zoë, Zo, Zoëlle', 'zo', { whole: true })).toEqual(['Zo'])
    expect(found('Иван, Ивана, ИВАН', 'иван', { whole: true })).toEqual(['Иван', 'ИВАН'])
    expect(found('Élan élan mélange', 'élan', { whole: true })).toEqual(['Élan', 'élan'])
    expect(found('He said “no” twice', '“no”', { whole: true })).toEqual(['“no”'])
    expect(found('木村さんは木の下', '木', { whole: true })).toHaveLength(2)
  })

  it('finds an accent however it is stored', () => {
    const apart = 'Rene\u0301e'
    expect(found(`Renée ${apart}`, 'renée')).toEqual(['Renée', apart])
    expect(found(`Renée ${apart}`, apart)).toEqual(['Renée', apart])
    expect(found('cafe\u0301 café cafe', 'cafe')).toEqual(['cafe'])
  })

  it('finds a hard space with a plain one', () => {
    expect(found('Mr\u00a0Tull', 'Mr Tull')).toEqual(['Mr\u00a0Tull'])
  })
})
