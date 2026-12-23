import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { applyUiAppearance, applyUiDensity, readUiPreferences } from "./lib/uiPreferences";
import "./index.css";

const initialPrefs = readUiPreferences();
applyUiAppearance(initialPrefs.surface, initialPrefs.accent);
applyUiDensity(initialPrefs.density);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
