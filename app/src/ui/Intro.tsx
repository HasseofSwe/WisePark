import { StatusBar } from "expo-status-bar";
import { useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { C } from "./kit";
import { Logo } from "./Logo";

/** Full-screen brand screen shown for a moment when the app opens. */
export function Intro() {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, 520);
  const pin = Math.min(w * 0.5, height * 0.3);
  return (
    <View style={{ flex: 1, backgroundColor: C.navy, alignItems: "center", justifyContent: "center", gap: 36 }} accessibilityLabel="WisePark">
      <StatusBar style="light" />
      <Svg width={pin} height={pin * 1.43} viewBox="116 74 280 400">
        <Path d="M256 462 C226 400 126 330 126 214 A130 130 0 0 1 386 214 C386 330 286 400 256 462Z" fill={C.yellow} />
        <Path d="M160 214 Q256 128 352 214 Q256 300 160 214Z" fill={C.navy} />
        <Circle cx={256} cy={214} r={44} fill={C.yellow} />
        <Circle cx={256} cy={214} r={19} fill={C.navy} />
        <Circle cx={272} cy={198} r={9} fill="#fff" />
      </Svg>
      <Logo height={(w * 0.8) / 3.9963} dark />
    </View>
  );
}
