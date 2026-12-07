import { StatusBar } from "expo-status-bar";
import { Pressable, useWindowDimensions } from "react-native";
import { Swipe, SwipeCard } from "./Swipe";
import { C } from "./kit";
import { StackedLogo } from "./Logo";

/** Full-screen brand screen shown for a moment when the app opens. A swipe or tap skips it. */
export function Intro({ onSkip }: { onSkip?: () => void }) {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width * 0.72, height * 0.5, 440);
  return (
    <Swipe onNext={onSkip} onBack={onSkip}>
      <Pressable onPress={onSkip} style={{ flex: 1, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }} accessibilityLabel="WisePark">
        <StatusBar style="light" />
        <SwipeCard>
          <StackedLogo width={w} />
        </SwipeCard>
      </Pressable>
    </Swipe>
  );
}
