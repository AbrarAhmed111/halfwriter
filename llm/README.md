# LLM/RAG API

The Python backend for the Next.js + LLM/RAG monorepo starter. It provides a FastAPI chat API, rule-based intent detection, document retrieval, and a provider gateway with failover.

## Requirements

- Python 3.10 or newer
- [uv](https://docs.astral.sh/uv/)
- For `/api/chat` only: an API key for at least one LLM provider

## Setup

Run these commands from this directory:

```bash
uv sync
cp .env.example .env
```

On PowerShell, use `Copy-Item .env.example .env`. The keys in `.env` serve `/api/chat`: Google Gemini, Groq, OpenAI, Anthropic, Mistral, Cerebras, Cohere and OpenRouter. Add more keys for one provider by numbering them, as in `GOOGLE_API_KEY1`, `GOOGLE_API_KEY2`. The co-writer never uses them; it works with the keys writers send. Keep unused keys blank and never commit `.env`.

A key that hits a limit rests for as long as the provider says, then rejoins by itself. When the provider doesn't say, daily limits last until midnight Pacific for Gemini and midnight UTC for OpenRouter, and an hour elsewhere. Other limits last a minute. If a provider can't be reached, all its keys rest for a minute.

Start the API:

```bash
uv run python run.py
```

By default, the API listens on [http://localhost:8000](http://localhost:8000). Interactive documentation is at `/docs`, ReDoc is at `/redoc`, and the health endpoint is `/health`.

## API

### Co-writer

`POST /api/writer/stream` writes with the AIs and keys in the request. They are used for that request only, and never saved or logged. A key comes as `secret`, or as `sealed` if it is saved to the writer's account.

```json
{
  "task": "lines",
  "text": "",
  "pieces": [
    { "id": "style", "name": "Your writing style", "text": "- Tense: Past", "tier": "story", "score": 1, "must": true }
  ],
  "whole": 180000,
  "ais": [
    {
      "provider": "gemini",
      "model": "gemini-2.5-flash-lite",
      "backup": "gemini-3.5-flash-lite",
      "keys": [
        { "id": "a", "secret": "...", "resting": { "*": 1800 } },
        { "id": "b", "sealed": "v1.1...." }
      ]
    }
  ]
}
```

`task` is `chat`, `lines`, `rewrite`, `plan`, `check`, `summary` or `read`. `pieces` is what the story remembers about it, most relevant by `score`; `whole` is how many letters all of it has. The server sends what fits the model and the job, see [Story Memory](../docs/story-memory.md). `resting` says for how many seconds a key should be left alone, by model, with `*` for all of them. `src/app/schemas/writer.py` lists every field.

The answer is one JSON event per line:

| Event | Meaning |
| --- | --- |
| `{"type":"failed","provider","key","model","reason","state","rest"}` | A key or model didn't work, and how long to rest it. Adds `"outage":true` when the whole AI can't be reached |
| `{"type":"using","provider","key","model"}` | Who is answering |
| `{"type":"read","sent","left","tokens","budget","window"}` | What of the story was sent, and what was left out and why |
| `{"type":"text","text"}` | The next words |
| `{"type":"restart"}` | Drop the words so far; another AI starts over |
| `{"type":"done","cut","usage"}` | Finished. `cut` means the length limit ended it. `usage` has the tokens read, reused, written and saved, and the cost if the price is known |
| `{"type":"error"}` | Nothing could answer |

A request with a `sealed` key also needs the writer's Supabase token, as `Authorization: Bearer <token>`. A missing, bad or expired token gets 401. If this server can't check tokens or open keys, it answers 503. A sealed key that can't be opened counts as a wrong key, with the reason `unreadable_key`, and the next key takes over.

Ollama and LM Studio are reached from this server, so they only work when it runs on the writer's own computer. That is allowed while `ENVIRONMENT=development`, or with `ALLOW_LOCAL_AI=true`, and only for addresses on this computer.

### Searching by meaning

`POST /api/writer/embed` turns up to 32 `texts` into vectors of 1,024 numbers with the writer's own key. `purpose` is `query` or `passage`. It works with OpenAI, Gemini, Mistral and Ollama, and stores nothing.

### Saved keys

`POST /api/writer/seal` encrypts a key for the signed-in writer. The browser saves the result to Supabase; this server keeps nothing, and no endpoint returns a decrypted key.

```json
{ "id": "a", "provider": "gemini", "secret": "..." }
```

It needs the same `Authorization` header and answers with `sealed` and `fingerprint`. A sealed key only opens for the same writer, provider and `id`. The fingerprint shows when a key was already added, without showing the key.

Two settings turn this on. Without both, sealing and requests with sealed keys get 503, and everything else works as usual.

| Setting | Value |
| --- | --- |
| `SUPABASE_URL` | The project the web app signs writers in with |
| `SEAL_KEYS` | The master key, as `name:base64` of 32 random bytes |

Make a master key with:

```bash
python -c "import base64, os; print('1:' + base64.b64encode(os.urandom(32)).decode())"
```

- **Name it plainly.** A name may hold only letters, digits, `_` and `-`. Anything else stops the server at startup.
- **Keep it here only.** Never put it in the web app, Supabase or git.
- **Back it up, apart from the database.** If it is lost, saved keys can't be opened and every writer has to add theirs again.
- **To change it,** put a new one with a new name first and keep the old one after a comma: `2:...,1:...`. The first encrypts new keys, and all of them open old ones. Existing rows are not encrypted again, so taking an old master key out means the keys saved with it have to be added again.
- **After a change,** a writer can add a key they already saved a second time, because fingerprints depend on the master key. This does no harm.

Tokens are checked against the project's public keys, which are fetched from Supabase and kept for 5 minutes. The project must sign tokens with an ES256 key. Tokens signed with Supabase's older shared secret (HS256) are refused with 401; switch under JWT signing keys in the Supabase dashboard.

### Deleting an account

`POST /api/account/delete` with `{ "confirm": "delete my account" }` deletes the account of the writer whose token is in the `Authorization` header, and everything in it. Nothing else in the request says whose it is.

1. Supabase is asked whether the sign-in is still good. A token outlives signing out by up to an hour, and here that isn't enough.
2. The writer's files are deleted, because Supabase keeps a sign-in that still owns some.
3. The sign-in is deleted. Stories, memory, conversations, story bibles, keys and usage hang on it with `on delete cascade`, so the database removes all of them with it, or none.

| Answer | Meaning |
| --- | --- |
| 200 | Deleted, or already gone |
| 401 | Not signed in, or not anymore |
| 502 | Not finished. Ask again: every step can be repeated, and the stories are there until the last one |
| 503 | `SUPABASE_URL` or `SUPABASE_SECRET_KEY` isn't set, or tokens can't be checked right now |

To turn it on, create a secret key for this server alone in Supabase, under Settings, API Keys, and set it as `SUPABASE_SECRET_KEY` here. It passes by every row's protection, so never put it in the web app, in a `NEXT_PUBLIC_` variable or in git. If it leaks, delete it there and make a new one.

A new table with a `user_id` needs `on delete cascade`, and a new storage bucket belongs in `BUCKETS` in `src/app/core/deletion.py`. A test reads the migrations and fails when either is missing. Copies in Supabase's own backups last until those expire.

### Chat

`POST /api/chat`

```json
{
  "messages": [
    { "role": "user", "content": "What does the guide say about getting started?" }
  ],
  "temperature": 0.7
}
```

Example with curl:

```bash
curl -X POST http://localhost:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"What does the guide say about getting started?"}]}'
```

The response includes the assistant reply, provider and model, token usage, detected intent, retrieved sources, and provider status events.

### Limits

A request over a limit gets 429 with `Retry-After` in seconds, and one that is too big gets 413. `src/app/core/limits.py` holds the numbers. They leave room for checking a whole story or bringing in a story bible, which send hundreds of requests in a row.

| Path | At once | Then, per minute | Biggest request |
| --- | --- | --- | --- |
| `/api/writer/stream`, `/api/writer/embed` | 300 | 300 | 4.5 MB |
| `/api/writer/seal` | 200 | 60 | 16 KB |
| `/api/chat` | 20 | 20 | 256 KB |
| `/api/errors` | 20 | 10 | 4 KB |
| `/api/account/delete` | 10 | 2 | 1 KB |

A request with a valid sign-in token counts for that writer, any other for the address it came from. The web app sends the token only when it uses saved keys, so writers with browser keys count by address, and people behind one address share it.

**Behind a proxy, set `CLIENT_ADDRESS_HEADER`** to the header your host always writes itself. On Vercel that is `x-vercel-forwarded-for`. Without it no header is believed, because anyone can send one: elsewhere the proxy's own address is counted, so everyone shares one limit. On Vercel, where that would lock everyone out together, signed-out requests aren't limited at all until it is set, and the server warns about it when it starts.

**What this does and doesn't cover.** The counts are in the memory of one running copy of the server. Vercel runs as many copies as it needs, each counts for itself, and a new one starts from zero. So the real limit is the one above times the number of copies. It stops a script gone wrong or one eager visitor. It doesn't stop a flood from many addresses, and it isn't a spending cap for `/api/chat`. For that, add a rate limit rule in Vercel's Firewall, which counts before a request reaches any copy. To share the counts between copies, write a class with the one method of `RateStore` over a database such as Redis, and pass it in `main.py`: `app.add_middleware(Limits, store=...)`. If a store fails, requests are let through and the failure is logged.

### Errors and logs

`POST /api/errors` takes reports of unexpected errors in the browser. The web app sends them, and they end up in this server's log; nothing else keeps them.

```json
{ "kind": "error", "name": "TypeError", "page": "/projects/[id]/write", "at": ["/_next/static/chunks/app/page-0f3.js:1:2345"] }
```

An error's message can quote the story, so there is no field for one and extra fields are refused. A page whose address holds an unknown word is logged as `other`.

Every request gets an id. It is in the `X-Request-ID` header of the answer and on every line logged for it, so one can be found from the other. While `ENVIRONMENT=development` the log is lines to read, and otherwise one JSON object per line:

```json
{"time": "...", "level": "info", "logger": "Requests", "request": "5f0c...", "message": "Request", "method": "POST", "path": "/api/writer/stream", "status": 200, "ms": 5120}
```

The log never holds story text, prompts, keys, tokens or emails. Errors are logged as their kind and their place in the code, without their message, by whichever logger. To keep it so, never put anything a writer sent into a log message. On Vercel, find these lines under the project's Logs.

### Other endpoints

- `GET /api/chat/fast-prompts` returns suggested prompts.
- `GET /health` returns service health, and for each key and model its `status` (`available`, `rate_limited`, `quota_exhausted`, `invalid` or `temporarily_unavailable`), the `reason`, and when it is `available_again`. It never shows a key. This is kept in memory, so a restart clears it.

`/api/chat` does not stream.

## Knowledge Base and Configuration

Place Markdown documents in `knowledge/documents/`. The RAG pipeline loads and indexes them during application startup. The folder starts empty, so add your own documents.

Configuration is documented in `.env.example`. Common settings include `KNOWLEDGE_BASE_PATH`, `RAG_TOP_K`, `RAG_CHUNK_SIZE`, `RAG_CHUNK_OVERLAP`, `ALLOWED_ORIGINS`, and provider-specific API keys and model names. By default, CORS allows the local frontend at `http://localhost:3000`.

## Tests

```bash
uv run pytest
```

## Source Layout

```text
src/app/
├── api/          # FastAPI routes
├── core/         # Settings, logging, limits, sign-in tokens, key encryption, and account deletion
├── gateway/      # Providers, key switching, failover, and status
├── intent/       # Rule-based intent detection
├── rag/          # Ingestion, chunking, retrieval, and context building
├── schemas/      # API request and response models
└── services/     # Chat orchestration, co-writer prompts, and fitting the story to a model
knowledge/        # Documents indexed by the RAG pipeline
tests/            # Backend tests
```