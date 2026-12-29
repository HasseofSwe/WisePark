/**
 * Parking payment apps ("operatörer") that WisePark can hand the user over to.
 *
 * WisePark never logs in or starts a parking on the user's behalf. It only opens
 * the operator's own app (where the user is already logged in) or, if the app is
 * missing, its store page. No API use, no logos: text labels only.
 *
 * The four apps below are the ones Stockholm stad authorises for street parking
 * (parkering.stockholm/en/paying-to-park, checked 2026-11-29).
 *
 * VERIFICATION STATUS (2026-11-29):
 * - App Store ids: verified from apps.apple.com listings.
 * - Android packages: EasyPark and Parkster verified (Play/Similarweb listings).
 *   Mobill and ePARK unknown, so we fall back to a Play Store search.
 * - URL schemes: NONE verified. None of the operators document a public scheme or
 *   a link format that prefills the zone code. The schemes below are best guesses;
 *   if a guess is wrong the open attempt fails and we fall back to the store page,
 *   whose "Öppna" button opens the installed app. Test each on a real phone and
 *   set `schemeVerified: true`.
 * - Websites: not checked (operator sites are blocked from the build environment).
 * - Zone code prefill: not supported by any operator as far as we know, so the
 *   app shows the zone code next to the button instead.
 */

export type OperatorId = "easypark" | "parkster" | "mobill" | "epark" | "other";

export type Operator = {
  id: OperatorId;
  /** Display name (text only, no logo). */
  name: string;
  /** Custom URL scheme that opens the app, e.g. "easypark://". */
  scheme: string | null;
  schemeVerified: boolean;
  /** Build a link that prefills the zone code. null = not supported/unknown. */
  zoneLink: ((zoneCode: string) => string) | null;
  iosAppStoreId: string;
  /** Android package name, null if unknown. */
  androidPackage: string | null;
  website: string;
  /** Short note shown under the picker, e.g. fees. */
  note?: string;
};

export const OPERATORS: readonly Operator[] = [
  {
    id: "easypark",
    name: "EasyPark",
    scheme: "easypark://",
    schemeVerified: false,
    zoneLink: null,
    iosAppStoreId: "449594317",
    androidPackage: "net.easypark.android",
    website: "https://easypark.com/sv-se",
    note: "Appen kan ta serviceavgift. Webbappen för Stockholm är avgiftsfri.",
  },
  {
    id: "parkster",
    name: "Parkster",
    scheme: "parkster://",
    schemeVerified: false,
    zoneLink: null,
    iosAppStoreId: "533140250",
    androidPackage: "se.parkster.client.android",
    website: "https://www.parkster.com/se",
  },
  {
    id: "mobill",
    name: "Mobill",
    scheme: "mobill://",
    schemeVerified: false,
    zoneLink: null,
    iosAppStoreId: "1066302005",
    androidPackage: null,
    website: "https://www.mobill.se",
    note: "Appen är en premiumtjänst. Webb och sms är avgiftsfria.",
  },
  {
    id: "epark",
    name: "ePARK",
    scheme: "epark://",
    schemeVerified: false,
    zoneLink: null,
    iosAppStoreId: "500644505",
    androidPackage: null,
    website: "https://www.epark.se",
  },
];

/** A parking app the user typed in themselves ("Annan app"): no scheme, we send them to the store search. */
export function customOperator(name: string): Operator {
  return { id: "other", name, scheme: null, schemeVerified: false, zoneLink: null, iosAppStoreId: "", androidPackage: null, website: `https://www.google.com/search?q=${encodeURIComponent(name + " app")}` };
}

export function getOperator(id: string | null | undefined): Operator | null {
  return OPERATORS.find((o) => o.id === id) ?? null;
}

export type OpenPlatform = "ios" | "android" | "web-ios" | "web-android" | "web-desktop";

export type OpenPlan = {
  /** URLs to try in order; the first one that opens wins. */
  tryUrls: string[];
  /** Opened when every tryUrl fails (app not installed). */
  fallbackUrl: string;
};

export function storeUrl(op: Operator, platform: "ios" | "android"): string {
  if (platform === "ios" && !op.iosAppStoreId) return `https://www.google.com/search?q=${encodeURIComponent(op.name + " app")}`;
  if (platform === "ios") return `https://apps.apple.com/se/app/id${op.iosAppStoreId}`;
  return op.androidPackage
    ? `https://play.google.com/store/apps/details?id=${op.androidPackage}`
    : `https://play.google.com/store/search?q=${encodeURIComponent(op.name)}&c=apps`;
}

/**
 * How to open an operator's app.
 * - Native app: try the zone link, then the plain scheme, then the store.
 * - Mobile browser: go straight to the store page. Browsers can't tell if an app
 *   is installed, and an unknown scheme shows an error in Safari. The store page
 *   has an "Öppna" button when the app is installed.
 * - Desktop browser: the operator's website.
 */
export function buildOpenPlan(op: Operator, platform: OpenPlatform, zoneCode?: string | null): OpenPlan {
  if (platform === "web-desktop") return { tryUrls: [], fallbackUrl: op.website };
  if (platform === "web-ios") return { tryUrls: [], fallbackUrl: storeUrl(op, "ios") };
  if (platform === "web-android") return { tryUrls: [], fallbackUrl: storeUrl(op, "android") };
  const tryUrls: string[] = [];
  if (zoneCode && op.zoneLink) tryUrls.push(op.zoneLink(zoneCode));
  if (op.scheme) tryUrls.push(op.scheme);
  return { tryUrls, fallbackUrl: storeUrl(op, platform) };
}

/** "zon 3" for bare codes, otherwise the code as is (e.g. "Taxa 3"). */
export function zoneLabel(zoneCode: string): string {
  return /^\d/.test(zoneCode) ? `zon ${zoneCode}` : zoneCode;
}

/** Button label, e.g. "Betala i EasyPark · zon 3". */
export function payButtonLabel(op: Operator, zoneCode?: string | null, verb = "Betala i"): string {
  return zoneCode ? `${verb} ${op.name} · ${zoneLabel(zoneCode)}` : `${verb} ${op.name}`;
}
