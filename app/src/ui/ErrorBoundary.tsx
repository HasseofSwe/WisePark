/** If a screen crashes: a calm "Något gick fel" page instead of a white screen. Data is kept. */
import { Component, type ReactNode } from "react";
import { Text, View } from "react-native";
import { recordCrash } from "../crash";
import { deviceLang, translate } from "../i18n";
import { Btn, C, T } from "./kit";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; tries: number }> {
  state = { failed: false, tries: 0 };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    recordCrash(error, false);
  }
  render() {
    if (!this.state.failed) return <View key={this.state.tries} style={{ flex: 1 }}>{this.props.children}</View>;
    const lang = deviceLang();
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: "center", padding: 24 }}>
        <Text style={[T.h1, { textAlign: "center" }]}>{translate(lang, "crash.title")}</Text>
        <Text style={[T.body, { textAlign: "center", marginTop: 8, color: C.mut }]}>{translate(lang, "crash.body")}</Text>
        <Btn label={translate(lang, "crash.retry")} variant="yellow" onPress={() => this.setState((s) => ({ failed: false, tries: s.tries + 1 }))} />
      </View>
    );
  }
}
