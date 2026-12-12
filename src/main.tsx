import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { SplashVideo } from "./components/SplashVideo";
import "./index.css";
import "./flows.css";
import "./styles/polish.css";
import { installBackButton } from "./lib/backButton";

installBackButton();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <SplashVideo />
  </React.StrictMode>,
);
