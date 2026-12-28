import { createElement } from "react";
import { AppRegistry, Platform } from "react-native";
import { registerRootComponent } from "expo";

// Must be imported before the app so the background task is defined at startup.
import { flushCrashes, installCrashHandler } from "./src/crash";
import { ErrorBoundary } from "./src/ui/ErrorBoundary";
import App from "./App";
import { runDriveExit } from "./src/drive-task";

installCrashHandler();
// Started by the native WpDrive module when you leave the car with the app closed.
if (Platform.OS === "android") AppRegistry.registerHeadlessTask("WpDriveExit", () => async (data: { mode?: string }) => { try { await runDriveExit(data?.mode); } catch { /* the plain notice stays */ } });
flushCrashes();

registerRootComponent(() => createElement(ErrorBoundary, null, createElement(App)));
