/** Web: no camera measuring. Same API as ar.tsx. */
import type { ViewStyle } from "react-native";

export type V3 = [number, number, number];
export async function arSupported(): Promise<boolean> {
  return false;
}
export const useAr = (): { aim: V3 | null; points: V3[] } => ({ aim: null, points: [] });
export const arReset = () => {};
export const arDrop = () => false;
export function ArView(_: { style?: ViewStyle }) {
  return null;
}
