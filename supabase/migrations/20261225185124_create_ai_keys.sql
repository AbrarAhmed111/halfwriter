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
