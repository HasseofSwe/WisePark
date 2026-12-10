/** "Vad kör du?" + permits. Used in the intro and per car under Konto. */
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { BOENDE_CITIES, boendeCityOf, VEHICLE_KINDS, type VehicleKind } from "../../../packages/core/src/index.ts";
import { useT, type Key, type T as TFn } from "../i18n";
import type { Car } from "../store";
import { C, T, Toggle } from "./kit";

type Value = Pick<Car, "vehicle" | "prh" | "boende">;
const ICON: Record<VehicleKind, string> = { personbil: "🚗", elbil: "🔌", lastbil: "🚚", motorcykel: "🏍️" };

function Tile({ on, label, onPress, big }: { on: boolean; label: string; onPress: () => void; big?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{ width: "47%", minHeight: big ? 72 : 40, paddingHorizontal: 10, borderRadius: 16, borderWidth: 2, borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.field, alignItems: "center", justifyContent: "center" }}
    >
      {big && <Text style={{ fontSize: 24 }}>{big}</Text>}
      <Text style={{ fontWeight: "800", fontSize: big ? 16 : 14, color: C.navy }}>{label}</Text>
    </Pressable>
  );
}

export function VehicleForm({ value, onChange }: { value: Value; onChange: (v: Value) => void }) {
  const { t } = useT();
  const vehicle = value.vehicle ?? "personbil";
  const boendeOn = value.boende !== undefined && value.boende !== null;
  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {VEHICLE_KINDS.map((k) => <Tile key={k} big={ICON[k]} on={vehicle === k} label={t(`veh.${k}` as Key)} onPress={() => onChange({ ...value, vehicle: k })} />)}
      </View>
      <Text style={[T.b, { marginTop: 16 }]}>{t("veh.permits")}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
        <Text style={[T.body, { flex: 1 }]}>{t("veh.prh")}</Text>
        <Toggle value={!!value.prh} onChange={(v) => onChange({ ...value, prh: v })} label={t("veh.prh")} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
        <Text style={[T.body, { flex: 1 }]}>{t("veh.boende")}</Text>
        <Toggle value={boendeOn} onChange={(v) => onChange({ ...value, boende: v ? "" : null })} label={t("veh.boende")} />
      </View>
      {boendeOn && <BoendePicker value={value.boende ?? ""} onChange={(b) => onChange({ ...value, boende: b })} />}
    </View>
  );
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 2, borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.field }}>
      <Text style={{ fontWeight: "700", color: C.navy }}>{label}</Text>
    </Pressable>
  );
}

/** Stad -> område. Cities without data take free text; Stockholm has a searchable list. */
function BoendePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  const [city, setCity] = useState<string | null>(boendeCityOf(value));
  const [q, setQ] = useState("");
  const c = BOENDE_CITIES.find((x) => x.id === city);
  const inputStyle = { borderWidth: 2, borderColor: C.border, backgroundColor: C.field, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.navy } as const;
  const list = c ? c.areas.filter((a) => a.toLowerCase().includes(q.trim().toLowerCase())) : [];
  return (
    <View>
      <Text style={[T.mut, { marginBottom: 8 }]}>{t("veh.boendeCity")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {BOENDE_CITIES.map((x) => <Chip key={x.id} on={city === x.id} label={x.id === "other" ? t("veh.boendeOtherCity") : x.name} onPress={() => { setCity(x.id); setQ(""); if (boendeCityOf(value) !== x.id) onChange(x.hasData || x.id === "other" ? "" : x.name); }} />)}
      </View>
      {c?.hasData && (
        <>
          <Text style={[T.mut, { marginTop: 12, marginBottom: 6 }]}>{t("veh.boendeArea")}</Text>
          <TextInput value={q} onChangeText={setQ} placeholder={t("veh.boendeSearch")} accessibilityLabel={t("veh.boendeSearch")} style={inputStyle} />
          <ScrollView style={{ maxHeight: 190, marginTop: 8 }} nestedScrollEnabled>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {list.map((a) => <Chip key={a} on={value === a} label={a} onPress={() => onChange(a)} />)}
              {!list.length && <Text style={T.small}>{t("veh.boendeNoHit")}</Text>}
            </View>
          </ScrollView>
        </>
      )}
      {c && !c.hasData && (
        <>
          <Text style={[T.mut, { marginTop: 12, marginBottom: 6 }]}>{t("veh.boendeOther")}</Text>
          <TextInput value={value} onChangeText={onChange} placeholder={t("veh.boendeOtherPh")} accessibilityLabel={t("veh.boendeOther")} style={inputStyle} />
          <Text style={[T.small, { marginTop: 6 }]}>{t("veh.boendeOtherNote")}</Text>
        </>
      )}
    </View>
  );
}

/** "Personbil · PRH · Boende Södermalm" */
export function vehicleSummary(c: Value, t: TFn): string {
  return [t(`veh.${c.vehicle ?? "personbil"}` as Key), c.prh ? t("veh.prhShort") : null, c.boende ? t("veh.boendeShort", { area: c.boende }) : null].filter(Boolean).join(" · ");
}
