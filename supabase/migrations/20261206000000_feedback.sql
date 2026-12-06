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
