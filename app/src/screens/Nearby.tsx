import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { CLEANING_MISSING, NEARBY_RADIUS_M, NEARBY_WIDE_RADIUS_M, type NearbyItem, type NearbyTone } from "../../../packages/core/src/index.ts";
import { answerFor, permitNote } from "../answer";
import { findNearby, type NearbyOut } from "../nearby";
import { currentCar, userProfile } from "../store";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { AnswerBox, Btn, C, Card, LinkBtn, Screen, T, TopBar } from "../ui/kit";
import { Map } from "../ui/Map";
import { vehicleSummary } from "../ui/VehicleForm";
import type { MapPoint } from "../ui/map-html";
import { openDirections } from "../about";

const radiusText = (m: number) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
const walkMin = (m: number) => Math.max(1, Math.round((m * 1.3) / 80));
const COLOR: Record<NearbyTone, string> = { ok: C.green, warn: C.yellow, no: C.red };

/** "Hitta närmaste parkering": where THIS car may park now within a fixed radius, nearest first. */
export function Nearby({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [radius, setRadius] = useState(NEARBY_RADIUS_M);
  const [out, setOut] = useState<NearbyOut | null>(null);
  const [state, setState] = useState<"locating" | "searching" | "done" | "error" | "nopos">("locating");
  const [sel, setSel] = useState<number | null>(null);
  const [origin, setOrigin] = useState<{ lat: number; lng: number } | null>(ctl.here?.fix ?? null);
  const run = useRef(0);

  const search = useCallback(async (r: number) => {
    const id = ++run.current;
    setSel(null);
    setState("locating");
    let pos = origin;
    if (!pos) {
      const f = await ctl.fixNow();
      if (id !== run.current) return;
      if (!f) { setState("nopos"); return; }
      pos = { lat: f.lat, lng: f.lng };
      setOrigin(pos);
    }
    setState("searching");
    try {
      const o = await findNearby(pos.lat, pos.lng, r);
      if (id !== run.current) return;
      setOut(o);
      setState("done");
    } catch {
      if (id !== run.current) return;
      setState("error");
    }
  }, [origin, ctl]);

  useEffect(() => { search(radius); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const wider = () => { setRadius(NEARBY_WIDE_RADIUS_M); search(NEARBY_WIDE_RADIUS_M); };

  const [showMap, setShowMap] = useState(false);
  const prof = userProfile(ctl.st);
  const car = currentCar(ctl.st);
  const carText = `${vehicleSummary(prof, t)}${car ? ` · ${car.plate}` : ""}`;
  const items = out?.result.items ?? [];
  const here = origin ?? ctl.here?.fix ?? ctl.mapPos ?? null;
  const points: MapPoint[] = here
    ? [
        { lat: here.lat, lng: here.lng, kind: "ring", accuracy: radius },
        { lat: here.lat, lng: here.lng, kind: "me" },
        ...(state === "done" ? items.map((i, n) => ({ lat: i.lat, lng: i.lng, kind: "spot" as const, spot: i.tone, label: String(n + 1) })) : []),
      ]
    : [];
  const map = here ? <Map points={points} center={here} height={230} /> : null;
  const top = <TopBar title={t("near.title")} onBack={() => (sel !== null ? setSel(null) : ctl.showTab("home"))} />;

  if (state === "nopos")
    return (
      <Screen top={top}>
        <Card>
          <AnswerBox tone="warn" label={t("near.title")} big={t("near.noPos")} />
          <Btn label={t("near.retry")} variant="yellow" onPress={() => search(radius)} />
          <LinkBtn label={t("seek.pickOnMap")} onPress={() => { ctl.showTab("home"); ctl.requestPick(); }} />
        </Card>
      </Screen>
    );

  if (state === "locating" || state === "searching")
    return (
      <Screen top={top}>
        {map}
        <Card>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <ActivityIndicator color={C.blue} />
            <Text style={T.h3}>{state === "locating" ? t("near.locating") : t("near.searching", { r: radiusText(radius) })}</Text>
          </View>
          <Text style={[T.mut, { marginTop: 6 }]}>{t("near.searchingSub")}</Text>
          <Text style={[T.small, { marginTop: 8 }]}>{t("near.car", { car: carText })}</Text>
        </Card>
      </Screen>
    );

  if (state === "error" || !out)
    return (
      <Screen top={top}>
        {map}
        <Card>
          <AnswerBox tone="warn" label={t("seek.netLabel")} big={t("near.netErr")} sub={t("seek.netSub")} />
          <Btn label={t("near.retry")} variant="yellow" onPress={() => search(radius)} />
          <LinkBtn label={t("seek.orPhoto")} onPress={() => ctl.showTab("sign")} />
        </Card>
      </Screen>
    );

  const now = Date.now();
  const detail = sel !== null ? items[sel] : null;
  if (detail) return <Detail ctl={ctl} top={top} map={map} item={detail} n={sel! + 1} onList={() => setSel(null)} />;

  const footer = (
    <>
      <Text style={[T.small, { marginTop: 12 }]}>{t("near.note")}</Text>
      <Text style={[T.small, { marginTop: 4 }]}>
        {t("near.updated", { time: new Date(out.at).toLocaleTimeString(lang === "sv" ? "sv-SE" : "en-GB", { hour: "2-digit", minute: "2-digit" }) })} {t("near.source")}
        {out.garagesMissing ? ` ${t("near.garagesMissing")}` : ""}
      </Text>
    </>
  );

  if (!items.length)
    return (
      <Screen top={top}>
        {map}
        <Card>
          {!out.covered ? (
            <>
              <AnswerBox tone="warn" label={t("ans.unsure")} big={t("near.noRules")} sub={t("near.noRulesBody")} />
              <Btn label={t("home.camera")} variant="yellow" onPress={() => ctl.showTab("sign")} />
            </>
          ) : (
            <>
              <AnswerBox tone="warn" label={t("near.title")} big={t("near.none", { r: radiusText(radius) })} sub={radius < NEARBY_WIDE_RADIUS_M ? t("near.noneBody") : t("near.noneWide")} />
              {radius < NEARBY_WIDE_RADIUS_M && <Btn label={t("near.wider")} variant="yellow" onPress={wider} />}
            </>
          )}
          {footer}
        </Card>
      </Screen>
    );

  const shown = items.slice(0, 5);
  const ord = (n: number) => (n === 0 ? "Närmaste" : n === 1 ? "Nästa" : `${n + 1}:a`);
  const glyph = { ok: "✓", warn: "?", no: "✕" } as const;
  return (
    <Screen top={top}>
      {showMap && map}
      <Card>
        <Text style={T.mut}>Inom {radiusText(radius)} · {carText}</Text>
        <View style={{ marginTop: 6 }}>
          {shown.map((it, n) => {
            const row = rowText(it, ctl, lang, t, now);
            return (
              <Pressable key={it.id} onPress={() => setSel(n)} accessibilityRole="button" accessibilityLabel={`${n + 1}. ${it.name}. ${row.big}`} style={({ pressed }) => [{ flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 14, borderTopWidth: n ? 1 : 0, borderTopColor: C.soft }, pressed && { opacity: 0.7 }]}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: COLOR[it.tone], alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontWeight: "900", fontSize: 18, color: it.tone === "warn" ? C.ink : "#fff" }}>{glyph[it.tone]}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[T.small, { fontWeight: "800" }]}>{n + 1}. {ord(n)} · {it.distanceM} m · {it.kind === "garage" ? "Garage" : "Gatuparkering"}</Text>
                  <Text style={[T.b, { fontSize: 16 }]} numberOfLines={2}>{it.name}</Text>
                  <Text style={T.body} numberOfLines={3}>{row.big}</Text>
                  {!!row.fee && <Text style={T.small} numberOfLines={2}>{row.fee}</Text>}
                </View>
              </Pressable>
            );
          })}
        </View>
        <LinkBtn label={showMap ? "Dölj kartan" : "Visa på karta"} onPress={() => setShowMap(!showMap)} />
        {radius < NEARBY_WIDE_RADIUS_M && <LinkBtn label={t("near.wider")} onPress={wider} />}
        {footer}
      </Card>
    </Screen>
  );
}

