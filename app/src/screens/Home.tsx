import { ActivityIndicator, Text, View } from "react-native";
import { signDayType, seasonalWarnings, stockholmDate } from "../../../packages/core/src/index.ts";
import { DEMO } from "../api";
import { reasonText, useT } from "../i18n";
import { warningText } from "./Seasonal";
import type { Ctl } from "../ctl";
import { Logo } from "../ui/Logo";
import { Badge, Btn, C, Card, Chip, Screen, StreetArt, T, TopBar } from "../ui/kit";

export function Home({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const today = stockholmDate(new Date());
  const day = signDayType(today);
  const warnings = seasonalWarnings(today, { studdedTyres: ctl.st.studded });
  const a = ctl.here?.check.assessment ?? null;
  const street = ctl.here?.check.streetName;

  return (
    <Screen
      top={<TopBar title={<Logo height={30} />} right={<Chip label={ctl.st.active ? t("status.watching") : t("status.idle")} tone={ctl.st.active ? "green" : "blue"} />} />}
    >
      <View style={{ marginHorizontal: -18, marginTop: -6 }}>
        <StreetArt />
      </View>
      <Card style={{ marginTop: -30 }}>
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
                <Text style={T.mut}>{t("home.youAreAt")}</Text>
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
        <Btn label={t("home.iParked")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />
        {ctl.hereStatus === "ok" && <Text style={[T.small, { textAlign: "center", marginTop: 8 }]} onPress={() => ctl.locateHere(false)}>{t("home.refresh")}</Text>}
      </Card>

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

      {DEMO && <Text style={[T.small, { textAlign: "center", color: "#8a6d00" }]}>{t("common.demo")}</Text>}
    </Screen>
  );
}
