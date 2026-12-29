-- WisePark: hela databasen. Klistra in allt i Supabase → SQL Editor och klicka Run.
-- Skapad av scripts/build-setup-sql.sh från supabase/migrations/. Kör bara en gång på ett nytt projekt.

-- ===== supabase/migrations/20261127000000_init.sql =====
-- WisePark initial schema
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

-- ===== supabase/migrations/20261127010000_web_push.sql =====
-- Web Push for the free web version (wisepark.app/app)
create table public.web_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_error text
);
create index web_push_subscriptions_user_idx on public.web_push_subscriptions (user_id);
alter table public.web_push_subscriptions enable row level security;
create policy "own web push subscriptions" on public.web_push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- reminders: add title + paid_starts kind already allowed; track attempts
alter table public.reminders add column title text not null default 'WisePark';
alter table public.reminders add column attempts int not null default 0;

-- Called every minute by pg_cron → send-reminders edge function.
-- (Set up in the Supabase dashboard: Integrations → Cron → every minute,
--  HTTP POST to /functions/v1/send-reminders with the service role key.)

-- ===== supabase/migrations/20261127020000_ltf_raw.sql =====
-- Raw copy of Stockholm's traffic regulations (LTF-Tolken), one row per feature.
-- Mapped into street_segments by scripts/import-ltf.ts once the field format is confirmed.
create table public.ltf_raw (
  foreskrift text not null,           -- e.g. 'ptillaten', 'servicedagar'
  feature_id text not null,
  properties jsonb not null,
  geom geography not null,
  fetched_at timestamptz not null default now(),
  primary key (foreskrift, feature_id)
);
create index ltf_raw_geom_idx on public.ltf_raw using gist (geom);
alter table public.ltf_raw enable row level security; -- service role only

-- ===== supabase/migrations/20261204000000_account_sync_push.sql =====
-- WisePark: account sync, server push reminders, waitlist, delete account.
--
-- The app keeps working without an account: every phone gets an anonymous
-- Supabase user. Adding an email later keeps the same user (and its data).

-- Settings (one row per user) -------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  lang text check (length(lang) <= 8),
  operator_id text,
  selected_plate text,
  studded boolean not null default false,
  detect_parking boolean not null default false,
  notif jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Cars: public.vehicles (init migration). nickname = the app's car note.

-- Saved places ("Hemma", "Jobbet") --------------------------------------------
create table if not exists public.places (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,                       -- id made on the phone
  name text not null check (length(name) between 1 and 60),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  auto boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.places enable row level security;
drop policy if exists "own places" on public.places;
create policy "own places" on public.places for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Parking history (what the app shows under "Senaste parkeringar").
-- public.parking_sessions is kept for the server-side payment flow later.
create table if not exists public.parking_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  street text not null check (length(street) <= 120),
  zone_code text,
  cost_sek numeric(10, 2),
  lat double precision,
  lng double precision,
  primary key (user_id, started_at)
);
alter table public.parking_history enable row level security;
drop policy if exists "own history" on public.parking_history;
create policy "own history" on public.parking_history for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Push tokens (table from the init migration): Expo push tokens.
-- Same phone can move to another user (sign out / sign in): one row per token.
delete from public.push_tokens a using public.push_tokens b
  where a.token = b.token and a.updated_at < b.updated_at;
create unique index if not exists push_tokens_token_key on public.push_tokens (token);

-- The app registers its token here. Moves the token to the signed-in user if
-- the phone was used by another (anonymous) user before.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_token !~ '^Expo(nent)?PushToken\[.+\]$' then raise exception 'bad token'; end if;
  delete from push_tokens where token = p_token and user_id <> auth.uid();
  insert into push_tokens (user_id, token, platform, updated_at)
    values (auth.uid(), p_token, p_platform, now())
    on conflict (user_id, token) do update set updated_at = now(), platform = excluded.platform;
