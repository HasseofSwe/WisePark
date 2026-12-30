import { createElement, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { View } from "react-native";
import { mapHtml, mapPointsJson } from "./map-html";
import type { MapProps } from "./Map";

/** Loads once; later points and centre are posted into the iframe (see Map.tsx). */
export function Map({ points, center, height, padBottom = 0, onMove, zoomRef }: MapProps) {
  const first = useRef({ points, center, padBottom });
  const srcDoc = useMemo(() => mapHtml(first.current.points, first.current.center, first.current.padBottom), []);
  const ref = useRef<HTMLIFrameElement | null>(null);
  useImperativeHandle(zoomRef, () => ({ zoom: (d) => ref.current?.contentWindow?.postMessage(JSON.stringify({ t: "wp-zoom", d }), "*"), center: (lat, lng) => ref.current?.contentWindow?.postMessage(JSON.stringify({ t: "wp-center", lat, lng }), "*") }), []);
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
  const pts = mapPointsJson(points);
  const sent = useRef({ pts, lat: center.lat, lng: center.lng });
  useEffect(() => {
    const s = sent.current;
    if (s.pts === pts && s.lat === center.lat && s.lng === center.lng) return;
    sent.current = { pts, lat: center.lat, lng: center.lng };
    post();
  }, [pts, center.lat, center.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  function post() {
    const s = sent.current;
    ref.current?.contentWindow?.postMessage(JSON.stringify({ t: "wp-set", points: JSON.parse(s.pts), center: { lat: s.lat, lng: s.lng } }), "*");
  }
  return (
    <View style={height ? { height, overflow: "hidden" } : { flex: 1, overflow: "hidden" }}>
      {createElement("iframe", { ref, srcDoc, onLoad: post, style: { border: 0, width: "100%", height: "100%" }, title: "Karta" })}
    </View>
  );
}
