/** Web: no camera measuring. Same API as ar.tsx. */
import type { ViewStyle } from "react-native";

export type V3 = [number, number, number];
export async function arSupported(): Promise<boolean> {
  return false;
}
export type ArHint = "searching" | "tooFar" | "tracking" | null;
export const useAr = (): { aim: V3 | null; points: V3[]; hint: ArHint; lost: boolean; seen?: string } => ({ aim: null, points: [], hint: null, lost: false });
export const arReset = () => {};
export const arDrop = () => false;
export function ArView(_: { style?: ViewStyle }) {
  return null;
}
