/** "Vad kör du?" + permits. Used in the intro and per car under Konto. */
import { Pressable, Text, View } from "react-native";
import { BOENDE_AREAS, VEHICLE_KINDS, type VehicleKind } from "../../../packages/core/src/index.ts";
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
      accessibilityState={{ selected: on }} aria-selected={on}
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
      {boendeOn && (
        <>
          <Text style={[T.mut, { marginBottom: 8 }]}>{t("veh.boendeArea")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {BOENDE_AREAS.map((a) => {
              const on = value.boende === a;
              return (
                <Pressable key={a} onPress={() => onChange({ ...value, boende: a })} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
                  style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 2, borderColor: on ? C.blue : C.border, backgroundColor: on ? C.selected : C.field }}>
                  <Text style={{ fontWeight: "700", color: C.navy }}>{a}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}

/** "Personbil · PRH · Boende Södermalm" */
export function vehicleSummary(c: Value, t: TFn): string {
  return [t(`veh.${c.vehicle ?? "personbil"}` as Key), c.prh ? t("veh.prhShort") : null, c.boende ? t("veh.boendeShort", { area: c.boende }) : null].filter(Boolean).join(" · ");
}
