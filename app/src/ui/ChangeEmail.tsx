/** Konto (inloggad): Byt e-postadress, with code from the email. */
import { useState } from "react";
import { Text, TextInput } from "react-native";
import { confirmEmailChange, requestEmailChange } from "../email-change";
import { useT } from "../i18n";
import { PLACEHOLDER, s as inputStyle } from "../screens/styles";
import { Btn, C, LinkBtn, T } from "./kit";

export function ChangeEmail({ current, onDone, onCancel }: { current: string; onDone: (email: string) => void; onCancel: () => void }) {
  const { t, lang } = useT();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  /** Which address the next code is from. */
  const [step, setStep] = useState<"type" | "new" | "old">("type");
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const addr = email.trim().toLowerCase();

  async function go() {
    setNote(null);
    if (step === "type") {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return setNote(t("account.badEmail"));
      if (addr === current.toLowerCase()) return setNote(t("email.same"));
    }
    setWorking(true);
    try {
      if (step === "type") {
        await requestEmailChange(addr, lang);
        setStep("new");
      } else {
        const r = await confirmEmailChange(step === "new" ? addr : current, code.replace(/\s/g, ""), addr);
        setCode("");
        if (r === "done") return onDone(addr);
        setStep(step === "new" ? "old" : "new");
        setNote(t("email.needOther", { email: step === "new" ? current : addr }));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setNote(/already|registered|exists/i.test(msg) ? t("email.taken") : /rate|seconds/i.test(msg) ? t("account.wait") : step !== "type" && /expired|invalid|token/i.test(msg) ? t("account.badCode") : t("account.failed"));
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <Text style={[T.small, { marginTop: 12 }]}>{t("email.newLabel")}</Text>
      <TextInput accessibilityLabel={t("email.newLabel")} style={[inputStyle.input, { marginTop: 4 }]} placeholderTextColor={PLACEHOLDER} placeholder={t("account.emailPlaceholder")} keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} editable={step === "type"} />
      {step !== "type" && (
        <>
          <Text style={[T.small, { marginTop: 12 }]}>{t("email.codeFrom", { email: step === "new" ? addr : current })}</Text>
          <TextInput accessibilityLabel={t("account.codePlaceholder")} style={[inputStyle.input, { marginTop: 4, fontSize: 22, letterSpacing: 6, textAlign: "center" }]} placeholderTextColor={PLACEHOLDER} placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" value={code} onChangeText={setCode} />
        </>
      )}
      {note && <Text style={[T.body, { color: C.red, marginTop: 8 }]}>{note}</Text>}
      <Btn label={step === "type" ? t("account.sendCode") : t("email.confirm")} onPress={go} disabled={working} />
      <LinkBtn label={t("common.cancel")} color={C.mut} onPress={onCancel} />
    </>
  );
}
