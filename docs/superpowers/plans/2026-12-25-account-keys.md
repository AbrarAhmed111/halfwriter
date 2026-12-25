# Account Keys Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in writer's AI keys are encrypted, saved to their account, and work on every device.

**Architecture:** `llm` seals a key with AES-256-GCM and returns it. The browser saves the
sealed key to Supabase under row-level security, and sends it with each co-writer request
together with the sign-in token. `llm` checks the token, opens the key in memory, and
stays stateless.

**Tech Stack:** FastAPI, `cryptography`, `PyJWT[crypto]`, Supabase, Next.js 15, Redux Toolkit, Jest, pytest.

**Spec:** `docs/superpowers/specs/2026-12-25-account-keys-design.md`

## Global Constraints

- Never log a key, sealed key, token, prompt or provider error text.
- No endpoint returns a decrypted key.
- Signed-out writers: same requests, same storage, same copy as today.
- A browser key is never uploaded without the writer choosing to.
- `SEAL_KEYS` lives only in `llm`'s environment. Never in `web`, Supabase, git or a chat.
- 20 keys per AI (`MAX_KEYS`, `MAX_KEYS_PER_PROVIDER`).
- Clicks react at once. Supabase and the key code load after the page is on screen; first-load JS must not grow by the Supabase client.
- UI copy is plain and short, with curly apostrophes.
- No test may reach a real provider or Supabase.
- The working tree had uncommitted changes when this was written, some in files this plan
  edits (`ai-row.tsx`, `writer.ts`, `llm/.env.example`, the READMEs). Before Task 1, ask
  the user to commit or set them aside, and work on a branch. Commit by path only.

## Review Focus

- Two devices push one AI past 20 keys: the request still goes through, with the first 20. (Task 4)
- Writer A's session ends and B signs in on the same browser while the account can't be reached: A's saved keys are gone from the screen and from requests. (Tasks 4 and 5)
- A key is removed while an older list is still loading: it doesn't come back. (Task 5)
- The reply to a save is lost and the writer tries again: told it's already added, not shown an error. (Task 5)
- A 422 for an over-long key: the reply doesn't repeat the key. (Task 3)

## Files

| File | Responsibility |
| --- | --- |
| `llm/src/app/core/sealing.py` (new) | Encrypt, decrypt, fingerprint |
| `llm/src/app/core/accounts.py` (new) | Token to writer id |
| `llm/src/app/api/routes/writer.py` | `/seal`, and sealed keys in `/stream` |
| `supabase/migrations/<version>_create_ai_keys.sql` (new) | Table and rules |
| `web/src/lib/keyCloud.ts` (new) | Calls to Supabase and `/seal` |
| `web/src/store/keys.ts` (new) | Add, remove, load, move keys for whoever is signed in |
| `web/src/components/settings/save-keys.tsx` (new) | "Save your keys to your account?" |

---

### Task 1: Sealing

**Files:**
- Create: `llm/src/app/core/sealing.py`, `llm/tests/test_sealing.py`
- Modify: `llm/src/app/core/config.py`, `llm/pyproject.toml`, `llm/uv.lock`, `llm/requirements.txt`, `llm/.env.example`

**Interfaces (produces):**
- `class CannotOpen(Exception)`, `class SealingOff(Exception)`
- `class Sealer(keys: str)`; raises `ValueError` on a malformed value, without quoting it
- `Sealer.seal(writer: str, provider: str, key_id: str, secret: str) -> str`
- `Sealer.open(writer: str, provider: str, key_id: str, sealed: str) -> str`; any failure is `CannotOpen`
- `Sealer.fingerprint(writer: str, provider: str, secret: str) -> str` (64 hex characters)
- `get_sealer() -> Sealer`, cached; raises `SealingOff` when `SEAL_KEYS` is empty
- `Settings.SEAL_KEYS: SecretStr = SecretStr("")`, `Settings.SUPABASE_URL: str = ""`

- [ ] **Step 1:** `cd llm`, then `uv add "cryptography>=43" "pyjwt[crypto]>=2.10"`. Add the same two lines to `requirements.txt`.
- [ ] **Step 2: Write the failing tests**

