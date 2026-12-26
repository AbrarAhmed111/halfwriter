import { expect, it } from '@jest/globals'
import { emptyProject } from '@/data'
import type { Project } from '@/utils/types'
import { untouchedExample } from '../keep'

/** The shortest of the example stories the app used to come with. */
const thriller = (): Project => ({
  ...emptyProject('untitled-thriller', 'Untitled Thriller', 'Thriller'),
  parts: [
    {
      id: 'thriller-p1',
      title: 'Part one',
      chapters: [
        { id: 'thriller-c1', title: 'Chapter one', summary: '', goal: 2300, scenes: [{ id: 'thriller-c1s1', title: 'Scene 1', place: 'Route 9', who: [], when: '', words: 1840, html: '<p>The motel charged by the week and asked you to pay in the order you meant to leave.</p>', status: 'done' }] },
        { id: 'thriller-c2', title: 'Chapter two', summary: '', goal: 2300, scenes: [{ id: 'thriller-c2s1', title: 'Scene 1', place: 'Room 14', who: [], when: '', words: 1360, html: '<p>There was a phone in the bathtub. It was still warm, and it was ringing.</p>', status: 'drafting' }] },
      ],
    },
  ],
})

it('knows an old example story nobody touched', () => {
  expect(untouchedExample(thriller())).toBe(true)
})

it('leaves alone anything the writer wrote', () => {
  const changed = thriller()
  changed.parts[0].chapters[0].scenes[0].html += '<p>Mine.</p>'
  expect(untouchedExample(changed)).toBe(false)
  expect(untouchedExample(emptyProject('untitled-thriller', 'Untitled Thriller', 'Thriller'))).toBe(false)
  expect(untouchedExample({ ...thriller(), id: 'mine' })).toBe(false)
})