end;
$$;
revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- Reminders sent by the server, so they arrive on time even when the app is
-- closed or Android delays the phone's own alarms.
create table if not exists public.scheduled_pushes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fire_at timestamptz not null,
  title text not null check (length(title) <= 120),
  body text not null check (length(body) <= 400),
  data jsonb not null default '{}'::jsonb,
  sent_at timestamptz,
  request_id bigint,                      -- pg_net request, for debugging
  created_at timestamptz not null default now()
);
create index if not exists scheduled_pushes_due_idx on public.scheduled_pushes (fire_at) where sent_at is null;
alter table public.scheduled_pushes enable row level security;
drop policy if exists "own pushes" on public.scheduled_pushes;
create policy "own pushes" on public.scheduled_pushes for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Sender: every minute, pg_cron → this function → Expo push service.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.send_due_pushes()
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  batch jsonb;
  n integer := 0;
  rid bigint;
  ids uuid[];
begin
  -- Too late to be useful: drop silently.
  update scheduled_pushes set sent_at = now()
    where sent_at is null and fire_at < now() - interval '30 minutes';

  loop
    select array_agg(p.id),
           jsonb_agg(jsonb_build_object(
             'to', t.token, 'title', p.title, 'body', p.body, 'data', p.data,
             'sound', 'default', 'priority', 'high'))
      into ids, batch
      from (select * from scheduled_pushes
             where sent_at is null and fire_at <= now()
               and exists (select 1 from push_tokens k where k.user_id = scheduled_pushes.user_id)
             order by fire_at limit 90 for update skip locked) p
      join push_tokens t on t.user_id = p.user_id;
    exit when ids is null;

    select net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    ) into rid;
    update scheduled_pushes set sent_at = now(), request_id = rid where id = any(ids);
    n := n + coalesce(array_length(ids, 1), 0);
  end loop;

  -- Due but the user has no phone registered: nothing to send to.
  update scheduled_pushes p set sent_at = now()
    where p.sent_at is null and p.fire_at <= now()
      and not exists (select 1 from push_tokens t where t.user_id = p.user_id);
  return n;
end;
$$;
revoke all on function public.send_due_pushes() from public, anon, authenticated;

select cron.schedule('wisepark-send-pushes', '* * * * *', 'select public.send_due_pushes()');
-- Remove old sent rows once a day.
select cron.schedule('wisepark-clean-pushes', '17 3 * * *',
  $$delete from public.scheduled_pushes where sent_at < now() - interval '7 days'$$);

-- "Radera mitt konto": removes the user and (by cascade) all their rows.
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = public
as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Newer Supabase projects do not expose new tables to the API by default.
grant select, insert, update, delete on
  public.profiles, public.places, public.parking_history, public.scheduled_pushes,
  public.vehicles, public.push_tokens
  to authenticated;

-- Waitlist (landing page): anyone may add a row, nobody may read via the API.
create table if not exists public.waitlist (
  id            bigint generated always as identity primary key,
  signup_id     uuid not null unique,
  created_at    timestamptz not null default now(),
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  lang          text check (lang in ('sv','en')),
  consent_text  text not null,
  utm_source    text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  referrer      text, landing text
);
create unique index if not exists waitlist_email_key on public.waitlist (lower(email));

create table if not exists public.waitlist_survey (
  id          bigint generated always as identity primary key,
  signup_id   uuid not null,
  created_at  timestamptz not null default now(),
  lang        text check (lang in ('sv','en')),
  district    text check (length(district) <= 60),
  other_city  text check (length(other_city) <= 60),
  features    text[] check (cardinality(features) <= 3),
  price       text check (price in ('0','1-19','20-39','40-59','60+')),
  comment     text check (length(comment) <= 500)
);

alter table public.waitlist enable row level security;
alter table public.waitlist_survey enable row level security;
drop policy if exists "anon can sign up" on public.waitlist;
drop policy if exists "anon can answer" on public.waitlist_survey;
create policy "anon can sign up" on public.waitlist        for insert to anon with check (true);
create policy "anon can answer"  on public.waitlist_survey for insert to anon with check (true);
revoke select, update, delete on public.waitlist, public.waitlist_survey from anon, authenticated;
grant insert on public.waitlist, public.waitlist_survey to anon;

