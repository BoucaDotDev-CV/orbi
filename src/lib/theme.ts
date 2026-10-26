export type Theme = "light" | "dark";
export const themeStorageKey = "orbi:theme";
const themeEvent = "orbi-theme-change";
const darkQuery = "(prefers-color-scheme: dark)";

// Runs in the document head before content paints. Only fixed application code
// is embedded here; no user content or request values enter the script.
export const themeScript = `(function(){var t;try{t=localStorage.getItem("${themeStorageKey}")}catch(e){}document.documentElement.dataset.theme=t==="light"||t==="dark"?t:window.matchMedia("${darkQuery}").matches?"dark":"light"})()`;

function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(themeStorageKey);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function setTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(themeStorageKey, theme);
  } catch {
    // Switching remains available when storage is blocked or full.
  }
  window.dispatchEvent(new Event(themeEvent));
}

export function subscribeTheme(listener: () => void) {
  const media = window.matchMedia(darkQuery);
  function systemTheme() {
    if (savedTheme()) return;
    applyTheme(media.matches ? "dark" : "light");
    listener();
  }
  function storageTheme(event: StorageEvent) {
    if (event.key !== themeStorageKey && event.key !== null) return;
    applyTheme(savedTheme() ?? (media.matches ? "dark" : "light"));
    listener();
  }
  window.addEventListener(themeEvent, listener);
  window.addEventListener("storage", storageTheme);
  media.addEventListener("change", systemTheme);
  return () => {
    window.removeEventListener(themeEvent, listener);
    window.removeEventListener("storage", storageTheme);
    media.removeEventListener("change", systemTheme);
  };
}

export function themeSnapshot(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function serverThemeSnapshot(): Theme {
  return "light";
}
