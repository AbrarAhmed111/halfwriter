export interface Span {
  type: 'same' | 'add' | 'cut'
  text: string
}

/** Word-level diff by longest common subsequence. Scenes are short enough. */
export function diffWords(before: string, after: string): Span[] {
  const a = before.split(/(\s+)/).filter(Boolean)
  const b = after.split(/(\s+)/).filter(Boolean)
  const table = Array.from(
    { length: a.length + 1 },
    () => new Uint16Array(b.length + 1),
  )
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const spans: Span[] = []
  const push = (type: Span['type'], text: string) => {
    const last = spans[spans.length - 1]
    if (last?.type === type) last.text += text
    else spans.push({ type, text })
  }
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push('same', a[i])
      i++
      j++
    } else if (table[i + 1][j] >= table[i][j + 1]) push('cut', a[i++])
    else push('add', b[j++])
  }
  while (i < a.length) push('cut', a[i++])
  while (j < b.length) push('add', b[j++])
  return phrases(spans)
}

/**
 * Rewritten sentences share stray words, which leaves a confetti of tiny edits.
 * Joins edits up to three words apart into one cut followed by one addition.
 */
function phrases(spans: Span[]): Span[] {
  const out: Span[] = []
  let cut = ''
  let add = ''
  const flush = () => {
    if (cut) out.push({ type: 'cut', text: cut })
    if (add) out.push({ type: 'add', text: add })
    cut = ''
    add = ''
  }
  spans.forEach((s, i) => {
    if (s.type === 'cut') cut += s.text
    else if (s.type === 'add') add += s.text
    else if (
      cut &&
      add &&
      i < spans.length - 1 &&
      !s.text.includes('\n') &&
      s.text.split(/\s+/).filter(Boolean).length <= 3
    ) {
      cut += s.text
      add += s.text
    } else {
      flush()
      out.push(s)
    }
  })
  flush()
  return out
}
