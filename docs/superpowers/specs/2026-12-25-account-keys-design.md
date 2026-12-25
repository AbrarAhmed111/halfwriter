# AI keys that follow the account

Design approved in chat on 2026-12-25. Items marked **(call)** were settled while
writing this down and were not part of that conversation.

## Why

Keys live only in the browser, so a writer types them again after every sign-out and
on every new device. A signed-in writer's keys should follow their account, without
anyone who gets hold of the database being able to read them.

This replaces the "No syncing of keys between devices" non-goal in
`2026-12-25-byok-gateway-design.md`, for signed-in writers only.

## Goals

- Sign in anywhere and the co-writer works, with no key to paste.
- The database holds only encrypted keys. The key that opens them is never in
  Supabase or `web`.
- No endpoint ever returns a decrypted key.
- Asking the co-writer for something waits on no database read.

## Non-goals

- Signed-out writers: nothing changes.
- Syncing resting status, model choices, or Ollama and LM Studio addresses.
- Re-encrypting old rows after a master key change.

## Anti-goals

- A key in a log, an error reply, or a database column that isn't encrypted.
- A browser key uploaded without the writer saying yes.
- One writer's saved keys shown to, or usable by, another writer.

## Approaches

1. **Sealed keys (chosen).** `llm` encrypts a key and hands the result back. The browser
   saves it to Supabase and sends it along with each request. `llm` stays stateless and no
   request waits on the database. The cost: a removed key's old encrypted copy stays usable
   by that same account.
2. `llm` reads encrypted rows from Supabase on each request. Removal is instant, but every
   request waits on a database read.
3. Supabase Vault. Least code, but anyone with access to the decrypted view reads every
   key, and `llm` would need privileged database access.

## Behaviour

**Adding, signed in.** The browser sends the key and the sign-in token to
`POST /api/writer/seal`, gets the sealed key, and saves it to `ai_keys`. The button shows
it is busy at once. If any step fails, the key stays in the form and the writer is told.
It is never quietly kept in the browser instead.

**Writing.** The browser sends sealed keys and the token to `/api/writer/stream`. `llm`
checks the token and decrypts in memory for that request. A request with no sealed key
needs no token, as today.

**Signing in on another device.** Saved keys load after sign-in, and again whenever the
tab is looked at, so keys removed elsewhere disappear.

**Signing out.** Clears every key from this browser. The account keeps its own. A session
that ends any other way also drops saved keys, and leaves browser-only keys alone **(call)**.

**Removing.** Shown at once, with Undo as today. If the account can't be reached, the key
comes back and the writer is told.

**Keys already in the browser.** A signed-in writer who has some is asked, on the stories
page and in Settings: "Save your keys to your account?" Yes saves each one, then deletes
its plain copy. "Keep here" leaves them working in this browser and stops asking **(call)**.

**A key that can't be opened** (tampered with, or its master key is gone) counts as a
wrong key: the next key takes over, and the writer is told to add it again **(call)**.

**Settings text, signed in:** "Your keys are encrypted and saved to your account. We
decrypt them only when you ask your co-writer for something." If some were kept here, add:
"Keys you kept in this browser stay only here."

## Encryption

- AES-256-GCM with a new random 96-bit nonce each time.
- Bound to writer id, provider and key id, so a sealed key fails anywhere else.
- Sealed form: `v1.<master key name>.<base64url of nonce and ciphertext>`.
- `SEAL_KEYS` in `llm`'s environment holds named master keys: `2:<base64>,1:<base64>`, 32
  bytes each. The first one seals, every one opens. Taking an old one out means keys sealed
  with it have to be added again.
- Fingerprint: HMAC-SHA256 over writer, provider and key, under a key derived from the
  master key. After a master key change the same key can be added a second time, which does
  no harm **(call)**.
- Tokens are checked in `llm` against Supabase's public keys: ES256 only, with issuer,
  audience `authenticated`, expiry and subject. Public keys are cached for 5 minutes,
  under the 10 that Supabase advises.

## Table

`public.ai_keys`: `user_id`, `id`, `provider`, `sealed`, `last4`, `fingerprint`,
`created_at`. Primary key `(user_id, id)`. Unique `(user_id, provider, fingerprint)`.
Writers can read, add and delete their own rows, and nothing else. Rows go when the account
goes. `sealed` must start with `v1.`, so a plain key saved by mistake is refused **(call)**.

## Replies from `llm`

| Case | Reply |
| --- | --- |
| No token, or a bad or expired one, where one is needed | 401 |
| `SEAL_KEYS` or `SUPABASE_URL` not set, or public keys can't be fetched | 503 |
| Sealed key can't be opened | `failed` event: reason `unreadable_key`, state `wrong` |
| Request doesn't fit | 422, without repeating what was sent |

## Limits, accepted

- A leaked database alone, or a leaked master key alone, exposes no saved key. A
  compromised `llm` server does.
- A malicious script in the page can't read saved keys. It can spend them while the writer
  is signed in, and can catch a key as it is typed.
- Losing the master key means every writer adds their keys again. Back it up apart from
  the database.
- Removing a key deletes the saved copy. Only revoking it at the provider kills a leaked key.

## Left to the builder

Module layout, test structure, and loading code late enough that pages stay as light as now.
