import { Linking, Platform } from "react-native";
import { buildOpenPlan, customOperator, getOperator, type OpenPlatform, type Operator } from "../../packages/core/src/index.ts";

/** The user's chosen parking app: one of the known ones, or a typed name ("Annan app"). */
export function operatorOf(st: { operatorId?: string | null; customApp?: string | null }): Operator | null {
  if (st.operatorId === "other") return st.customApp ? customOperator(st.customApp) : null;
  return getOperator(st.operatorId);
}

function currentPlatform(): OpenPlatform {
  if (Platform.OS === "ios") return "ios";
  if (Platform.OS === "android") return "android";
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/iPhone|iPad|iPod/.test(ua)) return "web-ios";
  if (/Android/.test(ua)) return "web-android";
  return "web-desktop";
}

/**
 * Opens the user's parking app (they are already logged in there).
 * If it isn't installed, opens its App Store / Google Play page.
 */
export async function openOperatorApp(op: Operator, zoneCode?: string | null): Promise<void> {
  const plan = buildOpenPlan(op, currentPlatform(), zoneCode);
  for (const url of plan.tryUrls) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // Not installed or scheme unknown: try next.
    }
  }
  if (Platform.OS === "web") {
    window.open(plan.fallbackUrl, "_blank", "noopener");
    return;
  }
  await Linking.openURL(plan.fallbackUrl);
}
