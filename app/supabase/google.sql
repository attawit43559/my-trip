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

-- Counts one call; false when today's cap is reached. Google's day starts at midnight Pacific time.
create or replace function public.use_google(p_kind text, p_cap int) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare v int;
begin
  insert into public.google_usage as u (day, kind, n)
  values ((now() at time zone 'America/Los_Angeles')::date, p_kind, 1)
  on conflict (day, kind) do update set n = u.n + 1 where u.n < p_cap
  returning n into v;
  return v is not null and v <= p_cap;
end $$;
revoke all on function public.use_google(text, int) from public, anon, authenticated;
grant execute on function public.use_google(text, int) to service_role;