```python
ONE, TWO = (base64.b64encode(bytes([n]) * 32).decode() for n in (1, 2))
WHO = ("writer-a", "gemini", "key-1")

def test_a_sealed_key_opens_for_its_writer():
    sealed = Sealer(f"1:{ONE}").seal(*WHO, "sk-secret")
    assert sealed.startswith("v1.1.") and "sk-secret" not in sealed
    assert Sealer(f"1:{ONE}").open(*WHO, sealed) == "sk-secret"

@pytest.mark.parametrize("who", [
    ("writer-b", "gemini", "key-1"), ("writer-a", "groq", "key-1"), ("writer-a", "gemini", "key-2")])
def test_it_opens_nowhere_else(who):
    s = Sealer(f"1:{ONE}")
    with pytest.raises(CannotOpen):
        s.open(*who, s.seal(*WHO, "sk-secret"))

@pytest.mark.parametrize("spoil", [
    lambda s: s[:-6] + ("AAAAAA" if s[-6:] != "AAAAAA" else "BBBBBB"),
    lambda s: "", lambda s: "v1.1", lambda s: "v1.1.é", lambda s: "v1.1.AAAA",
    lambda s: s.replace("v1.", "v2.", 1), lambda s: s.replace("v1.1.", "v1.9.", 1)])
def test_a_spoiled_key_is_refused(spoil):
    s = Sealer(f"1:{ONE}")
    with pytest.raises(CannotOpen):
        s.open(*WHO, spoil(s.seal(*WHO, "sk-secret")))

def test_sealing_twice_never_looks_the_same():
    s = Sealer(f"1:{ONE}")
    assert s.seal(*WHO, "sk") != s.seal(*WHO, "sk")

def test_a_new_master_key_seals_and_the_old_one_still_opens():
    old = Sealer(f"1:{ONE}").seal(*WHO, "sk")
    both = Sealer(f"2:{TWO},1:{ONE}")
    assert both.open(*WHO, old) == "sk"
    assert both.seal(*WHO, "sk").startswith("v1.2.")

def test_fingerprints_tell_the_same_key_apart_by_writer_and_ai():
    s = Sealer(f"1:{ONE}")
    first = s.fingerprint("a", "gemini", "sk")
    assert first == s.fingerprint("a", "gemini", "sk") and len(first) == 64
    assert len({first, s.fingerprint("b", "gemini", "sk"), s.fingerprint("a", "groq", "sk")}) == 3

@pytest.mark.parametrize("bad", ["", "1", "1:short", f"1:{ONE},1:{TWO}", f"a.b:{ONE}"])
def test_a_bad_setting_is_refused_without_repeating_it(bad):
    with pytest.raises(ValueError) as e:
        Sealer(bad)
    assert ONE not in str(e.value) and "short" not in str(e.value)

def test_settings_never_print_the_master_key():
    assert ONE not in repr(Settings(SEAL_KEYS=f"1:{ONE}"))
```

- [ ] **Step 3:** `uv run pytest tests/test_sealing.py`. Expected: import error.
- [ ] **Step 4: Implement.** `AESGCM` from `cryptography.hazmat.primitives.ciphers.aead`, `os.urandom(12)` nonce. Associated data: `json.dumps(["halfwriter-key", writer, provider, key_id]).encode()`. Derive two 32-byte keys per master key with `hmac.digest(master, label, "sha256")`, labels `b"halfwriter seal"` and `b"halfwriter fingerprint"`. The fingerprint uses the first master key, over `json.dumps([writer, provider, secret])`. Key names match `[A-Za-z0-9_-]+`.
- [ ] **Step 5:** Document in `.env.example`, with empty values: `SUPABASE_URL`, `SEAL_KEYS`, the format, "back it up apart from the database; losing it means every writer adds their keys again", and how to make one:

```
python -c "import base64, os; print('1:' + base64.b64encode(os.urandom(32)).decode())"
```

- [ ] **Step 6:** `uv run pytest`. Expected: all pass. Commit `feat(llm): seal writers' keys`.

### Task 2: Who is asking

**Files:**
- Create: `llm/src/app/core/accounts.py`, `llm/tests/test_accounts.py`

**Interfaces:**
- Consumes: `Settings.SUPABASE_URL`
- Produces: `class NotSignedIn(Exception)`, `class AccountsUnavailable(Exception)`,
  `writer_of(token: str) -> str` (blocking), `signing_key(token: str)` (the one place that fetches public keys; tests replace it)

