import { useMemo } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { mapHtml, type MapPoint } from "./map-html";

/** Without a height the map fills its parent. */
export function Map({ points, center, height, padBottom = 0 }: { points: MapPoint[]; center: { lat: number; lng: number }; height?: number; padBottom?: number }) {
  const html = mapHtml(points, center, padBottom);
  const source = useMemo(() => ({ html, baseUrl: "https://wisepark.app/" }), [html]);
  return (
    <View style={height ? { height, overflow: "hidden" } : { flex: 1, overflow: "hidden" }}>
      <WebView
        originWhitelist={["*"]}
        source={source}
        style={{ flex: 1, backgroundColor: "#e9ece6" }}
        scrollEnabled={false}
        setSupportMultipleWindows={false}
      />
    </View>
  );
}
