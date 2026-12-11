/** Asked only when the user first needs a car: "Jag har parkerat" or parking after a sign photo. */
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useT } from "../i18n";
import type { Ctl } from "../ctl";
import { Btn, C, Screen, T } from "../ui/kit";
import { VehicleForm } from "../ui/VehicleForm";
import type { VehicleInfo } from "../store";
import { PLACEHOLDER, s as inputStyle } from "./styles";

export function CarGate({ ctl, onDone, onCancel }: { ctl: Ctl; onDone: () => void; onCancel: () => void }) {
  const { t } = useT();
  const [plate, setPlate] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [veh, setVeh] = useState<VehicleInfo>({ vehicle: "personbil", prh: false, boende: null });
  const save = () => {
    const p = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{2,7}$/.test(p)) return setErr(t("err.plate"));
    const info = { ...veh, boende: veh.boende || null };
    const exists = ctl.st.cars.some((c) => c.plate === p);
    ctl.update({
      vehicleDefault: info,
      cars: exists ? ctl.st.cars.map((c) => (c.plate === p ? { ...c, ...info } : c)) : [...ctl.st.cars, { plate: p, ...info }],
      selectedPlate: p,
    });
    onDone();
  };
  return (
    <Screen>
      <Text style={[T.big, { marginTop: 24 }]}>{t("gate.title")}</Text>
      <Text style={[T.mut, { marginTop: 6, marginBottom: 16 }]}>{t("gate.sub")}</Text>
      <Text style={[T.small, { fontWeight: "700", marginBottom: 6 }]}>{t("account.plateLabel")}</Text>
      <TextInput
        accessibilityLabel={t("account.plateLabel")}
        style={[inputStyle.input, { fontSize: 24, letterSpacing: 3, textAlign: "center", fontWeight: "800" }]}
        placeholderTextColor={PLACEHOLDER} placeholder="ABC 123"
        autoCapitalize="characters"
        autoFocus
        value={plate.toUpperCase()}
        onChangeText={setPlate}
      />
      {err && <Text style={[T.body, { color: C.red, marginTop: 8 }]}>{err}</Text>}
      <View style={{ height: 16 }} />
      <VehicleForm value={veh} onChange={setVeh} />
      <View style={{ height: 16 }} />
      <Btn label={t("gate.save")} variant="yellow" onPress={save} />
      <Btn label={t("gate.cancel")} variant="grey" onPress={onCancel} />
    </Screen>
  );
}
