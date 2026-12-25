/** Shared by the native and web end-time pickers. */
export function endPickCheck(targetMs: number, nowMs: number, maxMinutes?: number): "ok" | "past" | "late" {
  if (targetMs <= nowMs) return "past";
  if (maxMinutes !== undefined && targetMs > nowMs + maxMinutes * 60_000 + 60_000) return "late";
  return "ok";
}

/** "idag 16:30" / "i morgon 09:00" / "tis 29 dec 09:00". */
export function endPickLabel(targetMs: number, nowMs: number, lang: "sv" | "en"): string {
  const d = new Date(targetMs);
  const day0 = (x: number) => { const y = new Date(x); y.setHours(0, 0, 0, 0); return y.getTime(); };
  const diff = Math.round((day0(targetMs) - day0(nowMs)) / 86_400_000);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (diff === 0) return `${lang === "sv" ? "idag" : "today"} ${hm}`;
  if (diff === 1) return `${lang === "sv" ? "i morgon" : "tomorrow"} ${hm}`;
  return `${d.toLocaleDateString(lang === "sv" ? "sv-SE" : "en-GB", { weekday: "short", day: "numeric", month: "short" })} ${hm}`;
}
