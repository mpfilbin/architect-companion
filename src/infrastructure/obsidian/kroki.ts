import { requestUrl } from "obsidian";
import { isDiagramType } from "../../domain/diagrams";
import type { Kroki } from "../../kernel/ports/Kroki";
import type { KrokiSettings } from "../../settings";

export interface KrokiResponse {
  status: number;
  text: string;
  arrayBuffer: ArrayBuffer;
}

export type KrokiRequest = (param: {
  url: string;
  method: "POST";
  contentType: string;
  headers: Record<string, string>;
  body: string;
  throw: false;
}) => Promise<KrokiResponse>;

export const KROKI_TIMEOUT_MS = 20_000;
export const KROKI_MAX_BYTES = 5 * 1024 * 1024;
export const KROKI_CACHE_LIMIT = 24;
const OFF = "Kroki is off. Enable it in Settings → Architect Companion.";
const ACCEPT = { svg: "image/svg+xml", png: "image/png" } as const;

/** Kroki answered 400: it read the source and could not draw it. Other failures say nothing about the source. */
export class KrokiRejection extends Error {}

const obsidianRequest: KrokiRequest = async (param) => {
  const response = await requestUrl(param);
  const failed = response.status < 200 || response.status >= 300;
  return { status: response.status, text: failed ? response.text : "", arrayBuffer: response.arrayBuffer };
};

/**
 * The only network client in the plugin (C-12). Sends diagram source to the user's Kroki server, and only
 * while Kroki is enabled. Responses are returned as text/bytes; callers show SVG only as <img> data URLs.
 */
export class KrokiClient implements Kroki {
  private readonly cache = new Map<string, string>();

  constructor(private readonly settings: () => KrokiSettings, private readonly request: KrokiRequest = obsidianRequest) {}

  get enabled(): boolean {
    return this.settings().enabled;
  }

  get url(): string {
    return this.settings().url;
  }

  async svg(type: string, source: string): Promise<string> {
    this.check(type, source);
    return this.svgUnchecked(type, source);
  }

  async png(type: string, source: string): Promise<ArrayBuffer> {
    this.check(type, source);
    return this.call(type, source, "png");
  }

  async test(): Promise<{ ok: true } | { ok: false; message: string }> {
    try {
      if (!this.enabled) throw new Error(OFF);
      await this.call("mermaid", "graph TD\nA-->B\n", "svg");
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Connection failed" };
    }
  }

  private check(type: string, source: string): void {
    if (!this.enabled) throw new Error(OFF);
    if (type === "mermaid") throw new Error("Mermaid renders locally");
    if (!isDiagramType(type)) throw new Error("Choose a supported diagram type");
    if (!source.trim()) throw new Error("Diagram source is empty");
  }

  private async svgUnchecked(type: string, source: string): Promise<string> {
    const key = `${this.url}|${type}|${source}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    const svg = new TextDecoder().decode(await this.call(type, source, "svg"));
    this.cache.set(key, svg);
    while (this.cache.size > KROKI_CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    return svg;
  }

  private async call(type: string, source: string, format: "svg" | "png"): Promise<ArrayBuffer> {
    if (!this.enabled) throw new Error(OFF);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Kroki did not respond within 20 seconds.")), KROKI_TIMEOUT_MS);
    });
    try {
      const response = await Promise.race([
        this.request({
          url: `${this.url}/${type}/${format}`,
          method: "POST",
          contentType: "text/plain",
          headers: { Accept: ACCEPT[format] },
          body: source,
          throw: false,
        }),
        timeout,
      ]);
      if (!this.enabled) throw new Error(OFF);
      if (response.status < 200 || response.status >= 300) {
        const detail = (response.text ?? "").trim().slice(0, 500);
        const message = detail || `Kroki returned ${response.status}`;
        throw response.status === 400 ? new KrokiRejection(message) : new Error(message);
      }
      if (response.arrayBuffer.byteLength > KROKI_MAX_BYTES) throw new Error("Kroki response is larger than 5 MB");
      return response.arrayBuffer;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }
}
