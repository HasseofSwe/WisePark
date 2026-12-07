import { createContext, useContext, useRef, type ReactNode } from "react";
import { Animated, PanResponder, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";

const Offset = createContext<Animated.Value | null>(null);

/**
 * Lets the user swipe a full-screen step left (next) or right (back), anywhere on the screen.
 * The page itself stays still: only the parts wrapped in <SwipeCard> follow the finger and
 * slide out when the swipe is long or fast enough. Without a <SwipeCard>, nothing moves.
 * Vertical scrolling and taps are left alone: only clearly horizontal drags are taken.
 */
export function Swipe({ children, onNext, onBack }: { children: ReactNode; onNext?: () => void; onBack?: () => void }) {
  const { width } = useWindowDimensions();
  const x = useRef(new Animated.Value(0)).current;
  const cb = useRef({ onNext, onBack, width });
  cb.current = { onNext, onBack, width };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const { onNext, onBack } = cb.current;
        // Resist when there is nowhere to go in that direction.
        const blocked = (g.dx < 0 && !onNext) || (g.dx > 0 && !onBack);
        x.setValue(blocked ? g.dx * 0.2 : g.dx);
      },
      onPanResponderRelease: (_, g) => {
        const { onNext, onBack, width } = cb.current;
        const far = Math.abs(g.dx) > width * 0.25 || Math.abs(g.vx) > 0.5;
        const go = far ? (g.dx < 0 ? onNext : onBack) : undefined;
        if (!go) {
          Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
          return;
        }
        const dir = g.dx < 0 ? -1 : 1;
        Animated.timing(x, { toValue: dir * width, duration: 140, useNativeDriver: true }).start(() => {
          go();
          // New step comes in from the opposite side.
          x.setValue(-dir * width * 0.35);
          Animated.timing(x, { toValue: 0, duration: 160, useNativeDriver: true }).start();
        });
      },
      onPanResponderTerminate: () => {
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  return (
    <Offset.Provider value={x}>
      <View style={{ flex: 1 }} {...pan.panHandlers}>
        {children}
      </View>
    </Offset.Provider>
  );
}

/** The box that moves with the finger inside a <Swipe>. It fades a little as it leaves. */
export function SwipeCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const x = useContext(Offset);
  const { width } = useWindowDimensions();
  if (!x) return <View style={style}>{children}</View>;
  const opacity = x.interpolate({ inputRange: [-width, 0, width], outputRange: [0, 1, 0], extrapolate: "clamp" });
  return <Animated.View style={[style, { opacity, transform: [{ translateX: x }] }]}>{children}</Animated.View>;
}
