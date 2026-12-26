import { describe, expect, it } from '@jest/globals'
import { contextFor } from '@/components/write/context'
import { emptyProject } from '@/data'
import library, { library as change } from '@/store/librarySlice'
import type { Entity, EntityKind, Project } from '@/utils/types'

const entry = (kind: EntityKind, name: string, summary: string, more: Partial<Entity> = {}): Entity => ({
  id: name.toLowerCase().replace(/ /g, '-'),
  kind,
  name,
  aliases: [],
  role: '',
  summary,
  traits: [],
  appears: [],
  ...more,
})

function storyWith(text: string, more: Partial<Project> = {}) {
  const project = { ...emptyProject('mine', 'Mine', 'Mystery'), ...more }
  project.parts[0].chapters[0].scenes[0].html = `<p>${text}</p>`
  return project
}
const sent = (project: Project, off: string[] = []) => 
  contextFor(project, project.current, 2000)
    .filter(p => p.text && !off.includes(p.id))
    .map(p => `## ${p.name}\n${p.text}`)
    .join('\n\n')

describe('the plan', () => {
  it('is sent whole, in chapter order, saying what is still to come', () => {
    const text = sent(
      storyWith('She waited.', {
        plans: [
          { id: 'a', text: 'A sequel follows Ines' },
          { id: 'b', text: 'John dies', chapter: 40 },
          { id: 'c', text: 'John meets Mara', chapter: 1 },
        ],
      }),
    )
    expect(text).toContain(
      '- Chapter 1 (this chapter): John meets Mara\n- Chapter 40 (still to come): John dies\n- Some time: A sequel follows Ines',
    )
  })

  it('is there before a word is written, and can be turned off', () => {
    const blank = { ...emptyProject('mine', 'Mine', ''), overview: { premise: 'Mara did it.' } }
    expect(sent(blank)).toContain('Mara did it.')
    expect(sent(blank, ['overview'])).not.toContain('Mara did it.')
  })

  it('is missing from stories saved before there was one', () => {
    expect(contextFor(storyWith('She waited.'), 'mine-c1s1', 2000).map(p => p.id)).not.toContain('plan')
  })

  it('can be written, changed and taken away', () => {
    const at = { project: 'mine' }
    const run = (state: ReturnType<typeof library>, action: Parameters<typeof library>[1]) => library(state, action)
    let state = run({ projects: { mine: storyWith('') } }, change.planPut({ ...at, plan: { id: 'a', text: 'John dies' } }))
    state = run(state, change.planPut({ ...at, plan: { id: 'a', text: 'John lives', chapter: 4 } }))
    expect(state.projects.mine.plans).toEqual([{ id: 'a', text: 'John lives', chapter: 4 }])
    state = run(state, change.planRemoved({ ...at, id: 'a' }))
    expect(state.projects.mine.plans).toEqual([])
  })
})

describe('decisions', () => {
  it('are sent with their reasons', () => {
    const decisions = [{ id: 'd', text: 'The door never speaks', reason: 'It is scarier', date: 'May 1' }]
    expect(sent(storyWith('She waited.', { decisions }))).toContain(
      '## Already decided\n- The door never speaks (It is scarier)',
    )
  })
})

describe('the world', () => {
  const entities = [
    entry('lore', 'Magic', 'Magic costs warmth.'),
    entry('faction', 'The Ashen Order', 'Guards the crown.', { aliases: ['the Order'] }),
    entry('item', 'Silver Ring', 'Belonged to Daniel.'),
    entry('location', 'Carrow', 'A port.'),
    entry('item', 'Tide Table', 'One night is circled.'),
  ]

  it('sends rules always, and the rest when the page names it', () => {
    const text = sent(storyWith('The order wanted the silver ring back in Carrow.', { entities }))
    for (const s of ['Magic costs warmth.', 'Guards the crown.', 'Belonged to Daniel.', 'A port.'])
      expect(text).toContain(s)
    expect(text).not.toContain('One night is circled.')
  })

  it('sends what the writer asked to remember about it', () => {
    const fact = { id: 'f', entity: 'silver-ring', text: 'It is cracked', status: 'canon' as const, scene: 'mine-c1s1', quote: '', confidence: 1 }
    expect(sent(storyWith('A silver ring.', { entities, facts: [fact] }))).toContain('It is cracked')
  })

  it('sends a place once, however it got there', () => {
    const project = storyWith('Back in Carrow.', { entities })
    project.parts[0].chapters[0].scenes[0].place = 'Carrow'
    expect(sent(project).split('A port.')).toHaveLength(2)
  })
})
