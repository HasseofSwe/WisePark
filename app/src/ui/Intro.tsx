import { StatusBar } from "expo-status-bar";
import { useWindowDimensions, View } from "react-native";
import { C } from "./kit";
import { StackedLogo } from "./Logo";

/** Full-screen brand screen shown for a moment when the app opens. */
export function Intro() {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width * 0.72, height * 0.5, 440);
  return (
    <View style={{ flex: 1, backgroundColor: C.navy, alignItems: "center", justifyContent: "center" }} accessibilityLabel="WisePark">
      <StatusBar style="light" />
      <StackedLogo width={w} />
    </View>
  );
}
