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
