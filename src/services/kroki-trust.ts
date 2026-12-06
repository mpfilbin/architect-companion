/**
 * Which Kroki server this device has confirmed (C-12). The confirmation is kept in Obsidian's vault-specific local
 * storage, on this device and outside the vault, not in data.json: a data.json that arrives with a shared or synced
 * vault can switch Kroki on, but cannot make this device send diagram source to a server nobody here agreed to.
 */
export const KROKI_TRUST_KEY = "architect-companion:kroki-host";

/** The part of Obsidian's App that holds vault-specific local storage (1.8.7 and later). */
export interface LocalStore {
  loadLocalStorage(key: string): unknown;
  saveLocalStorage(key: string, data: unknown | null): void;
}

export function isKrokiHostTrusted(app: LocalStore, url: string): boolean {
  return app.loadLocalStorage(KROKI_TRUST_KEY) === url;
}

/** Records that the user agreed to send diagram source to `url` (the one host: confirming another replaces it). */
export function trustKrokiHost(app: LocalStore, url: string): void {
  app.saveLocalStorage(KROKI_TRUST_KEY, url);
}
