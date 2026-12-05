import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useT, type Key } from "../i18n";
import { Btn, C, T } from "./kit";

export type HelpTopic = "home" | "zone" | "active" | "sign" | "places" | "spacing" | "car" | "ar" | "pdisc" | "season" | "notif" | "operator" | "account";

/** Round "?" top right. Tap to read what the feature does, in plain words. */
export function HelpButton({ topic, light }: { topic: HelpTopic; light?: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const title = t(`help.${topic}.title` as Key);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[st.btn, light && st.btnLight]} accessibilityRole="button" accessibilityLabel={title} hitSlop={8}>
        <Text style={[st.q, light && { color: C.navy }]}>?</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={st.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t("help.close")}>
          <Pressable style={st.sheet} onPress={() => {}}>
            <View style={st.grab} />
            <ScrollView style={{ maxHeight: 420 }}>
              <Text style={[T.h1, { marginBottom: 8 }]}>{title}</Text>
              <Text style={[T.body, { fontSize: 16, lineHeight: 23 }]}>{t(`help.${topic}.body` as Key)}</Text>
            </ScrollView>
            <Btn label={t("help.close")} variant="yellow" onPress={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  btn: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: C.blue, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  btnLight: { borderColor: C.navy },
  q: { color: C.blue, fontWeight: "900", fontSize: 17, marginTop: -1 },
  backdrop: { flex: 1, backgroundColor: "rgba(11,23,38,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 30 },
  grab: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: C.grey, marginBottom: 12 },
});
