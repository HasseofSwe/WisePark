import { useState, type ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { signUserFor, withBoende, cleanNotes, combineSignAndCity, formatDuration, reservedText, rulesForUser, signRules, signUnsure, stockholmDate, stockholmLocalTime, type PlateTime, type SignReading, type SignRule } from "../../../packages/core/src/index.ts";
import { answerFor, permitNote } from "../answer";
import { userProfile } from "../store";
import type { CheckResult } from "../api";
import { useT, type Key } from "../i18n";
import { deletePhoto } from "../photos";
import { readSign, type PhotoAiResult, type SignReadResponse } from "../photo-ai";
import type { Ctl } from "../ctl";
import { BanWarning } from "../ui/BanWarning";
import { AnswerBox, Btn, C, Card, Chip, Icon, LinkBtn, Row, Screen, T, TopBar, type IconName } from "../ui/kit";
import { AppHeader } from "../ui/AppHeader";

interface Shot {
  check: CheckResult | null;
  place?: { lat: number; lng: number };
  photo: { uri: string; width?: number; height?: number };
  /** null while the AI reads the sign */
  ai: PhotoAiResult<SignReadResponse> | null;
}

const hhmm = (s: string) => {
  const m = /^(\d{1,2})(?::(\d{2}))?/.exec(s.trim());
  if (!m) return s;
  return m[2] && m[2] !== "00" ? `${m[1].padStart(2, "0")}:${m[2]}` : m[1].padStart(2, "0");
};

/** One of the three result parts: what it says, what it means, what to keep in mind. */
function Part({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.blueSoft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} color={C.blue} size={20} /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: "800", color: C.navy, marginBottom: 4 }}>{title}</Text>
          {children}
        </View>
      </View>
    </Card>
  );
}

