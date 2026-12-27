# HalfWriter

**An AI co-writer that writes with you.**

HalfWriter doesn't write your novel for you. It helps you write your novel.

It is a free, open-source writing workspace for fiction writers, built around
a manuscript editor and a story bible that tracks characters, places, lore,
timeline and plot threads. The co-writer suggests, the continuity check flags
contradictions, and the author decides what stays.

- **Write:** chapters and scenes in a rich text editor, drafts of scenes and whole
  chapters on request in the chat, and co-writer
  actions on selected text
- **Remember:** story bible, timeline, plot threads and author's voice, found again
  when they matter by [Story Memory](docs/story-memory.md)
- **Plan:** what is still to come, secrets and when readers learn them, and saved
  planning conversations
- **Check:** the writer's AI reads the whole story and shows passages that can't both be true
- **Keep:** version history, optional account sync, downloads as Word (DOCX), EPUB,
  Markdown and plain text, and a full copy (JSON) that can be brought back as a new story

**Stack:** Next.js 15, React, Tiptap, Redux Toolkit and Tailwind (`web/`),
FastAPI with RAG and multi-provider LLM routing (`llm/`), Supabase for auth
and story sync.

> **Status:** in development. Chat, next lines and rewrites use the AIs a writer
> connects in Settings, with their own API keys. So does the Check page. Without an AI,
> there is no co-writer.

```text
nextjs_llm_monorepo/
  web/    Next.js frontend — UI, state, API client
  llm/    FastAPI backend — chat API, intent routing, RAG, LLM provider gateway
```

## How the pieces fit together

```text
                       owns the UI, client state, and user experience
  ┌──────────────────────────────────────────────────────────────┐
  │                             web                               │
  │   Next.js 15 App Router · React · Tailwind · Redux · Axios    │
  └───────────────────────────────┬───────────────────────────────┘
                                  │ POST /api/writer/stream
                                  │ (NEXT_PUBLIC_BASE_URL → llm)
                                  ▼
  ┌──────────────────────────────────────────────────────────────┐
  │                             llm                               │
  │  prompts → provider gateway → streamed answer                 │
  │  Tries the writer's keys in turn: next key, backup model,     │
  │  next AI. Keeps none of them.                                 │
  └──────────────────────────────────────────────────────────────┘
                  owns prompting, routing and fallback, plus a
                  knowledge base chat (/api/chat) with its own keys
```

`web` never talks to an LLM provider directly. A signed-in writer's API keys are
encrypted by `llm` and saved to their account in Supabase, so they work on every
device. Signed out, keys stay in the browser. Either way they travel with each
request; `llm` uses them for that request and never saves or logs them. The keys
in `llm/.env` serve only `/api/chat`, never a writer. Each app is independently runnable, independently deployable, and has its own
dependencies, `.env`, and test suite — see [`web/README.md`](web/README.md)
and [`llm/README.md`](llm/README.md) for the full detail behind everything
summarized below.

## Repo layout

```text
nextjs_llm_monorepo/
  package.json            Root dev tooling and cross-app scripts (concurrently)
  web/
    src/app               App Router pages and layouts
    src/components        Shared UI components
    src/store             Redux store, providers, sample slice
    src/utils             Shared utilities, including the Axios client
  llm/
    src/app/api/routes    writer, chat, health endpoints
    src/app/gateway       Multi-provider routing, key switching, fallback
    src/app/intent        Rule-based intent detection
    src/app/rag           Ingestion, chunking, retrieval, context building
    src/app/services      Chat orchestration
    knowledge/documents   Markdown documents indexed by the RAG pipeline
    tests                 Unit and API tests
```

## Prerequisites

