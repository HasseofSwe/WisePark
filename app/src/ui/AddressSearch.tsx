import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from "react-native";
import * as Location from "expo-location";
import { shouldSuggest, SUGGEST_DEBOUNCE_MS, type AddressSuggestion } from "../../../packages/core/src/index.ts";
import { suggestAddresses } from "../address-api";
import { useT } from "../i18n";
import { C, T, themed } from "./kit";
import { PLACEHOLDER, s as inputStyle } from "../screens/styles";

/**
 * Address field with suggestions while typing. Tap a suggestion to jump the map there.
 * "Sök" still works: first suggestion, else the phone's geocoder.
 */
export function AddressSearch({ near, onFound, style }: {
  near?: { lat: number; lng: number } | null;
  onFound: (lat: number, lng: number) => void;
  style?: ViewStyle;
}) {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const [list, setList] = useState<AddressSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const picked = useRef<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    setNotFound(false);
    setFailed(null);
    if (!shouldSuggest(query) || query === picked.current) { setList([]); setBusy(false); return; }
    const my = ++seq.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      const r = await suggestAddresses(query, near ?? undefined);
      if (my !== seq.current) return;
      setList(r.items);
      setFailed(r.items.length ? null : r.error ?? "none");
      setBusy(false);
    }, SUGGEST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (a: AddressSuggestion) => {
    const text = a.title;
    picked.current = text;
    setQuery(text);
    setList([]);
    onFound(a.lat, a.lng);
  };

  const search = async () => {
    if (list[0]) return choose(list[0]);
    setNotFound(false);
    if (Platform.OS === "web") return setNotFound(true);
    try {
      const [r] = await Location.geocodeAsync(/stockholm/i.test(query) ? query : `${query}, Stockholm`);
      if (!r) return setNotFound(true);
      onFound(r.latitude, r.longitude);
    } catch {
      setNotFound(true);
    }
  };

  return (
    <View style={style}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput
          style={[inputStyle.input, { flex: 1 }]}
          placeholderTextColor={PLACEHOLDER} placeholder={t("pick.placeholder")}
          value={query}
          onChangeText={(q) => { picked.current = null; setQuery(q); }}
          onSubmitEditing={search}
          returnKeyType="search"
          autoCorrect={false}
        />
        <Pressable onPress={search} style={st.searchBtn} accessibilityRole="button">
          <Text style={{ color: C.blue, fontWeight: "800" }}>{t("pick.search")}</Text>
        </Pressable>
      </View>
      {(list.length > 0 || (busy && shouldSuggest(query))) && (
        <View style={st.list}>
          {list.length === 0 && <ActivityIndicator style={{ padding: 12 }} color={C.blue} />}
          {list.map((a, i) => (
            <Pressable
              key={`${a.title}-${a.lat}-${a.lng}`}
              onPress={() => choose(a)}
              style={({ pressed }) => [st.item, i > 0 && st.sep, pressed && { backgroundColor: C.blueSoft }]}
              accessibilityRole="button"
            >
              <Text style={st.pin}>●</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: "700", color: C.navy }} numberOfLines={1}>{a.title}</Text>
                {!!a.sub && <Text style={T.small} numberOfLines={1}>{a.sub}</Text>}
              </View>
            </Pressable>
          ))}
        </View>
      )}
      {!busy && failed && !notFound && (
        <Text style={[T.small, { marginTop: 6 }]}>
          {failed === "none" ? t("pick.noSuggest") : `${t("pick.suggestFailed")} (${failed})`}
        </Text>
      )}
      {notFound && <Text style={[T.small, { color: C.red, marginTop: 6 }]}>{t("pick.notFound")}</Text>}
    </View>
  );
}

const st = themed(() => StyleSheet.create({
  searchBtn: { paddingHorizontal: 14, justifyContent: "center", borderRadius: 14, borderWidth: 2, borderColor: C.blue },
  list: { marginTop: 6, backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, overflow: "hidden" },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  sep: { borderTopWidth: 1, borderTopColor: C.line },
  pin: { color: C.blue, fontSize: 12 },
}));
