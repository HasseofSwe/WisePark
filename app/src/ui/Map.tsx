import { useMemo } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { mapHtml, type MapPoint } from "./map-html";

export function Map({ points, center, height = 240 }: { points: MapPoint[]; center: { lat: number; lng: number }; height?: number }) {
  const html = mapHtml(points, center);
  const source = useMemo(() => ({ html, baseUrl: "https://wisepark.app/" }), [html]);
  return (
    <View style={{ height, overflow: "hidden" }}>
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
