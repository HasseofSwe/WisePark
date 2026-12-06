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
