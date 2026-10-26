"use client";

import { useSyncExternalStore } from "react";
import { setTheme, subscribeTheme, themeSnapshot, serverThemeSnapshot } from "@/lib/theme";
import { Icon } from "./icon";

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, themeSnapshot, serverThemeSnapshot);
  const dark = theme === "dark";
  const label = dark ? "Tema escuro" : "Tema claro";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      aria-pressed={dark}
      title={dark ? "Ativar tema claro" : "Ativar tema escuro"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <Icon name={dark ? "moon" : "sun"} size={18} />
      <span>{label}</span>
    </button>
  );
}
