import { registerRootComponent } from "expo";

// Must be imported before the app so the background task is defined at startup.
import "./src/background";
import App from "./App";

registerRootComponent(App);
