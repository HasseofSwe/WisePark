#!/bin/sh
# Builds supabase/setup-all.sql: every migration in order, to paste once into
# Supabase → SQL Editor on a new project (no CLI needed).
cd "$(dirname "$0")/.." || exit 1
{
  echo "-- WisePark: hela databasen. Klistra in allt i Supabase → SQL Editor och klicka Run."
  echo "-- Skapad av scripts/build-setup-sql.sh från supabase/migrations/. Kör bara en gång på ett nytt projekt."
  for f in supabase/migrations/*.sql; do
    echo; echo "-- ===== $f ====="; cat "$f"
  done
} > supabase/setup-all.sql
