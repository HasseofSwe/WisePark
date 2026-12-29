import { useEffect, useState } from "react";
import { EXTRAS } from "../extras";
import { Text, TextInput, View } from "react-native";
import { BACKEND, TEST_TOOLS } from "../api";
import { appVersion } from "../about";
import { ensureUser, pushAccount, sendEmailCode, signOut, verifyEmailCode, type EmailMode } from "../account";
import { registerRemotePush, resetRemotePush, sendTestNotification } from "../reminders";
import { NotifOffCard } from "../ui/Permission";
import { LastNotifCard } from "../ui/LastNotifCard";
import { LANGS, useT, type Lang } from "../i18n";
import type { Ctl } from "../ctl";
import { Badge, Btn, C, Card, Chip, LinkBtn, Row, Screen, Segmented, T, Toggle, TopBar } from "../ui/kit";
import { PLACEHOLDER, s as inputStyle } from "./styles";
import { VehicleForm, vehicleSummary } from "../ui/VehicleForm";
import type { Car } from "../store";
import { shareMyData } from "../export-data";
import { ChangeEmail } from "../ui/ChangeEmail";
import { PasswordAuth, SetPassword } from "../ui/PasswordAuth";
import { ConfirmDialog, NavRow, SectionLabel } from "../ui/ProfileKit";
import { DriveCard } from "../ui/DriveCard";
import { OperatorPicker } from "../ui/PayApp";
import { LegalView } from "./About";
import { ClockChoice, TimeChoice, ValueRow } from "../ui/TimePick";
import { formatClock, formatMinutes } from "../../../packages/core/src/index.ts";

const DELAYS = [
  { sec: 0, long: "notif.delayNow" },
  { sec: 60, long: "notif.d60" },
  { sec: 120, long: "notif.d120" },
  { sec: 300, long: "notif.d300" },
] as const;
const REMINDERS = [0, 5, 15, 30] as const;
const GAPS = [0, 5, 30, 60] as const;
type PView = "hub" | "cars" | "notif" | "acct" | "app" | "login" | "privacy" | "terms";

