-- Demo segment (Södermalm, fake rules) for local development
insert into public.street_segments (id, source, street_name, geom, side, zone_code, partner_zone_ids, rules)
values (
  'demo-hornsgatan-1', 'demo', 'Hornsgatan',
  st_geogfromtext('LINESTRING(18.0560 59.3170, 18.0600 59.3175)'),
  'both', 'Taxa 3', '{"mock": "Z3"}',
  '[
    {"kind":"paid","zoneCode":"Taxa 3","pricePerHourSek":26,"window":{"days":[1,2,3,4,5],"start":420,"end":1140}},
    {"kind":"max_duration","minutes":180,"window":{"days":[1,2,3,4,5],"start":420,"end":1140}},
    {"kind":"service_day","note":"Gatusopning onsdag 00–06","window":{"days":[3],"start":0,"end":360}}
  ]'
) on conflict (id) do nothing;
