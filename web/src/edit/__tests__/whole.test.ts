import { describe, expect, it } from '@jest/globals'
import { wholeOf } from '@/components/edit/whole'
import type { Change, EditSession } from '../types'

const para = (id: string, text: string) => ({ id, scene: 's1', at: 0, text })
const change = (id: string, paras: string[], to: string[], state: Change['state'] = 'open') => ({ id, paras, to, state, kind: 'grammar', why: '', warnings: [] })
const doc = (changes: unknown[]) => ({ paras: [para('a', 'One.'), para('b', 'Two.'), para('c', 'Three.')], changes }) as unknown as EditSession
const texts = (changes: unknown[]) => wholeOf(doc(changes)).map(p => p.text)

describe('the complete new version', () => {
  it('is every paragraph, changed or not', () => expect(texts([change('1', ['b'], ['Two, better.'])])).toEqual(['One.', 'Two, better.', 'Three.']))
  it('joins and splits where the co-writer did', () => {
    expect(texts([change('1', ['a', 'b'], ['One and two.'])])).toEqual(['One and two.', 'Three.'])
    expect(texts([change('1', ['c'], ['Three.', 'And four.'])])).toEqual(['One.', 'Two.', 'Three.', 'And four.'])
  })
  it('leaves out what the author refused', () => expect(texts([change('1', ['b'], ['Two, better.'], 'refused')])).toEqual(['One.', 'Two.', 'Three.']))
})
