import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.js";
import UpdateBanner from "./components/UpdateBanner.js";
import "./index.css";
import { initTheme } from "./lib/theme.js";

initTheme();

// Press ripple: remember where a button was touched so the light spreads from the finger.
document.addEventListener("pointerdown", (e) => {
  const b = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".btn");
  if (!b) return;
  const r = b.getBoundingClientRect();
  b.style.setProperty("--px", `${e.clientX - r.left}px`);
  b.style.setProperty("--py", `${e.clientY - r.top}px`);
}, { passive: true });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
      <UpdateBanner />
    </BrowserRouter>
  </React.StrictMode>,
);
