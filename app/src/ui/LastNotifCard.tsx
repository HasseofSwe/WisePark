/** "Senaste notisen": what the latest notification said and when it came. */
import { useCallback, useEffect, useState } from "react";
import { AppState, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useT } from "../i18n";
import { whenText } from "../answer";
import { load, loadUnseen, markSeen, syncPresented, watchNotifications, type LastNotif } from "../lastnotif";
import { C, Card, T } from "./kit";

function useLastNotif(unseenOnly: boolean): [LastNotif | null, () => void] {
  const [n, setN] = useState<LastNotif | null>(null);
  const refresh = useCallback(async () => {
    await syncPresented(); // does nothing on web
    setN(await (unseenOnly ? loadUnseen() : load()));
  }, [unseenOnly]);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", (x) => { if (x === "active") refresh(); });
    const stop = watchNotifications(refresh);
    return () => { sub.remove(); stop(); };
  }, [refresh]);
  return [n, () => { if (n) markSeen(n).then(() => setN(null)); }];
}

/** One thin line on the map (title + time) until the user closes it; tap it to read the whole text. Hidden when the window is very low (keyboard). */
export function LastNotifBanner({ flow }: { flow?: boolean } = {}) {
  const { t, lang } = useT();
  const { height } = useWindowDimensions();
  const [n, dismiss] = useLastNotif(true);
  const [open, setOpen] = useState(false);
  if (!n || height < 500) return null;
  return (
    <View style={{ ...(flow ? { marginTop: 6, marginHorizontal: 2 } : { position: "absolute", top: 180, left: 14, right: 14 }), zIndex: 19, backgroundColor: C.card, borderRadius: 14, borderWidth: 2, borderColor: C.blue, paddingVertical: 6, paddingLeft: 12, paddingRight: 8, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={t("lastNotif.title")} style={{ flex: 1 }}>
        <Text style={T.small} numberOfLines={1}>{t("lastNotif.title")} · {whenText(lang, t, n.at)}</Text>
        <Text style={{ fontSize: 14, fontWeight: "800", color: C.navy }} numberOfLines={open ? 6 : 1}>{[n.title, open ? n.body : ""].filter(Boolean).join(open ? "\n" : "")}</Text>
      </Pressable>
      <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel={t("lastNotif.close")} hitSlop={12}>
        <Text style={{ fontSize: 20, color: C.mut, fontWeight: "800" }}>✕</Text>
      </Pressable>
    </View>
  );
}

/** Card on the Notiser page: always shows the latest one. */
export function LastNotifCard() {
  const { t, lang } = useT();
  const [n] = useLastNotif(false);
  return (
    <Card>
      <Text style={T.h3}>{t("lastNotif.title")}</Text>
      {n ? (
        <>
          <Text style={T.small}>{whenText(lang, t, n.at)}</Text>
          {!!n.title && <Text style={T.body}>{n.title}</Text>}
          {!!n.body && <Text style={T.mut}>{n.body}</Text>}
        </>
      ) : <Text style={T.mut}>{t("lastNotif.none")}</Text>}
    </Card>
  );
}