- Node.js 20.9+ and npm — for `web` and the root tooling
- Python 3.10+ and [`uv`](https://docs.astral.sh/uv/) — for `llm`
- An API key for any supported AI, or Ollama or LM Studio on your computer —
  added in the app under Settings, for the co-writer. Not required for tests

## Setup

```sh
npm install                 # root dev tooling (concurrently)
npm run install:web         # npm ci for the web app
npm run install:llm         # uv sync --group dev for the llm backend
```

Copy each app's `.env.example` and fill in values:

```sh
cp web/.env.example web/.env.local
cp llm/.env.example llm/.env
```

On PowerShell, use `Copy-Item` instead of `cp`.

- `web/.env.local` — set `NEXT_PUBLIC_BASE_URL=http://localhost:8000`, and
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for
  sign in.
- `llm/.env` — provider keys are only needed for `/api/chat`; the co-writer uses
  the keys writers add in Settings. `ALLOWED_ORIGINS` must include the web app's
  origin
  (`http://localhost:3000` by default). Set `SUPABASE_URL` and `SEAL_KEYS` to let
  signed-in writers save keys to their account; without them, saving fails with a
  message and the key stays in the form. See [`llm/README.md`](llm/README.md#saved-keys).

## Running locally

Run both apps together:

```sh
npm run dev
```

Or run them individually:

```sh
npm run dev:web   # Next.js app        → http://localhost:3000
npm run dev:llm   # FastAPI backend    → http://localhost:8000
```

`llm` also exposes interactive docs at `http://localhost:8000/docs` and a
health check at `http://localhost:8000/health`. It reloads on change while
`ENVIRONMENT=development`.

Without any provider key set, `llm` still starts and the co-writer still works.
Only `/api/chat` needs one.

## The request flow

1. The writer asks something. `web/src/memory` finds the parts of the story that
   matter, and `web/src/utils/writer.ts` posts them with the job and the writer's
   AIs and keys to
   `NEXT_PUBLIC_BASE_URL` + `/api/writer/stream`.
2. `llm` fits those parts to the model's window and the job's budget, writes the
   prompt and tries the chosen AI: every key on its model, then
   every key on its backup model, then the writer's other AIs.
3. An empty key is skipped for an hour, a busy one for a minute, and a wrong one
   until it is replaced. The browser remembers this and sends it along, so `llm`
   keeps nothing between requests.
4. Words stream back as they are written, one JSON event per line. If an AI fails
   halfway, its text is dropped and the next one starts over.

`/api/chat` is separate and not used by the web app: it detects the intent, finds
matching chunks in `llm/knowledge/documents/` and answers with the keys in
`llm/.env`.

Available endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/writer/stream` | Chat, next lines and rewrites with the writer's keys |
| `POST` | `/api/writer/embed` | Turns text into numbers for searching by meaning, with the writer's key |
| `POST` | `/api/writer/seal` | Encrypts a signed-in writer's key, for the browser to save |
| `POST` | `/api/account/delete` | Deletes the signed-in writer's account and everything in it |
| `POST` | `/api/chat` | Chat completion with intent detection and RAG |
| `POST` | `/api/errors` | Reports of unexpected errors in the browser |
| `GET` | `/api/chat/fast-prompts` | Suggested prompts |
| `GET` | `/health` | Health, active deployments, RAG index stats |

To customize the knowledge base, add or replace Markdown files in
`llm/knowledge/documents/` and restart `llm`.

## Testing

```sh
npm test            # both suites
npm run test:web    # Jest (web)
npm run test:llm    # pytest (llm)
```

[`.github/workflows/checks.yml`](.github/workflows/checks.yml) runs both suites, the
type check, the linter and the build on every pull request and every push to `main`.
It needs no secrets.

## Root scripts reference

| Command | Runs |
| --- | --- |
| `npm run dev` | `web` and `llm` dev servers together (via `concurrently`) |
| `npm run dev:web` | `web` only, at `:3000` |
| `npm run dev:llm` | `llm` only, at `:8000`, via `uv run python run.py` |
| `npm run install:web` | `npm ci --prefix web` |
| `npm run install:llm` | `uv sync --group dev` inside `llm` |
| `npm run install:all` | Both of the above |
| `npm test` | `test:web` then `test:llm` |
| `npm run test:web` | `web`'s Jest suite |
| `npm run test:llm` | `llm`'s pytest suite |
| `npm run build:web` | Production build of `web` |
| `npm run lint:web` | ESLint for `web` (applies fixes) |

Anything not listed here (format, start, etc.) is run from inside the
relevant app directory — see [`web/README.md`](web/README.md) and
[`llm/README.md`](llm/README.md).

## Security notes

- A signed-in writer's API keys are saved encrypted in Supabase, where each writer
  can reach only their own. The master key that opens them, `SEAL_KEYS`, belongs
  only in `llm`'s environment: never in `web`, Supabase or git. A leaked database
  alone, or a leaked master key alone, exposes no saved key. A compromised `llm`
  server does.
- Back `SEAL_KEYS` up apart from the database. If it is lost, every writer has to
  add their keys again.
- Keys added while signed out, or kept there by choice, sit unencrypted in the
  browser's local storage, apart from the stories, until the writer signs out.
- A script injected into the page could read those browser keys, catch any key as
  it is typed, and spend saved keys while the writer is signed in. It can't read
  saved keys. Be careful with what the web app loads.
- Removing a key deletes the saved copy. Only revoking it at the provider stops a
  leaked key.
- Those keys and the story text pass through `llm`. Serve it over HTTPS, and don't
  log request bodies in front of it. `llm`'s own log and the browser's error reports
  hold neither: see [Errors and logs](llm/README.md#errors-and-logs).
- `/api/chat` spends the keys in `llm/.env` and has no sign-in, only a limit that
  each running copy of `llm` counts for itself. Leave the keys blank or protect that
  route on a public server.
- `SUPABASE_SECRET_KEY` lets `llm` delete accounts and could do anything else in the
  project too. It belongs only in `llm`'s environment. A writer can only ever delete
  [their own account](llm/README.md#deleting-an-account).
- Variables prefixed with `NEXT_PUBLIC_` are exposed to the browser and must
  never contain secrets.
- `.env` files are gitignored in both apps and at the repo root; never commit
  real secrets.
- Before deploying, restrict `ALLOWED_ORIGINS` to your production frontend and set
  `CLIENT_ADDRESS_HEADER`. [Limits](llm/README.md#limits) says what the built-in
  rate limits cover and what they don't.

## Production deployment

The two apps deploy and scale independently. On Vercel, create a project
for `web` with **Root Directory** set to `web`, and set
`NEXT_PUBLIC_BASE_URL` to the deployed backend URL.

Go in this order, for the first deploy and for updates that touch saved keys:

1. Run the new files in [`supabase/migrations`](supabase/migrations). Saved keys
   need the `ai_keys` table.
2. Deploy `llm` with `SUPABASE_URL`, `SEAL_KEYS`, `SUPABASE_SECRET_KEY`,
   `ENVIRONMENT=production` and `CLIENT_ADDRESS_HEADER=x-vercel-forwarded-for` set.
3. Copy its production URL into the web project and deploy `web`.

`SEAL_KEYS` is the master key for writers' saved keys. Whoever runs the server
makes the value and enters it in the host's settings themselves; don't send it
through a chat or a ticket. Keep a backup somewhere apart from the database. See
[Saved keys](llm/README.md#saved-keys) for how to make, back up and change it.

For generic hosts:

- `web`: `npm ci` + `npm run build` + `npm start`.
- `llm`: `uv sync --frozen --no-dev` + `uv run uvicorn src.app.main:app
  --host 0.0.0.0 --port 8000` (no `--reload`), set `ENVIRONMENT=production`,
  `ALLOWED_ORIGINS`, `SUPABASE_URL`, `SEAL_KEYS` and `SUPABASE_SECRET_KEY`. In production, Ollama and LM Studio are off unless
  `ALLOW_LOCAL_AI=true`; only set it when `llm` runs on the writer's own computer.

## Related docs

- [`web/README.md`](web/README.md) — frontend setup, scripts, source layout
- [`llm/README.md`](llm/README.md) — API contract, knowledge base,
  configuration, source layout

## License

See [llm/LICENSE](llm/LICENSE).
