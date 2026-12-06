-- Historik: mer om varje parkering (bil, betalapp, appens svar, kontroll-id).
-- Skyltfoton sparas bara i telefonen. Kör en gång i Supabase → SQL Editor.
alter table public.parking_history add column if not exists details jsonb;
