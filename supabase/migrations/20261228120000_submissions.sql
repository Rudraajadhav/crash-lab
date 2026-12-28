-- The leaderboard. The browser can read some columns and write nothing.

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  nickname text not null check (char_length(nickname) between 2 and 20),
  rule jsonb not null check (jsonb_typeof(rule) = 'object'),
  engine_version text not null,
  -- On the 20 public tests. The browser sends it, then the scorer replaces it.
  provisional_score numeric(6, 1),
  -- On private crashes. Only the scorer writes this, and only this is ranked.
  official_score numeric(6, 1),
  -- waiting: not scored yet. scored: on the board. hidden: taken down by us.
  status text not null default 'waiting' check (status in ('waiting', 'scored', 'hidden')),
  check (status <> 'scored' or official_score is not null)
);

create unique index one_entry_per_name_and_rule on public.submissions (lower(nickname), rule);
create index best_first on public.submissions (official_score desc) where status = 'scored';

-- For the rate limit. `caller` is a keyed hash that changes every day, never an
-- IP address. Rows are deleted after a day.
create table public.submission_attempts (
  caller text not null,
  created_at timestamptz not null default now()
);
create index attempts_by_caller on public.submission_attempts (caller, created_at);

-- Row Level Security decides which rows can be read. The grants decide which
-- columns. With no write grants, the browser's key cannot change anything.
alter table public.submissions enable row level security;
alter table public.submission_attempts enable row level security;

revoke all on public.submissions, public.submission_attempts from anon, authenticated;
grant select (nickname, rule, provisional_score, official_score, status) on public.submissions to anon, authenticated;
grant select, insert, update, delete on public.submissions, public.submission_attempts to service_role;

create policy "Anyone can read entries that are not hidden"
  on public.submissions for select to anon, authenticated
  using (status <> 'hidden');

-- Checks the limits and saves the entry in one step. The lock makes calls queue,
-- so many at once cannot slip past the count.
create function public.add_submission(
  caller_hash text, new_nickname text, new_rule jsonb, new_engine_version text, new_score numeric
) returns text
language plpgsql security invoker set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(20261228);
  delete from public.submission_attempts where created_at < now() - interval '1 day';

  if (select count(*) from public.submission_attempts
      where caller = caller_hash and created_at > now() - interval '1 hour') >= 5 then
    return 'too many';
  end if;
  insert into public.submission_attempts (caller) values (caller_hash);

  -- A limit for the whole site, in case someone finds a way to look like many people.
  if (select count(*) from public.submissions where created_at > now() - interval '1 day') >= 200 then
    return 'full';
  end if;

  insert into public.submissions (nickname, rule, engine_version, provisional_score)
    values (new_nickname, new_rule, new_engine_version, new_score)
    on conflict do nothing;
  return case when found then 'added' else 'duplicate' end;
end;
$$;

revoke execute on function public.add_submission from public, anon, authenticated;
grant execute on function public.add_submission to service_role;

-- The AI and the random search rule join like anyone else, so they are scored
-- on the same private crashes. Visitors cannot use these two names.
insert into public.submissions (nickname, rule, engine_version) values
  ('AI optimiser', '{"haltFallBps":0,"window":51,"haltLength":5,"maxHalts":1,"banAlways":false,"banFallBps":201,"banLength":274}', '1'),
  ('Random search', '{"haltFallBps":0,"window":192,"haltLength":5,"maxHalts":1,"banAlways":false,"banFallBps":766,"banLength":596}', '1');