/** Photograph the sign. The AI reads it and the answer is compared with the city's rules. */
export function Sign({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const photos = ctl.st.signPhotos;
  const [noCam, setNoCam] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [showHist, setShowHist] = useState(false);

  async function read(s: Omit<Shot, "ai">, fresh = false) {
    setShot({ ...s, ai: null });
    const ai = await readSign(s.photo, s.place, fresh);
    if (ai.ok) ctl.update({ signLeft: { month: ai.data.left, day: ai.data.leftToday ?? 0, at: Date.now() } });
    setShot((cur) => (cur && cur.photo.uri === s.photo.uri ? { ...cur, ai } : cur));
  }

  async function take(fromCamera: boolean) {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      setNoCam(!perm.granted);
      if (!perm.granted) return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    setBusy(true);
    try {
      const { check, place } = await ctl.addSignPhoto(asset.uri);
      await read({ check, place, photo: { uri: asset.uri, width: asset.width, height: asset.height } });
    } finally {
      setBusy(false);
    }
  }

  const ruleRow = (r: SignRule): [string, string] => {
    const days = (r.days.length ? r.days : ["all"]).map((d) => t(`sign.days.${d}` as Key)).join(", ");
    const allDay = (r.start === r.end) || (hhmm(r.start) === "00" && hhmm(r.end) === "24");
    const time = allDay ? t("sign.allDay") : `${hhmm(r.start)}–${hhmm(r.end)}`;
    if (r.kind === "reserved") return [allDay ? t("sign.days.all") : `${days} ${time}`, lang === "sv" ? reservedText(r.only_for) : t("sign.kind.reserved")];
    const what = r.kind === "max_duration" ? t("sign.kind.max_duration", { dur: formatDuration(r.max_minutes ?? 0) }) : t(`sign.kind.${r.kind}` as Key);
    return [days, `${time} ${what}`];
  };

  const shown = shot ? photos[0] : null;
  if (shot && shown) {
    const chk = shot.check;
    const city = answerFor(chk?.assessment ?? null, lang, t, Date.now(), { noPermission: chk?.noPermission, unclear: chk?.unclear, reason: chk && chk.match.confidence !== "high" ? chk.match.reason : undefined, extra: permitNote(chk, userProfile(ctl.st).boende, t) });
    // After a photo the "we need to check the sign" answer (general rules only) is never shown: it would loop.
    const cityReal = !!chk?.assessment && !(typeof chk.unclear === "object" && (chk.unclear.general || chk.unclear.purpose));
    const street = shown.street ?? chk?.streetName ?? t("sign.title");
    const ai = shot.ai;
    const reading: SignReading | null = ai?.ok ? ai.data.reading : null;

    let body: ReactNode;
    let verdictBox: { bg: string; c: string; sym: string; text: string } | null = null;
    if (!ai) {
      body = (
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
            <ActivityIndicator color={C.blue} />
            <Text style={T.b}>{t("sign.reading")}</Text>
          </View>
        </Card>
      );
    } else if (reading && reading.readable && reading.missing) {
      // The photo is fine, but one fact we need is not on it or a plate is not in the catalogue: say exactly what.
      body = (
        <>
          <AnswerBox tone="info" label={t("sign.missingLabel")} big={reading.missing.title} sub={reading.missing.detail} style={{ marginBottom: 12 }} />
          {cityReal && (
            <Card style={{ marginTop: 12 }}>
              <Text style={[T.small, { fontWeight: "700", marginBottom: 6 }]}>{t("sign.cityAnswer")}</Text>
              <AnswerBox tone={city.tone} label={city.label} big={city.big} sub={city.sub} />
            </Card>
          )}
        </>
      );
    } else if (reading && reading.readable && !signUnsure(reading)) {
      const now = new Date();
      const prof = userProfile(ctl.st);
      const user = signUserFor(prof);
      const signR = signRules(reading, stockholmDate(now), null, user);
      const comb = combineSignAndCity(chk?.boende ? withBoende(signR) : signR, chk?.rules ?? null, stockholmLocalTime(now));
      const ans = answerFor(comb.assessment, lang, t, Date.now(), { extra: comb.assessment.allowedNow ? permitNote({ boende: chk?.boende, spotFor: reading.spot_for?.length ? reading.spot_for : chk?.spotFor }, prof.boende, t) : null });
      const tone = ans.tone;
      const verdict = comb.signBlocks ? [C.red, "!", t("sign.signWins")]
        : { agree: [C.green, "✓", t("sign.agree")], differ: ["#b78a00", "!", t("sign.differ")], sign_only: [C.blue, "i", t("sign.signOnly")] }[comb.verdict];
      const shownRules = rulesForUser(reading, user);
      const notes = cleanNotes(reading.notes);
      const parked: CheckResult = {
        match: { confidence: "high", match: { segmentId: street, zoneCode: chk?.zoneCode ?? null, distanceM: 0 } },
        streetName: street, zoneCode: chk?.zoneCode ?? null, assessment: comb.assessment, source: chk?.source ?? "ltf",
      };
      verdictBox = { bg: comb.signBlocks ? C.redSoft : comb.verdict === "agree" ? C.greenSoft : comb.verdict === "differ" ? C.yellowSoft : C.blueSoft, c: verdict[0] as string, sym: verdict[1] as string, text: verdict[2] as string };
      body = (
        <>
          {comb.verdict === "differ" && <Text style={[T.small, { marginBottom: 12, color: C.navy }]}>{t("sign.strictWarn")}</Text>}
          <Part title={t("sign.p1")} icon="doc">
            {shownRules.map((r, i) => {
              const [a, b] = ruleRow(r);
              return (
                <Row key={i} first={i === 0}>
                  <Text style={[T.small, { flex: 1, color: C.navy }]}>{a}</Text>
                  <Text style={[T.b, { fontSize: 14, textAlign: "right", flexShrink: 1 }]}>{b}</Text>
                </Row>
              );
            })}
            {shownRules.length === 0 && <Text style={T.mut}>{t("sign.nothingMore")}</Text>}
          </Part>
          <Part title={t("sign.p2")} icon="info">
            <Text style={{ fontSize: 15, fontWeight: "800", color: tone === "ok" ? C.green : tone === "no" ? C.red : C.navy, marginBottom: 2 }}>{ans.big}</Text>
            {lang === "sv" && (reading.explain?.length ?? 0) > 0
              ? reading.explain!.map((x, i) => <Text key={`e${i}`} style={[T.body, { marginTop: i ? 6 : 0 }]}>{x}</Text>)
              : <Text style={T.body}>{ans.sub ?? ans.big}</Text>}
          </Part>
          <Part title={t("sign.p3")} icon="bulb">
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: verdict[0], alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>{verdict[1]}</Text>
              </View>
              <Text style={[T.body, { flex: 1 }]}>{verdict[2]}</Text>
            </View>
            {notes.map((n, i) => <Text key={`n${i}`} style={[T.body, { marginTop: 6 }]}>{n}</Text>)}
          </Part>
          {comb.assessment.allowedNow && <BanWarning style={{ marginBottom: 4 }} />}
          {!ctl.st.active && comb.assessment.allowedNow && <Btn label={t("sign.parkHere")} icon="car" variant="primary" onPress={() => ctl.parkWithCheck(parked, shot.place)} disabled={ctl.busy} />}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}><Btn label={t("sign.newPhoto")} icon="camera" variant="outline" onPress={() => take(true)} /></View>
            <View style={{ flex: 1 }}><Btn label={t("sign.readAgain2")} icon="repeat" variant="outline" onPress={() => read(shot, true)} /></View>
          </View>
          {ai.ok && ai.data.cached && <Text style={[T.small, { textAlign: "center", marginTop: 10 }]}>{t("sign.cached")}</Text>}
        </>
      );
    } else if (reading) {
      // Unreadable, or the AI could not tell which vehicles the spot is for: ask for a clearer photo.
      // The reason is worded from its code, so it follows the app language (the AI's own sentence is Swedish only).
      const code = reading.problem_code;
      const sub = reading.readable ? t("sign.unsureVehicle")
        : code && code !== "custom" ? t(`sign.retakeSub.${code}` as Key)
        : lang === "sv" ? reading.problem ?? t("sign.unreadableSub") : t("sign.unreadableSub");
      const seen = !reading.readable && code === "partial" ? reading.seen_times ?? [] : [];
      const seenRow = (x: PlateTime): [string, string] => [
        x.day && x.day !== "none" ? t(`sign.days.${x.day}` as Key) : x.format === "plain" ? t("sign.days.weekday") : x.format === "paren" ? t("sign.timeParen") : t("sign.days.red"),
        `${hhmm(x.start)}–${hhmm(x.end)}`,
      ];
      body = (
        <>
          <AnswerBox tone="info" label={seen.length ? t("sign.partialLabel") : t("sign.unreadable")} big={seen.length ? t("sign.partialBig") : t("sign.unreadableBig")} sub={seen.length ? t("sign.partialMain") : sub} style={{ marginBottom: 12 }} />
          {seen.length > 0 && (
            <Part title={t("sign.partialSeen")} icon="doc">
              {seen.map((x, i) => {
                const [a, b] = seenRow(x);
                return (
                  <Row key={i} first={i === 0}>
                    <Text style={[T.small, { flex: 1, color: C.navy }]}>{a}</Text>
                    <Text style={[T.b, { fontSize: 14, textAlign: "right" }]}>{b}</Text>
                  </Row>
                );
              })}
            </Part>
          )}
          <Btn label={t("sign.retake")} variant="yellow" onPress={() => take(true)} />
          {cityReal && (
            <Card style={{ marginTop: 12 }}>
              <Text style={[T.small, { fontWeight: "700", marginBottom: 6 }]}>{t("sign.cityAnswer")}</Text>
              <AnswerBox tone={city.tone} label={city.label} big={city.big} sub={city.sub} />
            </Card>
          )}
        </>
      );
    } else {
      // The photo was taken but could not be read (offline, server error, monthly cap). Never "Fota skylten" here:
      // say why and offer "Försök igen". The city's answer is shown only when it is a real answer.
      const err = ai.ok ? "ai_failed" : ai.error;
      const why = err === "quota" ? t("sign.failQuota") : err === "daily_limit" ? t("sign.failDaily") : err === "paused" ? t("sign.failPaused") : err === "need_account" ? t("sign.needAccountBody") : err === "offline" ? t("sign.failOffline") : t("sign.failServer");
      const limited = err === "quota" || err === "daily_limit" || err === "paused" || err === "need_account";
      const detail = !ai.ok && ai.detail ? ai.detail : null;
      body = (
        <>
          <AnswerBox tone="info" label={t("sign.failLabel")} big={err === "quota" ? t("sign.failQuotaBig") : err === "daily_limit" ? t("sign.failDailyBig") : err === "paused" ? t("sign.failPausedBig") : err === "need_account" ? t("sign.needAccountBig") : t("sign.failBig")} sub={why} style={{ marginBottom: 12 }} />
          {err === "need_account" && <Btn label={t("sign.needAccountBtn")} variant="yellow" onPress={() => ctl.showTab("account")} />}
          {!limited && <Btn label={t("sign.tryAgain")} variant="yellow" onPress={() => read(shot, true)} />}
          {detail && <Text style={[T.small, { textAlign: "center", marginTop: 8 }]}>{t("sign.failCode", { code: detail.slice(0, 80) })}</Text>}
          {cityReal && (
            <Card style={{ marginTop: 12 }}>
              <Text style={[T.small, { fontWeight: "700", marginBottom: 6 }]}>{t("sign.cityAnswer")}</Text>
              <AnswerBox tone={city.tone} label={city.label} big={city.big} sub={city.sub} />
              {!ctl.st.active && chk?.assessment?.allowedNow && <Btn label={t("sign.parkHere")} variant="yellow" onPress={ctl.iParked} disabled={ctl.busy} />}
            </Card>
          )}
        </>
      );
    }

    return (
      <Screen top={<TopBar title={t("sign.resultTitle")} onBack={() => setShot(null)} />}>
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 12, alignItems: "stretch" }}>
          <View style={{ flex: 1 }}>
            <Image source={{ uri: shown.uri }} style={{ width: "100%", height: 130, borderRadius: 14, backgroundColor: C.grey }} resizeMode="cover" />
          </View>
          {reading?.readable && !reading.missing && !signUnsure(reading) && verdictBox ? (
            <View style={{ flex: 1, backgroundColor: verdictBox.bg, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: verdictBox.c, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>{verdictBox.sym}</Text></View>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: "800", color: C.navy, lineHeight: 18 }}>{verdictBox.text}</Text>
            </View>
          ) : null}
        </View>
        {body}
        {ctl.st.active && <Text style={[T.small, { marginTop: 8, textAlign: "center" }]}>{t("sign.savedActive", { street: ctl.st.active.street })}</Text>}
        {ai && !(reading && !reading.readable) && <LinkBtn label={t("sign.retake")} onPress={() => take(true)} />}
        <Text style={[T.small, { textAlign: "center" }]}>{t("sign.savedProof")}</Text>
      </Screen>
    );
  }

  if (!showHist) {
    return (
      <Screen top={<AppHeader ctl={ctl} />}>
        <Text style={{ fontSize: 28, fontWeight: "900", letterSpacing: -0.5, color: C.navy }}>{t("check.take")}</Text>
        <Text style={[T.mut, { fontSize: 16, marginTop: 4, marginBottom: 12 }]}>{t("sign.lead")}</Text>
        <View style={{ height: 210, borderRadius: 16, backgroundColor: C.grey, alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
          <Icon name="camera" color={C.mut} size={56} />
          {(["tl", "tr", "bl", "br"] as const).map((k) => (
            <View key={k} style={{ position: "absolute", [k[0] === "t" ? "top" : "bottom"]: 40, [k[1] === "l" ? "left" : "right"]: 44, width: 28, height: 28, borderColor: C.navy, borderWidth: 0, [k[0] === "t" ? "borderTopWidth" : "borderBottomWidth"]: 3, [k[1] === "l" ? "borderLeftWidth" : "borderRightWidth"]: 3, borderRadius: 8 }} />
          ))}
        </View>
        {!ctl.st.email ? (
          <>
            <Text style={[T.b, { fontSize: 17 }]}>{t("sign.needAccountBig")}</Text>
            <Text style={[T.mut, { marginTop: 4 }]}>{t("sign.needAccountBody")}</Text>
            <Btn label={t("sign.needAccountBtn")} variant="primary" onPress={() => ctl.showTab("account")} />
          </>
        ) : (
          <>
            <Btn label={t("check.take")} icon="camera" variant="primary" onPress={() => take(true)} disabled={busy} />
            <Btn label={t("sign.pick")} icon="image" variant="outline" onPress={() => take(false)} disabled={busy} />
            {ctl.st.signLeft && (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", marginTop: 14 }}>
                <Icon name="clock" color={C.navy} size={18} />
                <Text style={{ fontSize: 14, color: C.navy }}>{t("sign.left", { n: ctl.st.signLeft.month })}.</Text>
              </View>
            )}
          </>
        )}
        {busy && <ActivityIndicator color={C.blue} style={{ marginTop: 8 }} />}
        {noCam && <Text style={{ color: C.red, marginTop: 8 }}>{t("sign.noCamera")}</Text>}
        <Pressable onPress={() => setShowHist(true)} accessibilityRole="button" testID="sign-history" style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 14, marginTop: 16 }}>
          <Icon name="image" color={C.navy} size={24} />
          <Text style={{ flex: 1, fontSize: 16, fontWeight: "800", color: C.navy }}>{t("sign.history")}</Text>
          <Icon name="chevronRight" color={C.navy} size={20} />
        </Pressable>
      </Screen>
    );
  }

  return (
    <Screen top={<TopBar title={t("sign.history")} onBack={() => setShowHist(false)} />}>
      <Card>
        <Text style={T.h3}>{t("sign.history")}</Text>
        {photos.length === 0 && <Text style={T.mut}>{t("sign.empty")}</Text>}
        {photos.slice(0, 20).map((p, i) => (
          <Row key={p.id} first={i === 0}>
            <Image source={{ uri: p.uri }} style={{ width: 56, height: 56, borderRadius: 10, backgroundColor: C.grey }} />
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{p.street ?? "—"}</Text>
              <Text style={T.small}>{new Date(p.at).toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</Text>
            </View>
            <Text style={[T.small, { color: C.red }]} onPress={() => { if (!ctl.st.history.some((h) => h.photos?.some((x) => x.uri === p.uri))) deletePhoto(p.uri); ctl.update({ signPhotos: photos.filter((x) => x.id !== p.id) }); }}>{t("sign.remove")}</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
