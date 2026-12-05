/**
 * Spoken studded-tyre warning. The background task (installed app) calls
 * `sayStudWarning`; with the app open but no background location (Expo Go,
 * web) `watchStudded` watches the position itself.
 */
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { initialStudWatch, updateStudWatch } from "../../packages/core/src/index.ts";
import { translate, type Lang } from "./i18n";

export function sayStudWarning(street: string, lang: Lang) {
  try {
    Speech.stop();
    Speech.speak(translate(lang, "stud.say", { street }), { language: lang === "sv" ? "sv-SE" : "en-GB", rate: 0.95 });
  } catch {
    // no speech engine
  }
}

/** Foreground fallback. Returns a function that stops watching. */
export async function watchStudded(lang: Lang, onSay?: (street: string) => void): Promise<() => void> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return () => {};
    let state = initialStudWatch();
    const sub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, distanceInterval: 15, timeInterval: 4000 },
      (pos) => {
        const r = updateStudWatch(state, { lat: pos.coords.latitude, lng: pos.coords.longitude, timestamp: pos.timestamp, speed: pos.coords.speed ?? null });
        state = r.state;
        if (r.announce) {
          sayStudWarning(r.announce, lang);
          onSay?.(r.announce);
        }
      },
    );
    return () => sub.remove();
  } catch {
    return () => {};
  }
}