- [ ] **Step 1: Write the failing tests.** Fixture: `SUPABASE_URL="https://x.test"`, a fresh EC P-256 key pair, `signing_key` patched to return its public half. Helper `token(**changes)` signs `{"iss": "https://x.test/auth/v1", "aud": "authenticated", "sub": "writer-a", "exp": now + 60}` with ES256; a change to `None` removes the claim.

```python
def test_a_good_token_names_its_writer(token):
    assert writer_of(token()) == "writer-a"

@pytest.mark.parametrize("changes", [
    {"exp": 1}, {"exp": None}, {"sub": None}, {"sub": ""}, {"aud": "anon"}, {"iss": "https://evil.test/auth/v1"}])
def test_other_tokens_are_refused(token, changes):
    with pytest.raises(NotSignedIn):
        writer_of(token(**changes))

def test_a_token_signed_by_someone_else_is_refused(token, another_private_key): ...   # NotSignedIn
def test_unsigned_and_shared_secret_tokens_are_refused(token): ...                    # alg none and HS256: NotSignedIn
def test_nonsense_is_refused(): ...                                                   # "" and "abc", real signing_key: NotSignedIn
def test_no_supabase_url_means_unavailable(): ...                                     # AccountsUnavailable
def test_unreachable_public_keys_mean_unavailable(): ...                              # signing_key raises PyJWKClientConnectionError: AccountsUnavailable
```

- [ ] **Step 2:** `uv run pytest tests/test_accounts.py`. Expected: import error.
- [ ] **Step 3: Implement** with one cached `PyJWKClient(f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json", lifespan=300, timeout=5)` and `jwt.decode(..., algorithms=["ES256"], audience="authenticated", issuer=..., options={"require": ["exp", "sub"]})`. Strip a trailing slash from the URL. Catch `PyJWKClientConnectionError` before `PyJWTError`.
- [ ] **Step 4:** `uv run pytest`. Expected: all pass. Commit `feat(llm): check who is signed in`.

### Task 3: Endpoints

**Files:**
- Modify: `llm/src/app/schemas/writer.py`, `llm/src/app/api/routes/writer.py`, `llm/src/app/main.py`, `llm/tests/test_writer_api.py`

**Interfaces:**
- Consumes: Tasks 1 and 2
- Produces, over HTTP:
  - `POST /api/writer/seal`, `Authorization: Bearer <token>`, body `{id, provider, secret}`, reply `{sealed, fingerprint}` with `Cache-Control: no-store`
  - `/api/writer/stream`: each key carries exactly one of `secret` or `sealed`; the token is needed only when a `sealed` is present
  - `failed` event with `reason: "unreadable_key"`, `state: "wrong"`, `rest: null`, `model`: the AI's main model
  - 401, 503 and 422 as in the spec
- `deployments_for(ais: list[WriterAi], writer: str | None)`

- [ ] **Step 1: Write the failing tests**, using the token fixture from Task 2 (move it to `conftest.py`) and `SEAL_KEYS` set:
  - `test_seal_then_write`: seal `"a"`, stream with the result, the fake provider saw key `"a"`, and no reply contains it decrypted.
  - `test_plain_and_sealed_keys_work_together`: a plain key that is empty, then a sealed key answers.
  - `test_plain_keys_need_no_token`: no header, no `SEAL_KEYS`, still 200.
  - `test_another_writer_cannot_use_a_sealed_key`: events are `failed` with the exact fields above, then `error`; `provider.tried == []`.
  - `test_a_sealed_key_does_not_move_to_another_ai`: sealed for `gemini`, sent as `groq`: the same.
  - `test_an_unreadable_key_gives_way_to_the_next`.
  - `test_sealed_keys_need_a_token`: missing, `Basic x`, and expired are all 401, on both endpoints.
  - `test_sealing_that_is_not_set_up_is_503`: on both endpoints.
  - `test_a_key_is_either_plain_or_sealed`: both, and neither, are 422.
  - `test_only_online_ais_have_keys_to_seal`: `ollama` is 422.
  - `test_a_refused_request_is_not_repeated`: a 600-character secret, and a key with both fields, give a 422 whose body contains neither value.
  - Extend `test_neither_keys_nor_the_story_are_logged` with a sealed key: no `sk-`, `v1.` or token in the log at DEBUG level.
