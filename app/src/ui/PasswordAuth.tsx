/**
 * Konto (utloggad): Logga in / Skapa konto with email + password, Glömt lösenord.
 * The code login stays as "Logga in med kod i stället".
 * Konto (inloggad): SetPassword = Byt / Skapa lösenord.
 */
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { authErrorKind, passwordProblem, PASSWORD_MIN, type AuthErrorKind } from "../../../packages/core/src/index.ts";
import { finishPasswordReset, finishSignUp, sendPasswordReset, setPassword, signInWithPassword, startSignUp } from "../password";
import { useT } from "../i18n";
import { clearSavedLogin, loadSavedLogin, saveLogin } from "../saved-login";
import { PLACEHOLDER, s as inputStyle } from "../screens/styles";
import { Btn, C, LinkBtn, Segmented, T } from "./kit";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Password field with Visa / Dölj. */
export function PasswordField({ label, value, onChange, isNew }: { label: string; value: string; onChange: (v: string) => void; isNew?: boolean }) {
  const { t } = useT();
  const [show, setShow] = useState(false);
  return (
    <>
      <Text style={[T.small, { marginTop: 12 }]}>{label}</Text>
      <View style={{ marginTop: 4, justifyContent: "center" }}>
        <TextInput
          accessibilityLabel={label}
          style={[inputStyle.input, { paddingRight: 70 }]}
          placeholderTextColor={PLACEHOLDER}
          placeholder={isNew ? t("pw.newPlaceholder", { n: PASSWORD_MIN }) : ""}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType={isNew ? "newPassword" : "password"}
          autoComplete={isNew ? "new-password" : "current-password"}
          value={value}
          onChangeText={onChange}
        />
        <Pressable onPress={() => setShow(!show)} accessibilityRole="button" style={{ position: "absolute", right: 12, padding: 6 }} hitSlop={8}>
          <Text style={{ color: C.blue, fontWeight: "700" }}>{show ? t("pw.hide") : t("pw.show")}</Text>
        </Pressable>
      </View>
    </>
  );
}

function CodeField({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint: string }) {
  const { t } = useT();
  return (
    <>
      <Text style={[T.small, { marginTop: 12 }]}>{t("account.codePlaceholder")}</Text>
      <TextInput accessibilityLabel={t("account.codePlaceholder")} style={[inputStyle.input, { marginTop: 4, fontSize: 22, letterSpacing: 6, textAlign: "center" }]} placeholderTextColor={PLACEHOLDER} placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus value={value} onChangeText={onChange} />
      <Text style={[T.small, { marginTop: 6 }]}>{hint}</Text>
    </>
  );
}

function useErrText() {
  const { t } = useT();
  return (kind: AuthErrorKind | "short" | "spaces" | "badEmail") =>
    ({
      wrongLogin: t("pw.wrongLogin"),
      taken: t("pw.taken"),
      weak: t("pw.weak"),
      samePassword: t("pw.same"),
      badCode: t("account.badCode"),
      wait: t("account.wait"),
      failed: t("account.failed"),
      short: t("pw.short", { n: PASSWORD_MIN }),
      spaces: t("pw.spaces"),
      badEmail: t("account.badEmail"),
    })[kind];
}

type Step = "form" | "signupCode" | "forgot" | "forgotCode";

