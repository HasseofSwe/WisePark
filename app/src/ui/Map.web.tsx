import { createElement, useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { mapHtml } from "./map-html";
import type { MapProps } from "./Map";

export function Map({ points, center, height, padBottom = 0, onMove }: MapProps) {
  const html = mapHtml(points, center, padBottom);
  const srcDoc = useMemo(() => html, [html]);
  const ref = useRef<HTMLIFrameElement | null>(null);
  const cb = useRef(onMove);
  cb.current = onMove;
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== "string") return;
      try {
        const d = JSON.parse(e.data);
        if (d.t === "wp-move") cb.current?.({ lat: d.lat, lng: d.lng });
      } catch {
        // not ours
      }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  return (
    <View style={height ? { height, overflow: "hidden" } : { flex: 1, overflow: "hidden" }}>
      {createElement("iframe", { ref, srcDoc, style: { border: 0, width: "100%", height: "100%" }, title: "Karta" })}
    </View>
  );
}
