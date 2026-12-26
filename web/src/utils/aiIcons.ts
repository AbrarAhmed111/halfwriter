import anthropic from '@/assets/img/ai/anthropic.svg'
import cerebras from '@/assets/img/ai/cerebras.svg'
import cohere from '@/assets/img/ai/cohere.svg'
import gemini from '@/assets/img/ai/gemini.svg'
import groq from '@/assets/img/ai/groq.svg'
import lmstudio from '@/assets/img/ai/lmstudio.svg'
import mistral from '@/assets/img/ai/mistral.svg'
import ollama from '@/assets/img/ai/ollama.svg'
import openai from '@/assets/img/ai/openai.svg'
import openrouter from '@/assets/img/ai/openrouter.svg'
import { aiList, type AiId, type Made } from './ais'
import { cn } from './text'

// Icons are from Lobe Icons (MIT). The logos belong to their companies.
const icons: Record<AiId, { src: string }> = {
  anthropic,
  openai,
  gemini,
  groq,
  mistral,
  cerebras,
  cohere,
  openrouter,
  ollama,
  lmstudio,
}

/** Drawn in black, so they turn white on a dark page. */
const black: AiId[] = ['openai', 'cerebras', 'openrouter', 'ollama', 'lmstudio']

/** An AI’s icon and name. Null for one this version doesn’t know, as an old story may name. */
export function lookOf(made: { provider: AiId; model?: string }) {
  const ai = aiList.find(a => a.id === made.provider)
  if (!ai) return null
  return {
    name: ai.name,
    title: made.model ? `${ai.name}, ${made.model}` : ai.name,
    src: icons[ai.id].src,
    className: cn('ai-icon', black.includes(ai.id) && 'ai-icon-black'),
  }
}

/** The same icon for the manuscript, which is drawn without React. */
export function iconNode(made: Made) {
  const look = lookOf(made)
  if (!look) return null
  const img = document.createElement('img')
  img.src = look.src
  img.alt = `${look.name}: `
  img.title = look.title
  // Drawn anew with every word that arrives, so it must not wait and blink.
  img.decoding = 'sync'
  img.className = `${look.className} ai-icon-inline`
  return img
}
