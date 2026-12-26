export const STORAGE_KEY = 'halfwriter-demo-v1'

/** The writer’s AI keys, kept apart so nothing that saves or exports stories can pick them up. */
export const AIS_KEY = 'halfwriter-ais-v1'

/** An account's stories, kept here too so a lost connection loses nothing. */
export const accountKey = (user: string) => `halfwriter-account-${user}`

/** Planning conversations: an account's, or the ones held while signed out. */
export const talksKey = (user: string | null) => (user ? `halfwriter-talks-${user}` : 'halfwriter-talks')

/** Stories the writer chose to leave in this browser when signing in. */
export const LEFT_KEY = 'halfwriter-left-here'

/** Ids of the AI keys a signed-in writer chose to keep in this browser. */
export const LEFT_KEYS_KEY = 'halfwriter-keys-left-here'

export function readSaved<T>(key: string): T | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

export function writeSaved(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage can be full or blocked. The session keeps working without it.
  }
}

/** Holds a sentence typed on the front page until its story is created. */
export const FIRST_LINE = 'halfwriter-first-line'
