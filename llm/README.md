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

`POST /api/writer/stream` writes with the AIs and keys in the request. They are used for that request only, and never saved or logged.

```json
{
  "task": "lines",
  "context": "The parts of the story the co-writer may read",
  "ais": [
    {
      "provider": "gemini",
      "model": "gemini-2.5-flash-lite",
      "backup": "gemini-3.5-flash-lite",
      "keys": [
        { "id": "a", "secret": "...", "resting": { "*": 1800 } },
        { "id": "b", "secret": "..." }
      ]
    }
  ]
}
```

`task` is `chat`, `lines` or `rewrite`. `resting` says for how many seconds a key should be left alone, by model, with `*` for all of them. `src/app/schemas/writer.py` lists every field.

The answer is one JSON event per line:

| Event | Meaning |
| --- | --- |
| `{"type":"failed","provider","key","model","reason","state","rest"}` | A key or model didn't work, and how long to rest it. Adds `"outage":true` when the whole AI can't be reached |
| `{"type":"using","provider","key","model"}` | Who is answering |
| `{"type":"text","text"}` | The next words |
| `{"type":"restart"}` | Drop the words so far; another AI starts over |
| `{"type":"done","cut"}` | Finished. `cut` means the length limit ended it |
| `{"type":"error"}` | Nothing could answer |

Ollama and LM Studio are reached from this server, so they only work when it runs on the writer's own computer. That is allowed while `ENVIRONMENT=development`, or with `ALLOW_LOCAL_AI=true`, and only for addresses on this computer.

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

### Other endpoints

- `GET /api/chat/fast-prompts` returns suggested prompts.
- `GET /health` returns service health, and for each key and model its `status` (`available`, `rate_limited`, `quota_exhausted`, `invalid` or `temporarily_unavailable`), the `reason`, and when it is `available_again`. It never shows a key. This is kept in memory, so a restart clears it.

`/api/chat` does not stream.

## Knowledge Base and Configuration

Place Markdown documents in `knowledge/documents/`. The RAG pipeline loads and indexes them during application startup. The sample guide can be replaced with your domain documents.

Configuration is documented in `.env.example`. Common settings include `KNOWLEDGE_BASE_PATH`, `RAG_TOP_K`, `RAG_CHUNK_SIZE`, `RAG_CHUNK_OVERLAP`, `ALLOWED_ORIGINS`, and provider-specific API keys and model names. By default, CORS allows the local frontend at `http://localhost:3000`.

## Tests

```bash
uv run pytest
```

## Source Layout

```text
src/app/
├── api/          # FastAPI routes
├── core/         # Settings and logging
├── gateway/      # Providers, key switching, failover, and status
├── intent/       # Rule-based intent detection
├── rag/          # Ingestion, chunking, retrieval, and context building
├── schemas/      # API request and response models
└── services/     # Chat orchestration and co-writer prompts
knowledge/        # Documents indexed by the RAG pipeline
tests/            # Backend tests
```