/** Letters only one language uses, or mostly. Checked in order, so Japanese goes before Chinese. */
const SCRIPTS: [string, RegExp][] = [
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['ko', /\p{Script=Hangul}/gu],
  ['zh', /\p{Script=Han}/gu],
  ['ur', /[ٹڈڑںےہھ]/g],
  ['fa', /[پچژگ]/g],
  ['ar', /\p{Script=Arabic}/gu],
  ['he', /\p{Script=Hebrew}/gu],
  ['uk', /[іїєґ]/gi],
  ['ru', /\p{Script=Cyrillic}/gu],
  ['el', /\p{Script=Greek}/gu],
  ['hi', /\p{Script=Devanagari}/gu],
  ['bn', /\p{Script=Bengali}/gu],
  ['ta', /\p{Script=Tamil}/gu],
  ['th', /\p{Script=Thai}/gu],
]
/** Small words that turn up in every few sentences of a language. */
const WORDS: Record<string, string> = {
  en: 'the and was of to that with he she had his her not they',
  es: 'el los las una que con por para pero como más estaba su del',
  fr: 'le les des une et est dans que pas avec elle il était qui',
  de: 'der die das und ist nicht ein eine mit sie er war den ich',
  it: 'il gli una che di non con per era più sono della lei suo',
  pt: 'os as uma que não com para mais ela ele era seu do da',
  nl: 'de het een en van niet dat was zijn haar met hij ze naar',
  sv: 'och att det som en inte hon han var den med för på av',
  pl: 'nie się że na jest był była do jak ale to jego jej za',
  tr: 've bir bu için ama daha gibi çok ne değil onun sonra kadar o',
  id: 'yang dan di itu dengan tidak dia ini untuk dari ke akan pada ada',
}

/** Which language a story is written in, as far as its letters and small words tell. Undefined when they don't. */
export function languageOf(text: string): string | undefined {
  const sample = text.slice(0, 20_000)
  const all = sample.match(/\p{L}/gu)?.length ?? 0
  if (!all) return undefined
  // A few letters are enough for the ones that share a script with a bigger language.
  const found = SCRIPTS.find(([id, test]) =>
    (sample.match(test)?.length ?? 0) > all * (/^(?:ja|ur|fa|uk)$/.test(id) ? 0.02 : 0.4))
  if (found) return found[0]
  const words = sample.toLowerCase().match(/\p{L}+/gu) ?? []
  const [best, next] = Object.entries(WORDS)
    .map(([id, list]) => {
      const small = new Set(list.split(' '))
      return { id, n: words.filter(w => small.has(w)).length }
    })
    .sort((a, b) => b.n - a.n)
  return best.n > next.n && best.n >= words.length * 0.04 ? best.id : undefined
}

export const rightToLeft = (language?: string) => /^(?:ar|he|fa|ur)$/.test(language ?? '')
