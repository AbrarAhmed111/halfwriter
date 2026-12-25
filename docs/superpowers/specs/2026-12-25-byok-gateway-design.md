# BYOK gateway: several keys per AI

Approved in chat on 2026-12-25.

## Why

Writers bring their own AI keys. When one account runs out, writing should
carry on with the next key at once. Until now the co-writer was canned text and
Settings kept only the last four characters of a key, so nothing could switch.

## Goals

- Each online AI holds up to 20 keys, added and removed in Settings.
- Groq, Mistral, Cerebras and Cohere join Claude, ChatGPT, Gemini, OpenRouter,
  Ollama and LM Studio.
- Each AI has a model and a backup model, prefilled and editable.
- The gateway follows ansly's structure: provider registry, deployments, error
  classifier, one failover loop.
- Chat, next lines and rewrites use the writer's real AIs, streamed.

## Non-goals

- Story checking and search stay as they are.
- No syncing of keys between devices. No accounts needed. *Replaced for signed-in
  writers by `2026-12-25-account-keys-design.md`: their keys are encrypted and follow
  their account. Signed-out writers still work as described here.*
- No key check when a key is added. Its first use shows whether it works.

## Anti-goals

- A key or a writer's text in a log, a database or an error message.
- A writer's request ever using a key from `llm/.env`.
- Text from a failed answer mixed into the next one.

## Behaviour

**Order.** Every key of the chosen AI on its model, then every key on its backup
model, then the writer's other connected AIs in list order. Keys that are resting
go last, soonest first, so they are only tried when nothing else is left.

**What a failure does**

| Failure | Shown as | Rests | Then |
| --- | --- | --- | --- |
| No balance or spend limit | Out of balance | whole key, 1 hour | next key |
| Daily limit | Daily limit reached | that model, 1 hour | next key |
| Rate limit, server error | Resting for a minute | that model, 60 s | next key |
| Wrong key | Wrong key | until removed | next key |
| Model not found | Model not found | that model, 1 hour | next key |
| Timeout, no connection | Resting for a minute | that model, 60 s | next AI |
| Refusal, rejected request | nothing | nothing | backup model |

"Try again" clears a key's rest. An answer clears it too. If an AI fails halfway,
its partial text is dropped and the next one starts from the beginning. A note
says what switched.

**Storage.** Keys live in the browser under their own storage name, apart from the
stories. They travel in the request body, are used for that request, and are
never written down by the server.

**Privacy.** "Keep my writing on this computer" sends only to Ollama and LM Studio.
Parts turned off in "What your co-writer reads" are never sent, including as
passages picked for a chat question.

**Local AIs.** The server reaches them, so they work only when the server runs on the
same computer. Only loopback addresses are accepted, and only when
`ENVIRONMENT=development` or `ALLOW_LOCAL_AI=true`.

**No AI connected.** The sample story keeps its sample replies. A writer's own story
asks them to connect an AI.

## Approaches

1. **Settings, gateway and a connected co-writer (chosen).** The writer sees keys
   switch while they write.
2. Settings and gateway only. Smaller, but the co-writer would stay canned.
3. Calling AIs straight from the browser. No server needed, but most of these APIs
   block browser calls, and it drops the gateway.

Keys in the browser were chosen over encrypted rows in Supabase: stories already
live in the browser and no account is needed. The cost is typing keys again on each
device, and a malicious script on the page could read them.

## Builder's calls

- The browser remembers which keys are resting and sends that along. The server
  stays stateless, so it works on any number of instances.
- Models: the owner's list, with two backups changed because of retirements.
  `gemini-2.5-flash` became `gemini-3.5-flash-lite` (Google already routes it
  there, and 2.5 models are closed to new users). `gpt-4o-mini` ends on
  2027-01-14, so `gpt-6-luna` is its backup.
- LangChain is replaced by the `openai` and `anthropic` SDKs, as in ansly.
