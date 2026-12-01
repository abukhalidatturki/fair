import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/amiri-quran/400.css";
import "./styles.css";
import { App } from "./ui/App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