- [ ] **Step 2:** Run them. Expected: 404s and failures.
- [ ] **Step 3: Implement.**
  - Schema: `id` max 40, `secret` 1 to 500, `sealed` 1 to 3000 as `SecretStr`. Strip `secret` before sealing; blank after stripping is 422.
  - Check the token before building the `StreamingResponse`, so 401 and 503 are real statuses. Call `writer_of` through `run_in_threadpool`.
  - `main.py`: a `RequestValidationError` handler that returns only `loc`, `msg` and `type`. At startup, build the sealer if `SEAL_KEYS` is set, so a malformed value stops the server.
- [ ] **Step 4:** `uv run pytest`. Expected: all pass. Commit `feat(llm): seal keys and write with them`.

### Task 4: Keys in the store

**Files:**
- Modify: `web/src/utils/ais.ts`, `web/src/store/aisSlice.ts`, `web/src/components/settings/ai-row.tsx` (only the two `secret.slice(-4)`)
- Test: `web/src/store/__tests__/ais.test.ts`

**Interfaces (produces):**

```ts
export interface SavedKey { user: string; sealed: string; last4: string; fingerprint: string; created_at: string }
export interface ApiKey { id: string; secret?: string; saved?: SavedKey; worked?: boolean; rests: Record<string, Rest> }  // exactly one of secret, saved
export interface KeyRow extends Omit<SavedKey, 'user'> { id: string; provider: AiId }
export const endOf: (key: ApiKey) => string            // last four characters
export const browserKeys: (ais: Ais) => { ai: AiId; key: ApiKey }[]
RouteStop.keys: ({ id: string; resting: Record<string, number> } & ({ secret: string } | { sealed: string }))[]
// slice actions
keySaved({ ai: AiId; id: string; saved: SavedKey })     // turns a browser key into a saved one, or appends it if absent
savedKept(user: string | null)                          // drops saved keys that belong to anyone else
savedLoaded({ user: string; rows: KeyRow[] })           // saved keys become exactly these rows
```

- [ ] **Step 1: Write the failing tests**
  - `routeFor` sends `{ id, sealed, resting }` for a saved key and today's exact shape for a browser key.
  - `routeFor` with 21 usable keys sends the first 20; with 21 of which one is wrong, sends the 20 others.
  - `savedKept('b')` drops A's keys, and leaves browser keys and model names. `savedKept(null)` drops all saved keys.
  - `savedLoaded` adds new rows in `created_at` order after browser keys, drops saved keys not in the rows, and keeps `rests` and `worked` for those already here.
  - `keySaved` leaves no `secret` on the key.
  - `cleaned` keeps valid saved keys, and drops a key with neither or both of `secret` and `saved`.
  - `keyPut` doesn't put back a saved key whose `id` is already there.
  - `failureMessage` for only `unreadable_key` failures: `Your saved key can’t be opened. Remove it in Settings and add it again.` `switchNote` wording: `has to be added again`.
- [ ] **Step 2:** `cd web`, then `npx jest src/store`. Expected: failures.
- [ ] **Step 3:** Implement. `cantAdd` keeps comparing browser keys only; saved duplicates are found by fingerprint in Task 5.
- [ ] **Step 4:** `npx jest` and `npx tsc --noEmit`. Expected: both clean. Commit `feat(web): tell saved keys from browser keys`.

### Task 5: Table and account calls

**Files:**
- Create: `supabase/migrations/<version>_create_ai_keys.sql`, `web/src/lib/keyCloud.ts`, `web/src/store/keys.ts`, `web/src/store/__tests__/keys.test.ts`
- Modify: `web/src/store/keep.ts`

**Interfaces:**
- Consumes: Task 3 over HTTP, Task 4 types and actions
- Produces:

```ts
export interface KeyCloud {
  list(): Promise<KeyRow[]>                              // oldest first
  add(row: KeyRow): Promise<boolean>                     // false when already there (code 23505)
  remove(id: string): Promise<void>
  seal(id: string, provider: AiId, secret: string): Promise<{ sealed: string; fingerprint: string }>
}
export function createKeys(options: { cloudFor: (user: string) => Promise<KeyCloud>; store: Pick<Store, 'getState' | 'dispatch'> }): Keys
export interface Keys {
  open(user: string | null): Promise<void>               // who is signed in; loads their keys
  refresh(): Promise<void>
  add(ai: AiId, secret: string): Promise<'added' | 'taken' | 'failed'>
  remove(ai: AiId, id: string): Promise<boolean>
  putBack(ai: AiId, key: ApiKey, index: number): Promise<boolean>
  saveBrowserKeys(): Promise<boolean>
}
export const keys: Keys
```

