import { StyleSheet } from "react-native";
import { C, themed } from "../ui/kit";

/** Placeholder colour must be set explicitly: Android in dark mode otherwise draws it near-white on our white inputs. */
export const PLACEHOLDER = "#7a879c";

export const s = themed(() => StyleSheet.create({
  input: { borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, padding: 12, fontSize: 17, backgroundColor: C.field, color: C.navy },
}));
