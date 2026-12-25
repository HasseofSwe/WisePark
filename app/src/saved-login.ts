/**
 * "Spara lösenord": e-post och lösenord sparas krypterat på telefonen (Android Keystore / iOS Keychain)
 * så att inloggningsformuläret kan fyllas i nästa gång. Av som standard. Webben sparar ingenting.
 */
import { Platform } from "react-native";

const KEY = "wp.savedLogin.v1";

export interface SavedLogin { email: string; password: string }

async function store() {
  if (Platform.OS === "web") return null;
  return import("expo-secure-store");
}

export async function loadSavedLogin(): Promise<SavedLogin | null> {
  try {
    const s = await store();
    const raw = s ? await s.getItemAsync(KEY) : null;
    const v = raw ? (JSON.parse(raw) as SavedLogin) : null;
    return v?.email && v.password ? v : null;
  } catch { return null; }
}

export async function saveLogin(v: SavedLogin): Promise<void> {
  try { await (await store())?.setItemAsync(KEY, JSON.stringify(v)); } catch { /* sparas inte */ }
}

export async function clearSavedLogin(): Promise<void> {
  try { await (await store())?.deleteItemAsync(KEY); } catch { /* inget att rensa */ }
}
