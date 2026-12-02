/** Web: browsers can't track location in the background. */
import type { BgConfig } from "./background";
export type { BgConfig } from "./background";
export const BG_TASK = "wp-location";
export async function syncBackground(_cfg: BgConfig): Promise<boolean> {
  return false;
}
export async function markDepartedHandled() {}
