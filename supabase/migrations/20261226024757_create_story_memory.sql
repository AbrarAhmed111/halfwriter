-- Story Memory: what a story knows, cut into pieces that can be searched by words, by meaning and by who is in
-- them. Everything here is made from the story itself (public.stories) and can be made again, except the talks.
create extension if not exists vector with schema extensions;
grant usage on schema extensions to authenticated;

create table public.story_memory (
  user_id uuid not null default auth.uid(),
  story_id text not null,
  -- Prose is named after its own words, so moving a paragraph never costs a new embedding.
  id text not null check (char_length(id) between 1 and 200),
  kind text not null check (kind in (
    'prose', 'summary', 'person', 'place', 'thing', 'group', 'rule', 'fact', 'bond',
    'event', 'plan', 'secret', 'question', 'decision', 'style', 'overview', 'talk')),
  -- The scene, entry, plan or talk this came from.
  source text not null check (char_length(source) <= 200),
  title text not null default '' check (char_length(title) <= 400),
  body text not null check (char_length(body) between 1 and 20000),
  chapter integer check (chapter > 0),
  scene text,
  first_paragraph integer,
  last_paragraph integer,
  -- Ids of the entries it names.
  who text[] not null default '{}',
  -- written: on the page. canon: the author's word. The rest are ideas, and never treated as true.
  status text not null default 'canon' check (status in ('written', 'canon', 'proposed', 'rejected', 'talk')),
  -- Readers learn it in this chapter. 0 means never. Null means it is no secret.
  reveal integer check (reveal >= 0),
  -- Who in the story knows it, and from which chapter: [{"who": "mara", "from": 3}]
  knows jsonb not null default '[]' check (jsonb_typeof(knows) = 'array'),
  -- Changes when anything above does.
  stamp text not null check (char_length(stamp) <= 64),
  words tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, title), 'A') || setweight(to_tsvector('english'::regconfig, body), 'B')
  ) stored,
  -- Shorter vectors are filled up with zeros, which changes no angle between them.
  embedding extensions.halfvec(1024),
  embedded_by text check (char_length(embedded_by) <= 200),
  updated_at timestamptz not null default now(),
  primary key (user_id, story_id, id),
  foreign key (user_id, story_id) references public.stories (user_id, id) on delete cascade
);
-- No index on words or embedding on purpose. Row level security has to run before either could be used, and the
-- primary key already narrows every search to one story, a few thousand rows at most.

-- How the parts of a story hang together: who is tied to whom, what a plan is about, what pays off what.
create table public.story_links (
  user_id uuid not null default auth.uid(),
  story_id text not null,
  from_id text not null check (char_length(from_id) <= 200),
  to_id text not null check (char_length(to_id) <= 200),
  kind text not null check (char_length(kind) <= 40),
  note text not null default '' check (char_length(note) <= 400),
  primary key (user_id, story_id, from_id, to_id, kind),
  foreign key (user_id, story_id) references public.stories (user_id, id) on delete cascade
);

-- Conversations about a story. The author's own, so they outlive any one AI.
create table public.story_talks (
  user_id uuid not null default auth.uid(),
  story_id text not null,
  id text not null check (char_length(id) between 1 and 60),
  title text not null default '' check (char_length(title) <= 200),
  messages jsonb not null default '[]' check (jsonb_typeof(messages) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, story_id, id),
  foreign key (user_id, story_id) references public.stories (user_id, id) on delete cascade
);

-- What each request cost. Holds numbers and the names of the pieces that were read, never any prose.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  story_id text not null check (char_length(story_id) <= 200),
  at timestamptz not null default now(),
  job text not null check (char_length(job) <= 40),
  provider text not null check (char_length(provider) <= 20),
  model text not null check (char_length(model) <= 200),
  -- Everything sent, cached or not.
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cached_tokens integer not null default 0 check (cached_tokens >= 0),
  -- The part of the input that came from the story, and what sending all of the story would have taken.
  context_tokens integer not null default 0 check (context_tokens >= 0),
  saved_tokens integer not null default 0 check (saved_tokens >= 0),
  -- How well the pieces matched, from 0 to 1.
  relevance real check (relevance between 0 and 1),
  -- Null when the model's price isn't known.
  cost_usd numeric(12, 6) check (cost_usd >= 0),
  picked jsonb not null default '[]' check (jsonb_typeof(picked) = 'array')
);
create index ai_usage_story_at on public.ai_usage (user_id, story_id, at desc);

-- A changed text can never keep the meaning of the old one.
create function public.forget_old_meaning() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.title, new.body) is distinct from (old.title, old.body) then
    new.embedding := null;
    new.embedded_by := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.forget_old_meaning() from public, anon, authenticated;

