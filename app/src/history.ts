/**
 * Parking history: what is saved when a parking starts and ends,
 * and the texts for the proof (PDF) a user can attach when disputing a ticket.
 */
import { estimateFee, getOperator, parkedMinutes, photosForParking, proofId, type HistoryDetails, type Rule } from "../../packages/core/src/index.ts";
import type { CheckResult } from "./api";
import { answerFor, permitNote } from "./answer";
import { duration, type Key, type Lang } from "./i18n";
import type { ActiveParking, HistoryItem, SignPhoto } from "./store";

type TFn = (k: Key, v?: Record<string, string | number>) => string;

/** Saved on the active parking when it starts: the answer the user saw, car, payment app, fee rules. */
export function historyStart(
  pc: { fix: { accuracy: number }; check: CheckResult },
  plate: string, operatorId: string | null, lang: Lang, t: TFn, now: number, boendeArea: string | null | undefined,
): Pick<ActiveParking, "answer" | "plate" | "operatorId" | "accuracy" | "paidRules" | "noFee"> {
  const c = pc.check;
  const ans = answerFor(c.assessment, lang, t, now, { unclear: c.unclear, reason: c.match.confidence !== "high" ? c.match.reason : undefined, extra: permitNote(c, boendeArea, t) });
  const paidRules = (c.rules ?? []).filter((r): r is Extract<Rule, { kind: "paid" }> => r.kind === "paid");
  // Server rules (no rule list): fall back to the price now for the whole parking.
  const fallback: Rule[] = !c.rules && c.assessment?.paidNow && c.assessment.pricePerHourSek
    ? [{ kind: "paid", window: { days: [1, 2, 3, 4, 5, 6, 7], start: 0, end: 24 * 60 }, pricePerHourSek: c.assessment.pricePerHourSek, zoneCode: c.zoneCode ?? "" }]
    : [];
  return {
    answer: { tone: ans.tone, label: ans.label, big: ans.big, sub: ans.sub },
    plate, operatorId,
    accuracy: Math.round(pc.fix.accuracy),
    paidRules: paidRules.length ? paidRules : fallback.length ? fallback : undefined,
    noFee: !!c.boende || !!c.spotFor?.length,
  };
}

/** The history entry when the parking ends. */
export function historyEntry(a: ActiveParking, end: number, receiptSek: number | undefined, signPhotos: SignPhoto[]): HistoryItem {
  const photos = photosForParking(signPhotos, { sessionId: a.sessionId, start: a.startedAt, end, lat: a.parkedAt.lat, lng: a.parkedAt.lng })
    .sort((x, y) => x.at - y.at)
    .slice(0, 5)
    .map((p) => ({ id: p.id, uri: p.uri, at: p.at, lat: p.lat, lng: p.lng }));
  const estimate = a.noFee ? 0 : estimateFee(a.paidRules, a.startedAt, end);
  const costSek = receiptSek ?? estimate ?? undefined;
  const details: HistoryDetails = {
    plate: a.plate,
    operatorId: a.operatorId ?? null,
    paid: a.paid,
    costEstimated: receiptSek === undefined && costSek !== undefined,
    accuracy: a.accuracy,
    answer: a.answer,
  };
  details.proofId = proofId({ start: a.startedAt, end, lat: a.parkedAt.lat, lng: a.parkedAt.lng, plate: a.plate, photoAt: photos.map((p) => p.at) });
  return {
    street: a.street, zone: a.zoneCode, start: a.startedAt, end,
    ...(costSek !== undefined ? { costSek } : {}),
    lat: a.parkedAt.lat, lng: a.parkedAt.lng,
    details,
    ...(photos.length ? { photos } : {}),
  };
}

const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const locOf = (lang: Lang) => (lang === "sv" ? "sv-SE" : "en-GB");
export const dateTime = (lang: Lang, ms: number) =>
  new Date(ms).toLocaleString(locOf(lang), { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });
export const costText = (lang: Lang, t: TFn, h: HistoryItem) =>
  h.costSek === undefined ? "–" : h.details?.costEstimated ? t("hist.costAbout", { cost: Math.round(h.costSek) }) : t("hist.cost", { cost: h.costSek.toFixed(2) });

