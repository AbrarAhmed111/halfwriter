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

/** The text kept under a name, or null when there is none or storage is blocked. */
export function keptIn(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

let warn: ((failed: boolean) => void) | undefined
/** Hears whether each small thing, like a setting, could be stored. */
export const onSmall = (hear: typeof warn) => void (warn = hear)

/** For small things. Stories and conversations go through store/box.ts. False when it wasn't stored. */
export function writeSaved(key: string, value: unknown) {
  let failed = false
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    failed = true
    console.error('This could not be stored:', key, error)
  }
  warn?.(failed)
  return !failed
}

/** The account whose stories this browser has all of, so they can show before it is asked. */
export const SEEN_KEY = 'halfwriter-account-here'

/** The last goals a writer was told they met, by story. */
export const TOLD_KEY = 'halfwriter-goals-told'

/** The sample story, for who wants to look around first. It is an ordinary story with a name of its own. */
export const SAMPLE = 'sample-story'

/** Parts whose chapters are folded away in the menu, by story. */
export const FOLDED_KEY = 'halfwriter-folded'

/** Set once a signed-out writer was told that their stories are only in this browser. */
export const WARNED_KEY = 'halfwriter-only-here-told'

/** Holds a sentence typed on the front page until its story is created. */
export const FIRST_LINE = 'halfwriter-first-line'
