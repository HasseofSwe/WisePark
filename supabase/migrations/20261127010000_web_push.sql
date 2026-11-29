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
