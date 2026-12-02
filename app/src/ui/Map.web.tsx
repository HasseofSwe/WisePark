import { createElement, useMemo } from "react";
import { View } from "react-native";
import { mapHtml, type MapPoint } from "./map-html";

export function Map({ points, center, height = 240 }: { points: MapPoint[]; center: { lat: number; lng: number }; height?: number }) {
  const html = mapHtml(points, center);
  const srcDoc = useMemo(() => html, [html]);
  return (
    <View style={{ height, overflow: "hidden" }}>
      {createElement("iframe", { srcDoc, style: { border: 0, width: "100%", height: "100%" }, title: "Karta" })}
    </View>
  );
}
