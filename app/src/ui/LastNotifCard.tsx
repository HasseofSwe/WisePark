/** "Senaste notisen": what the latest notification said and when it came. */
import { useCallback, useEffect, useState } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import { useT } from "../i18n";
import { whenText } from "../answer";
import { load, loadUnseen, markSeen, syncPresented, watchNotifications, type LastNotif } from "../lastnotif";
import { C, Card, T } from "./kit";

function useLastNotif(unseenOnly: boolean): [LastNotif | null, () => void] {
  const [n, setN] = useState<LastNotif | null>(null);
  const refresh = useCallback(async () => {
    if (Platform.OS === "web") return;
    await syncPresented();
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

/** Banner on the map: shown until the user closes it. */
export function LastNotifBanner() {
  const { t, lang } = useT();
  const [n, dismiss] = useLastNotif(true);
  if (!n) return null;
  return (
    <Card style={{ position: "absolute", top: 184, left: 14, right: 14, zIndex: 19, borderWidth: 2, borderColor: C.blue }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={T.small}>{t("lastNotif.title")} · {whenText(lang, t, n.at)}</Text>
          {!!n.title && <Text style={T.h3}>{n.title}</Text>}
          {!!n.body && <Text style={T.mut}>{n.body}</Text>}
        </View>
        <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel={t("lastNotif.close")} hitSlop={12}>
          <Text style={{ fontSize: 20, color: C.mut, fontWeight: "800" }}>✕</Text>
        </Pressable>
      </View>
    </Card>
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
