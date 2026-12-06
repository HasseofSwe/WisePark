/** Konto → Om WisePark: feedback, integritetspolicy, villkor, version, källor. */
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { appVersion, sendFeedback, type FeedbackKind } from "../about";
import { BACKEND } from "../api";
import { legalDoc, LEGAL_UPDATED, SUPPORT_EMAIL } from "../legal";
import { Linking } from "react-native";
import { useT, type Key } from "../i18n";
import type { Ctl } from "../ctl";
import { Btn, C, Card, LinkBtn, Row, Screen, Segmented, T, TopBar } from "../ui/kit";
import { PLACEHOLDER, s as inputStyle } from "./styles";

type View_ = "main" | "privacy" | "terms" | "feedback";
const KINDS: FeedbackKind[] = ["idea", "bug", "wrong_answer", "other"];

export function About({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const [view, setView] = useState<View_>("main");
  const back = () => (view === "main" ? ctl.showTab("account") : setView("main"));

  if (view === "privacy" || view === "terms") {
    const doc = legalDoc(view, lang);
    return (
      <Screen top={<TopBar title={doc.title} onBack={back} />}>
        {doc.sections.map((sec) => (
          <Card key={sec.h}>
            <Text style={T.h3} accessibilityRole="header">{sec.h}</Text>
            {sec.p.map((p, i) => <Text key={i} style={[T.body, { marginTop: i ? 8 : 0 }]}>{p}</Text>)}
          </Card>
        ))}
        <Text style={[T.small, { textAlign: "center" }]}>{t("about.updated", { date: LEGAL_UPDATED })}</Text>
      </Screen>
    );
  }

  if (view === "feedback") return <Feedback onBack={back} email={ctl.st.email} />;

  const row = (label: Key, onPress: () => void, sub?: string, first?: boolean) => (
    <Row first={first} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text style={T.b}>{t(label)}</Text>
        {sub ? <Text style={T.mut}>{sub}</Text> : null}
      </View>
      <Text style={T.mut}>›</Text>
    </Row>
  );

  return (
    <Screen top={<TopBar title={t("about.title")} onBack={back} />}>
      <Card>
        {BACKEND && row("about.feedback", () => setView("feedback"), t("about.feedbackSub"), true)}
        {SUPPORT_EMAIL && row("about.mail", () => Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=WisePark%20${encodeURIComponent(appVersion())}`).catch(() => {}), SUPPORT_EMAIL, !BACKEND)}
        {row("about.privacy", () => setView("privacy"), undefined, !BACKEND && !SUPPORT_EMAIL)}
        {row("about.terms", () => setView("terms"))}
        {row("about.intro", () => ctl.update({ onboarded: false }), t("about.introSub"))}
      </Card>
      <Card>
        <Text style={T.h3}>{t("about.sources")}</Text>
        <Text style={T.mut}>{t("about.sourcesBody")}</Text>
      </Card>
      <Text style={[T.small, { textAlign: "center" }]} selectable>{t("about.version", { v: appVersion() })}</Text>
    </Screen>
  );
}

function Feedback({ onBack, email }: { onBack: () => void; email: string | null }) {
  const { t, lang } = useT();
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [msg, setMsg] = useState("");
  const [reply, setReply] = useState(email ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [note, setNote] = useState<string | null>(null);

  async function send() {
    setNote(null);
    if (!msg.trim()) return setNote(t("fb.empty"));
    const r = reply.trim();
    if (r && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r)) return setNote(t("account.badEmail"));
    setState("sending");
    try {
      await sendFeedback(kind, msg, r || null, lang);
      setState("sent");
    } catch {
      setState("error");
    }
  }

  return (
    <Screen top={<TopBar title={t("about.feedback")} onBack={onBack} />}>
      {state === "sent" ? (
        <Card>
          <Text style={T.h3}>{t("fb.thanks")}</Text>
          <Text style={T.mut}>{reply.trim() ? t("fb.thanksReply") : t("fb.thanksNoReply")}</Text>
          <Btn label={t("common.close")} onPress={onBack} />
        </Card>
      ) : (
        <Card>
          <Text style={T.b}>{t("fb.kind")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            {[KINDS.slice(0, 2), KINDS.slice(2)].map((pair, i) => (
              <View key={i} style={{ width: "100%" }}>
                <Segmented options={pair.map((k) => ({ id: k, label: t(`fb.${k}` as Key) }))} value={kind} onChange={setKind} />
              </View>
            ))}
          </View>
          <Text style={[T.small, { marginTop: 14 }]}>{t("fb.message")}</Text>
          <TextInput
            accessibilityLabel={t("fb.message")}
            style={[inputStyle.input, { marginTop: 4, minHeight: 130, textAlignVertical: "top" }]}
            placeholderTextColor={PLACEHOLDER}
            placeholder={t(kind === "bug" ? "fb.placeholderBug" : kind === "wrong_answer" ? "fb.placeholderWrong" : "fb.placeholder")}
            multiline
            maxLength={4000}
            value={msg}
            onChangeText={setMsg}
          />
          <Text style={[T.small, { marginTop: 12 }]}>{t("fb.replyTo")}</Text>
          <TextInput accessibilityLabel={t("fb.replyTo")} style={[inputStyle.input, { marginTop: 4 }]} placeholderTextColor={PLACEHOLDER} placeholder={t("account.emailPlaceholder")} keyboardType="email-address" autoCapitalize="none" value={reply} onChangeText={setReply} />
          <Text style={[T.small, { marginTop: 6 }]}>{t("fb.privacy")}</Text>
          {SUPPORT_EMAIL && <Text style={[T.small, { marginTop: 4 }]}>{t("fb.orMail", { email: SUPPORT_EMAIL })}</Text>}
          {note && <Text style={[T.body, { color: C.red, marginTop: 8 }]}>{note}</Text>}
          {state === "error" && <Text style={[T.body, { color: C.red, marginTop: 8 }]}>{t("fb.failed")}</Text>}
          <Btn label={state === "sending" ? t("fb.sending") : t("fb.send")} variant="yellow" onPress={send} disabled={state === "sending"} />
          <LinkBtn label={t("common.cancel")} color={C.mut} onPress={onBack} />
        </Card>
      )}
    </Screen>
  );
}
