import { describe, expect, it } from '@jest/globals'
import { novel } from '@/memory/__fixtures__/story'
import { toBackup } from '../export'
import { cleanHtml } from '../prose'
import { asNew, readCopy } from '../restore'
import type { Project } from '../types'

const ai = { provider: 'gemini' as const, model: 'gemini-2.5-flash-lite' }

/** A story with something in every field there is. */
function full(): Project {
  const base = novel()
  const [first] = base.parts[0].chapters
  Object.assign(first, { summaryOf: 'x1', past: true })
  first.scenes[0].html =
    '<h2>One</h2><p>A <strong>b <em>c</em></strong> &amp; &lt;d&gt;&nbsp;<u>e</u> <s>f</s><br>g “é” 日本 🌊</p><p></p><blockquote><p>h</p></blockquote><ul><li><p>i</p></li></ul><ol start="3"><li><p>j</p><ol type="a"><li><p>k</p></li></ol></li></ol><hr><p>l</p>'
  base.parts[0].chapters[3].archived = true
  base.parts.push({ id: 'p2', title: 'Empty part', chapters: [] })
  const layer = { book: 'one', title: 'One', way: 'after' as const, id: 'john', name: 'John', aliases: [], role: '', summary: '', traits: [], past: 'a', wants: 'b', speech: 'c', bonds: ['d'], known: ['e'] }
  Object.assign(base.entities[0], {
    past: 'p', now: 'n', mood: 'm', knows: ['k'], unaware: ['u'], learns: [{ text: 'l', chapter: 4 }, { text: 'm', chapter: 5, belief: true }], ai, aliases: ['Johnny'], appears: [2, 5],
    portrait: 'data:image/jpeg;base64,/9j/4AA=',
    tracks: [{ label: 'Trust', points: [{ chapter: 1, level: 2, word: 'low', note: '' }] }],
    arc: [{ stage: 'Start', chapter: 1, text: 't' }],
    // The same name for him in two books is not a mistake.
    from: [layer, { ...layer, book: 'two', title: 'Two' }],
  })
  const excerpt = { scene: 'c1s1', before: 'a', mark: 'b', after: 'c' }
  return {
    ...base,
    author: 'Ada', art: 'data:image/jpeg;base64,/9j/4AA=', days: { '2026-12-26': 12 }, due: '2027-03-01',
    leave: [{ scene: 'c1s1', text: 'Exactly so.' }], noticed: { c1s1: 'x' }, unwanted: ['u'], summaries: 'auto',
    review: {
      read: { c1s1: 'x' }, meant: ['m'], finished: true, at: 5, lost: 1, ai,
      facts: [{ id: 'k', text: 't', scene: 'c1s1', quote: 'q', open: true, closed: 'c1s1' }],
      findings: [{ id: 'o', area: 'voice', kind: 'craft', text: 't', at: excerpt, against: excerpt, loose: true, who: 'john', idea: 'i', status: 'meant', ai }],
    },

    facts: [{ id: 'f', entity: 'john', text: 't', status: 'canon', scene: 'c1s1', quote: 'q', confidence: 0.5, rumour: true }],
    issues: [{ id: 'i', kind: 'World rule', title: 't', why: 'w', earlier: excerpt, now: excerpt, note: { id: 'john', name: 'John' }, canon: 'c', fix: 'f', status: 'ignored', ai }],
    checked: { at: 5, stamp: 's', lost: 1, ai },
    threads: [{ id: 't', name: 'n', question: 'q', status: 'dormant', beats: [{ chapter: 1, text: 'b' }], payoff: 9, unclear: true, planted: { scene: 'c1s1', quote: 'q' }, touched: [{ scene: 'c1s1' }], paid: { scene: 'c1s1' }, note: '', ai }],
    events: [{ id: 'e', title: 't', detail: 'd', year: -40, season: 'Winter', day: '', chapter: 1, who: ['john'], place: 'x', ai }],
    snapshots: [{ id: 's', scene: 'c1s1', at: 1, label: 'l', by: 'ai', ai, html: '<p>Old <em>words</em></p>' }],
    style: { ...base.style, tone: ['dry'], sample: 'x' },
    rules: [{ id: 'r', text: 'no', on: false }],
    intents: [{ id: 'n', text: 't', until: 3, about: 'a' }],
    decisions: [{ id: 'd', text: 't', reason: 'r', date: 'May 1', status: 'proposed' }],
    overview: { premise: 'p', themes: 't', conflicts: 'c', direction: 'd', ending: 'e' },
    follows: { book: 'one', title: 'One', way: 'both', rest: { zero: 'after' }, apart: ['one/mara'] },
    origins: { john: [{ import: 'i', proposal: 'p', doc: 'd', section: 's', quote: 'q' }, { import: 'told-m', proposal: 'p', doc: '', section: '', talk: 't', message: 'm', at: 5, as: 'correction', was: { text: 'old', who: ['a'], chapter: 3 } }] },
  }
}
const copy = (change: object) => readCopy(JSON.stringify({ ...JSON.parse(toBackup(full())), ...change }))
const scene = (more: object) => ({ id: 's', title: 'S', html: '', words: 0, place: '', who: [], when: '', status: 'done', ...more })
const parts = (...scenes: object[]) => [{ id: 'p', title: 'P', chapters: [{ id: 'c', title: 'C', scenes }] }]

