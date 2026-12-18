import type { Kroki } from "../../../src/kernel/ports/Kroki";

/** Records what it is asked to draw, on or off. `draw` decides the answer. While off it rejects, as the client does. */
export class RecordingKroki implements Kroki {
  readonly url = "https://kroki.example.com";
  readonly requests: { type: string; source: string }[] = [];
  draw: (type: string, source: string) => Promise<string> = async () => "<svg k/>";

  constructor(readonly enabled = true) {}

  async svg(type: string, source: string): Promise<string> {
    this.requests.push({ type, source });
    if (!this.enabled) throw new Error("Kroki is off");
    return this.draw(type, source);
  }

  async png(type: string, source: string): Promise<ArrayBuffer> {
    return new TextEncoder().encode(await this.svg(type, source)).buffer;
  }

  async test(): Promise<{ ok: true }> {
    return { ok: true };
  }
}
