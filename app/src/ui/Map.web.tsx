import { createElement, useMemo } from "react";
import { View } from "react-native";
import { mapHtml, type MapPoint } from "./map-html";

/** Without a height the map fills its parent. */
export function Map({ points, center, height, padBottom = 0 }: { points: MapPoint[]; center: { lat: number; lng: number }; height?: number; padBottom?: number }) {
  const html = mapHtml(points, center, padBottom);
  const srcDoc = useMemo(() => html, [html]);
  return (
    <View style={height ? { height, overflow: "hidden" } : { flex: 1, overflow: "hidden" }}>
      {createElement("iframe", { srcDoc, style: { border: 0, width: "100%", height: "100%" }, title: "Karta" })}
    </View>
  );
}
