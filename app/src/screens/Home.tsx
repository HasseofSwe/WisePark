import { ActivityIndicator, Text, View } from "react-native";
import { signDayType, seasonalWarnings, stockholmDate } from "../../../packages/core/src/index.ts";
import { DEMO } from "../api";
import { reasonText, useT } from "../i18n";
import { warningText } from "./Seasonal";
import type { Ctl } from "../ctl";
import { Logo } from "../ui/Logo";
import { Badge, Btn, C, Card, Chip, Screen, StreetArt, T, TopBar } from "../ui/kit";
import { Map } from "../ui/Map";
import type { MapPoint } from "../ui/map-html";

export function Home({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const today = stockholmDate(new Date());
  const day = signDayType(today);
  const warnings = seasonalWarnings(today, { studdedTyres: ctl.st.studded });
  const a = ctl.here?.check.assessment ?? null;
  const street = ctl.here?.check.streetName;
  const car = ctl.st.active?.parkedAt ?? null;
  const center = car ?? ctl.here?.fix ?? null;
  const points: MapPoint[] = [
    ...ctl.st.places.map((p) => ({ lat: p.lat, lng: p.lng, kind: "place" as const, label: p.name })),
    ...(ctl.here ? [{ lat: ctl.here.fix.lat, lng: ctl.here.fix.lng, kind: "me" as const }] : []),
    ...(car ? [{ ...car, kind: "car" as const }] : []),
  ];

  return (
    <Screen
      top={<TopBar title={<Logo height={30} />} right={ctl.st.active ? <Chip label={t("status.watching")} tone="green" /> : undefined} />}
    >
      <View style={{ marginHorizontal: -18, marginTop: -6 }}>
        {center ? <Map points={points} center={center} height={260} /> : <StreetArt />}
      </View>
      {ctl.st.active ? (
        <Card style={{ marginTop: -30, borderWidth: 2, borderColor: C.green }}>
          <Chip label={t("status.watching")} tone="green" />
          <Text style={[T.h3, { marginTop: 8 }]}>{t("home.activeTitle", { street: ctl.st.active.street })}</Text>
          <Text style={[T.body, ctl.st.active.deadlineAt ? T.bad : null, T.b]}>
            {ctl.st.active.deadlineAt
              ? t("home.activeMoveBy", { time: new Date(ctl.st.active.deadlineAt).toLocaleString(lang === "sv" ? "sv-SE" : "en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }) })
              : t("home.activeNoLimit")}
          </Text>
          <Btn label={t("home.showActive")} onPress={() => ctl.showTab("active")} />
        </Card>
      ) : (
      <Card style={{ marginTop: -30 }}>
        <Text style={T.h1}>{t("home.ask")}</Text>
        <Text style={[T.mut, { marginBottom: 6 }]}>{t("home.askSub")}</Text>
        <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
        <View style={{ height: 1, backgroundColor: C.line, marginVertical: 14 }} />
        {ctl.hereStatus === "locating" && (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <ActivityIndicator color={C.blue} />
            <Text style={T.mut}>{t("home.locating")}</Text>
          </View>
        )}
        {ctl.hereStatus === "denied" && (
          <>
            <Text style={T.mut}>{t("home.noLocation")}</Text>
            <Btn label={t("home.allowLocation")} variant="outline" onPress={() => ctl.locateHere(true)} />
          </>
        )}
        {(ctl.hereStatus === "ok" || ctl.hereStatus === "error" || ctl.hereStatus === "idle") && (
          <>
            {street ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[T.mut, { flex: 1 }]}>{t("home.youAreAt")}</Text>
                  {DEMO && <Chip label={t("home.demoRules")} tone="yellow" />}
                </View>
                <Text style={T.h3}>{street}</Text>
              </>
            ) : null}
            {a ? (
              <>
                <Text style={[{ fontSize: 18, fontWeight: "800" }, a.allowedNow ? T.ok : T.bad]}>
                  {!a.allowedNow ? t("home.notAllowed") : a.paidNow ? t("home.paidNow", { price: a.pricePerHourSek ?? "" }) : t("home.freeNow")}
                </Text>
                {a.minutesUntilDeadline !== null && a.deadlineReason && (
                  <Text style={T.mut}>{t("zone.moveBy", { reason: reasonText(lang, a.deadlineReason), time: new Date(Date.now() + a.minutesUntilDeadline * 60_000).toLocaleString(lang === "sv" ? "sv-SE" : "en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }) })}</Text>
                )}
              </>
            ) : ctl.here ? (
              <Text style={T.mut}>{t("home.uncertain")}</Text>
            ) : null}
          </>
        )}
        {ctl.hereStatus === "ok" && <Text style={[T.small, { color: C.blue, fontWeight: "700", marginTop: 8 }]} onPress={() => ctl.locateHere(false)}>↻ {t("home.refresh")}</Text>}
      </Card>
      )}

      {day !== "weekday" && (
        <Card style={{ backgroundColor: C.yellowSoft }}>
          <Text style={T.body}>{day === "red" ? t("home.dayRed") : t("home.dayBeforeRed")}</Text>
        </Card>
      )}

      {warnings.some((w) => w.kind === "studded_ban") && (
        <Card onPress={() => ctl.go("season")} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Badge text="!" tone="red" />
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("season.studdedTitle")}</Text>
            <Text style={T.mut}>{t("home.seasonal")} ›</Text>
          </View>
        </Card>
      )}

      <Card onPress={() => ctl.go("pdisc")} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Badge text="P" />
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{t("home.pdisc")}</Text>
          <Text style={T.mut}>{t("home.pdiscSub")}</Text>
        </View>
        <Text style={T.mut}>›</Text>
      </Card>

      <Card onPress={() => ctl.go("season")} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Badge text="❄" tone="yellow" />
        <View style={{ flex: 1 }}>
          <Text style={T.b}>{t("home.seasonal")}</Text>
          <Text style={T.mut} numberOfLines={1}>{warnings.map((w) => warningText(w, t, lang).title).join(" · ")}</Text>
        </View>
        <Text style={T.mut}>›</Text>
      </Card>

      <Card onPress={() => ctl.go("later")} style={{ flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: C.navy }}>
        <Badge text="★" tone="yellow" />
        <View style={{ flex: 1 }}>
          <Text style={[T.b, { color: "#fff" }]}>{t("home.later")}</Text>
          <Text style={{ color: "#fff", opacity: 0.8, fontSize: 14 }}>{t("home.laterSub")}</Text>
        </View>
        <Text style={{ color: "#fff" }}>›</Text>
      </Card>

      {DEMO && <Text style={[T.small, { textAlign: "center", color: "#8a6d00" }]}>{t("common.demo")}</Text>}
    </Screen>
  );
}