export function Account({ ctl }: { ctl: Ctl }) {
  const { t, lang, setLang } = useT();
  const st = ctl.st;
  const [devTaps, setDevTaps] = useState(0);
  const devMode = TEST_TOOLS || devTaps >= 7;
  const tapVersion = () => setDevTaps((n) => n + 1);
  const delaySec = st.notif.exitDelaySec ?? 60;
  const gapMin = st.notif.exitGapMin ?? 5;
  const remindMin = st.notif.reminderMin ?? 15;
  const eveMin = st.notif.cleanEveMin === undefined ? 1200 : st.notif.cleanEveMin;
  const aheadMin = st.notif.cleanAheadMin === undefined ? 720 : st.notif.cleanAheadMin ?? 0;
  const beforeMin = st.notif.cleanBeforeMin === undefined ? 60 : st.notif.cleanBeforeMin ?? 0;
  const fmtSec = (sec: number) => (sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`);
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
  const [view, setView] = useState<PView>("hub");
  const [confirmLogout, setConfirmLogout] = useState(false);
  // Came from the reset-password link: open "Nytt lösenord".
  useEffect(() => { if (st.askNewPassword && st.email) setSettingPw(true); }, [st.askNewPassword, st.email]);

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
    // Logged in at once; the account's cars, places and history (e.g. from another phone) are fetched
    // and merged in the background. Always fetch: even a "link" sign-in may land on an account that already has data.
    ctl.signedIn(e, { ...(hasPassword ? { hasPassword: true } : {}), askNewPassword: false }, (hadData) => setOkNote(hadData ? t("account.restored") : null));
    setEmailMode(false);
    setView("hub");
    setCodeSent(false);
    setCode("");
    setOkNote(null);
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

  const topFor = (title: string) => <TopBar title={title} onBack={() => setView("hub")} />;
  const msgs = (
    <>
      {note && <Text style={[T.body, { color: C.red, marginBottom: 10 }]}>{note}</Text>}
      {okNote && <Text style={[T.body, { color: C.green, marginBottom: 10 }]}>{okNote}</Text>}
    </>
  );

  if (view === "privacy" || view === "terms") return <LegalView kind={view} onBack={() => setView("hub")} />;

  if (view === "login")
    return (
      <Screen top={topFor(t("account.loginTitle"))}>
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
      {msgs}
      </Screen>
    );

  if (view === "cars")
    return (
      <Screen top={topFor(t("account.cars"))}>
      <Card>
        <Text style={T.h3}>{t("account.cars")}</Text>
        {st.cars.map((c, i) => (
          <View key={c.plate}>
            <Row first={i === 0} selected={st.selectedPlate === c.plate} onPress={() => ctl.update({ selectedPlate: c.plate })}>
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

      {msgs}
      </Screen>
    );

  if (view === "notif")
    return (
      <Screen top={topFor(t("notif.title"))}>
      <NotifOffCard />
      {EXTRAS && <LastNotifCard />}
      <Text style={[T.mut, { marginHorizontal: 4 }]}>{t("notif.intro")}</Text>
      <DriveCard ctl={ctl} dev={devMode} />
      <SectionLabel>{t("notif.grpExit")}</SectionLabel>
      <Card>
        <ValueRow first title={t("notif.secDelay")} sub={t("notif.delaySub")} valueLabel={delaySec === 0 ? t("notif.delayNow") : fmtSec(delaySec)}>
          {(close) => <TimeChoice options={DELAYS.map((d) => ({ value: d.sec / 60, label: d.sec === 0 ? t("notif.delayNow") : `${d.sec / 60} min` }))} value={delaySec / 60} max={60} onChange={(v) => { ctl.update({ notif: { ...st.notif, exitDelaySec: (v ?? 0) * 60 } }); close(); }} />}
        </ValueRow>
        <ValueRow title={t("notif.secGap")} sub={t("notif.gapSub")} valueLabel={gapMin === 0 ? t("notif.gapNone") : formatMinutes(gapMin, lang)}>
          {(close) => <TimeChoice options={GAPS.map((g) => ({ value: g, label: g === 0 ? t("notif.gapNone") : formatMinutes(g, lang) }))} value={gapMin} max={720} onChange={(v) => { ctl.update({ notif: { ...st.notif, exitGapMin: v ?? 0 } }); close(); }} />}
        </ValueRow>
        <ValueRow title={t("notif.secRemind")} sub={t("notif.remindShort")} valueLabel={remindMin === 0 ? t("notif.remindOff") : formatMinutes(remindMin, lang)}>
          {(close) => <TimeChoice options={REMINDERS.map((g) => ({ value: g, label: g === 0 ? t("notif.remindOff") : formatMinutes(g, lang) }))} value={remindMin} max={240} onChange={(v) => { ctl.update({ notif: { ...st.notif, reminderMin: v ?? 0 } }); close(); }} />}
        </ValueRow>
        <Text style={[T.small, { marginTop: 4 }]}>{t("notif.remindSub")}</Text>
      </Card>
      <SectionLabel>{t("notif.grpEnd")}</SectionLabel>
      <Card>
        {([["soon", "notif.soon", "notif.soonSub"], ["move", "notif.move", "notif.moveSub"]] as const).map(([key, title, sub], i) => (
          <View key={key}>
            <Row first={i === 0}>
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{t(title)}</Text>
                <Text style={T.mut}>{t(sub)}</Text>
              </View>
              <Toggle value={st.notif[key]} onChange={(v) => ctl.update({ notif: { ...st.notif, [key]: v } })} label={t(title)} />
            </Row>
            {key === "soon" && st.notif.soon && (
              <ValueRow first title={t("notif.soonBefore")} valueLabel={formatMinutes(st.notif.soonMinutes, lang)}>
                {(close) => <TimeChoice options={[5, 15, 30, 60].map((m) => ({ value: m, label: formatMinutes(m, lang) }))} value={st.notif.soonMinutes} max={720} onChange={(v) => { if (v) ctl.update({ notif: { ...st.notif, soonMinutes: v } }); close(); }} />}
              </ValueRow>
            )}
            {key === "move" && st.notif.move && (
              <>
                <ValueRow first title={t("notif.cleanEve")} sub={t("notif.cleanEveSub")} valueLabel={eveMin === null ? t("notif.off") : formatClock(eveMin)}>
                  {(close) => <ClockChoice value={eveMin} onChange={(v) => { ctl.update({ notif: { ...st.notif, cleanEveMin: v } }); close(); }} />}
                </ValueRow>
                <ValueRow title={t("notif.cleanAhead")} sub={t("notif.cleanAheadSub")} valueLabel={aheadMin === 0 ? t("notif.off") : formatMinutes(aheadMin, lang)}>
                  {(close) => <TimeChoice options={[0, 360, 720, 1440].map((m) => ({ value: m, label: m === 0 ? t("notif.off") : formatMinutes(m, lang) }))} value={aheadMin} max={1440} onChange={(v) => { ctl.update({ notif: { ...st.notif, cleanAheadMin: v ?? 0 } }); close(); }} />}
                </ValueRow>
                <ValueRow title={t("notif.cleanBefore")} sub={t("notif.cleanBeforeSub")} valueLabel={beforeMin === 0 ? t("notif.off") : formatMinutes(beforeMin, lang)}>
                  {(close) => <TimeChoice options={[0, 30, 60, 120].map((m) => ({ value: m, label: m === 0 ? t("notif.off") : formatMinutes(m, lang) }))} value={beforeMin} max={720} onChange={(v) => { ctl.update({ notif: { ...st.notif, cleanBeforeMin: v ?? 0 } }); close(); }} />}
                </ValueRow>
              </>
            )}
          </View>
        ))}
      </Card>
      <Text style={[T.small, { textAlign: "center", paddingVertical: 14 }]} onPress={tapVersion}>{t("about.version", { v: appVersion() })}</Text>
      </Screen>
    );

  if (view === "app")
    return (
      <Screen top={topFor(t("prof.appTitle"))}>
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
      </Card>

      </Screen>
    );

  if (view === "acct")
    return (
      <Screen top={topFor(t("prof.acctTitle"))}>
        {st.email ? (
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
              <LinkBtn label={t("email.change")} onPress={() => { setOkNote(null); setChangingEmail(true); }} />
              <LinkBtn label={st.hasPassword ? t("pw.change") : t("pw.add")} onPress={() => { setOkNote(null); setSettingPw(true); }} />
            </>
          )}
        </Card>
      ) : null}
        {msgs}
        <Card>
          <NavRow first icon="download" title={t("account.download")} sub={t("account.downloadSub")} onPress={downloadData} />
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

  return (
    <Screen top={<TopBar title={t("prof.title")} onBack={ctl.back} />}>
      {BACKEND && !st.email ? (
        <Card>
          <Text style={T.h3}>{t("prof.login")}</Text>
          <Text style={T.mut}>{t("prof.loginSub")}</Text>
          <Btn label={t("account.loginTitle")} variant="yellow" onPress={() => { setNote(null); setView("login"); }} />
        </Card>
      ) : BACKEND ? (
        <Card onPress={() => setView("acct")}>
          <Row first>
            <Badge text={st.email!.slice(0, 1).toUpperCase()} tone="yellow" />
            <View style={{ flex: 1 }}>
              <Text style={T.b} numberOfLines={1}>{st.email}</Text>
              <Text style={T.mut}>{t("prof.viewAccount")}</Text>
            </View>
            <Text style={{ fontSize: 22, color: C.mut }}>›</Text>
          </Row>
        </Card>
      ) : null}
      {msgs}
      <NotifOffCard />

      <SectionLabel>{t("prof.vehicles")}</SectionLabel>
      <Card>
        <NavRow first icon="car" title={t("account.cars")} sub={st.cars.length ? st.cars.map((c) => c.plate).join(", ") : t("prof.carsSub")} onPress={() => setView("cars")} />
      </Card>

      <SectionLabel>{t("pay2.chosen")}</SectionLabel>
      <Card>
        <OperatorPicker ctl={ctl} />
      </Card>

      <SectionLabel>{t("account.settings")}</SectionLabel>
      <Card>
        <NavRow first icon="bell" title={t("notif.title")} sub={t("prof.notifSub")} onPress={() => setView("notif")} />
        {st.email && <NavRow icon="user" title={t("prof.acctTitle")} sub={t("prof.acctSub")} onPress={() => setView("acct")} />}
        <NavRow icon="sliders" title={t("prof.appTitle")} sub={t("prof.appSub")} onPress={() => setView("app")} />
        {!BACKEND && <NavRow icon="download" title={t("account.download")} sub={t("account.downloadSub")} onPress={downloadData} />}
      </Card>

      <SectionLabel>{t("prof.help")}</SectionLabel>
      <Card>
        <NavRow first icon="help" title={t("prof.helpRow")} sub={t("prof.helpSub")} onPress={() => ctl.showTab("about")} />
        <NavRow icon="shield" title={t("prof.legal")} onPress={() => setView("privacy")} />
      </Card>

      {st.email ? (
        <Card style={{ marginTop: 18, backgroundColor: C.redSoft }}>
          <NavRow first danger icon="logout" title={t("account.logout")} onPress={() => setConfirmLogout(true)} />
        </Card>
      ) : !BACKEND ? (
        <Text style={{ color: C.red, fontWeight: "700", textAlign: "center", marginTop: 18 }} onPress={() => setView("acct")}>{t("account.deleteData")}</Text>
      ) : null}
      <ConfirmDialog visible={confirmLogout} title={t("prof.logoutTitle")} body={t("prof.logoutBody")} confirm={t("account.logout")} cancel={t("common.cancel")} onCancel={() => setConfirmLogout(false)} onConfirm={() => { setConfirmLogout(false); logout(); }} />
    </Screen>
  );
}
