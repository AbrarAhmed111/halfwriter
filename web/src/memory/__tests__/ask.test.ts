import { describe, expect, it } from '@jest/globals'
import type { Message } from '@/utils/types'
import { entry, novel } from '../__fixtures__/story'
import { aimOf, seeking } from '../ask'
import { termsOf } from '../search'

const you = (text: string): Message => ({ id: text, from: 'you', text: [text], cites: [] })
const ai = (text: string, failed?: boolean): Message => ({ id: `ai-${text}`, from: 'ai', text: [text], cites: [], failed })
const project = novel()

describe('what a question is looked up by', () => {
  it('goes back to the question a “?” is still waiting on', () => {
    const text = seeking(project, '?', [you('how do john dies?'), ai('We couldn’t reach the server.', true)])
    expect(text).toContain('how do john dies?')
    expect(text).not.toContain('server')
    expect(aimOf(project, text, 5).who).toEqual(['john'])
  })
  it('follows “he” and “why” back to who was talked about', () => {
    const chat = [you('Who keeps the lighthouse?'), ai('Fenn keeps it.')]
    expect(aimOf(project, seeking(project, 'why does he do it?', chat), 5).who).toEqual(['fenn'])
    const longer = [...chat, you('why?'), ai('Nobody says.')]
    expect(seeking(project, 'and then?', longer)).toContain('Who keeps the lighthouse?')
  })
  describe('about someone without a name', () => {
    const boy = { ...entry('character', 'The boy', 'Lives alone in the stone house.'), id: 'boy' }
    const nameless = novel({ entities: [...project.entities, boy] })
    it('knows them however they are described', () => {
      for (const q of ['who is the afghan boy', 'Who is the boy?', 'why does that poor little boy climb?']) expect(aimOf(nameless, q, 5).who).toEqual(['boy'])
      for (const q of ['who is the afghan girl', 'is there a boy?', 'who is the boyar']) expect(aimOf(nameless, q, 5).who).toEqual([])
    })
    it('follows “him” back to them, and not to who is in the open scene', () => {
      const chat = [you('who is the afghan boy'), ai('An unnamed youth who climbs the stalk.')]
      expect(aimOf(nameless, seeking(nameless, 'what happens to him, provide full story', chat), 5).who).toEqual(['boy'])
    })
    it('follows “him” to whoever the last answer rested on', () => {
      const chat = [you('who climbs the stalk twice?'), { ...ai('An unnamed youth.'), refs: ['boy'] }]
      expect(aimOf(nameless, seeking(nameless, 'what happens to him?', chat), 5).who).toEqual(['boy'])
    })
  })
  it('leaves a question that stands on its own alone', () => {
    const chat = [you('Who keeps the lighthouse?'), ai('Fenn keeps it.')]
    for (const q of ['Who is Mara?', 'What happens in chapter 3?', 'When does the ferry leave the harbour?'])
      expect(seeking(project, q, chat)).toBe(q)
  })
  it('finds a death however it is put', () => {
    expect(new Set(['die', 'dies', 'died', 'dying', 'dead', 'death'].flatMap(termsOf)).size).toBe(1)
    expect(aimOf(project, 'who died?', 5).kinds).toContain('plan')
  })
})
