import { describe, expect, it } from '@jest/globals'
import { ending } from '../text'

describe('ending', () => {
  it('keeps whole paragraphs from the end', () => {
    expect(ending(['a'.repeat(150), '“Take it off,” he said.', 'The lantern went out.'], 60)).toEqual([
      '“Take it off,” he said.',
      'The lantern went out.',
    ])
  })
  it('cuts one long paragraph between sentences', () => {
    expect(ending(['She waited all night. “No.” He left. The door shut.'], 25)).toEqual([
      'He left. The door shut.',
    ])
  })
  it('cuts one long sentence between words', () => {
    expect(ending(['the rain came down on the harbour all night'], 20)).toEqual([
      '…harbour all night',
    ])
  })
  it('has nothing to show for an empty page', () => {
    expect(ending([])).toEqual([])
  })
})