const STYLE = `body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:#0b1726;margin:32px;font-size:12pt}
h1{font-size:20pt;margin:0}h1 b{color:#0a4ea2}.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0b1726;padding-bottom:6px;margin-bottom:14px}
.mut{color:#5b6779;font-size:10pt}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:6px 8px 6px 0;vertical-align:top;border-bottom:1px solid #e3e8f0}
th{color:#5b6779;font-weight:600;width:34%}.photos img{max-width:46%;max-height:330px;margin:10px 8px 0 0;border-radius:6px}`;

/** HTML for the proof of one parking. Photos are given as data URLs (or plain URLs on the web). */
export function proofHtml(h: HistoryItem, lang: Lang, t: TFn, photoSrc: string[]): string {
  const d = h.details ?? {};
  const op = getOperator(d.operatorId);
  const gps = h.lat !== undefined && h.lng !== undefined ? `${h.lat.toFixed(5)}, ${h.lng.toFixed(5)}${d.accuracy ? ` (±${d.accuracy} m)` : ""}` : "–";
  const rows: [string, string][] = [
    [t("hist.place"), h.street + (h.zone ? ` · ${h.zone}` : "")],
    [t("hist.gps"), gps],
    [t("hist.car"), d.plate ?? "–"],
    [t("hist.parked"), dateTime(lang, h.start)],
    [t("hist.left"), dateTime(lang, h.end)],
    [t("hist.duration"), duration(lang, parkedMinutes(h))],
    [t("hist.payApp"), op ? t("hist.payOpened", { app: op.name }) : "–"],
    [t("hist.fee"), costText(lang, t, h)],
    [t("hist.answer"), d.answer ? `${d.answer.label}: ${d.answer.big}. ${d.answer.sub}` : "–"],
    ...(h.photos ?? []).map((p, i): [string, string] => [
      t("hist.photoN", { n: i + 1 }),
      `${dateTime(lang, p.at)}${p.lat !== undefined && p.lng !== undefined ? ` · ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : ""}`,
    ]),
  ];
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><style>${STYLE}</style></head><body>
<div class="top"><h1><b>Wise</b>Park</h1><div class="mut">${esc(t("hist.proofTitle"))}</div></div>
<table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
<div class="photos">${photoSrc.map((src) => `<img src="${esc(src)}">`).join("")}</div>
<p class="mut">${esc(t("hist.proofFoot", { id: d.proofId ?? "–", made: dateTime(lang, Date.now()) }))}</p>
</body></html>`;
}

/** HTML for a whole month (firmabil, reseräkning). */
export function monthHtml(title: string, items: HistoryItem[], lang: Lang, t: TFn, totals: { count: number; minutes: number; cost: string }): string {
  const loc = locOf(lang);
  const rows = [...items].sort((a, b) => a.start - b.start).map((h) => {
    const day = new Date(h.start).toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Stockholm" });
    const hm = (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Stockholm" });
    return `<tr><td>${esc(day)}</td><td>${esc(h.street)}${h.zone ? ` · ${esc(h.zone)}` : ""}</td><td>${esc(h.details?.plate ?? "")}</td><td>${hm(h.start)}–${hm(h.end)}</td><td>${esc(duration(lang, parkedMinutes(h)))}</td><td>${esc(costText(lang, t, h))}</td></tr>`;
  }).join("");
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><style>${STYLE}th{width:auto}</style></head><body>
<div class="top"><h1><b>Wise</b>Park</h1><div class="mut">${esc(title)}</div></div>
<table><tr><th>${esc(t("hist.day"))}</th><th>${esc(t("hist.place"))}</th><th>${esc(t("hist.car"))}</th><th>${esc(t("hist.time"))}</th><th>${esc(t("hist.duration"))}</th><th>${esc(t("hist.fee"))}</th></tr>${rows}</table>
<p><b>${esc(t("hist.monthTotal", { n: totals.count, time: duration(lang, totals.minutes), cost: totals.cost }))}</b></p>
<p class="mut">${esc(t("hist.monthFoot"))}</p>
</body></html>`;
}
