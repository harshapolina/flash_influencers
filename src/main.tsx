import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { SplashVideo } from "./components/SplashVideo";
import "./index.css";
import "./flows.css";
import "./styles/polish.css";
import { installBackButton, installWebBack } from "./lib/backButton";
import { tagDevice } from "./lib/device";
import { installTapHaptics } from "./lib/haptics";
import { installMapCredits } from "./lib/mapCredit";

tagDevice();
installTapHaptics();
installMapCredits();
installBackButton();
installWebBack();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <SplashVideo />
  </React.StrictMode>,
);
