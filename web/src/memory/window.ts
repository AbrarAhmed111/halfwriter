/** How many exchanges fall out of a conversation at once. */
const AT_ONCE = 5

/**
 * Where the part of a conversation starts that is sent along whole. At least `keep` exchanges are. Dropping a few at
 * once, and not one with every question, leaves the start of a request the same, so an AI can reuse it.
 */
export const startOf = (all: number, keep: number) => (all < keep + AT_ONCE ? 0 : Math.floor((all - keep) / AT_ONCE) * AT_ONCE)
