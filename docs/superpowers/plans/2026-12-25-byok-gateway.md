# BYOK Gateway Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to
> implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Writers add several keys per AI, and the co-writer moves to the next key the
moment one fails.

**Architecture:** The browser stores keys and which of them are resting. It posts them
with each request to `POST /api/writer/stream`. The server builds deployments from
them, runs one failover loop, and streams newline-separated JSON events back.

**Tech Stack:** FastAPI, `openai` and `anthropic` SDKs, Next.js 15, Redux Toolkit, Jest, pytest.

**Spec:** `docs/superpowers/specs/2026-12-25-byok-gateway-design.md`

## Global Constraints

- HalfWriter is not a git repository: no commits.
- Never log a key, a prompt or a provider's error text. Log type, status and reason.
- Writer requests never read `llm/.env` keys.
- No test may reach a real provider.
- 20 keys per AI. Empty, daily and missing rest 3600 s. Other rests 60 s.
- UI copy is plain and short, with curly apostrophes, as in the rest of the app.

## Review Focus

- A pasted key with a curly quote or space: marked as a wrong key, no crash. (Task 1)
- An AI that dies halfway through an answer: partial text dropped. (Tasks 1 and 4)
- Gemini's per-minute and per-day limits share one message: told apart. (Task 1)
- A part of the story turned off in "What your co-writer reads": not sent as a
  passage either. (Task 4)
- Two tabs open: a key removed in one doesn't come back from the other. (Task 3)

---

### Task 1: Gateway

**Files:**
- Create: `llm/src/app/gateway/{adapters,providers}.py`, `llm/tests/test_error_classifier.py`, `llm/tests/test_providers.py`
- Modify: `llm/src/app/gateway/{__init__,deployment,error_classifier,gateway}.py`, `llm/src/app/core/config.py`, `llm/src/app/services/chat_service.py`, `llm/pyproject.toml`, `llm/requirements.txt`
- Test: `llm/tests/{conftest,test_gateway,test_api}.py`

**Interfaces (produces):**
- `KeyAccess(id: str, secret: str, resting: dict[str, float])`, where `"*"` means every model
- `deployments_of(spec, keys, model, backup, base_url=None) -> list[ProviderDeployment]`
- `build_deployments(settings) -> list[ProviderDeployment]`
- `ErrorClassifier.classify(error) -> str`, `ErrorClassifier.effect(reason) -> Effect(state, rest, skip)`
- `stream_completion(deployment, system, messages, temperature, max_tokens, timeout) -> AsyncIterator[Chunk(text, usage, cut)]`
- `LLMGateway(deployments, max_attempts, timeout).stream(system, messages, temperature, max_tokens)` yields `Failed | Using | TextDelta | Restart | Finished`, and raises `GatewayUnavailableError`
- `LLMGateway.generate(...) -> GatewayResult(text, provider, model, usage, status_events)`

- [ ] Tests: classifier table from real provider error shapes; order main keys, backup keys, next AI; empty key skips its backup model too; timeout skips the AI; restart after partial text; resting keys last; `<think>` text removed.
- [ ] Run, see them fail. Implement. `uv run pytest` passes, including the 4 old failures.

### Task 2: Writer endpoint

**Files:**
- Create: `llm/src/app/schemas/writer.py`, `llm/src/app/services/writer_prompts.py`, `llm/src/app/api/routes/writer.py`, `llm/tests/test_writer_api.py`
- Modify: `llm/src/app/api/router.py`

**Interfaces (produces):** `POST /api/writer/stream`, NDJSON events:
`{type:"failed",provider,key,model,reason,state,rest}`, `{type:"using",provider,key,model}`,
`{type:"text",text}`, `{type:"restart"}`, `{type:"done",cut}`, `{type:"error"}`.

- [ ] Tests: key 1 empty then key 2 answers; no `.env` key used; keys and text absent from logs; local AI refused in production; address outside this computer refused; unknown AI is a 422.
- [ ] Run, see them fail. Implement. Pass.

### Task 3: Keys in the browser

**Files:**
- Create: `web/src/utils/ais.ts`, `web/src/store/aisSlice.ts`, `web/src/store/__tests__/ais.test.ts`
- Modify: `web/src/store/{store,Providers,deskSlice}.ts*`, `web/src/utils/storage.ts`

**Interfaces (produces):** `aiList`, `aiOf(id)`, `connected(state, id)`, `keyState(key, ai, now)`,
`routeFor(ais, first, localOnly, now)`, `switchNote(failures, used, ais)`, `failureMessage(failures)`;
slice actions `keyAdded, keyRemoved, keyPut, keyRetried, keyFailed, keyWorked, modelsSet, addressSet, disconnected, restored`.

- [ ] Tests: chosen AI first; local-only drops online AIs; wrong keys never sent; rests expire; duplicate refused; notes and messages.
- [ ] Run, see them fail. Implement. Pass.

### Task 4: Calling the co-writer

**Files:**
- Create: `web/src/utils/writer.ts`, `web/src/utils/__tests__/writer.test.ts`
- Modify: `web/src/components/write/{context.ts,reads.tsx,chat-panel.tsx,scene-editor.tsx}`, `web/src/utils/types.ts`

**Interfaces (produces):** `readEvents(response)`, `write(job, options) -> Promise<{text, cut}>` which throws `WriterError`,
`contextText(project, scene, reach, off)`, `passagesFor(project, question, scene, off)`, `takeCites(text, project)`.

- [ ] Tests: split chunks parse; restart drops text; parts turned off are left out; citations pulled out of the text.
- [ ] Run, see them fail. Implement. Pass.

### Task 5: Settings

**Files:**
- Create: `web/src/components/settings/ai-row.tsx`
- Modify: `web/src/app/(desk)/settings/page.tsx`

- [ ] Build it. Check in a browser: add, remove, undo, try again, models, dark mode, phone width.

### Task 6: End to end and docs

- [ ] Fake AI server on this computer: key 1 out of balance, key 2 answers. Watch chat, next lines and a rewrite switch.
- [ ] Update `README.md`, `llm/README.md`, `llm/.env.example`, `web/README.md`.
