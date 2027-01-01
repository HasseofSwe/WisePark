import type React from "react";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from "react-native";
import * as Location from "expo-location";
import { exactAddress, numberMissing, shouldSuggest, splitHouseNumber, SUGGEST_DEBOUNCE_MS, type AddressSuggestion } from "../../../packages/core/src/index.ts";
import { suggestAddresses } from "../address-api";
import { useT } from "../i18n";
import { C, Icon, T, themed } from "./kit";
import { PLACEHOLDER, s as inputStyle } from "../screens/styles";

/**
 * Address field with suggestions while typing. Tap a suggestion to jump the map there.
 * Tapping a bare street fills "Gatan " and keeps the keyboard open for the number;
 * typing a number that matches one address picks it by itself and shows "✓ Gatan 20".
 * "Sök" still works: first suggestion, else the phone's geocoder.
 */
export function AddressSearch({ near, onFound, onActive, style, fill, bar }: {
  /** Sökfält i appens huvudform: förstoringsglas, ingen Sök-knapp. */
  bar?: boolean;
  /** True while the field has focus or suggestions are showing (the keyboard/list covers the map). */
  onActive?: (active: boolean) => void;
  near?: { lat: number; lng: number } | null;
  onFound: (lat: number, lng: number, picked?: AddressSuggestion) => void;
  style?: ViewStyle;
  /** The address of the place picked some other way (pin on the map): written into the field, replacing the typed text. null = leave the field alone. */
  fill?: string | null;
}) {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const [list, setList] = useState<AddressSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [chosen, setChosen] = useState<AddressSuggestion | null>(null);
  const picked = useRef<string | null>(null);
  const seq = useRef(0);
  const foundAt = useRef(0);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const open = focused || list.length > 0 || busy;
  useEffect(() => { onActive?.(open); }, [open]);
  useEffect(() => () => onActive?.(false), []);

  useEffect(() => {
    // Right after the user picked an address here, the reverse geocoder may name the neighbour house: keep what they picked.
    if (!fill || fill === picked.current || Date.now() - foundAt.current < 4000) return;
    picked.current = fill;
    setQuery(fill);
    setList([]);
    setChosen(null);
  }, [fill]);

  useEffect(() => {
    setNotFound(false);
    setFailed(null);
    if (!shouldSuggest(query) || query === picked.current) { setList([]); setBusy(false); return; }
    const my = ++seq.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      const r = await suggestAddresses(query, near ?? undefined);
      if (my !== seq.current) return;
      setBusy(false);
      setFailed(r.items.length ? null : r.error ?? "none");
      // "Hornsgatan 20" with one exact hit: pick it straight away, keep the text as typed.
      const exact = exactAddress(r.items, query);
      if (exact) {
        picked.current = query;
        setList([]);
        setChosen(exact);
        foundAt.current = Date.now();
        onFound(exact.lat, exact.lng, exact);
        return;
      }
      setList(r.items);
    }, SUGGEST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (a: AddressSuggestion) => {
    // A bare street: fill "Gatan " and keep typing, so the number goes straight after it.
    const bare = !a.housenumber && !/\d/.test(a.title);
    const text = bare ? `${a.title} ` : a.title;
    picked.current = text;
    setQuery(text);
    setList([]);
    setChosen(a);
    foundAt.current = Date.now();
    onFound(a.lat, a.lng, a);
    if (bare) setTimeout(() => input.current?.focus(), 50);
  };

  const search = async () => {
    if (list[0]) return choose(list[0]);
    setNotFound(false);
    if (Platform.OS === "web") return setNotFound(true);
    try {
      const [r] = await Location.geocodeAsync(/stockholm/i.test(query) ? query : `${query}, Stockholm`);
      if (!r) return setNotFound(true);
      setChosen({ title: query.trim(), sub: "", lat: r.latitude, lng: r.longitude });
      foundAt.current = Date.now();
      onFound(r.latitude, r.longitude);
    } catch {
      setNotFound(true);
    }
  };

  return (
    <View style={style}>
      <View style={bar ? st.barRow : { flexDirection: "row", gap: 8 }}>
        {bar && <Icon name="search" color={C.mut} size={22} />}
        <TextInput
          ref={input}
          style={bar ? st.barInput : [inputStyle.input, { flex: 1, minWidth: 0 }]}
          placeholderTextColor={PLACEHOLDER} placeholder={bar ? t("home.search") : t("pick.placeholder")}
          value={query}
          onChangeText={(q) => { picked.current = null; setQuery(q); if (chosen?.housenumber || splitHouseNumber(q)) setChosen(null); }}
          onSubmitEditing={search}
          returnKeyType="search"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoCorrect={false}
        />
        {!bar && (
          <Pressable onPress={search} style={st.searchBtn} accessibilityRole="button">
            <Text style={{ color: C.blue, fontWeight: "800" }}>{t("pick.search")}</Text>
          </Pressable>
        )}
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
      {chosen && list.length === 0 && (
        chosen.housenumber || /\d/.test(chosen.title) ? (
          <View style={st.chosen} accessibilityLiveRegion="polite">
            <Text style={{ color: C.green, fontWeight: "900", fontSize: 16 }}>✓</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: C.navy }} numberOfLines={1}>{chosen.title}</Text>
              <Text style={T.small} numberOfLines={1}>{[chosen.sub, t("pick.pinThere")].filter(Boolean).join(" · ")}</Text>
            </View>
          </View>
        ) : (
          <Text style={[T.small, { marginTop: 6 }]}>{t("pick.addNumber", { street: chosen.title })}</Text>
        )
      )}
      {!busy && list.length > 0 && numberMissing(list, query) && (
        <Text style={[T.small, { color: C.warnText, marginTop: 6 }]}>{t("pick.numberMissing", { address: query.trim() })}</Text>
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
  barRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.card },
  barInput: { flex: 1, minWidth: 0, fontSize: 16, color: C.navy, paddingVertical: 12, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null) },
  searchBtn: { paddingHorizontal: 14, justifyContent: "center", borderRadius: 14, borderWidth: 2, borderColor: C.blue },
  list: { marginTop: 6, backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, overflow: "hidden" },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  sep: { borderTopWidth: 1, borderTopColor: C.line },
  pin: { color: C.blue, fontSize: 12 },
  chosen: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.greenSoft },
}));
