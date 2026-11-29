// Supabase Edge Function: sends due reminders as Web Push.
// Triggered every minute by Supabase Cron. Requires secrets:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (e.g. mailto:hej@wisepark.app)
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:hej@wisepark.app",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

Deno.serve(async (req) => {
  if (req.headers.get("Authorization") !== `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { data: due, error } = await admin
    .from("reminders")
    .select("id, title, body, kind, session_id, attempts, parking_sessions!inner(user_id, status)")
    .is("sent_at", null)
    .lte("fire_at", new Date().toISOString())
    .lt("attempts", 3)
    .limit(200);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  let sent = 0;
  for (const r of due ?? []) {
    const session = (r as any).parking_sessions;
    if (!["active", "extending"].includes(session.status)) {
      await admin.from("reminders").delete().eq("id", r.id);
      continue;
    }
    const { data: subs } = await admin.from("web_push_subscriptions").select("*").eq("user_id", session.user_id);
    let ok = false;
    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ title: r.title, body: r.body, tag: `${r.session_id}-${r.kind}`, url: "/app/" }),
          { TTL: 600, urgency: "high" },
        );
        ok = true;
      } catch (e: any) {
        // 404/410: subscription is gone (app removed, permission revoked)
        if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("web_push_subscriptions").delete().eq("endpoint", sub.endpoint);
        else await admin.from("web_push_subscriptions").update({ last_error: String(e?.body ?? e) }).eq("endpoint", sub.endpoint);
      }
    }
    await admin.from("reminders").update(ok ? { sent_at: new Date().toISOString() } : { attempts: r.attempts + 1 }).eq("id", r.id);
    if (ok) sent++;
  }
  return Response.json({ due: due?.length ?? 0, sent });
});
