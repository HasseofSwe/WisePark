import { StyleSheet } from "react-native";

/** Placeholder colour must be set explicitly: Android in dark mode otherwise draws it near-white on our white inputs. */
export const PLACEHOLDER = "#7a879c";

export const s = StyleSheet.create({
  input: { borderWidth: 1, borderColor: "#ccd3db", borderRadius: 12, padding: 12, fontSize: 17, backgroundColor: "#fff", color: "#0b1726" },
});
