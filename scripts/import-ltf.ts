/**
 * Step 1 of the Stockholm data import: download every regulation type from
 * Stockholm's open LTF-Tolken API and store the raw features in `ltf_raw`.
 *
 *   STOCKHOLM_API_KEY=... DATABASE_URL=postgres://... npx tsx scripts/import-ltf.ts
 *
 * Get a free key at https://openparking.stockholm.se (Stockholms stad).
 * Step 2 (mapping raw features → street_segments.rules) is written once we
 * have a real sample: the API docs do not publish the response fields.
 */
const BASE = "https://openparking.stockholm.se/LTF-Tolken/v1";
// Regulation types to fetch. Verify against the live API; adjust as needed.
const FORESKRIFTER = (process.env.LTF_TYPES ?? "ptillaten,servicedagar,ptid,prorelsehindrad,pmotorcykel,plastbil,pbuss").split(",");

const key = process.env.STOCKHOLM_API_KEY;
const dbUrl = process.env.DATABASE_URL;
if (!key || !dbUrl) {
  console.error("Set STOCKHOLM_API_KEY and DATABASE_URL");
  process.exit(1);
}

async function main() {
  const { default: postgres } = await import("postgres");
  const sql = postgres(dbUrl!);
  for (const f of FORESKRIFTER) {
    const url = `${BASE}/${f}/all?outputFormat=json&apiKey=${encodeURIComponent(key!)}`;
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`${f}: HTTP ${res.status}, skipped`);
      continue;
    }
    const fc = (await res.json()) as { features?: { id?: string; properties: Record<string, unknown>; geometry: unknown }[] };
    const features = fc.features ?? [];
    console.log(`${f}: ${features.length} features; sample properties:`, Object.keys(features[0]?.properties ?? {}));
    for (const [i, feat] of features.entries()) {
      await sql`
        insert into public.ltf_raw (foreskrift, feature_id, properties, geom)
        values (${f}, ${String(feat.id ?? i)}, ${sql.json(feat.properties as never)},
                st_geomfromgeojson(${JSON.stringify(feat.geometry)})::geography)
        on conflict (foreskrift, feature_id) do update
          set properties = excluded.properties, geom = excluded.geom, fetched_at = now()`;
    }
  }
  await sql.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
