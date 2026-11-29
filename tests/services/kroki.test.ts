import { afterEach, describe, expect, it, vi } from "vitest";
import { KrokiClient, type KrokiRequest } from "../../src/services/kroki";

afterEach(() => vi.useRealTimers());

const enc = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const ok = (body: string) => ({ status: 200, text: body, arrayBuffer: enc(body) });

function client(enabled = true, request: KrokiRequest = vi.fn(async () => ok("<svg/>")), url = "https://kroki.io") {
  const settings = { enabled, url };
  return { settings, request, kroki: new KrokiClient(() => settings, request) };
}

describe("KrokiClient", () => {
  it("POSTs the source as text and returns the SVG", async () => {
    const { kroki, request } = client();
    expect(await kroki.svg("plantuml", "@startuml\n@enduml")).toBe("<svg/>");
    expect(request).toHaveBeenCalledWith({
      url: "https://kroki.io/plantuml/svg", method: "POST", contentType: "text/plain",
      headers: { Accept: "image/svg+xml" }, body: "@startuml\n@enduml", throw: false,
    });
  });

  it("makes no request at all while disabled — including the connection test", async () => {
    const { kroki, request } = client(false);
    await expect(kroki.svg("plantuml", "x")).rejects.toThrow("Kroki is off. Enable it in Settings → Architect Companion.");
    await expect(kroki.png("plantuml", "x")).rejects.toThrow("Kroki is off.");
    expect(await kroki.test()).toEqual({ ok: false, message: "Kroki is off. Enable it in Settings → Architect Companion." });
    expect(request).not.toHaveBeenCalled();
  });

  it("never sends Mermaid, unknown types or empty source", async () => {
    const { kroki, request } = client();
    await expect(kroki.svg("mermaid", "graph TD")).rejects.toThrow("Mermaid renders locally");
    await expect(kroki.svg("svg", "x")).rejects.toThrow("Choose a supported diagram type");
    await expect(kroki.svg("plantuml", "  \n")).rejects.toThrow("Diagram source is empty");
    expect(request).not.toHaveBeenCalled();
  });

  it("reports the error body or the status", async () => {
    const long = "x".repeat(600);
    const failing = client(true, vi.fn(async () => ({ status: 400, text: `  ${long}  `, arrayBuffer: enc(long) })));
    await expect(failing.kroki.svg("d2", "a")).rejects.toThrow(long.slice(0, 500));
    const empty = client(true, vi.fn(async () => ({ status: 503, text: "", arrayBuffer: enc("") })));
    await expect(empty.kroki.svg("d2", "a")).rejects.toThrow("Kroki returned 503");
  });

  it("times out after 20 seconds", async () => {
    vi.useFakeTimers();
    const { kroki } = client(true, vi.fn(() => new Promise<never>(() => {})));
    const pending = expect(kroki.svg("d2", "a")).rejects.toThrow("Kroki did not respond within 20 seconds.");
    await vi.advanceTimersByTimeAsync(20_000);
    await pending;
  });

  it("rejects responses over 5 MB", async () => {
    const big = new ArrayBuffer(5 * 1024 * 1024 + 1);
    const { kroki } = client(true, vi.fn(async () => ({ status: 200, text: "", arrayBuffer: big })));
    await expect(kroki.png("d2", "a")).rejects.toThrow("Kroki response is larger than 5 MB");
  });

  it("caches SVGs per url|type|source, evicting the least recent after 24", async () => {
    const { kroki, request, settings } = client();
    await kroki.svg("d2", "a");
    await kroki.svg("d2", "a");
    expect(request).toHaveBeenCalledTimes(1);
    settings.url = "https://other.example";
    await kroki.svg("d2", "a");
    expect(request).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 24; i += 1) await kroki.svg("d2", `s${i}`);
    const before = (request as ReturnType<typeof vi.fn>).mock.calls.length;
    await kroki.svg("d2", "a"); // 26 keys were added; the two oldest (kroki.io|d2|a, other|d2|a) were evicted
    expect((request as ReturnType<typeof vi.fn>).mock.calls.length).toBe(before + 1);
  });

  it("PNG uses /png and is not cached", async () => {
    const { kroki, request } = client(true, vi.fn(async () => ok("PNG")));
    await kroki.png("graphviz", "digraph{}");
    await kroki.png("graphviz", "digraph{}");
    expect(request).toHaveBeenCalledTimes(2);
    expect((request as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({ url: "https://kroki.io/graphviz/png", headers: { Accept: "image/png" } });
  });

  it("tests the connection with a Mermaid diagram", async () => {
    const { kroki, request } = client();
    expect(await kroki.test()).toEqual({ ok: true });
    expect((request as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({ url: "https://kroki.io/mermaid/svg", body: "graph TD\nA-->B\n" });
    const failing = client(true, vi.fn(async () => ({ status: 500, text: "boom", arrayBuffer: enc("boom") })));
    expect(await failing.kroki.test()).toEqual({ ok: false, message: "boom" });
  });

  it("contacts the server on every connection test", async () => {
    const { kroki, request } = client();
    expect(await kroki.test()).toEqual({ ok: true });
    expect(await kroki.test()).toEqual({ ok: true });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("drops a response that arrives after Kroki was turned off, without caching it", async () => {
    let resolve!: (value: ReturnType<typeof ok>) => void;
    const request = vi.fn()
      .mockImplementationOnce(() => new Promise((r) => { resolve = r; }))
      .mockImplementation(async () => ok("<svg/>"));
    const { kroki, settings } = client(true, request as unknown as KrokiRequest);
    const pending = expect(kroki.svg("d2", "a")).rejects.toThrow("Kroki is off. Enable it in Settings → Architect Companion.");
    settings.enabled = false;
    resolve(ok("<svg/>"));
    await pending;
    settings.enabled = true;
    await kroki.svg("d2", "a");
    expect(request).toHaveBeenCalledTimes(2);
  });
});
