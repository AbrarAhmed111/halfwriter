import { describe, expect, it } from '@jest/globals'
import { readScene } from '@/components/write/reader'
import { novel } from '@/memory/__fixtures__/story'
import { findScenes } from '../cowriter'
import { diffWords } from '../diff'
import { parseManuscript } from '../import'

const manuscript = `# The Salt Letters

## Low Water

The first letter came up with the tide, folded small and sealed with candle wax, and Wren Abbot thought it was a razor clam until she stepped on it.

She read it standing in the mud. It was addressed to her aunt. Her aunt had been dead since March, and the ink had not run.

* * *

At the net loft Halden was mending the same net he had been mending all week. Wren put the letter on the bench in front of him.

"That's Ines's hand," said Halden. He did not touch it. "Where did you get that?"

"Skerry Point," said Wren.

He got up and shut the door, and only then did he look at it again.

## The Postmaster

There had been no post from Skerry Point in nineteen years. Mr Tull said so twice, once to Wren and once to the wall behind her.

"Letters go in at Carrow," said Tull. "They come out at Carrow. That's all I know about letters."

Wren asked him who had the key before he did. Tull straightened his stamps. He had a great many stamps, and it took him some time.

## Ines

Ines had taught her to swim, to swear and to gut a mackerel, in that order. She had never once mentioned Skerry Point. Wren went through the house in Carrow drawer by drawer, looking for the place where not mentioning it had left a mark.

* * *

It was in the tea caddy. Nineteen stubs of candle wax, and a tide table for the coming year with one night circled.

Halden came to the back door without knocking. "Don't go," he said. He was looking at the tide table and not at Wren. "Whatever she's asking you for. She asked me first."

## The Causeway

At low water you could walk from Carrow to Skerry Point in forty minutes, if you left on time and did not stop to look at anything.

Wren left on time. Halfway across she turned round, and there was a light in the net loft, and Halden standing in front of it with his hand up. She could not tell whether he was waving or counting.
`

describe('reading the story in the browser', () => {
  it('marks a conflict fixed once its wording is gone', () => {
    const issue = { id: 'i1', status: 'open', now: { scene: 'c5s1', mark: 'kitchen was cold' } }
    const story = novel({ issues: [issue] as never })
    expect(readScene(story, 'c5s1').fixed).toEqual([])
    const { scenes } = story.parts[0].chapters[4]
    scenes[0].html = scenes[0].html.replace('was cold', 'was warm')
    expect(readScene(story, 'c5s1').fixed).toEqual(['i1'])
  })

  it('suggests a new name only once it recurs', () => {
    const story = novel()
    const { scenes } = story.parts[0].chapters[4]
    scenes[0].html = '<p>There was a man called Halloran.</p>'
    expect(readScene(story, 'c5s1').facts).toEqual([])
    scenes[0].html = '<p>There was a man called Halloran. She knew Halloran.</p>'
    expect(readScene(story, 'c5s1').facts.map(f => f.entity)).toEqual(['new:Halloran'])
  })

  it('finds the scenes that share the most words', () => {
    expect(findScenes(novel(), 'gulls at the lighthouse')[0].scene).toBe('c8s1')
    expect(findScenes(novel(), 'zzzz')).toEqual([])
  })
})

describe('text tools', () => {
  it('rebuilds both sides of a diff', () => {
    const a = 'The door was very worn.'
    const b = 'The door was worn smooth.'
    const spans = diffWords(a, b)
    const side = (skip: string) =>
      spans.filter(s => s.type !== skip).map(s => s.text).join('')
    expect(side('add')).toBe(a)
    expect(side('cut')).toBe(b)
    expect(spans.map(s => s.type)).toEqual(['same', 'cut', 'add'])
  })

  it('splits an imported manuscript into chapters, scenes and names', () => {
    const found = parseManuscript('the-salt-letters.md', manuscript)
    const named = (kind: string) => found.entities.filter(e => e.kind === kind).map(e => e.name)
    expect(found.title).toBe('The Salt Letters')
    expect(found.parts.flatMap(p => p.chapters).map(c => c.scenes.length)).toEqual([2, 1, 2, 1])
    expect(named('character')).toEqual(expect.arrayContaining(['Wren Abbot', 'Halden', 'Tull', 'Ines']))
    expect(named('location')).toContain('Carrow')
  })
})
