-- What an AI noted down about each scene: what happens, who is there and who knows what. It is made from the manuscript
-- in public.stories, can be thrown away and made again, and never changes the story itself.
create table public.story_readings (
  user_id uuid not null default auth.uid(),
  story_id text not null,
  scene_id text not null check (char_length(scene_id) between 1 and 200),
  stamp text not null check (char_length(stamp) between 1 and 100),
  body jsonb not null check (jsonb_typeof(body) = 'object'),
  read_at timestamptz not null default now(),
  primary key (user_id, story_id, scene_id),
  foreign key (user_id, story_id) references public.stories (user_id, id) on delete cascade
);

alter table public.story_readings enable row level security;

revoke all on public.story_readings from anon, authenticated;
grant select, insert, update, delete on public.story_readings to authenticated;

create policy "Writers keep their own readings" on public.story_readings
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
