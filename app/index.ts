import { createElement } from "react";
import { registerRootComponent } from "expo";

// Must be imported before the app so the background task is defined at startup.
import "./src/background";
import { flushCrashes, installCrashHandler } from "./src/crash";
import { ErrorBoundary } from "./src/ui/ErrorBoundary";
import App from "./App";

installCrashHandler();
flushCrashes();

registerRootComponent(() => createElement(ErrorBoundary, null, createElement(App)));