-- ===== supabase/migrations/20261205000000_ai_reads.sql =====
-- WisePark: log of AI photo reads (sign reading, car check).
-- Used for the monthly cap per user and to re-use a sign reading at the same
-- place. Only the Edge Functions (service role) read and write it.
create table if not exists public.ai_reads (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check (length(feature) <= 40),
  created_at timestamptz not null default now(),
  lat double precision,
  lng double precision,
  result jsonb not null,
  cached boolean not null default false,
  usable boolean not null default true,
  input_tokens integer,
  output_tokens integer
);
create index if not exists ai_reads_user_month on public.ai_reads (user_id, feature, created_at);
create index if not exists ai_reads_place on public.ai_reads (feature, lat, lng, created_at);
alter table public.ai_reads enable row level security;
-- No policies: the app never reads this table directly.

-- ===== supabase/migrations/20261205100000_history_details.sql =====
-- Historik: mer om varje parkering (bil, betalapp, appens svar, kontroll-id).
-- Skyltfoton sparas bara i telefonen. Kör en gång i Supabase → SQL Editor.
alter table public.parking_history add column if not exists details jsonb;

-- ===== supabase/migrations/20261206000000_feedback.sql =====
-- WisePark: feedback and bug reports sent from the app (Konto → Om WisePark).
-- Users can only add rows; Hassan reads them in Supabase → Table Editor → feedback.
create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('idea', 'bug', 'wrong_answer', 'other')),
  message     text not null check (length(message) between 1 and 4000),
  reply_to    text check (reply_to is null or (reply_to ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(reply_to) <= 254)),
  app_version text check (length(app_version) <= 40),
  platform    text check (length(platform) <= 40),
  lang        text check (lang in ('sv', 'en'))
);
alter table public.feedback enable row level security;
drop policy if exists "add own feedback" on public.feedback;
create policy "add own feedback" on public.feedback for insert to authenticated
  with check (user_id = auth.uid());
grant insert on public.feedback to authenticated;

-- ===== supabase/migrations/20261206010000_crash_reports.sql =====
-- WisePark: crash reports sent from the app (JavaScript errors), to find bugs
-- during the test week. Users can only add rows; read them in Table Editor → crash_reports.
create table if not exists public.crash_reports (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  happened_at timestamptz,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fatal       boolean not null default false,
  message     text not null check (length(message) <= 1000),
  stack       text check (length(stack) <= 8000),
  screen      text check (length(screen) <= 80),
  app_version text check (length(app_version) <= 40),
  platform    text check (length(platform) <= 40)
);
alter table public.crash_reports enable row level security;
drop policy if exists "add own crash reports" on public.crash_reports;
create policy "add own crash reports" on public.crash_reports for insert to authenticated
  with check (user_id = auth.uid());
grant insert on public.crash_reports to authenticated;

-- ===== supabase/migrations/20261229000000_ai_alerts.sql =====
-- WisePark: warnings when the daily budget for sign reading is nearly used (70 %) or used up.
-- Written by the read-sign Edge Function (service role). Read it yourself: select * from public.ai_alerts order by day desc;
create table if not exists public.ai_alerts (
  day date not null,
  level text not null check (level in ('warn70', 'stopped')),
  spent_sek numeric not null,
  budget_sek numeric not null,
  created_at timestamptz not null default now(),
  primary key (day, level)
);
alter table public.ai_alerts enable row level security;
-- Daily cost report: reads and estimated cost per day (0.07 kr per fresh read), most recent first.
create or replace view public.ai_cost_daily as
  select (created_at at time zone 'Europe/Stockholm')::date as day,
         count(*) filter (where not cached) as fresh_reads,
         count(*) filter (where cached) as cached_reads,
         round(count(*) filter (where not cached) * 0.07, 2) as est_cost_sek,
         count(distinct user_id) as users
  from public.ai_reads where feature = 'read-sign' group by 1 order by 1 desc;
revoke all on public.ai_cost_daily from anon, authenticated;
