// Supabase Edge Function: parking API
//   POST /parking/check   { lat, lng, accuracy }          → zone match + rule assessment
//   POST /parking/start   { lat, lng, accuracy, vehicleId, detectedBy, pay } → creates session
//   POST /parking/stop    { sessionId }
//
// All status changes go through here (service role), so the core rule
// "only active after partner confirmation" is enforced server-side.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { assess, decideMatch, nextStatus, reminderPlan, stockholmLocalTime, type Assessment, type Rule, type SessionStatus } from "../../../packages/core/src/index.ts";
import { MockPartner, PartnerRegistry, startPaidSession } from "../../../packages/payment-adapter/src/index.ts";

const partners = new PartnerRegistry().register(new MockPartner({ zones: { Z3: 26, Z4: 15 } }));
const ACTIVE_PARTNER = Deno.env.get("PAYMENT_PARTNER") ?? "mock";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

type Segment = { segment_id: string; street_name: string | null; zone_code: string | null; side: string | null; distance_m: number; rules: Rule[]; partner_zone_ids: Record<string, string> };

async function check(lat: number, lng: number, accuracy: number) {
  const { data, error } = await admin.rpc("nearby_segments", { lat, lng, radius_m: 40 });
  if (error) throw error;
  const segs = (data ?? []) as Segment[];
  const match = decideMatch(
    segs.map((s) => ({ segmentId: s.segment_id, zoneCode: s.zone_code, distanceM: s.distance_m })),
    { gpsAccuracyM: accuracy },
  );
  const best = match.confidence === "high" ? segs.find((s) => s.segment_id === match.match.segmentId) : undefined;
  const assessment = best ? assess(best.rules, stockholmLocalTime(new Date())) : null;
  return { match, segment: best ?? null, candidates: segs, assessment };
}

async function userFrom(req: Request) {
  const jwt = req.headers.get("Authorization")?.replace("Bearer ", "");
  const { data } = await admin.auth.getUser(jwt);
  if (!data.user) throw new Response("Unauthorized", { status: 401 });
  return data.user;
}

async function logTransition(sessionId: string, from: SessionStatus | null, to: SessionStatus, detail?: unknown) {
  await admin.from("session_events").insert({ session_id: sessionId, from_status: from, to_status: to, detail });
}

/** Store the planned reminders; the send-reminders function pushes them when due. */
async function planReminders(sessionId: string, a: Assessment, street: string) {
  const now = Date.now();
  const rows = reminderPlan(a, street).map((r) => ({
    session_id: sessionId,
    kind: r.kind,
    title: r.title,
    body: r.body,
    fire_at: new Date(now + r.inMinutes * 60_000).toISOString(),
  }));
  if (rows.length) await admin.from("reminders").insert(rows);
}

Deno.serve(async (req) => {
  try {
    const user = await userFrom(req);
    const path = new URL(req.url).pathname.split("/").pop();
    const body = await req.json();

    if (path === "check") {
      return Response.json(await check(body.lat, body.lng, body.accuracy ?? 10));
    }

    if (path === "start") {
      const c = await check(body.lat, body.lng, body.accuracy ?? 10);
      // Low confidence: the app must have the user pick the segment explicitly.
      const segment = body.segmentId ? c.candidates.find((s) => s.segment_id === body.segmentId) : c.segment;
      if (!segment) return Response.json({ error: "zone_uncertain", candidates: c.candidates }, { status: 409 });
      const { data: vehicle } = await admin.from("vehicles").select("*").eq("id", body.vehicleId).eq("user_id", user.id).single();
      if (!vehicle) return Response.json({ error: "vehicle_not_found" }, { status: 404 });

      const assessment = assess(segment.rules, stockholmLocalTime(new Date()));
      let status: SessionStatus = "awaiting_confirmation";
      const idempotencyKey = body.idempotencyKey ?? crypto.randomUUID();
      const { data: session, error } = await admin.from("parking_sessions").insert({
        user_id: user.id, vehicle_id: vehicle.id, status, detected_by: body.detectedBy ?? "manual",
        location: `POINT(${body.lng} ${body.lat})`, gps_accuracy_m: body.accuracy, segment_id: segment.segment_id,
        match_confidence: body.segmentId ? "low" : "high", rules_snapshot: segment.rules,
        price_per_hour_sek: assessment.pricePerHourSek, start_idempotency_key: idempotencyKey,
      }).select().single();
      if (error) throw error;

      const partnerZone = segment.partner_zone_ids[ACTIVE_PARTNER];
      if (!body.pay || !assessment.paidNow || !partnerZone) {
        status = nextStatus(status, { type: "TRACK_WITHOUT_PAYMENT" });
        await admin.from("parking_sessions").update({ status, started_at: new Date().toISOString() }).eq("id", session.id);
        await logTransition(session.id, "awaiting_confirmation", status);
        await planReminders(session.id, assessment, segment.street_name ?? "gatan");
        return Response.json({ sessionId: session.id, status, assessment, paid: false });
      }

      const outcome = await startPaidSession(partners.get(ACTIVE_PARTNER), {
        idempotencyKey, partnerZoneId: partnerZone, licensePlate: vehicle.license_plate,
        partnerCustomerRef: user.id, paymentMethodRef: "mock-pm",
      });
      await admin.from("parking_sessions").update({
        status: outcome.status, partner_id: ACTIVE_PARTNER, partner_session_id: outcome.partnerSessionId,
        started_at: outcome.status === "active" ? new Date().toISOString() : null,
        failure_reason: outcome.status === "failed" ? outcome.message : null,
      }).eq("id", session.id);
      await logTransition(session.id, "awaiting_confirmation", outcome.status, outcome);
      if (outcome.status === "active") await planReminders(session.id, assessment, segment.street_name ?? "gatan");
      return Response.json({ sessionId: session.id, ...outcome, assessment, paid: outcome.status === "active" });
    }

    if (path === "stop") {
      const { data: s } = await admin.from("parking_sessions").select("*").eq("id", body.sessionId).eq("user_id", user.id).single();
      if (!s) return Response.json({ error: "not_found" }, { status: 404 });
      await admin.from("reminders").delete().eq("session_id", s.id).is("sent_at", null);
      if (!s.partner_session_id) {
        const to = nextStatus(s.status, { type: "TRACKING_ENDED" });
        await admin.from("parking_sessions").update({ status: to, ended_at: new Date().toISOString() }).eq("id", s.id);
        await logTransition(s.id, s.status, to);
        return Response.json({ status: to });
      }
      const p = partners.get(s.partner_id);
      await p.stop(s.partner_session_id, `stop-${s.id}`);
      const receipt = await p.receipt(s.partner_session_id);
      await admin.from("parking_sessions").update({ status: "completed", ended_at: receipt.stoppedAt.toISOString(), total_cost_sek: receipt.totalSek, receipt }).eq("id", s.id);
      await logTransition(s.id, s.status, "completed", receipt);
      return Response.json({ status: "completed", receipt });
    }

    return new Response("Not found", { status: 404 });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error(e);
    return Response.json({ error: "internal" }, { status: 500 });
  }
});