describe('a full copy', () => {
  it('comes back unchanged', () => {
    const story = full()
    const back = asNew(readCopy(toBackup(story)), {})
    expect(back).toEqual(story)
    expect(toBackup(back)).toBe(toBackup(story))
  })
  it('never takes the place of a story that is here', () => {
    const story = full()
    const here = { novel: story, 'novel-2': story }
    const back = asNew(readCopy(toBackup(story)), here)
    expect(back.id).toBe('novel-3')
    expect({ ...back, id: 'novel' }).toEqual(story)
    expect(here.novel).toBe(story)
  })
  it('fills in what older copies lack', () => {
    const back = readCopy(JSON.stringify({ id: 'old', title: 'Old', parts: parts({ id: 's', html: '<p>Two words</p>' }) }))
    expect(back).toMatchObject({ genre: '', target: 80_000, entities: [], snapshots: [], rules: [], current: 's' })
    expect(back.style.pov).toBe('Third person limited')
    expect(back.parts[0].chapters[0]).toMatchObject({ summary: '', goal: 2400 })
    expect(back.parts[0].chapters[0].scenes[0]).toMatchObject({ words: 2, who: [], status: 'drafting' })
    expect('plans' in back || 'overview' in back || 'follows' in back).toBe(false)
  })
})

describe('a damaged copy', () => {
  it.each([
    ['cut off halfway', toBackup(full()).slice(0, 900), /damaged/],
    ['not a copy', 'Once upon a time', /isn’t a full copy/],
    ['empty', '', /isn’t a full copy/],
    ['a list', '[]', /isn’t a full copy/],
    ['something else', '{"name":"web"}', /isn’t a full copy/],
    ['only notes', '{"project":"X","entries":[],"threads":[]}', /only the notes/],
    ['parts that are no list', '{"parts":{}}', /damaged/],
    ['no chapters', '{"parts":[]}', /damaged/],
    ['a chapter that is missing', '{"parts":[{"chapters":[null]}]}', /damaged/],
    ['a scene with no words to read', JSON.stringify({ parts: parts({ html: 5 }) }), /damaged/],
  ])('is refused when it is %s', (_, text, says) => {
    expect(() => readCopy(text)).toThrow(says)
  })
  it('mends what it can', () => {
    const back = copy({
      target: 'lots', days: { a: -4, b: 'x' }, due: 'soon', editedAt: null, current: 'nowhere', style: 7, checked: 'yes',
      entities: [null, 4, { id: 'x', name: 'X', kind: 'dragon', aliases: 'no', appears: ['1', 2] }, { id: 'x', name: 'Y' }],
      threads: 'none', follows: { way: 'after' },
    })
    expect(back).toMatchObject({ target: 80_000, days: {}, current: 'c1s1', threads: [] })
    expect(back.style.tense).toBe('Past')
    expect(back.entities[0]).toMatchObject({ id: 'x', kind: 'character', aliases: [], appears: [2] })
    expect(back.entities.map(e => e.name)).toEqual(['X', 'Y'])
    expect(back.entities[1].id).not.toBe('x')
    expect('checked' in back || 'follows' in back).toBe(false)
  })
  it('gives scenes that share an id their own', () => {
    const back = readCopy(JSON.stringify({ parts: parts(scene({ html: '<p>a</p>' }), scene({ html: '<p>b</p>' })) }))
    const [a, b] = back.parts[0].chapters[0].scenes
    expect(a.id).not.toBe(b.id)
    expect([a.html, b.html]).toEqual(['<p>a</p>', '<p>b</p>'])
  })
  it('always has a scene to open', () => {
    const back = readCopy('{"parts":[{"chapters":[{"archived":true,"scenes":[]}]}]}')
    expect(back.parts[0].chapters[0].archived).toBeUndefined()
    expect(back.current).toBe(back.parts[0].chapters[0].scenes[0].id)
  })
})