- [ ] **Step 1: Write the migration.** Create the file with `supabase migration new create_ai_keys </dev/null`.

```sql
-- A writer's AI keys, encrypted by the llm server. Nothing here can open them.
create table public.ai_keys (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 40),
  provider text not null check (char_length(provider) between 1 and 20),
  -- Refuses a key that was never encrypted.
  sealed text not null check (sealed like 'v1.%' and char_length(sealed) <= 3000),
  last4 text not null check (char_length(last4) <= 4),
  -- Tells two copies of one key apart from two keys, without showing either.
  fingerprint text not null check (char_length(fingerprint) = 64),
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, provider, fingerprint)
);

alter table public.ai_keys enable row level security;

revoke all on table public.ai_keys from anon, authenticated;
grant select, insert, delete on table public.ai_keys to authenticated;

create policy "Writers read their own keys" on public.ai_keys
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Writers add their own keys" on public.ai_keys
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Writers delete their own keys" on public.ai_keys
  for delete to authenticated using ((select auth.uid()) = user_id);
```

- [ ] **Step 2:** Apply it with the Supabase plugin's `apply_migration`, then rename the file to the version the project recorded. This changes the live project: get the user's go-ahead first.
- [ ] **Step 3: Check the rules** with `execute_sql`, inside a transaction that is rolled back, as `authenticated` with two made-up `sub` claims: B reads none of A's rows, B can't insert a row for A, update is refused for both, and `sealed = 'sk-plain'` is refused. Then run `get_advisors` for security: no new finding.
- [ ] **Step 4: Write the failing tests** for `createKeys`, with a fake `KeyCloud` whose calls can be held open:
  - `add` signed out keeps the key in the browser and makes no cloud call. Signed in, the store ends with a saved key and no `secret` anywhere in its state.
  - `add` is `failed`, with the store unchanged, when `seal` throws or `add` throws. It is never kept as a browser key.
  - `add` is `taken` when the cloud returns false, and the list is loaded again, so a save whose reply was lost shows up.
  - `add` before `open` has been called waits for it.
  - `remove` drops the key before the cloud answers. When the cloud throws, the key returns to its place and the result is `false`.
  - `putBack` while the delete is still running: the delete finishes first, then the insert, and the key stays, with its old `created_at`.
  - A `list` that began before a `remove` or `add` is ignored when it arrives.
  - `open('b')` with `list` throwing: A's saved keys are gone. `open('a')` with `list` throwing: A's cached keys stay.
  - An `add` for A that finishes after `open('b')` changes nothing in the store.
  - `saveBrowserKeys`: each saved key loses its `secret` as it is saved; one failure leaves that key as it was, still saves the others, and returns `false`; a key already in the account drops its browser copy.
- [ ] **Step 5:** `npx jest src/store`. Expected: failures.
- [ ] **Step 6: Implement.** Changes run one at a time through a promise queue. A counter that goes up on every change and every `open` marks older lists as stale. `keyCloud.ts` follows `lib/cloud.ts`: it names `user_id` in every call and uses a time limit. `seal` posts to `${NEXT_PUBLIC_BASE_URL}/api/writer/seal` with the token from `supabase.auth.getSession()`, and throws unless the reply is OK. `keys.ts` imports `keyCloud` dynamically.
- [ ] **Step 7: Wire up `keep.ts`.** `turn(next)` also calls `keys.open(next)`, outside the story queue, so neither waits for the other. `check` also calls `keys.refresh()`. `signOut` keeps `ais.restored({})`.
- [ ] **Step 8:** `npx jest` and `npx tsc --noEmit`. Expected: both clean. Commit `feat: save sealed keys to the account`.

### Task 6: Writing with saved keys

**Files:**
- Modify: `web/src/utils/writer.ts`
- Test: `web/src/utils/__tests__/writer.test.ts`

**Interfaces:**
- Consumes: `RouteStop` from Task 4
- Produces: `compose` unchanged for its callers

