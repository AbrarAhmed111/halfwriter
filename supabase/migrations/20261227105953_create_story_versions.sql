-- Earlier versions of scenes. Each is sent once and never changes, so saving a story no longer sends them all.
-- public.stories lists the ids of its versions. A story saved before this table existed still holds them itself,
-- until it is next saved.
create table public.story_versions (
  user_id uuid not null default auth.uid(),
  story_id text not null,
  id text not null,
  -- json, not jsonb: always read and written whole, and kept exactly as sent.
  version json not null check (json_typeof(version) = 'object'),
  primary key (user_id, story_id, id),
  foreign key (user_id, story_id) references public.stories (user_id, id) on delete cascade
);

alter table public.story_versions enable row level security;

-- No update and no delete: a version leaves only together with its story.
revoke all on table public.story_versions from anon, authenticated;
grant select, insert on table public.story_versions to authenticated;

create policy "Writers read their own versions" on public.story_versions
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Writers add their own versions" on public.story_versions
  for insert to authenticated with check ((select auth.uid()) = user_id);