export function PasswordAuth({ onSignedIn, onUseCode, onCancel }: { onSignedIn: (email: string) => Promise<void> | void; onUseCode: () => void; onCancel: () => void }) {
  const { t, lang } = useT();
  const err = useErrText();
  const [tab, setTab] = useState<"login" | "signup">("login");
  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [code, setCode] = useState("");
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [okNote, setOkNote] = useState<string | null>(null);
  /** "Spara lösenord": fylls i från telefonens krypterade förråd när rutan var ibockad förra gången. */
  const [remember, setRemember] = useState(false);
  useEffect(() => {
    loadSavedLogin().then((v) => { if (v) { setEmail(v.email); setPw(v.password); setRemember(true); } });
  }, []);
  const addr = email.trim().toLowerCase();
  const cleanCode = code.replace(/\s/g, "");

  async function run(fn: () => Promise<void>) {
    setNote(null);
    setOkNote(null);
    setWorking(true);
    try {
      await fn();
    } catch (e) {
      const kind = authErrorKind(e as { code?: string; message?: string });
      // "taken" on Skapa konto: offer Logga in instead.
      if (kind === "taken") { setTab("login"); setStep("form"); }
      setNote(err(kind));
    } finally {
      setWorking(false);
    }
  }

  function submit() {
    if (!EMAIL_RE.test(addr)) return setNote(err("badEmail"));
    if (step === "form" && tab === "login") {
      if (!pw) return setNote(t("pw.enter"));
      return run(async () => {
        const who = await signInWithPassword(addr, pw);
        if (remember) await saveLogin({ email: addr, password: pw }); else await clearSavedLogin();
        await onSignedIn(who);
      });
    }
    if (step === "form" && tab === "signup") {
      const p = passwordProblem(pw);
      if (p) return setNote(err(p));
      return run(async () => { await startSignUp(addr, lang); setStep("signupCode"); });
    }
    if (step === "signupCode") return run(async () => onSignedIn(await finishSignUp(addr, cleanCode, pw)));
    if (step === "forgot") return run(async () => { await sendPasswordReset(addr); setPw(""); setStep("forgotCode"); });
    // forgotCode
    const p = passwordProblem(pw);
    if (p) return setNote(err(p));
    return run(async () => onSignedIn(await finishPasswordReset(addr, cleanCode, pw)));
  }

  function resend() {
    if (step === "signupCode") return run(async () => { await startSignUp(addr, lang); setOkNote(t("account.codeResent")); });
    return run(async () => { await sendPasswordReset(addr); setOkNote(t("account.codeResent")); });
  }

  const back = () => { setStep("form"); setCode(""); setNote(null); setOkNote(null); };
  const button = { form: tab === "login" ? t("pw.login") : t("pw.create"), signupCode: t("pw.confirmCreate"), forgot: t("pw.sendReset"), forgotCode: t("pw.saveNew") }[step];

  return (
    <>
      {step === "form" && (
        <View style={{ marginTop: 12 }}>
          <Segmented options={[{ id: "login", label: t("pw.tabLogin") }, { id: "signup", label: t("pw.tabSignup") }]} value={tab} onChange={(v: "login" | "signup") => { setTab(v); setNote(null); }} />
        </View>
      )}
      {step === "forgot" && <Text style={[T.h3, { marginTop: 12 }]}>{t("pw.forgotTitle")}</Text>}
      {step === "forgot" && <Text style={T.mut}>{t("pw.forgotBody")}</Text>}
      <Text style={[T.small, { marginTop: 12 }]}>{t("account.emailLabel")}</Text>
      <TextInput accessibilityLabel={t("account.emailLabel")} style={[inputStyle.input, { marginTop: 4 }]} placeholderTextColor={PLACEHOLDER} placeholder={t("account.emailPlaceholder")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" value={email} onChangeText={setEmail} editable={step === "form" || step === "forgot"} />
      {step === "form" && <PasswordField label={t("pw.label")} value={pw} onChange={setPw} isNew={tab === "signup"} />}
      {step === "form" && tab === "login" && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
        <Pressable onPress={() => setRemember(!remember)} accessibilityRole="checkbox" accessibilityState={{ checked: remember }} accessibilityLabel={t("pw.remember")} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 }}>
          <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: remember ? C.blue : C.border, backgroundColor: remember ? C.blue : C.field, alignItems: "center", justifyContent: "center" }}>
            {remember && <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16, lineHeight: 20 }}>✓</Text>}
          </View>
          <Text style={[T.b, { flex: 1 }]}>{t("pw.remember")}</Text>
        </Pressable>
        <Pressable onPress={() => { setStep("forgot"); setNote(null); }} accessibilityRole="button" hitSlop={6} style={{ minHeight: 48, justifyContent: "center" }}>
          <Text style={{ color: C.blue, fontWeight: "700", fontSize: 15 }}>{t("pw.forgot")}</Text>
        </Pressable>
        </View>
      )}
      {step === "signupCode" && <CodeField value={code} onChange={setCode} hint={t("pw.signupCodeSent", { email: addr })} />}
      {step === "forgotCode" && <CodeField value={code} onChange={setCode} hint={t("pw.resetCodeSent", { email: addr })} />}
      {step === "forgotCode" && <PasswordField label={t("pw.newLabel")} value={pw} onChange={setPw} isNew />}
      {step === "form" && tab === "signup" && <Text style={[T.small, { marginTop: 6 }]}>{t("pw.signupHint")}</Text>}
      {note && <Text style={[T.body, { color: C.red, marginTop: 8 }]}>{note}</Text>}
      {okNote && <Text style={[T.body, { color: C.green, marginTop: 8 }]}>{okNote}</Text>}
      <Btn label={button} onPress={submit} disabled={working} />
      {step === "form" && <LinkBtn label={t("pw.useCode")} onPress={onUseCode} />}
      {(step === "signupCode" || step === "forgotCode") && <LinkBtn label={t("account.resend")} onPress={resend} />}
      {step === "form" ? <LinkBtn label={t("common.cancel")} color={C.mut} onPress={onCancel} /> : <LinkBtn label={t("common.back")} color={C.mut} onPress={back} />}
    </>
  );
}

/** Konto (inloggad): Byt / Skapa lösenord. */
export function SetPassword({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const { t } = useT();
  const err = useErrText();
  const [pw, setPw] = useState("");
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function save() {
    const p = passwordProblem(pw);
    if (p) return setNote(err(p));
    setNote(null);
    setWorking(true);
    try {
      await setPassword(pw);
      onDone();
    } catch (e) {
      const kind = authErrorKind(e as { code?: string; message?: string });
      setNote(/reauth/i.test(String((e as Error)?.message)) ? t("pw.reauth") : err(kind));
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <PasswordField label={t("pw.newLabel")} value={pw} onChange={setPw} isNew />
      {note && <Text style={[T.body, { color: C.red, marginTop: 8 }]}>{note}</Text>}
      <Btn label={t("pw.saveNew")} onPress={save} disabled={working} />
      <LinkBtn label={t("common.cancel")} color={C.mut} onPress={onCancel} />
    </>
  );
}
