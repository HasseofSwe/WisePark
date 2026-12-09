/**
 * Camera measuring (AR) with ViroReact: ARCore on Android, ARKit on iOS.
 * Needs the installed app (EAS build); Expo Go and phones without AR get
 * arSupported() === false and the screen says so.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { ViewStyle } from "react-native";
import { pickArAim } from "../../packages/core/src/index.ts";

export type V3 = [number, number, number];

// The native module is missing in Expo Go: never let that crash the app.
// Loaded on first use (the Measure screen), not when the app starts: the AR engine is big.
type ViroModule = typeof import("@reactvision/react-viro");
let Viro: ViroModule | null | undefined;
function viro(): ViroModule | null {
  if (Viro !== undefined) return Viro;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Viro = require("@reactvision/react-viro") as ViroModule;
    Viro?.ViroTelemetry?.setEnabled?.(false);
    Viro?.ViroMaterials.createMaterials({
      wpAim: { diffuseColor: "#ffd21f", lightingModel: "Constant" },
      wpPoint: { diffuseColor: "#ffd21f", lightingModel: "Constant" },
      wpLine: { diffuseColor: "#ffd21f", lightingModel: "Constant" },
    });
  } catch {
    Viro = null;
  }
  return Viro;
}

export async function arSupported(): Promise<boolean> {
  const Viro = viro();
  if (!Viro) return false;
  for (let i = 0; i < 3; i++) {
    try {
      return (await Viro.isARSupportedOnDevice()).isARSupported;
    } catch (e) {
      // Android answers TRANSIENT while it is still checking.
      if (!String(e).includes("TRANSIENT")) return false;
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  return false;
}

// ---- shared state between the AR scene and the React Native screen ----
/** hint: why there is no aim right now (shown to the user). lost: tracking broke after a point was set. */
export type ArHint = "searching" | "tooFar" | "tracking" | null;
interface ArState { aim: V3 | null; points: V3[]; hint: ArHint; lost: boolean; seen?: string }
const EMPTY: ArState = { aim: null, points: [], hint: "searching", lost: false };
let state: ArState = EMPTY;
/** null = no tracking report yet (ARCore gives no plane hits while not tracking, so hits are still safe). */
let tracking: boolean | null = null;
const listeners = new Set<() => void>();
const set = (next: ArState) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => state;
export const useAr = () => useSyncExternalStore(subscribe, snapshot);
export const arReset = () => set({ ...EMPTY, hint: tracking === false ? "tracking" : "searching" });
/** Drops a point where the screen centre hits the ground. Returns false if nothing is aimed at. */
export function arDrop(): boolean {
  if (tracking === false || !state.aim || state.points.length >= 2) return false;
  set({ ...state, points: [...state.points, state.aim], lost: false });
  return true;
}

let lastAim = 0;
function onHit(e: import("@reactvision/react-viro").ViroCameraARHitTest) {
  const now = Date.now();
  if (now - lastAim < 80) return;
  lastAim = now;
  if (tracking === false) {
    if (state.aim || state.hint !== "tracking") set({ ...state, aim: null, hint: "tracking" });
    return;
  }
  const r = pickArAim(e.hitTestResults?.map((h) => ({ type: h.type, position: h.transform?.position as V3 })), e.cameraOrientation.position as V3);
  const p = r.ok ? r.point : null;
  const seen = (e.hitTestResults ?? []).map((h) => h.type.replace("ExistingPlaneUsingExtent", "PlaneExt").replace("EstimatedHorizontalPlane", "EstPlane")).join(",") || "inga träffar";
  const hint: ArHint = r.ok ? null : r.why === "tooFar" ? "tooFar" : "searching";
  const a = state.aim;
  if (!p && !a && hint === state.hint && seen === state.seen) return;
  if (p && a && Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) < 0.01) return;
  set({ ...state, aim: p, hint, seen });
}

/** Points live in ARCore's world coordinates. If tracking is lost they can jump, so a half-done measurement is thrown away. */
function onTracking(st: number) {
  const ok = st === 3; // ViroTrackingStateConstants.TRACKING_NORMAL
  if (ok === tracking) return;
  tracking = ok;
  if (ok) set({ ...state, hint: "searching" });
  else if (state.points.length === 2) set({ ...state, aim: null }); // finished result stays
  else set({ aim: null, points: [], hint: "tracking", lost: state.points.length > 0 && state.points.length < 2 });
}

function MeasureScene() {
  const st = useAr();
  const Viro = viro();
  if (!Viro) return <></>;
  const { ViroARScene, ViroSphere, ViroPolyline, ViroAmbientLight } = Viro;
  const pts = st.points.length === 1 && st.aim ? [st.points[0], st.aim] : st.points;
  return (
    <ViroARScene onCameraARHitTest={onHit} onTrackingUpdated={onTracking} anchorDetectionTypes={["PlanesHorizontal"]}>
      <ViroAmbientLight color="#ffffff" />
      {st.aim && st.points.length < 2 && <ViroSphere position={st.aim} radius={0.025} materials={["wpAim"]} />}
      {st.points.map((p, i) => <ViroSphere key={i} position={p} radius={0.04} materials={["wpPoint"]} />)}
      {pts.length === 2 && <ViroPolyline points={pts} thickness={0.015} materials={["wpLine"]} />}
    </ViroARScene>
  );
}

export function ArView({ style }: { style?: ViewStyle }) {
  const Viro = viro();
  // A new AR session: forget the old tracking state.
  useEffect(() => {
    tracking = null;
    set(EMPTY);
    return () => { tracking = null; };
  }, []);
  if (!Viro) return null;
  const { ViroARSceneNavigator } = Viro;
  return <ViroARSceneNavigator style={style} autofocus initialScene={{ scene: MeasureScene }} />;
}