describe('a hostile copy', () => {
  it.each([
    ['<p>a<script>alert(1)</script>b</p>', '<p>ab</p>'],
    ['<img src=x onerror=alert(1)><p onclick="x()" style="y">a</p>', '<p>a</p>'],
    ['<svg><p>x</p><script>1</script></svg><p>a</p>', '<p>a</p>'],
    ['<p><a href="javascript:x">link</a></p>', '<p>link</p>'],
    ['<iframe src="//evil"></iframe><p>a', '<p>a</p>'],
    ['<<script>script>alert(1)</script>', '&lt;'],
    ['<p>a<!-- <b>x</b> --></p><!--<p>b', '<p>a</p>'],
    ['<p>1 < 2</p><p title="<script>">', '<p>1 &lt; 2</p><p>"></p>'],
    ['<b><i>x</b></i><p><p>y</p>', '<strong><em>x</em></strong><p></p><p>y</p>'],
    ['<ol start="1" onclick=x><p>a</p></ol>', '<ol start="1"><li><p>a</p></li></ol>'],
    ['İİİ<style>p{}</style><p>a</p>', 'İİİ<p>a</p>'],
    ['<img src=x onerror=alert(1) ', '&lt;img src=x onerror=alert(1) '],
  ])('loses all but the writing in %s', (given, left) => {
    expect(cleanHtml(given)).toBe(left)
  })
  it('is cleaned in scenes and in earlier versions', () => {
    const bad = '<p>a<img src=x onerror=alert(1)></p>'
    const back = copy({ parts: parts(scene({ html: bad })), snapshots: [{ id: 'v', scene: 's', html: bad }] })
    expect(back.parts[0].chapters[0].scenes[0].html).toBe('<p>a</p>')
    expect(back.snapshots[0].html).toBe('<p>a</p>')
  })
  it('can’t reach the web, the insides of the app or another story', () => {
    const back = readCopy(
      `{"id":"__proto__","title":"../Up","__proto__":{"admin":true},"extra":{"a":1},"art":"https://evil.example/x.png",
        "origins":{"__proto__":[{"doc":"x"}],"ok":[]},"entities":[{"id":"constructor","name":"N","ai":{"provider":"evil","model":"m"}}],
        "parts":${JSON.stringify(parts(scene({ html: '<p>a</p>' })))}}`,
    )
    expect(({} as { admin?: boolean }).admin).toBeUndefined()
    expect((back as { admin?: boolean }).admin).toBeUndefined()
    expect(Object.keys(back)).not.toEqual(expect.arrayContaining(['extra']))
    expect(back.art).toBeUndefined()
    expect(Object.keys(back.origins!)).toEqual(['ok'])
    expect(back.entities[0].ai).toBeUndefined()
    expect(back.entities[0].id).not.toBe('constructor')
    expect(asNew(back, {}).id).toBe('up')
    expect(asNew({ ...back, id: 'constructor' }, {}).id).toBe('constructor-2')
    expect(asNew({ ...back, id: '../settings' }, {}).id).toBe('up')
    expect(asNew({ ...back, id: 'a', follows: { book: 'a', title: '', way: 'after' } }, {}).follows).toBeUndefined()
  })
  it('is read quickly, however it is nested or left open', () => {
    const began = performance.now()
    cleanHtml('<b>'.repeat(40_000))
    cleanHtml('<blockquote>'.repeat(20_000) + 'x' + '</blockquote>'.repeat(20_000))
    cleanHtml('<a "'.repeat(40_000))
    cleanHtml('<'.repeat(100_000))
    cleanHtml('<script>'.repeat(40_000))
    cleanHtml('<!--'.repeat(40_000))
    expect(performance.now() - began).toBeLessThan(3_000)
  })
})

it('drops a portrait that is an address on the web', () => {
  const person = { id: 'a', kind: 'character', name: 'Ada', aliases: [], role: '', summary: '', traits: [], appears: [] }
  const back = copy({ entities: [{ ...person, portrait: 'https://evil.example/x.png' }] })
  expect(JSON.stringify(back)).toContain('"Ada"')
  expect(JSON.stringify(back)).not.toContain('evil.example')
})
