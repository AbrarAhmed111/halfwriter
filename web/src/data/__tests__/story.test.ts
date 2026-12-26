import { describe, expect, it } from '@jest/globals'
import { parseManuscript, sampleManuscript } from '@/utils/import'
import { diffWords } from '@/utils/diff'
import { answer, findByMeaning, revise } from '@/utils/cowriter'
import { chaptersOf, locate, projectWords, toPlain } from '@/utils/text'
import { readScene } from '@/components/write/reader'
import { seedProjects } from '..'
import { ashenAnswers } from '../answers'

const project = seedProjects()['the-ashen-crown']
const sceneText = (id: string) => toPlain(locate(project, id)!.scene.html)

describe('the mock novel holds together', () => {
  it('has a book of about 72,000 words over 32 chapters', () => {
    expect(chaptersOf(project)).toHaveLength(32)
    expect(projectWords(project)).toBeGreaterThan(71_000)
    expect(projectWords(project)).toBeLessThan(73_500)
  })

  it('backs every fact with a sentence that is really in its scene', () => {
    project.facts.forEach(f => {
      expect({ id: f.id, found: sceneText(f.scene).includes(f.quote) }).toEqual({
        id: f.id,
        found: true,
      })
      expect(project.entities.map(e => e.id)).toContain(f.entity)
    })
  })

  it('quotes conflicts exactly, so they can be marked and fixed in place', () => {
    project.issues.forEach(i =>
      [i.earlier, i.now].forEach(x =>
        expect({ id: i.id, found: sceneText(x.scene).includes(x.mark) }).toEqual({
          id: i.id,
          found: true,
        }),
      ),
    )
  })

  it('leaves a clean sentence when a suggested wording is used', () => {
    project.issues.forEach(i => {
      const fixed = sceneText(i.now.scene).replace(i.now.mark, i.fix)
      expect({ id: i.id, doubled: fixed.match(/\b(\w+ \w+) \1\b/i)?.[0] }).toEqual({
        id: i.id,
        doubled: undefined,
      })
    })
  })

  it('points every reference at something that exists', () => {
    const ids = new Set(project.entities.map(e => e.id))
    project.entities.forEach(e =>
      e.relationships?.forEach(r => expect(ids).toContain(r.to)),
    )
    project.events.forEach(e => e.who.forEach(w => expect(ids).toContain(w)))
    ashenAnswers.forEach(a => a.cites.forEach(c => expect(locate(project, c)).not.toBeNull()))
  })

  it('obeys its own tone lock', () => {
    chaptersOf(project)
      .flatMap(c => c.scenes)
      .forEach(s => expect(toPlain(s.html)).not.toMatch(/—|\bvery\b/i))
  })
})

describe('mock engine', () => {
  it('marks a conflict fixed once its wording is gone', () => {
    const copy = structuredClone(project)
    const scene = locate(copy, 'c31s2')!.scene
    scene.html = scene.html.replace('bare palm', 'cut palm')
    expect(readScene(copy, 'c31s2').fixed).toEqual(['i1'])
    expect(readScene(project, 'c31s2').fixed).toEqual([])
  })

  it('suggests a new name only once it recurs', () => {
    const copy = structuredClone(project)
    const scene = locate(copy, 'c31s3')!.scene
    scene.html = '<p>There was a man called Halloran. She knew Halloran.</p>'
    expect(readScene(copy, 'c31s3').facts.map(f => f.entity)).toEqual(['new:Halloran'])
  })

  it('always changes the text it is asked to revise', () => {
    const line = 'The stone was wet.'
    ;(['rewrite', 'expand', 'describe', 'tension'] as const).forEach(a =>
      expect(revise(a, line, 0)).not.toBe(line),
    )
  })

  it('answers with scenes, and says so when it finds nothing', () => {
    expect(answer(project, 'Where is the feed sack?').cites).toContain('c9s1')
    expect(answer(project, 'zzzz').cites).toEqual([])
  })

  it('finds scenes by idea', () => {
    const hits = findByMeaning(project, 'the first encounter with the ring')
    expect(hits[0].scene).toBe('c8s1')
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
    const found = parseManuscript('the-salt-letters.md', sampleManuscript)
    const named = (kind: string) => found.entities.filter(e => e.kind === kind).map(e => e.name)
    expect(found.title).toBe('The Salt Letters')
    expect(found.parts.flatMap(p => p.chapters).map(c => c.scenes.length)).toEqual([2, 1, 2, 1])
    expect(named('character')).toEqual(expect.arrayContaining(['Wren Abbot', 'Halden', 'Tull', 'Ines']))
    expect(named('location')).toContain('Carrow')
  })
})
