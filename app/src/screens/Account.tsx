import { useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";
import { DEMO, sendEmailCode, signOut, verifyEmailCode } from "../api";
import { LANGS, useT, type Key, type Lang } from "../i18n";
import type { Ctl } from "../ctl";
import { Badge, Btn, C, Card, Chip, Row, Screen, Segmented, T, Toggle, TopBar } from "../ui/kit";
import { s as inputStyle } from "./styles";

const NOTIF_ROWS: ["parked" | "soon" | "move" | "departure" | "pdisc" | "seasonal", Key, Key][] = [
  ["parked", "notif.parked", "notif.parkedSub"],
  ["soon", "notif.soon", "notif.soonSub"],
  ["move", "notif.move", "notif.moveSub"],
  ["departure", "notif.departure", "notif.departureSub"],
  ["pdisc", "notif.pdisc", "notif.pdiscSub"],
  ["seasonal", "notif.seasonal", "notif.seasonalSub"],
];

export function Account({ ctl }: { ctl: Ctl }) {
  const { t, lang, setLang } = useT();
  const st = ctl.st;
  const [plate, setPlate] = useState("");
  const [addingCar, setAddingCar] = useState(st.cars.length === 0);
  const [emailMode, setEmailMode] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loc = lang === "sv" ? "sv-SE" : "en-GB";

  function addCar() {
    const p = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{2,7}$/.test(p)) return setNote(t("err.plate"));
    const cars = st.cars.some((c) => c.plate === p) ? st.cars : [...st.cars, { plate: p }];
    ctl.update({ cars, selectedPlate: st.selectedPlate ?? p });
    setPlate("");
    setAddingCar(false);
    setNote(null);
  }

  async function emailStep() {
    setNote(null);
    try {
      if (!codeSent) {
        await sendEmailCode(email.trim());
        setCodeSent(true);
      } else {
        const e = await verifyEmailCode(email.trim(), code.trim());
        ctl.update({ email: e });
        setEmailMode(false);
      }
    } catch (e) {
      setNote(e instanceof Error && e.message === "no-server" ? t("account.noServer") : String(e instanceof Error ? e.message : e));
    }
  }

  return (
    <Screen top={<TopBar title={t("account.title")} />}>
      {st.email ? (
        <Card>
          <Row first>
            <Badge text={st.email.slice(0, 1).toUpperCase()} tone="yellow" />
            <Text style={[T.body, { flex: 1 }]}>{t("account.loggedIn", { email: st.email })}</Text>
            <Text style={{ color: C.blue, fontWeight: "700" }} onPress={async () => { await signOut(); ctl.update({ email: null }); }}>{t("account.logout")}</Text>
          </Row>
        </Card>
      ) : (
        <Card>
          <Text style={T.h3}>{t("account.loginTitle")}</Text>
          <Text style={T.mut}>{t("account.loginBody")}</Text>
          {emailMode ? (
            <>
              <TextInput style={[inputStyle.input, { marginTop: 10 }]} placeholder={t("account.emailPlaceholder")} keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} editable={!codeSent} />
              {codeSent && <TextInput style={[inputStyle.input, { marginTop: 8 }]} placeholder={t("account.codePlaceholder")} keyboardType="number-pad" value={code} onChangeText={setCode} />}
              <Btn label={codeSent ? t("account.verify") : t("account.sendCode")} onPress={emailStep} />
              <Btn label={t("common.cancel")} variant="grey" onPress={() => { setEmailMode(false); setCodeSent(false); }} />
            </>
          ) : (
            <>
              <Btn label={t("account.email")} variant="outline" onPress={() => setEmailMode(true)} />
              <Text style={[T.small, { marginTop: 8 }]}>{t("account.emailHint")}</Text>
            </>
          )}
          {DEMO && <Text style={[T.small, { marginTop: 8, color: "#8a6d00" }]}>{t("account.noServer")}</Text>}
        </Card>
      )}
      {note && <Text style={[T.body, { color: C.red, marginBottom: 10 }]}>{note}</Text>}

      <Card>
        <Text style={T.h3}>{t("account.cars")}</Text>
        {st.cars.map((c, i) => (
          <Row key={c.plate} first={i === 0} onPress={() => ctl.update({ selectedPlate: c.plate })}>
            <Badge text={String(i + 1)} />
            <Text style={[T.b, { flex: 1, letterSpacing: 1 }]}>{c.plate.replace(/^([A-Z]{3})(.+)$/, "$1 $2")}</Text>
            {st.selectedPlate === c.plate ? <Chip label={t("account.selected")} tone="green" /> : (
              <Text style={[T.small, { color: C.red }]} onPress={() => ctl.update({ cars: st.cars.filter((x) => x.plate !== c.plate) })}>{t("places.remove")}</Text>
            )}
          </Row>
        ))}
        {addingCar ? (
          <>
            <TextInput style={[inputStyle.input, { marginTop: 8, letterSpacing: 2 }]} placeholder={t("account.platePlaceholder")} autoCapitalize="characters" value={plate} onChangeText={setPlate} />
            <Btn label={t("common.save")} onPress={addCar} />
          </>
        ) : (
          <Btn label={t("account.addCar")} variant="outline" onPress={() => setAddingCar(true)} />
        )}
      </Card>

      <Card>
        <Text style={T.h3}>{t("account.settings")}</Text>
        <Row first>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={T.b}>{t("account.language")}</Text>
            <Segmented options={LANGS} value={lang} onChange={(l: Lang) => { setLang(l); ctl.update({ lang: l }); }} />
          </View>
        </Row>
        <Row onPress={() => ctl.go("operator")}>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("account.operator")}</Text>
            <Text style={T.mut}>{ctl.operator?.name ?? t("account.operatorNone")}</Text>
          </View>
          <Text style={T.mut}>›</Text>
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("account.studded")}</Text>
            <Text style={T.mut}>{t("account.studdedSub")}</Text>
          </View>
          <Toggle value={st.studded} onChange={(v) => ctl.update({ studded: v })} label={t("account.studded")} />
        </Row>
        {Platform.OS !== "web" && (
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{t("account.detect")}</Text>
              <Text style={T.mut}>{t("account.detectSub")}</Text>
            </View>
            <Toggle value={st.detectParking} onChange={(v) => ctl.update({ detectParking: v })} label={t("account.detect")} />
          </Row>
        )}
      </Card>

      <Card>
        <Text style={T.h3}>{t("notif.title")}</Text>
        {NOTIF_ROWS.map(([key, title, sub], i) => (
          <View key={key}>
            <Row first={i === 0}>
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{t(title)}</Text>
                <Text style={T.mut}>{t(sub)}</Text>
              </View>
              <Toggle value={st.notif[key]} onChange={(v) => ctl.update({ notif: { ...st.notif, [key]: v } })} label={t(title)} />
            </Row>
            {key === "soon" && st.notif.soon && (
              <View style={{ paddingBottom: 10, gap: 6 }}>
                <Text style={T.small}>{t("notif.soonBefore")}</Text>
                <Segmented
                  options={[5, 15, 30].map((m) => ({ id: String(m), label: `${m} min` }))}
                  value={String(st.notif.soonMinutes)}
                  onChange={(v) => ctl.update({ notif: { ...st.notif, soonMinutes: Number(v) as 5 | 15 | 30 } })}
                />
              </View>
            )}
          </View>
        ))}
      </Card>

      <Card>
        <Text style={T.h3}>{t("account.history")}</Text>
        {st.history.length === 0 && <Text style={T.mut}>{t("account.historyEmpty")}</Text>}
        {st.history.slice(0, 10).map((h, i) => (
          <Row key={h.start} first={i === 0}>
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{h.street}</Text>
              <Text style={T.small}>
                {new Date(h.start).toLocaleString(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}–{new Date(h.end).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })}
                {h.zone ? ` · ${h.zone}` : ""}
                {h.costSek !== undefined ? ` · ${h.costSek.toFixed(2)} kr` : ""}
              </Text>
            </View>
          </Row>
        ))}
      </Card>

      {confirmDelete ? (
        <Card style={{ borderWidth: 2, borderColor: C.red }}>
          <Text style={T.body}>{t("account.deleteConfirm")}</Text>
          <Btn label={st.email ? t("account.delete") : t("account.deleteData")} variant="danger" onPress={async () => { await ctl.deleteAll(); setConfirmDelete(false); }} />
          <Btn label={t("common.cancel")} variant="grey" onPress={() => setConfirmDelete(false)} />
        </Card>
      ) : (
        <Text style={{ color: C.red, fontWeight: "700", textAlign: "center", marginTop: 6 }} onPress={() => setConfirmDelete(true)}>{st.email ? t("account.delete") : t("account.deleteData")}</Text>
      )}
    </Screen>
  );
}
