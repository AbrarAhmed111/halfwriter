-- What an answer took is recorded however it ended, with what it cost to keep text ready and how long it took.
alter table public.ai_usage
  add column written_tokens integer not null default 0 check (written_tokens >= 0),
  -- done, cut: the provider's own count. stopped, broken: an estimate, because no provider says.
  add column outcome text not null default 'done' check (outcome in ('done', 'cut', 'stopped', 'broken')),
  -- Keys and models that were tried, this one included.
  add column tries smallint not null default 1 check (tries >= 1),
  add column first_ms integer check (first_ms >= 0),
  add column total_ms integer check (total_ms >= 0);
