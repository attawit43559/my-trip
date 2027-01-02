-- My Trip app: database for accounts, trips and sharing.
-- Run once in Supabase: Dashboard > SQL Editor > New query > paste all > Run.

create table if not exists public.trips (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.trip_members (
  trip_id text not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'editor' check (role in ('owner', 'editor')),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create table if not exists public.trip_invites (
  code text primary key,
  trip_id text not null references public.trips(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days'
);

-- the creator of a trip becomes its owner member
create or replace function public.add_trip_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into trip_members (trip_id, user_id, role) values (new.id, new.owner_id, 'owner')
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists trips_owner on public.trips;
create trigger trips_owner after insert on public.trips for each row execute function public.add_trip_owner();

create or replace function public.is_member(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trip_members where trip_id = t and user_id = auth.uid());
$$;

-- join a trip with an invite code; returns the trip id
create or replace function public.join_trip(invite text) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select trip_id into t from trip_invites where code = upper(invite) and expires_at > now();
  if t is null then raise exception 'invite not found or expired'; end if;
  insert into trip_members (trip_id, user_id, role) values (t, auth.uid(), 'editor') on conflict do nothing;
  return t;
end $$;

alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invites enable row level security;

drop policy if exists "members read trips" on public.trips;
create policy "members read trips" on public.trips for select using (owner_id = auth.uid() or public.is_member(id));
drop policy if exists "users create own trips" on public.trips;
create policy "users create own trips" on public.trips for insert with check (owner_id = auth.uid());
drop policy if exists "members update trips" on public.trips;
create policy "members update trips" on public.trips for update using (owner_id = auth.uid() or public.is_member(id));

drop policy if exists "members see members" on public.trip_members;
create policy "members see members" on public.trip_members for select using (public.is_member(trip_id));
drop policy if exists "leave trip" on public.trip_members;
create policy "leave trip" on public.trip_members for delete using (user_id = auth.uid());

drop policy if exists "members make invites" on public.trip_invites;
create policy "members make invites" on public.trip_invites for insert with check (public.is_member(trip_id) and created_by = auth.uid());
drop policy if exists "members see invites" on public.trip_invites;
create policy "members see invites" on public.trip_invites for select using (public.is_member(trip_id));

-- server clock decides updated_at, so devices with a wrong clock still sync correctly
create or replace function public.touch_trip() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists trips_touch on public.trips;
create trigger trips_touch before insert or update on public.trips for each row execute function public.touch_trip();

-- explicit access for signed-in users (needed when "automatically expose new tables" is off)
grant usage on schema public to authenticated;
grant select, insert, update on public.trips to authenticated;
grant select, delete on public.trip_members to authenticated;
grant select, insert on public.trip_invites to authenticated;
grant execute on function public.join_trip(text) to authenticated;
grant execute on function public.is_member(text) to authenticated;

-- Account deletion (called by the delete-account function with the server key, before the auth user is removed).
-- In one transaction: trips this user owns that friends joined go to the friend who joined first, and the ids
-- of every trip that now belongs to someone else (handed over or only joined) are returned so the app can
-- remove its copies.
create or replace function public.hand_over_trips(uid uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare r record; heir uuid;
begin
  for r in select id from trips where owner_id = uid loop
    select user_id into heir from trip_members where trip_id = r.id and user_id <> uid order by joined_at limit 1;
    if heir is not null then
      update trips set owner_id = heir where id = r.id;
      update trip_members set role = 'owner' where trip_id = r.id and user_id = heir;
    end if;
  end loop;
  return coalesce((select array_agg(m.trip_id) from trip_members m join trips t on t.id = m.trip_id
                   where m.user_id = uid and t.owner_id <> uid), '{}');
end $$;
revoke execute on function public.hand_over_trips(uuid) from public, anon, authenticated;
grant execute on function public.hand_over_trips(uuid) to service_role;
