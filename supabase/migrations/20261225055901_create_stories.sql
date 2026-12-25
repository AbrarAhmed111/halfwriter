-- One row per story, readable and writable only by the writer it belongs to.
create table public.stories (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The story's id in the app. Unique per writer, not across writers.
  id text not null,
  -- Names the saved version. A device may only save over the version it last saw,
  -- so writing from another device is never replaced unseen.
  rev text not null,
  -- json, not jsonb: always read and written whole, and kept exactly as sent.
  story json not null,
  primary key (user_id, id)
);

alter table public.stories enable row level security;

revoke all on table public.stories from anon, authenticated;
grant select, insert, update, delete on table public.stories to authenticated;

create policy "Writers keep their own stories"
  on public.stories
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
