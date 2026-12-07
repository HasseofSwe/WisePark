/**
 * Camera measuring (AR) with ViroReact: ARCore on Android, ARKit on iOS.
 * Needs the installed app (EAS build); Expo Go and phones without AR get
 * arSupported() === false and the screen says so.
 */
import { useSyncExternalStore } from "react";
import type { ViewStyle } from "react-native";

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
interface ArState { aim: V3 | null; points: V3[] }
let state: ArState = { aim: null, points: [] };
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
export const arReset = () => set({ aim: null, points: [] });
/** Drops a point where the screen centre hits the ground. Returns false if nothing is aimed at. */
export function arDrop(): boolean {
  if (!state.aim || state.points.length >= 2) return false;
  set({ ...state, points: [...state.points, state.aim] });
  return true;
}

let lastAim = 0;
function onHit(e: import("@reactvision/react-viro").ViroCameraARHitTest) {
  const now = Date.now();
  if (now - lastAim < 80) return;
  lastAim = now;
  const hits = e.hitTestResults ?? [];
  const hit = hits.find((h) => h.type === "ExistingPlaneUsingExtent" || h.type === "ExistingPlane" || h.type === "DepthPoint")
    ?? hits.find((h) => h.type === "EstimatedHorizontalPlane") ?? hits[0];
  const p = hit?.transform.position ?? null;
  const a = state.aim;
  if (!p && !a) return;
  if (p && a && Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) < 0.01) return;
  set({ ...state, aim: p });
}

function MeasureScene() {
  const st = useAr();
  const Viro = viro();
  if (!Viro) return <></>;
  const { ViroARScene, ViroSphere, ViroPolyline, ViroAmbientLight } = Viro;
  const pts = st.points.length === 1 && st.aim ? [st.points[0], st.aim] : st.points;
  return (
    <ViroARScene onCameraARHitTest={onHit} anchorDetectionTypes={["PlanesHorizontal"]}>
      <ViroAmbientLight color="#ffffff" />
      {st.aim && st.points.length < 2 && <ViroSphere position={st.aim} radius={0.025} materials={["wpAim"]} />}
      {st.points.map((p, i) => <ViroSphere key={i} position={p} radius={0.04} materials={["wpPoint"]} />)}
      {pts.length === 2 && <ViroPolyline points={pts} thickness={0.015} materials={["wpLine"]} />}
    </ViroARScene>
  );
}

export function ArView({ style }: { style?: ViewStyle }) {
  const Viro = viro();
  if (!Viro) return null;
  const { ViroARSceneNavigator } = Viro;
  return <ViroARSceneNavigator style={style} autofocus initialScene={{ scene: MeasureScene }} />;
}
