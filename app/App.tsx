import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { estimateCost, formatDuration, isConfirmedByPartner, type SessionStatus } from "../packages/core/src/index.ts";
import { DEMO, checkLocation, startParking, stopParking, type CheckResult } from "./src/api";
import { cancelReminders, ensureNotificationPermission, scheduleReminders } from "./src/reminders";

type Fix = { lat: number; lng: number; accuracy: number };
type Active = { sessionId: string; partnerSessionId?: string; status: SessionStatus; paid: boolean; startedAt: number; reminderIds: string[]; street: string };

const PLATE_KEY = "pg.plate";
const uuid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0;
  return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
});

export default function App() {
  const [plate, setPlate] = useState("");
  const [savedPlate, setSavedPlate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fix, setFix] = useState<Fix | null>(null);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(PLATE_KEY).then((p) => p && setSavedPlate(p));
  }, []);

  async function savePlate() {
    const p = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{2,7}$/.test(p)) return setError("Ange ett giltigt registreringsnummer.");
    await AsyncStorage.setItem(PLATE_KEY, p);
    setSavedPlate(p);
    setError(null);
  }

  async function iParked() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error("ParkGuard behöver din plats för att hitta parkeringsreglerna.");
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const f = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 50 };
      setFix(f);
      setCheck(await checkLocation(f.lat, f.lng, f.accuracy));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(pay: boolean) {
    if (!fix || !check?.assessment || !savedPlate) return;
    setBusy(true);
    try {
      const res = await startParking({ ...fix, licensePlate: savedPlate, pay, idempotencyKey: uuid() });
      setMessage(res.message);
      if (res.status === "active") {
        const street = check.streetName ?? "gatan";
        const reminderIds = (await ensureNotificationPermission()) ? await scheduleReminders(check.assessment, street) : [];
        setActive({ sessionId: res.sessionId, partnerSessionId: res.partnerSessionId, status: res.status, paid: res.paid, startedAt: Date.now(), reminderIds, street });
        setCheck(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (!active) return;
    setBusy(true);
    try {
      const r = await stopParking(active.sessionId, active.partnerSessionId);
      await cancelReminders(active.reminderIds);
      setMessage(r.totalSek !== undefined ? `Parkeringen avslutad. Kostnad: ${r.totalSek.toFixed(2)} kr.` : "Parkeringen avslutad.");
      setActive(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const a = check?.assessment;

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.logo}>ParkGuard</Text>
        {DEMO && <Text style={s.demo}>Demoläge: påhittade regler och låtsasbetalning</Text>}

        {!savedPlate ? (
          <View style={s.card}>
            <Text style={s.h2}>Din bil</Text>
            <TextInput style={s.input} placeholder="ABC123" autoCapitalize="characters" value={plate} onChangeText={setPlate} />
            <Btn label="Spara" onPress={savePlate} />
          </View>
        ) : active ? (
          <View style={s.card}>
            <Text style={s.h2}>Parkerad på {active.street}</Text>
            <Text style={s.big}>{active.paid && isConfirmedByPartner(active.status) ? "Betald och registrerad" : "Bevakas"}</Text>
            <Text style={s.muted}>{savedPlate} · sedan {new Date(active.startedAt).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}</Text>
            <Text style={s.muted}>Du får en påminnelse innan något går ut.</Text>
            <Btn label="Avsluta parkering" onPress={stop} />
          </View>
        ) : a ? (
          <View style={s.card}>
            <Text style={s.h2}>{check?.streetName}</Text>
            {!a.allowedNow ? (
              <Text style={[s.big, s.bad]}>Parkering inte tillåten nu</Text>
            ) : (
              <Text style={[s.big, s.good]}>Parkering tillåten</Text>
            )}
            {a.blockers.map((b) => <Text key={b} style={s.bad}>• {b}</Text>)}
            {a.paidNow && (
              <Text style={s.row}>{a.zoneCode}: {a.pricePerHourSek} kr/tim · 1 tim ≈ {estimateCost(a.pricePerHourSek!, 60)} kr</Text>
            )}
            {!a.paidNow && a.allowedNow && <Text style={s.row}>Gratis just nu</Text>}
            {a.minutesUntilDeadline !== null && (
              <Text style={s.row}>{a.deadlineReason}: om {formatDuration(a.minutesUntilDeadline)}</Text>
            )}
            <Text style={s.muted}>Kontrollera alltid skyltarna på plats.</Text>
            {a.allowedNow && (
              <>
                {a.paidNow && <Btn label={`Starta betalning för ${savedPlate}`} onPress={() => confirm(true)} />}
                <Btn label="Bevaka utan betalning" secondary onPress={() => confirm(false)} />
              </>
            )}
            <Btn label="Avbryt" secondary onPress={() => setCheck(null)} />
          </View>
        ) : check ? (
          <View style={s.card}>
            <Text style={s.h2}>Osäker plats</Text>
            <Text>{check.match.confidence !== "high" ? check.match.reason : ""}</Text>
            <Text style={s.muted}>Läs skylten på plats. Vi startar ingen betalning när vi är osäkra.</Text>
            <Btn label="Försök igen" onPress={iParked} />
          </View>
        ) : (
          <View style={s.card}>
            <Text style={s.h2}>Hej {savedPlate}</Text>
            <Text style={s.muted}>Tryck när du har parkerat så kollar vi reglerna och påminner dig.</Text>
            <Btn label="Jag har parkerat" onPress={iParked} />
          </View>
        )}

        {busy && <ActivityIndicator style={{ marginTop: 16 }} />}
        {message && <Text style={s.message}>{message}</Text>}
        {error && <Text style={[s.message, s.bad]}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

function Btn({ label, onPress, secondary }: { label: string; onPress: () => void; secondary?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.btn, secondary && s.btnSecondary, pressed && { opacity: 0.7 }]}>
      <Text style={[s.btnText, secondary && s.btnTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F4F6F8" },
  content: { padding: 20, paddingTop: 48 },
  logo: { fontSize: 28, fontWeight: "800", color: "#0B3D91" },
  demo: { marginTop: 4, color: "#8A5A00", fontSize: 13 },
  card: { marginTop: 20, backgroundColor: "white", borderRadius: 16, padding: 20, gap: 8 },
  h2: { fontSize: 20, fontWeight: "700" },
  big: { fontSize: 22, fontWeight: "700" },
  row: { fontSize: 16 },
  muted: { color: "#5B6573" },
  good: { color: "#11823B" },
  bad: { color: "#C0262D" },
  input: { borderWidth: 1, borderColor: "#CCD3DB", borderRadius: 10, padding: 12, fontSize: 18, letterSpacing: 2 },
  btn: { marginTop: 8, backgroundColor: "#0B3D91", borderRadius: 12, padding: 14, alignItems: "center" },
  btnSecondary: { backgroundColor: "transparent", borderWidth: 1, borderColor: "#0B3D91" },
  btnText: { color: "white", fontWeight: "700", fontSize: 16 },
  btnTextSecondary: { color: "#0B3D91" },
  message: { marginTop: 16, fontSize: 15 },
});