create trigger forget_old_meaning before update of title, body on public.story_memory
  for each row execute function public.forget_old_meaning();

alter table public.story_memory enable row level security;
alter table public.story_links enable row level security;
alter table public.story_talks enable row level security;
alter table public.ai_usage enable row level security;

revoke all on public.story_memory, public.story_links, public.story_talks, public.ai_usage from anon, authenticated;
grant select, insert, update, delete on public.story_memory, public.story_links, public.story_talks to authenticated;
grant select, insert, delete on public.ai_usage to authenticated;

create policy "Writers keep their own memory" on public.story_memory
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Writers keep their own links" on public.story_links
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Writers keep their own talks" on public.story_talks
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Writers read their own usage" on public.ai_usage
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Writers add their own usage" on public.ai_usage
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Writers delete their own usage" on public.ai_usage
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Stores embeddings, a batch at a time. The stamp makes sure each still belongs to the text it was made from.
create function public.save_meanings(story text, model text, items jsonb) returns integer
language sql security invoker set search_path = '' as $$
  with saved as (
    update public.story_memory m
    set embedding = i.embedding::extensions.halfvec(1024), embedded_by = model
    from jsonb_to_recordset(items) as i(id text, stamp text, embedding text)
    where m.user_id = (select auth.uid()) and m.story_id = story and m.id = i.id and m.stamp = i.stamp
    returning 1
  )
  select count(*)::integer from saved;
$$;

-- Searches one story four ways at once and merges the lists by rank: words, meaning, the people involved, and
-- whatever is tied to them. `near` is the chapter being worked on, and only breaks ties.
create function public.find_memory(
  story text,
  ask text,
  people text[] default '{}',
  meaning text default null,
  model text default null,
  kinds text[] default null,
  near integer default null,
  most integer default 24
) returns table (id text, score double precision, by_words integer, by_meaning integer, by_people integer,
                 by_links integer, closeness double precision)
language sql stable security invoker set search_path = '' as $$
  with here as materialized (
    select m.id, m.source, m.who, m.words, m.embedding, m.embedded_by, m.chapter
    from public.story_memory m
    where m.user_id = (select auth.uid()) and m.story_id = story and (kinds is null or m.kind = any (kinds))
  ),
  -- Any of the words, not all of them: a question never repeats the page.
  query as (select replace(plainto_tsquery('english', ask)::text, '&', '|')::tsquery as q),
  worded as (
    select h.id, row_number() over (order by ts_rank_cd(h.words, q.q, 1) desc, h.id)::integer as place
    from here h, query q where h.words @@ q.q
    order by place limit 60
  ),
  meant as (
    select h.id, row_number() over (order by h.embedding operator(extensions.<=>) meaning::extensions.halfvec(1024))::integer as place,
           1 - (h.embedding operator(extensions.<=>) meaning::extensions.halfvec(1024)) as closeness
    from here h where meaning is not null and h.embedding is not null and h.embedded_by = model
    order by place limit 60
  ),
  met as (
    select h.id, row_number() over (
      order by (select count(*) from unnest(h.who) w where w = any (people)) desc,
               abs(coalesce(h.chapter, near, 0) - coalesce(near, 0)), h.id)::integer as place
    from here h where h.who && people
    order by place limit 60
  ),
  ties as (
    select l.to_id as source from public.story_links l
    where l.user_id = (select auth.uid()) and l.story_id = story and l.from_id = any (people)
    union
    select l.from_id from public.story_links l
    where l.user_id = (select auth.uid()) and l.story_id = story and l.to_id = any (people)
  ),
  tied as (
    select h.id, row_number() over (order by abs(coalesce(h.chapter, near, 0) - coalesce(near, 0)), h.id)::integer as place
    from here h join ties t on t.source = h.source
    order by place limit 40
  )
  select h.id,
         coalesce(1.0 / (50 + w.place), 0) + coalesce(1.2 / (50 + e.place), 0)
           + coalesce(0.7 / (50 + p.place), 0) + coalesce(0.4 / (50 + t.place), 0) as score,
         w.place, e.place, p.place, t.place, e.closeness
  from here h
  left join worded w on w.id = h.id
  left join meant e on e.id = h.id
  left join met p on p.id = h.id
  left join tied t on t.id = h.id
  where coalesce(w.place, e.place, p.place, t.place) is not null
  order by score desc, h.id
  limit least(greatest(most, 1), 100);
$$;

revoke all on function public.save_meanings(text, text, jsonb) from public, anon;
revoke all on function public.find_memory(text, text, text[], text, text, text[], integer, integer) from public, anon;
grant execute on function public.save_meanings(text, text, jsonb) to authenticated;
grant execute on function public.find_memory(text, text, text[], text, text, text[], integer, integer) to authenticated;
