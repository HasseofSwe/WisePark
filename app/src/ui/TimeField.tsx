import { useEffect, useState } from "react";
import { TextInput, type TextStyle } from "react-native";
import { parseClock } from "../../../packages/core/src/index.ts";
import { hourText } from "../place-text";
import { C } from "./kit";

/** A clock time you can type ("8", "0830", "8:30"). Shows HH:MM; bad input jumps back. */
export function TimeField({ value, onChange, style, allow24 }: { value: number | null; onChange: (min: number) => void; style?: TextStyle; allow24?: boolean }) {
  const shown = value === null ? "" : hourText(value === 1440 && !allow24 ? 0 : value);
  const [text, setText] = useState(shown);
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(value === 1440 && allow24 ? "24:00" : shown); setBad(false); }, [value]);
  const commit = () => {
    const m = parseClock(text);
    if (m === null || (m === 1440 && !allow24)) { setBad(true); setText(shown); return; }
    setBad(false);
    onChange(m);
  };
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onEndEditing={commit}
      onBlur={commit}
      onSubmitEditing={commit}
      selectTextOnFocus
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      placeholder="00:00"
      accessibilityLabel="Tid"
      style={[{ fontSize: 17, fontWeight: "800", color: C.navy, width: 76, textAlign: "center", paddingVertical: 6, borderBottomWidth: 2, borderBottomColor: bad ? C.red : C.blue }, style]}
    />
  );
}
