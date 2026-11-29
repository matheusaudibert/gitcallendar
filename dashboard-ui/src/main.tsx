import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LocaleProvider } from "@/lib/i18n";
import "./index.css";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LocaleProvider locale="pt-BR">
      <App />
    </LocaleProvider>
  </StrictMode>,
);
