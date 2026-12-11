import { Linking, Platform } from "react-native";
import { buildOpenPlan, type OpenPlatform, type Operator } from "../../packages/core/src/index.ts";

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