type TFn = ReturnType<typeof useT>["t"];

/** What a row and the detail say: the same answer text as the single-spot check. */
function rowText(it: NearbyItem, ctl: Ctl, lang: "sv" | "en", t: TFn, now: number): { big: string; sub: string; fee: string | null; label: string } {
  if (it.kind === "garage") {
    const g = it.garage!;
    return { big: t("near.garage"), sub: t("near.garageSub"), fee: g.tariff ? t("near.tariff", { tariff: g.tariff }) : t("near.tariffUnknown"), label: t("ans.may") };
  }
  const a = it.assessment;
  const what = it.unclearWhat === CLEANING_MISSING ? t("near.cleaningMissing") : it.unclearWhat;
  const ans = answerFor(a, lang, t, now, { unclear: it.unclear ? (it.purpose ? { purpose: it.purpose } : { what }) : false, extra: permitNote(it.boende ? { boende: true } : null, userProfile(ctl.st).boende, t) });
  const paid = a?.paidNow || a?.upcoming.some((u) => u.rule.kind === "paid");
  const feeUnknown = !!paid && !a?.pricePerHourSek && !a?.upcoming.some((u) => u.rule.kind === "paid" && u.rule.pricePerHourSek > 0);
  const fee = it.tone === "no" ? null : feeUnknown ? t("near.feeUnknown") + (it.zoneCode ? ` · ${it.zoneCode}` : "") : ans.map.label + (it.zoneCode ? ` · ${it.zoneCode}` : "");
  return { big: ans.big, sub: ans.sub, fee, label: ans.label };
}

