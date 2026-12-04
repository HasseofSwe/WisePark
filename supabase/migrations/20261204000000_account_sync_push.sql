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
