-- Trip facts: holidays, climate and events that the app (and its AI) read instead of guessing.
-- Run once in Supabase: SQL Editor > New query > paste all > Run. Safe to run again.
-- Then run facts-seed.sql the same way to load holidays and events.
-- Everyone can read these tables; only the server (service role, e.g. the trip-facts function) writes them.

create table if not exists public.holidays (
  country text not null,            -- ISO 3166-1 alpha-2, e.g. TH, JP
  date date not null,
  name text not null,               -- English
  name_local text,                  -- Thai name for TH; local language elsewhere when known
  source text not null,             -- 'python-holidays 0.111' or a URL for hand-checked lists
  checked_at date not null default current_date,
  primary key (country, date, name)
);
create index if not exists holidays_country_date on public.holidays (country, date);

-- Which country/years have been loaded, so the app can tell "no holidays" from "no data".
create table if not exists public.holiday_coverage (
  country text not null,
  year int not null,
  source text not null,
  note text,
  primary key (country, year)
);

-- Monthly climate normals per ~10 km cell around a city (filled on first request by the trip-facts function).
create table if not exists public.climate_monthly (
  cell text not null,               -- e.g. '35.7,139.7' (lat,lon rounded to 0.1 degree)
  month int not null check (month between 1 and 12),
  tmin real not null,               -- average daily low, deg C
  tmax real not null,               -- average daily high, deg C
  rainy_pct int not null,           -- % of days with >= 1 mm rain (reanalysis; can run high in hilly areas)
  rain_mm int not null,             -- average rain per month, mm
  years text not null,              -- e.g. '2015-2024'
  elev real,                        -- the town's height (m) used for the altitude correction
  grid_elev real,                   -- height (m) of NASA's ~50 km grid cell
  source text not null,             -- 'NASA POWER (MERRA-2)'
  fetched_at timestamptz not null default now(),
  primary key (cell, month)
);

create table if not exists public.events (
  id text primary key,
  name text not null,
  country text not null,
  city text not null,
  lat real,
  lon real,
  start_date date not null,
  end_date date not null,
  kids boolean not null default false,
  source_url text not null,
  checked_at date not null,
  status text not null default 'verified' check (status in ('draft', 'verified'))
);
create index if not exists events_country_dates on public.events (country, start_date, end_date);

-- "This is wrong" reports from users, for a person to check.
create table if not exists public.fact_reports (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  kind text not null,               -- holiday / climate / event / place / price
  ref text,                         -- e.g. 'TH 2027-07-19' or an event id
  message text not null check (length(message) <= 1000),
  created_at timestamptz not null default now()
);

alter table public.holidays enable row level security;
alter table public.holiday_coverage enable row level security;
alter table public.climate_monthly enable row level security;
alter table public.events enable row level security;
alter table public.fact_reports enable row level security;

drop policy if exists "anyone reads holidays" on public.holidays;
create policy "anyone reads holidays" on public.holidays for select using (true);
drop policy if exists "anyone reads coverage" on public.holiday_coverage;
create policy "anyone reads coverage" on public.holiday_coverage for select using (true);
drop policy if exists "anyone reads climate" on public.climate_monthly;
create policy "anyone reads climate" on public.climate_monthly for select using (true);
drop policy if exists "anyone reads verified events" on public.events;
create policy "anyone reads verified events" on public.events for select using (status = 'verified');
drop policy if exists "signed-in users report" on public.fact_reports;
create policy "signed-in users report" on public.fact_reports for insert to authenticated with check (user_id = auth.uid());

grant usage on schema public to anon, authenticated;
grant select on public.holidays, public.holiday_coverage, public.climate_monthly, public.events to anon, authenticated;
grant insert on public.fact_reports to authenticated;
-- the trip-facts function writes climate rows with the server key (needed when "automatically expose new tables" is off)
grant usage on schema public to service_role;
grant select, insert, update, delete on public.holidays, public.holiday_coverage, public.climate_monthly, public.events, public.fact_reports to service_role;

-- B2: notable places near each city, from Wikidata (CC0), filled on the first request for a city.
create table if not exists public.places (
  id text primary key,              -- Wikidata id, e.g. Q1063829
  name text not null,               -- English label, or the local one when there is no English
  name_th text,
  name_local text,
  kinds text[] not null,            -- e.g. {zoo}, {museum,art_museum}
  kids boolean not null default false,
  indoor boolean not null default false,
  lat double precision not null,
  lon double precision not null,
  website text,
  links int not null default 0,     -- Wikipedia language editions: how well known the place is
  source text not null default 'Wikidata',
  fetched_at timestamptz not null default now()
);
create index if not exists places_lat_lon on public.places (lat, lon);

-- Which city areas have been fetched (and when), so a city is fetched once and refreshed every 90 days.
create table if not exists public.place_areas (
  cell text primary key,            -- lat,lon rounded to 0.1 degree
  radius_km int not null,
  status text not null default 'loading' check (status in ('loading', 'done', 'failed')),
  count int,
  fetched_at timestamptz not null default now()
);

alter table public.places enable row level security;
alter table public.place_areas enable row level security;
drop policy if exists "anyone reads places" on public.places;
create policy "anyone reads places" on public.places for select using (true);
grant select on public.places to anon, authenticated;
grant select, insert, update, delete on public.places, public.place_areas to service_role;

-- B3-lite: rough round-trip economy fare ranges from Bangkok (THB), read by hand from fare sites.
-- scope 'route' = checked for this city; 'country' = a band for the whole country (some estimated from nearby routes).
create table if not exists public.fare_ranges (
  origin text not null,             -- 'BKK'
  country text not null,
  city text not null,               -- '' for a country band
  code text,                        -- city / airport code, e.g. TYO
  lat double precision,
  lon double precision,
  low_thb int not null,
  high_thb int not null,
  cheap_month int,                  -- typically cheapest month (1-12)
  scope text not null check (scope in ('route', 'country')),
  source text not null,
  checked_at date not null,
  primary key (origin, country, city)
);
alter table public.fare_ranges enable row level security;
drop policy if exists "anyone reads fares" on public.fare_ranges;
create policy "anyone reads fares" on public.fare_ranges for select using (true);
grant select on public.fare_ranges to anon, authenticated;
grant select, insert, update, delete on public.fare_ranges to service_role;
