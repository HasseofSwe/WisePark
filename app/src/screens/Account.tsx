import { useEffect, useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";
import { BACKEND } from "../api";
import { ensureUser, mergedState, pullAccount, pushAccount, sendEmailCode, signOut, verifyEmailCode, type EmailMode } from "../account";
import { registerRemotePush, resetRemotePush } from "../reminders";
import { LANGS, useT, type Lang } from "../i18n";
import type { Ctl } from "../ctl";
import { StudVoiceRows } from "../ui/StudVoice";
import { Badge, Btn, C, Card, Chip, LinkBtn, Row, Screen, Segmented, T, Toggle, TopBar } from "../ui/kit";
import { PLACEHOLDER, s as inputStyle } from "./styles";
import { VehicleForm, vehicleSummary } from "../ui/VehicleForm";
import type { Car } from "../store";
import { shareMyData } from "../export-data";
import { ChangeEmail } from "../ui/ChangeEmail";
import { PasswordAuth, SetPassword } from "../ui/PasswordAuth";

export function Account({ ctl }: { ctl: Ctl }) {
  const { t, lang, setLang } = useT();
  const st = ctl.st;
  const [plate, setPlate] = useState("");
  const [addingCar, setAddingCar] = useState(st.cars.length === 0);
  const [editCar, setEditCar] = useState<string | null>(st.cars.find((c) => c.plate === st.selectedPlate && !c.vehicle)?.plate ?? null);
  const setCar = (plate: string, patch: Partial<Car>) => ctl.update({ cars: ctl.st.cars.map((c) => (c.plate === plate ? { ...c, ...patch } : c)) });
  /** Logged out: which sign-in form is open. */
  const [emailMode, setEmailMode] = useState<false | "password" | "code">(false);
  const [settingPw, setSettingPw] = useState(!!st.askNewPassword);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [mode, setMode] = useState<EmailMode>("link");
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [okNote, setOkNote] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [changingEmail, setChangingEmail] = useState(false);
  // Came from the reset-password link: open "Nytt lösenord".
  useEffect(() => { if (st.askNewPassword && st.email) setSettingPw(true); }, [st.askNewPassword, st.email]);
  const loc = lang === "sv" ? "sv-SE" : "en-GB";

  function addCar() {
    const p = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{2,7}$/.test(p)) return setNote(t("err.plate"));
    const cars = st.cars.some((c) => c.plate === p) ? st.cars : [...st.cars, { plate: p, ...(st.vehicleDefault ?? {}) }];
    ctl.update({ cars, selectedPlate: st.selectedPlate ?? p });
    setEditCar(p);
    setPlate("");
    setAddingCar(false);
    setNote(null);
  }

  function removeCar(p: string) {
    const cars = st.cars.filter((x) => x.plate !== p);
    // The chosen car is removed: drive the next one (or none until a new car is added).
    const selectedPlate = st.selectedPlate === p ? cars[0]?.plate ?? null : st.selectedPlate;
    ctl.update({ cars, selectedPlate });
    setEditCar(null);
    if (cars.length === 0) setAddingCar(true);
  }

  async function downloadData() {
    setNote(null);
    try {
      if (!(await shareMyData(ctl.st, t("account.download")))) setNote(t("account.downloadFailed"));
    } catch {
      setNote(t("account.downloadFailed"));
    }
  }

  async function emailStep(resend = false) {
    setNote(null);
    setOkNote(null);
    const addr = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return setNote(t("account.badEmail"));
    setWorking(true);
    try {
      if (!codeSent || resend) {
        setMode(await sendEmailCode(addr, lang));
        setCodeSent(true);
        if (resend) setOkNote(t("account.codeResent"));
      } else {
        const e = await verifyEmailCode(addr, code.replace(/\s/g, ""), mode);
        await afterSignIn(e, false);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setNote(codeSent && /expired|invalid|token/i.test(msg) ? t("account.badCode") : /rate|seconds/i.test(msg) ? t("account.wait") : t("account.failed"));
    } finally {
      setWorking(false);
    }
  }

  /** Signed in (code or password): bring the account's data here and start saving to it. */
  async function afterSignIn(e: string, hasPassword: boolean) {
    // Existing account (e.g. new phone): bring its cars, places and history here.
    // Always fetch: even a "link" sign-in may land on an account that already has data.
    const remote = await pullAccount().catch(() => null);
    const patch = remote ? mergedState(ctl.st, remote) : {};
    ctl.update({ email: e, ...patch, ...(hasPassword ? { hasPassword: true } : {}), askNewPassword: false });
    if (patch.lang) setLang(patch.lang);
    resetRemotePush();
    registerRemotePush().catch(() => {});
    setEmailMode(false);
    setCodeSent(false);
    setCode("");
    setOkNote(remote && remote.places.length + remote.cars.length + remote.history.length > 0 ? t("account.restored") : null);
  }

  async function logout() {
    // Save the latest first; afterwards this phone continues without the account.
    await pushAccount(ctl.st).catch(() => {});
    await signOut();
    resetRemotePush();
    ctl.update({ email: null, hasPassword: false, askNewPassword: false });
    setSettingPw(false);
    // Continue as a new anonymous user so sync and server reminders keep working.
    ensureUser().then((uid) => (uid ? registerRemotePush() : false)).catch(() => {});
  }

  return (
    <Screen top={<TopBar title={t("account.title")} onBack={() => ctl.showTab("home")} />}>
      {!BACKEND ? null : st.email ? (
        <Card>
          <Row first>
            <Badge text={st.email.slice(0, 1).toUpperCase()} tone="yellow" />
            <Text style={[T.body, { flex: 1 }]}>{t("account.loggedIn", { email: st.email })}</Text>
          </Row>
          <Text style={[T.small, { marginTop: 6 }]}>{t("account.loggedInHint")}</Text>
          {settingPw ? (
            <SetPassword onCancel={() => { setSettingPw(false); ctl.update({ askNewPassword: false }); }} onDone={() => { setSettingPw(false); ctl.update({ hasPassword: true, askNewPassword: false }); setOkNote(t("pw.saved")); }} />
          ) : changingEmail ? (
            <ChangeEmail current={st.email} onCancel={() => setChangingEmail(false)} onDone={(e) => { ctl.update({ email: e }); setChangingEmail(false); setOkNote(t("email.changed", { email: e })); }} />
          ) : (
            <>
              <Btn label={t("account.logout")} variant="grey" onPress={logout} />
              <LinkBtn label={t("email.change")} onPress={() => { setOkNote(null); setChangingEmail(true); }} />
              <LinkBtn label={st.hasPassword ? t("pw.change") : t("pw.add")} onPress={() => { setOkNote(null); setSettingPw(true); }} />
            </>
          )}
        </Card>
      ) : (
        <Card>
          <Text style={T.h3}>{t("account.loginTitle")}</Text>
          <Text style={T.mut}>{t("account.loginBody")}</Text>
          {emailMode === "password" ? (
            <PasswordAuth onSignedIn={(e) => afterSignIn(e, true)} onUseCode={() => setEmailMode("code")} onCancel={() => setEmailMode(false)} />
          ) : emailMode === "code" ? (
            <>
              <Text style={[T.small, { marginTop: 12 }]}>{t("account.emailLabel")}</Text>
              <TextInput accessibilityLabel={t("account.emailLabel")} style={[inputStyle.input, { marginTop: 4 }]} placeholderTextColor={PLACEHOLDER} placeholder={t("account.emailPlaceholder")} keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} editable={!codeSent} />
              {codeSent && <Text style={[T.small, { marginTop: 12 }]}>{t("account.codePlaceholder")}</Text>}
              {codeSent && <TextInput style={[inputStyle.input, { marginTop: 4, fontSize: 22, letterSpacing: 6, textAlign: "center" }]} placeholderTextColor={PLACEHOLDER} placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus value={code} onChangeText={setCode} />}
              {codeSent && <Text style={[T.small, { marginTop: 6 }]}>{t("account.codeSent", { email: email.trim() })}</Text>}
              <Btn label={codeSent ? t("account.verify") : t("account.sendCode")} onPress={() => emailStep()} disabled={working} />
              {codeSent && <LinkBtn label={t("account.resend")} onPress={() => emailStep(true)} />}
              <Btn label={t("common.cancel")} variant="grey" onPress={() => { setEmailMode(false); setCodeSent(false); setCode(""); setNote(null); }} />
            </>
          ) : (
            <>
              <Btn label={t("account.email")} variant="outline" onPress={() => setEmailMode("password")} />
              <Text style={[T.small, { marginTop: 8 }]}>{t("account.emailHint")}</Text>
            </>
          )}
        </Card>
      )}
      {note && <Text style={[T.body, { color: C.red, marginBottom: 10 }]}>{note}</Text>}
      {okNote && <Text style={[T.body, { color: C.green, marginBottom: 10 }]}>{okNote}</Text>}

      <Card>
        <Text style={T.h3}>{t("account.cars")}</Text>
        {st.cars.map((c, i) => (
          <View key={c.plate}>
            <Row first={i === 0} onPress={() => ctl.update({ selectedPlate: c.plate })}>
              <Badge text={String(i + 1)} />
              <View style={{ flex: 1 }}>
                <Text style={[T.b, { letterSpacing: 1 }]}>{c.plate.replace(/^([A-Z]{3})(.+)$/, "$1 $2")}</Text>
                <Text style={T.small}>{vehicleSummary(c, t)}</Text>
              </View>
              {st.selectedPlate === c.plate && <Chip label={t("account.selected")} tone="green" />}
              <Text style={{ color: C.blue, fontWeight: "700" }} onPress={() => setEditCar(editCar === c.plate ? null : c.plate)}>{editCar === c.plate ? t("veh.done") : t("veh.edit")}</Text>
            </Row>
            {editCar === c.plate && (
              <View style={{ paddingBottom: 12 }}>
                <VehicleForm value={c} onChange={(v) => setCar(c.plate, { ...v, boende: v.boende === "" ? "" : v.boende })} />
                {c.boende != null && (
                  <Row onPress={() => ctl.go("boende")}>
                    <View style={{ flex: 1 }}>
                      <Text style={T.b}>{t("boende.title")}</Text>
                      <Text style={T.mut}>{t("boende.setup")}</Text>
                    </View>
                    <Text style={T.mut}>›</Text>
                  </Row>
                )}
                <Text style={[T.small, { color: C.red, marginTop: 10, paddingVertical: 6 }]} accessibilityRole="button" onPress={() => removeCar(c.plate)}>{t("car.remove", { plate: c.plate })}</Text>
              </View>
            )}
          </View>
        ))}
        {addingCar ? (
          <>
            <Text style={[T.small, { marginTop: 8 }]}>{t("account.plateLabel")}</Text>
            <TextInput style={[inputStyle.input, { marginTop: 4, letterSpacing: 2 }]} placeholderTextColor={PLACEHOLDER} placeholder={t("account.platePlaceholder")} autoCapitalize="characters" value={plate} onChangeText={setPlate} />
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
        <Row>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={T.b}>{t("theme.title")}</Text>
            <Segmented options={[{ id: "system", label: t("theme.system") }, { id: "light", label: t("theme.light") }, { id: "dark", label: t("theme.dark") }]} value={st.theme ?? "system"} onChange={(v: "system" | "light" | "dark") => ctl.update({ theme: v })} />
          </View>
        </Row>
        <Row onPress={() => ctl.showTab("notif")}>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("notif.title")}</Text>
          </View>
          <Text style={T.mut}>›</Text>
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
        <StudVoiceRows ctl={ctl} />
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
        <Text style={T.h3}>{t("account.history")}</Text>
        {st.history.length === 0 && <Text style={T.mut}>{t("account.historyEmpty")}</Text>}
        {st.history.slice(0, 3).map((h, i) => (
          <Row key={h.start} first={i === 0} onPress={() => ctl.showTab("history")}>
            <View style={{ flex: 1 }}>
              <Text style={T.b}>{h.street}</Text>
              <Text style={T.small}>
                {new Date(h.start).toLocaleString(loc, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}–{new Date(h.end).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })}
                {h.zone ? ` · ${h.zone}` : ""}
              </Text>
            </View>
            <Text style={T.mut}>›</Text>
          </Row>
        ))}
        {st.history.length > 0 && <LinkBtn label={t("hist.showAll")} onPress={() => ctl.showTab("history")} />}
      </Card>

      <Card>
        <Row first onPress={() => ctl.showTab("about")}>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("about.title")}</Text>
            <Text style={T.mut}>{t("about.rowSub")}</Text>
          </View>
          <Text style={T.mut}>›</Text>
        </Row>
        <Row onPress={downloadData}>
          <View style={{ flex: 1 }}>
            <Text style={T.b}>{t("account.download")}</Text>
            <Text style={T.mut}>{t("account.downloadSub")}</Text>
          </View>
          <Text style={T.mut}>›</Text>
        </Row>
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
