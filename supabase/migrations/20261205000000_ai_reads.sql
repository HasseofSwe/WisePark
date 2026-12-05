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
