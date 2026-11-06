"use client";
import { backupSchema, type Backup } from "./tasks.ts";
const key = "orbi:workspace:v1";
function storageKey(accountId?: string) {
  return accountId ? `${key}:account:${accountId}` : key;
}
const event = "orbi-workspace-change";
export function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(event, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(event, listener);
  };
}
export function getSnapshot(accountId?: string) {
  try {
    return localStorage.getItem(storageKey(accountId));
  } catch {
    return null;
  }
}
export function getServerSnapshot() {
  return null;
}
function writeGuest(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw Error("Não foi possível guardar neste navegador. Verifique o espaço e as permissões de armazenamento.");
  }
  window.dispatchEvent(new Event(event));
}
// Every writer reads inside the same origin-wide lock, including first-run seeds.
export async function mutateGuest(update: (current: Backup) => Backup, fallback: Backup, accountId?: string) {
  const key = storageKey(accountId);
  if (!navigator.locks)
    throw Error("Atualize o navegador para guardar alterações em segurança entre separadores.");
  await navigator.locks.request(key, () => {
    let raw: string | null;
    try { raw = localStorage.getItem(key); }
    catch { throw Error("Não foi possível ler os dados deste navegador. Verifique as permissões de armazenamento."); }
    let current: Backup;
    try {
      current = raw === null ? fallback : backupSchema.parse(JSON.parse(raw));
    } catch {
      throw Error("A cópia local está danificada. Exporte os dados originais antes de reparar o armazenamento.");
    }
    const next = backupSchema.safeParse(update(current));
    if (!next.success) throw Error("A alteração ultrapassa os limites de 500 tarefas, 50 projetos ou 40 categorias, ou contém dados inválidos. Os dados existentes foram mantidos.");
    writeGuest(key, next.data);
  });
}