- [ ] **Step 1: Write the failing tests**
  - A route with a saved key sends `Authorization: Bearer <token>`.
  - A route with only browser keys sends no such header and never loads the Supabase client.
  - No session, or a 401, throws `WriterError('Sign in again to use your saved keys.')`.
  - Stopping while the token is being fetched returns `null` and sends nothing.
- [ ] **Step 2:** `npx jest src/utils`. Expected: failures.
- [ ] **Step 3:** Implement. Import `@/lib/supabaseClient` dynamically, and only when a key in the route is sealed.
- [ ] **Step 4:** `npx jest` and `npx tsc --noEmit`. Expected: both clean. Commit `feat(web): write with saved keys`.

### Task 7: What writers see

**Files:**
- Create: `web/src/components/settings/save-keys.tsx`
- Modify: `web/src/components/settings/ai-row.tsx`, `web/src/app/(desk)/settings/page.tsx`, `web/src/app/(desk)/projects/page.tsx`, `web/src/utils/storage.ts`

**Interfaces:**
- Consumes: `keys`, `browserKeys`, `endOf`
- Produces: `<SaveKeys />`, shown only to a signed-in writer; `LEFT_KEYS_KEY = 'halfwriter-keys-left-here'`, a list of key ids

- [ ] **Step 1: `Keys` in `ai-row.tsx`** uses `keys.add`, `keys.remove` and `keys.putBack`.
  - While adding: button disabled at once, reading `Connecting` for a first key and `Adding` after that. The typed key is cleared only on `added`.
  - `taken`: `You already added that key`. `failed`: `We couldn’t save your key. Try again.`
  - Failed remove: `We couldn’t remove that key. Try again.` Failed undo: `We couldn’t put that key back. Add it again.`
- [ ] **Step 2: `SaveKeys`**, modelled on `components/story/bring-stories.tsx`, listing browser keys not in `LEFT_KEYS_KEY`.
  - Title `Save your keys to your account?` Text `They’ll be encrypted, and ready on any device you sign in on.`
  - Buttons `Save to my account` (`Saving` while busy) and `Keep here`.
  - Done: `Your keys are in your account`. Failed: `We couldn’t save all your keys. Try again.`
  - On the stories page below `BringStories`, and in Settings above the list of AIs.
- [ ] **Step 3: Settings text.** Signed out: today's text. Signed in: the spec's text, plus its extra sentence when `browserKeys` isn't empty. While that is unknown, show neither, and keep the space so nothing jumps.
- [ ] **Step 4:** `npx tsc --noEmit`, `npx eslint src`, `npm run build`. Expected: clean, and first-load JS for `/settings` and `/projects` within 3 kB of the build before this task.
- [ ] **Step 5:** Commit `feat(web): keys in Settings follow the account`.

### Task 8: End to end and docs

**Files:**
- Modify: `README.md`, `llm/README.md`, `web/README.md`, `docs/superpowers/specs/2026-12-25-byok-gateway-design.md`

- [ ] **Step 1: In a browser,** with a throwaway test account and a made-up key, never a real one:
  1. Signed out, add a key. Sign in, choose "Save to my account". `localStorage` no longer contains the key.
  2. Sign out. `localStorage` holds no key, plain or sealed.
  3. Sign in from a second, clean browser profile. The key is there, ending in the same four characters.
  4. Ask the co-writer something. The request carries `sealed`, never `secret`. The provider refuses the made-up key and it shows as "Wrong key", which proves it was opened and sent.
  5. Remove it in one profile, return to the other: it is gone there too.
  6. Stop `llm` and add a key: the message shows and the key stays in the form.
  7. Check dark mode and phone width.
- [ ] **Step 2: Docs.** Replace each statement that keys are only ever in the browser. Cover the two new settings, backing up and changing the master key, and the spec's accepted limits. In the older spec, note under Non-goals that this one replaces it for signed-in writers.
- [ ] **Step 3:** `uv run pytest` in `llm`, `npx jest` in `web`. Expected: all pass. Commit `docs: keys that follow the account`.

## Release order

1. The migration.
2. `llm`, with `SUPABASE_URL` and `SEAL_KEYS` set. It still accepts everything today's `web` sends.
3. `web`.

The user makes the production `SEAL_KEYS` value and enters it in the host themselves, with a backup kept apart from the database.
