"use client";
const key = "orbi:workspace:v1";
const event = "orbi-workspace-change";
export function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(event, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(event, listener);
  };
}
export function getSnapshot() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function getServerSnapshot() {
  return null;
}
export function writeGuest(value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event(event));
}
