import { describe, expect, it } from '@jest/globals'
import type { AiId, Failure } from '@/utils/ais'
import { embedProblem } from '../embedders'

const failed = (reason: string, provider: AiId = 'openai'): Failure => ({
  provider, key: 'k', model: 'text-embedding-3-small', reason, state: null, rest: 0,
})

describe('why searching by meaning stopped', () => {
  it('blames the key only when the key is to blame', () => {
    expect(embedProblem('openai', [failed('invalid_api_key')])).toContain('key didn’t work')
    expect(embedProblem('openai', [failed('out_of_balance')])).toContain('run out')
    expect(embedProblem('openai', [failed('rate_limit_or_quota')])).toContain('Try again in a minute')
    expect(embedProblem('openai', [failed('network_or_timeout')])).toContain('ChatGPT isn’t answering')
  })

  it('says how to let a key do it, as the model can’t be changed in Settings', () => {
    const said = embedProblem('openai', [failed('model_or_endpoint_not_found')])
    expect(said).toContain('text-embedding-3-small')
    expect(said).toContain('OpenAI account')
    expect(said).not.toContain('Change it in Settings')
    expect(embedProblem('ollama', [failed('model_or_endpoint_not_found', 'ollama')])).toContain('Download nomic-embed-text')
  })

  it('has something to say when every key was already refused', () => {
    expect(embedProblem('openai', [])).toContain('key didn’t work')
  })
})
