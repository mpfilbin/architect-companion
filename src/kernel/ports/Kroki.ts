/** The Kroki diagram server, as the screens and services use it. The only network client in the plugin (C-12). */
export interface Kroki {
  /** Whether Kroki is switched on and its host trusted. While off, every request fails without leaving the device. */
  readonly enabled: boolean;
  /** The server address from the settings. */
  readonly url: string;
  /** Draws `source` as SVG text. */
  svg(type: string, source: string): Promise<string>;
  /** Draws `source` as a PNG. */
  png(type: string, source: string): Promise<ArrayBuffer>;
  /** Asks the server to draw a small diagram, to check the settings. */
  test(): Promise<{ ok: true } | { ok: false; message: string }>;
}
