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
