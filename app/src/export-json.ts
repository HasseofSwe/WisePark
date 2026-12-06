import { appVersion } from "./about";
import type { AppState } from "./store";

/** What the user has saved, readable. Internal ids for scheduled notifications are left out. */
export function exportJson(st: AppState, now = new Date()): { name: string; json: string } {
  const data = {
    exportedAt: now.toISOString(),
    app: `WisePark ${appVersion()}`,
    account: st.email ? { email: st.email } : null,
    language: st.lang,
    cars: st.cars,
    selectedCar: st.selectedPlate,
    parkingApp: st.operatorId,
    studdedTyres: st.studded,
    studdedVoice: st.studVoice,
    detectParking: st.detectParking,
    notifications: st.notif,
    places: st.places,
    activeParking: st.active ? { ...st.active, reminderIds: undefined, departureNoticeId: undefined } : null,
    history: st.history,
    signPhotos: st.signPhotos.map((p) => ({ at: new Date(p.at).toISOString(), street: p.street ?? null, lat: p.lat ?? null, lng: p.lng ?? null })),
  };
  const day = now.toISOString().slice(0, 10);
  return { name: `wisepark-mina-uppgifter-${day}.json`, json: JSON.stringify(data, null, 2) };
}
