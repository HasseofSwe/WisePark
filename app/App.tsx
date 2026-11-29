import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { OPERATORS, estimateCost, formatDuration, getOperator, isConfirmedByPartner, payButtonLabel, type Operator, type SessionStatus } from "../packages/core/src/index.ts";
import { DEMO, checkLocation, ensureVehicle, startParking, stopParking, type CheckResult } from "./src/api";
import { isStandaloneApp, setupPwa } from "./src/web";
import { openOperatorApp } from "./src/operator-link";
import { cancelReminders, ensureNotificationPermission, scheduleReminders } from "./src/reminders";

type Fix = { lat: number; lng: number; accuracy: number };
type Active = { sessionId: string; partnerSessionId?: string; status: SessionStatus; paid: boolean; startedAt: number; reminderIds: string[]; street: string; zoneCode: string | null };

const PLATE_KEY = "sp.plate";
const OPERATOR_KEY = "wp.operator";
/** Payment is native-app only; the free web version has no payment. */
const PAYMENTS_ENABLED = Platform.OS !== "web";
const IS_IOS_BROWSER = Platform.OS === "web" && typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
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
  const [operator, setOperator] = useState<Operator | null>(null);
  /** Picker is open; if a zone is given, "pay" continues after the user picks. */
  const [picking, setPicking] = useState<{ thenPay: boolean } | null>(null);

  useEffect(() => {
    setupPwa();
    AsyncStorage.getItem(PLATE_KEY).then((p) => p && setSavedPlate(p));
    AsyncStorage.getItem(OPERATOR_KEY).then((id) => setOperator(getOperator(id)));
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
      if (!perm.granted) throw new Error("WisePark behöver din plats för att hitta parkeringsreglerna.");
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

  async function chooseOperator(op: Operator) {
    setOperator(op);
    const thenPay = picking?.thenPay;
    setPicking(null);
    const paying = thenPay ? payInOperatorApp(op) : null;
    await AsyncStorage.setItem(OPERATOR_KEY, op.id);
    await paying;
  }

  async function openApp(op: Operator, zoneCode: string | null) {
    try {
      await openOperatorApp(op, zoneCode);
    } catch {
      setError(`Kunde inte öppna ${op.name}.`);
    }
  }

  /** One tap: start watching (reminders) and open the user's own parking app to pay. */
  async function payInOperatorApp(op: Operator | null = operator) {
    if (!op) return setPicking({ thenPay: true });
    const zone = check?.assessment?.zoneCode ?? null;
    if (Platform.OS === "web") {
      // Browsers only allow opening a new tab directly in the tap, so open first.
      const opening = openApp(op, zone);
      await confirm(false);
      return opening;
    }
    // Native: schedule reminders before our app goes to the background.
    await confirm(false);
    await openApp(op, zone);
  }

  async function confirm(pay: boolean) {
    if (!fix || !check?.assessment || !savedPlate) return;
    setBusy(true);
    try {
      const vehicleId = await ensureVehicle(savedPlate);
      const res = await startParking({ ...fix, licensePlate: savedPlate, vehicleId, pay: pay && PAYMENTS_ENABLED, idempotencyKey: uuid() });
      setMessage(res.message);
      if (res.status === "active") {
        const street = check.streetName ?? "gatan";
        const reminderIds = (await ensureNotificationPermission()) ? await scheduleReminders(check.assessment, street, res.sessionId) : [];
        setActive({ sessionId: res.sessionId, partnerSessionId: res.partnerSessionId, status: res.status, paid: res.paid, startedAt: Date.now(), reminderIds, street, zoneCode: check.assessment.zoneCode });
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
      await cancelReminders(active.reminderIds, active.sessionId);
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
      <View style={s.column}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.logo}>WisePark</Text>
        {DEMO && <Text style={s.demo}>{PAYMENTS_ENABLED ? "Demoläge: påhittade regler och låtsasbetalning" : "Demoläge: påhittade regler"}</Text>}

        {picking ? (
          <View style={s.card}>
            <Text style={s.h2}>Vilken parkeringsapp använder du?</Text>
            <Text style={s.muted}>Vi öppnar din app, där du redan är inloggad. WisePark loggar aldrig in åt dig.</Text>
            {OPERATORS.map((op) => (
              <View key={op.id}>
                <Btn label={op.name} secondary={operator?.id !== op.id} onPress={() => chooseOperator(op)} />
                {op.note && <Text style={s.small}>{op.note}</Text>}
              </View>
            ))}
            <Btn label="Avbryt" secondary onPress={() => setPicking(null)} />
          </View>
        ) : !savedPlate ? (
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
            {operator && !active.paid && (
              <Btn label={payButtonLabel(operator, active.zoneCode, "Öppna")} secondary onPress={() => openApp(operator, active.zoneCode)} />
            )}
            <Text style={s.muted}>{active.reminderIds.length > 0 || (Platform.OS === "web" && !DEMO) ? "Du får en påminnelse innan något går ut." : "Påminnelser är avstängda. Tillåt notiser för att få dem."}</Text>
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
            {a.upcoming.filter((u) => u.rule.kind === "paid").slice(0, 1).map((u) => (
              <Text key="paid-next" style={s.row}>Avgift börjar om {formatDuration(u.minutesUntil)}</Text>
            ))}
            {a.minutesUntilDeadline !== null && (
              <Text style={s.row}>{a.deadlineReason}: om {formatDuration(a.minutesUntilDeadline)}</Text>
            )}
            <Text style={s.muted}>Kontrollera alltid skyltarna på plats.</Text>
            {a.allowedNow && (
              <>
                {a.paidNow && (
                  <>
                    <Btn label={operator ? payButtonLabel(operator, a.zoneCode) : "Betala i din parkeringsapp"} onPress={() => payInOperatorApp()} />
                    <Text style={s.small}>
                      Öppnar {operator ? operator.name : "din app"} och påminner dig innan tiden går ut.{" "}
                      {operator && <Text style={s.link} onPress={() => setPicking({ thenPay: false })}>Byt app</Text>}
                    </Text>
                  </>
                )}
                {a.paidNow && PAYMENTS_ENABLED && DEMO && <Btn label={`Testa låtsasbetalning för ${savedPlate}`} secondary onPress={() => confirm(true)} />}
                <Btn label={a.paidNow ? "Bara bevaka och påminn mig" : "Bevaka och påminn mig"} secondary={a.paidNow} onPress={() => confirm(false)} />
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
            <Text style={s.small}>
              Din parkeringsapp: {operator ? operator.name : "inte vald"}.{" "}
              <Text style={s.link} onPress={() => setPicking({ thenPay: false })}>{operator ? "Byt" : "Välj"}</Text>
            </Text>
          </View>
        )}

        {IS_IOS_BROWSER && !isStandaloneApp() && (
          <View style={[s.card, s.hint]}>
            <Text style={s.hintText}>På iPhone: tryck på dela-knappen och välj "Lägg till på hemskärmen" för att få påminnelser.</Text>
          </View>
        )}
        {Platform.OS === "web" && <Text style={[s.muted, { marginTop: 16 }]}>Gratis webbversion. Appen med automatisk upptäckt av parkering kommer snart.</Text>}

        {busy && <ActivityIndicator style={{ marginTop: 16 }} />}
        {message && <Text style={s.message}>{message}</Text>}
        {error && <Text style={[s.message, s.bad]}>{error}</Text>}
      </ScrollView>
      </View>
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
  column: { flex: 1, width: "100%", maxWidth: 520, alignSelf: "center" },
  content: { padding: 20, paddingTop: 48 },
  logo: { fontSize: 28, fontWeight: "800", color: "#0B3D91" },
  demo: { marginTop: 4, color: "#8A5A00", fontSize: 13 },
  card: { marginTop: 20, backgroundColor: "white", borderRadius: 16, padding: 20, gap: 8 },
  h2: { fontSize: 20, fontWeight: "700" },
  big: { fontSize: 22, fontWeight: "700" },
  row: { fontSize: 16 },
  muted: { color: "#5B6573" },
  small: { color: "#5B6573", fontSize: 13, marginTop: 2 },
  link: { color: "#0B3D91", fontWeight: "700", textDecorationLine: "underline" },
  good: { color: "#11823B" },
  bad: { color: "#C0262D" },
  input: { borderWidth: 1, borderColor: "#CCD3DB", borderRadius: 10, padding: 12, fontSize: 18, letterSpacing: 2 },
  btn: { marginTop: 8, backgroundColor: "#0B3D91", borderRadius: 12, padding: 14, alignItems: "center" },
  btnSecondary: { backgroundColor: "transparent", borderWidth: 1, borderColor: "#0B3D91" },
  btnText: { color: "white", fontWeight: "700", fontSize: 16 },
  btnTextSecondary: { color: "#0B3D91" },
  message: { marginTop: 16, fontSize: 15 },
  hint: { backgroundColor: "#FFF6DB" },
  hintText: { color: "#5C4300" },
});
