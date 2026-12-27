-- Edits an AI suggested for a passage or a chapter: the paragraphs as they were, every suggested change with the
-- writer's answer to it, and the report. The manuscript itself lives in public.stories and only changes when a
-- suggestion is accepted.
create table public.story_edits (
  user_id uuid not null default auth.uid(),
  story_id text not null,
  id text not null check (char_length(id) between 1 and 60),
  name text not null default '' check (char_length(name) <= 300),
  mode text not null check (mode in ('proofread', 'copy', 'line', 'deep', 'develop')),
  status text not null default 'working' check (status in ('working', 'review', 'finished')),
  doc jsonb not null check (jsonb_typeof(doc) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, story_id, id),
  foreign key (user_id, story_id) references public.stories (user_id, id) on delete cascade
);

alter table public.story_edits enable row level security;

revoke all on public.story_edits from anon, authenticated;
grant select, insert, update, delete on public.story_edits to authenticated;

create policy "Writers keep their own edits" on public.story_edits
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
