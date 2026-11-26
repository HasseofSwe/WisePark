-- ParkGuard initial schema
create extension if not exists postgis;

-- Vehicles ------------------------------------------------------------------
create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  license_plate text not null check (license_plate ~ '^[A-Z0-9]{2,7}$'),
  nickname text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, license_plate)
);

-- Street segments with parking rules (imported from Stockholm LTF data) ----
create table public.street_segments (
  id text primary key,                 -- source feature id
  source text not null,                -- e.g. 'stockholm_ltf'
  street_name text,
  city text not null default 'Stockholm',
  geom geography(LineString, 4326) not null,
  side text check (side in ('left', 'right', 'both')),
  zone_code text,                      -- e.g. 'Taxa 3'
  partner_zone_ids jsonb not null default '{}'::jsonb, -- { "mock": "Z3", "parkster": "..." }
  -- rules: array of Rule objects as defined in packages/core/src/rules.ts
  rules jsonb not null default '[]'::jsonb,
  source_updated_at timestamptz,
  imported_at timestamptz not null default now()
);
create index street_segments_geom_idx on public.street_segments using gist (geom);

-- Parking sessions ----------------------------------------------------------
create type public.session_status as enum (
  'detected', 'awaiting_confirmation', 'starting', 'active',
  'extending', 'stopping', 'completed', 'failed'
);

create table public.parking_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  status public.session_status not null default 'detected',
  detected_by text not null check (detected_by in ('auto', 'manual')),
  location geography(Point, 4326) not null,
  gps_accuracy_m real,
  segment_id text references public.street_segments(id),
  match_confidence text check (match_confidence in ('high', 'low', 'none')),
  -- snapshot of zone + rules + price at confirmation time (doc §5: store basis for transaction)
  rules_snapshot jsonb,
  price_per_hour_sek numeric(8, 2),
  started_at timestamptz,
  planned_end timestamptz,
  ended_at timestamptz,
  -- payment (only set for paid sessions)
  partner_id text,
  partner_session_id text,
  start_idempotency_key uuid unique,
  total_cost_sek numeric(10, 2),
  receipt jsonb,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index parking_sessions_user_idx on public.parking_sessions (user_id, created_at desc);
-- at most one open session per vehicle
create unique index parking_sessions_one_open_per_vehicle
  on public.parking_sessions (vehicle_id)
  where status in ('starting', 'active', 'extending', 'stopping');

create table public.session_events (
  id bigserial primary key,
  session_id uuid not null references public.parking_sessions(id) on delete cascade,
  from_status public.session_status,
  to_status public.session_status not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- Push tokens & scheduled reminders ----------------------------------------
create table public.push_tokens (
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.parking_sessions(id) on delete cascade,
  fire_at timestamptz not null,
  kind text not null check (kind in ('max_duration', 'service_day', 'no_parking', 'paid_starts', 'session_ending')),
  body text not null,
  sent_at timestamptz
);
create index reminders_due_idx on public.reminders (fire_at) where sent_at is null;

-- Row level security --------------------------------------------------------
alter table public.vehicles enable row level security;
alter table public.parking_sessions enable row level security;
alter table public.session_events enable row level security;
alter table public.push_tokens enable row level security;
alter table public.reminders enable row level security;
alter table public.street_segments enable row level security;

create policy "own vehicles" on public.vehicles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own push tokens" on public.push_tokens for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- Sessions: users may read; status changes go through edge functions (service role).
create policy "read own sessions" on public.parking_sessions for select using (auth.uid() = user_id);
create policy "read own session events" on public.session_events for select
  using (exists (select 1 from public.parking_sessions s where s.id = session_id and s.user_id = auth.uid()));
create policy "read own reminders" on public.reminders for select
  using (exists (select 1 from public.parking_sessions s where s.id = session_id and s.user_id = auth.uid()));
create policy "segments are public" on public.street_segments for select using (true);

-- Nearby segments for zone matching ----------------------------------------
create or replace function public.nearby_segments(lat double precision, lng double precision, radius_m real default 40)
returns table (segment_id text, street_name text, zone_code text, side text, distance_m double precision, rules jsonb, partner_zone_ids jsonb)
language sql stable as $$
  select s.id, s.street_name, s.zone_code, s.side,
         st_distance(s.geom, st_makepoint(lng, lat)::geography) as distance_m,
         s.rules, s.partner_zone_ids
  from public.street_segments s
  where st_dwithin(s.geom, st_makepoint(lng, lat)::geography, radius_m)
  order by distance_m
  limit 5;
$$;
