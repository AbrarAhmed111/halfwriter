-- Story bibles a writer brought in: the document as it was, what an AI took from it, and what the writer decided
-- about each proposed change. What was approved lives in the story itself (public.stories) and points back here.
create table public.bible_imports (
  user_id uuid not null default auth.uid(),
  story_id text not null,
  id text not null check (char_length(id) between 1 and 60),
  name text not null default '' check (char_length(name) <= 300),
  -- The text of the document. Sections are named after their words, so they can always be found in it again.
  source text not null check (char_length(source) between 1 and 5000000),
  status text not null default 'working' check (status in ('working', 'review', 'finished')),
  -- Facts found, sections read and comparisons made, so an import that was interrupted goes on where it stopped.
  work jsonb not null default '{}' check (jsonb_typeof(work) = 'object'),
  -- Every proposed change with the writer's answer to it: approved, rejected or edited.
  proposals jsonb not null default '[]' check (jsonb_typeof(proposals) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, story_id, id),
  foreign key (user_id, story_id) references public.stories (user_id, id) on delete cascade
);

alter table public.bible_imports enable row level security;

revoke all on public.bible_imports from anon, authenticated;
grant select, insert, update, delete on public.bible_imports to authenticated;

create policy "Writers keep their own story bibles" on public.bible_imports
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
