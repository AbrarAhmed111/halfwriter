# Web App

The frontend for the Next.js + LLM/RAG monorepo starter. It uses Next.js 15 App Router, React, TypeScript, Tailwind CSS, and Redux Toolkit. The home page is a minimal starting point; connect it to the API as you build your application.

## Requirements

- Node.js 18.18 or newer (Node.js 20 LTS recommended)
- npm

## Setup

From this directory:

```bash
npm ci
```

Create a local environment file and set the backend URL:

```bash
cp .env.example .env.local
```

On PowerShell, use `Copy-Item .env.example .env.local`. `NEXT_PUBLIC_BASE_URL` is the address of the `llm` backend, not of this app; for local development set it to `http://localhost:8000`. The co-writer needs it.

Sign in uses Supabase. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from your project’s API keys page. In Supabase, open Authentication, then URL Configuration, and allow `<your site>/auth/confirm`, where the link in the confirmation email lands.

For “Continue with Google”, create a Web application OAuth client in Google Cloud and add `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI. In Supabase, turn on Google under Authentication, then Sign In / Providers, with that client’s ID and secret. Under URL Configuration, also allow `<your site>/signin`, where Google sends writers back. If it isn’t allowed, they land on the Site URL instead.

Signed-in writers keep their stories in the `stories` table and their AI keys, encrypted, in `ai_keys`. Create both by running the files in [`../supabase/migrations`](../supabase/migrations) in the Supabase SQL Editor, or with `supabase db push`. Signed out, stories stay in the browser. `src/store/sync.ts` explains how devices are kept level.

Writers connect their own AIs in Settings. Each AI takes up to 20 keys, and when one runs out the next takes over. `src/utils/ais.ts` holds the list of AIs and the order they are tried in, `src/store/aisSlice.ts` the keys, and `src/utils/writer.ts` the requests.

Signed in, a new key is encrypted by the backend and saved to the account, so it works on every device. That needs `SUPABASE_URL` and `SEAL_KEYS` in `llm`; see [its guide](../llm/README.md#saved-keys). Signed out, keys stay unencrypted in the browser under `halfwriter-ais-v1`, apart from the stories. A writer who signs in with keys in the browser is asked whether to move them, and none is uploaded without a yes. Signing out clears every key from the browser. `src/store/keys.ts` adds, removes and moves keys, and `src/lib/keyCloud.ts` makes the calls.

Writers can delete their account in Settings. The backend does it, with a key the browser never sees; see [its guide](../llm/README.md#deleting-an-account). `src/store/forget.ts` then clears what this browser held for that account.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Start the FastAPI app separately from `../llm`; see the [monorepo guide](../README.md).

## Scripts

- `npm run dev` starts the development server.
- `npm run build` creates a production build.
- `npm run start` serves the production build.
- `npm run lint` runs ESLint and applies automatic fixes.
- `npm run format` formats files with Prettier.
- `npm test` runs Jest.
- `npm run test:browser` runs the main journeys in a real browser, on the last `npm run build`. An AI is played by the test. Get the browser once with `npx playwright install chromium`, or set `BROWSER_CHANNEL=chrome` to use your own Chrome with an empty profile.

## Source Layout

```text
src/
├── app/          # Next.js App Router pages and layouts
├── assets/       # Global styles and image assets
├── components/   # Shared UI components
├── lib/          # Supabase client and account helpers
├── memory/       # Story Memory: cutting, finding and syncing. See docs/story-memory.md
├── store/        # Redux store, providers, and sample state
└── utils/        # Shared utilities
```

Keep browser-exposed configuration in `.env.local` and do not put secrets in `NEXT_PUBLIC_` variables.