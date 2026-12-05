import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./flows.css";
import { installBackButton } from "./lib/backButton";

installBackButton();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
