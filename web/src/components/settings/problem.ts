import { notifyStuck } from '@/components/ui/toast'
import { WriterError } from '@/utils/writer'
import { askForAi } from './connect'

export const wordsOf = (error: unknown, otherwise = 'Something went wrong. Try again.') =>
  error instanceof WriterError ? error.message : otherwise

/**
 * Tells the writer that the co-writer couldn't do something, and stays until they have seen it.
 * When all that was missing is an AI, it asks for one instead.
 */
export function tellProblem(error: unknown, again?: () => void, otherwise?: string) {
  if (error instanceof WriterError && error.missing) return askForAi(again)
  notifyStuck(wordsOf(error, otherwise), again)
}