function Detail({ ctl, top, map, item, n, onList }: { ctl: Ctl; top: React.ReactNode; map: React.ReactNode; item: NearbyItem; n: number; onList: () => void }) {
  const { t, lang } = useT();
  const r = rowText(item, ctl, lang, t, Date.now());
  const g = item.garage;
  return (
    <Screen top={top}>
      {map}
      <Card>
        <Text style={T.h1}>{n}. {item.name}</Text>
        <Text style={T.mut}>{t("near.walk", { m: item.distanceM, min: walkMin(item.distanceM) })}</Text>
        <AnswerBox tone={item.tone} label={item.kind === "garage" ? t("near.garage") : r.label} big={item.kind === "garage" ? (g?.tariff ? t("near.tariff", { tariff: g.tariff }) : t("near.tariffUnknown")) : r.big} sub={item.kind === "garage" ? [t("near.garageSub"), g?.zoneCode ? t("near.zone", { zone: g.zoneCode }) : null, g?.visitorSpaces ? t("near.spaces", { n: g.visitorSpaces }) : null].filter(Boolean).join(" ") : r.sub} style={{ marginTop: 10 }} />
        {item.tone !== "no" && (
          <>
            <Btn label={t("near.go")} variant="primary" onPress={() => openDirections(item.lat, item.lng)} />
            {item.tone === "warn" && item.kind === "street" ? <Btn label={t("near.photo")} variant="yellow" onPress={() => ctl.showTab("sign")} /> : null}
            <Btn label={t("near.parkHere")} variant={item.tone === "warn" ? "grey" : "yellow"} onPress={() => { ctl.showTab("home"); ctl.setManualPlace(item.lat, item.lng); }} />
          </>
        )}
        <LinkBtn label={t("near.backList")} onPress={onList} />
        <Text style={[T.small, { marginTop: 8 }]}>{t("near.note")}</Text>
      </Card>
    </Screen>
  );
}
