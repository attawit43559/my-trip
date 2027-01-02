-- Daily count of paid Google Maps calls made by the place-photo function, so they stay inside the free amount.
-- Safe to run again.
create table if not exists public.google_usage (
  day date not null,
  kind text not null,
  n int not null default 0,
  primary key (day, kind)
);
alter table public.google_usage enable row level security; -- no policies: only the server reads or writes it
revoke all on public.google_usage from anon, authenticated;
grant select, insert, update on public.google_usage to service_role;

-- Counts one call; false when today's or this month's limit is reached. The limits are here, so changing them takes one
-- paste and no new deploy. Google's free amounts a month: 1,000 photos,
-- 5,000 lookups (details) and 1,000 lookups with opening hours and reviews (full); its days and months are in
-- Pacific time. p_cap is what the first version sent; it is not used any more.
create or replace function public.use_google(p_kind text, p_cap int default null) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  per_day int; per_month int; used int; v int;
begin
  select d, m into per_day, per_month from (values ('photo', 150, 950), ('details', 400, 4800), ('full', 90, 950)) as l(kind, d, m) where l.kind = p_kind;
  if per_day is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('use_google ' || p_kind));
  select coalesce(sum(n), 0) into used from public.google_usage where kind = p_kind and day >= pg_catalog.date_trunc('month', today)::date and day <= today;
  if used >= per_month then return false; end if;
  insert into public.google_usage as u (day, kind, n) values (today, p_kind, 1)
  on conflict (day, kind) do update set n = u.n + 1 where u.n < per_day
  returning n into v;
  return v is not null;
end $$;
revoke all on function public.use_google(text, int) from public, anon, authenticated;
grant execute on function public.use_google(text, int) to service_role;
