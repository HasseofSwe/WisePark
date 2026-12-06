import { useMemo } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { mapHtml, type MapPoint } from "./map-html";
import { C } from "./kit";

export interface MapProps {
  points: MapPoint[];
  center: { lat: number; lng: number };
  /** Without a height the map fills its parent. */
  height?: number;
  padBottom?: number;
  /** Called with the map centre after the user drags or zooms. */
  onMove?: (c: { lat: number; lng: number }) => void;
}

export function Map({ points, center, height, padBottom = 0, onMove }: MapProps) {
  const html = mapHtml(points, center, padBottom);
  const source = useMemo(() => ({ html, baseUrl: "https://wisepark.app/" }), [html]);
  return (
    <View style={height ? { height, overflow: "hidden" } : { flex: 1, overflow: "hidden" }}>
      <WebView
        originWhitelist={["*"]}
        source={source}
        style={{ flex: 1, backgroundColor: C.map }}
        scrollEnabled={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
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
