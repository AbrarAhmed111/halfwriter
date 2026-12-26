import type { Prefs } from '@/store/deskSlice'
import { isConnected, type AiId, type Ais } from '@/utils/ais'

/** AIs that can turn text into numbers. See EMBEDDERS in llm/src/app/gateway/embeddings.py. */
export const embedders: Partial<Record<AiId, string>> = {
  openai: 'text-embedding-3-small',
  gemini: 'gemini-embedding-001',
  mistral: 'mistral-embed',
  ollama: 'nomic-embed-text',
}

/** The AI that does it: the one the writer picked, or the first that can. */
export function embedderFor(mine: Ais, prefs: Prefs): AiId | undefined {
  const able = (Object.keys(embedders) as AiId[]).filter(
    id => isConnected(id, mine[id]) && (!prefs.localOnly || id === 'ollama'),
  )
  return able.find(id => id === prefs.models.embedding) ?? able[0]
}
