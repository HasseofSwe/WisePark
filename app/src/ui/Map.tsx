import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { mapHtml, mapPointsJson, type MapPoint } from "./map-html";
import { C } from "./kit";

export interface MapProps {
  points: MapPoint[];
  center: { lat: number; lng: number };
  /** Without a height the map fills its parent. */
  height?: number;
  padBottom?: number;
  /** Called with the map centre after the user drags or zooms. */
  onMove?: (c: { lat: number; lng: number }) => void;
  /** Zoom buttons live in the app (Home), not in the map page, so they can sit above the sheet. */
  zoomRef?: Ref<MapZoom>;
}

export interface MapZoom { zoom: (d: 1 | -1) => void; center: (lat: number, lng: number) => void }

/**
 * The page (Leaflet + tiles) loads once; new points and a new centre are
 * sent into it, so the map never goes blank and reloads when the position
 * or the answer changes.
 */
export function Map({ points, center, height, padBottom = 0, onMove, zoomRef }: MapProps) {
  const ref = useRef<WebView>(null);
  useImperativeHandle(zoomRef, () => ({ zoom: (d) => ref.current?.injectJavaScript(`window.wpZoom&&wpZoom(${d});true;`), center: (lat, lng) => ref.current?.injectJavaScript(`window.wpCenter&&wpCenter(${lat},${lng});true;`) }), []);
  // Only the first points and centre are built into the page.
  const first = useRef({ points, center, padBottom });
  const source = useMemo(() => ({ html: mapHtml(first.current.points, first.current.center, first.current.padBottom), baseUrl: "https://wisepark.app/" }), []);
  const pts = mapPointsJson(points);
  const sent = useRef({ pts: mapPointsJson(points), lat: center.lat, lng: center.lng });
  useEffect(() => {
    const s = sent.current;
    if (s.pts === pts && s.lat === center.lat && s.lng === center.lng) return;
    sent.current = { pts, lat: center.lat, lng: center.lng };
    ref.current?.injectJavaScript(`window.wpSet&&wpSet(${pts},${JSON.stringify({ lat: center.lat, lng: center.lng })});true;`);
  }, [pts, center.lat, center.lng]);
  return (
    <View style={height ? { height, overflow: "hidden" } : { flex: 1, overflow: "hidden" }}>
      <WebView
        // The WebView class type does not line up with React 19 refs; the instance is the same.
        ref={ref as never}
        originWhitelist={["*"]}
        source={source}
        style={{ flex: 1, backgroundColor: C.map }}
        scrollEnabled={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        // Anything sent before the page was ready: send the latest again.
        onLoadEnd={() => {
          const s = sent.current;
          ref.current?.injectJavaScript(`window.wpSet&&wpSet(${s.pts},${JSON.stringify({ lat: s.lat, lng: s.lng })});true;`);
        }}
        onMessage={(e) => {
          try {
            const d = JSON.parse(e.nativeEvent.data);
            if (d.t === "wp-move") onMove?.({ lat: d.lat, lng: d.lng });
          } catch {
            // not ours
          }
        }}
      />
    </View>
  );
}
