export const BASE_URL = "/app";

/** Adds manifest + iOS home-screen tags and registers the service worker. */
export function setupPwa() {
  const head = document.head;
  const add = (tag: string, attrs: Record<string, string>) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    head.appendChild(el);
  };
  add("link", { rel: "manifest", href: `${BASE_URL}/manifest.webmanifest` });
  add("link", { rel: "apple-touch-icon", href: `${BASE_URL}/icon-192.png` });
  add("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
  add("meta", { name: "mobile-web-app-capable", content: "yes" });
  add("meta", { name: "apple-mobile-web-app-title", content: "ZonePark" });
  add("meta", { name: "theme-color", content: "#0B3D91" });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(`${BASE_URL}/sw.js`, { scope: `${BASE_URL}/` }).catch(() => {});
  }
}

export function isStandaloneApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}
