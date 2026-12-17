import { afterEach, describe, expect, it, vi } from "vitest";
import { KrokiClient, type KrokiRequest } from "../../../src/infrastructure/obsidian/kroki";

const enc = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const ok = (body: string) => ({ status: 200, text: body, arrayBuffer: enc(body) });
const OFF = "Kroki is off. Enable it in Settings → Architect Companion.";

function client(enabled = true, request: KrokiRequest = vi.fn(async () => ok("<svg/>")), url = "https://kroki.io") {
  const settings = { enabled, url };
  const mock = request as ReturnType<typeof vi.fn>;
  return { settings, request: mock, kroki: new KrokiClient(() => settings, request) };
}

describe("Rendering a diagram with Kroki", () => {
  afterEach(() => vi.useRealTimers());

  describe("when Kroki is on", () => {
    it("returns the SVG", async () => {
      const { kroki } = client();
      expect(await kroki.svg("plantuml", "@startuml\n@enduml")).toBe("<svg/>");
    });

    it("posts the source as text", async () => {
      const { kroki, request } = client();
      await kroki.svg("plantuml", "@startuml\n@enduml");
      expect(request).toHaveBeenCalledWith({
        url: "https://kroki.io/plantuml/svg", method: "POST", contentType: "text/plain",
        headers: { Accept: "image/svg+xml" }, body: "@startuml\n@enduml", throw: false,
      });
    });
  });

  describe("when Kroki is off", () => {
    it("refuses an SVG, saying how to turn it on", async () => {
      await expect(client(false).kroki.svg("plantuml", "x")).rejects.toThrow(OFF);
    });

    it("refuses a PNG", async () => {
      await expect(client(false).kroki.png("plantuml", "x")).rejects.toThrow("Kroki is off.");
    });

    it("fails the connection test", async () => {
      expect(await client(false).kroki.test()).toEqual({ ok: false, message: OFF });
    });

    it("makes no request at all, not even for the connection test", async () => {
      const { kroki, request } = client(false);
      await kroki.svg("plantuml", "x").catch(() => undefined);
      await kroki.png("plantuml", "x").catch(() => undefined);
      await kroki.test();
      expect(request).not.toHaveBeenCalled();
    });
  });

  describe("when the diagram can't be sent", () => {
    it("never sends Mermaid", async () => {
      await expect(client().kroki.svg("mermaid", "graph TD")).rejects.toThrow("Mermaid renders locally");
    });

    it("never sends an unknown type", async () => {
      await expect(client().kroki.svg("svg", "x")).rejects.toThrow("Choose a supported diagram type");
    });

    it("never sends empty source", async () => {
      await expect(client().kroki.svg("plantuml", "  \n")).rejects.toThrow("Diagram source is empty");
    });

    it("makes no request", async () => {
      const { kroki, request } = client();
      await kroki.svg("mermaid", "graph TD").catch(() => undefined);
      await kroki.svg("svg", "x").catch(() => undefined);
      await kroki.svg("plantuml", "  \n").catch(() => undefined);
      expect(request).not.toHaveBeenCalled();
    });
  });

  describe("when Kroki returns an error", () => {
    it("reports the first 500 characters of the error body", async () => {
      const long = "x".repeat(600);
      const { kroki } = client(true, vi.fn(async () => ({ status: 400, text: `  ${long}  `, arrayBuffer: enc(long) })));
      await expect(kroki.svg("d2", "a")).rejects.toThrow(long.slice(0, 500));
    });

    it("reports the status when the body is empty", async () => {
      const { kroki } = client(true, vi.fn(async () => ({ status: 503, text: "", arrayBuffer: enc("") })));
      await expect(kroki.svg("d2", "a")).rejects.toThrow("Kroki returned 503");
    });
  });

  describe("when Kroki does not answer", () => {
    it("times out after 20 seconds", async () => {
      vi.useFakeTimers();
      const { kroki } = client(true, vi.fn(() => new Promise<never>(() => {})));
      const settled = kroki.svg("d2", "a").catch((error: Error) => error);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(((await settled) as Error).message).toBe("Kroki did not respond within 20 seconds.");
    });
  });

  describe("when the response is over 5 MB", () => {
    it("rejects it", async () => {
      const { kroki } = client(true, vi.fn(async () => ({ status: 200, text: "", arrayBuffer: new ArrayBuffer(5 * 1024 * 1024 + 1) })));
      await expect(kroki.png("d2", "a")).rejects.toThrow("Kroki response is larger than 5 MB");
    });
  });
});

describe("Caching SVGs", () => {
  describe("when the same SVG is asked for twice", () => {
    it("asks Kroki once", async () => {
      const { kroki, request } = client();
      await kroki.svg("d2", "a");
      await kroki.svg("d2", "a");
      expect(request).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the server's URL changes", () => {
    it("asks again, since the cache is keyed by URL", async () => {
      const { kroki, request, settings } = client();
      await kroki.svg("d2", "a");
      settings.url = "https://other.example";
      await kroki.svg("d2", "a");
      expect(request).toHaveBeenCalledTimes(2);
    });
  });

  describe("when more than 24 SVGs are cached", () => {
    it("evicts the least recent", async () => {
      const { kroki, request } = client();
      await kroki.svg("d2", "a");
      for (let i = 0; i < 24; i += 1) await kroki.svg("d2", `s${i}`);
      const before = request.mock.calls.length;
      await kroki.svg("d2", "a");
      expect(request.mock.calls.length).toBe(before + 1);
    });
  });

  describe("when a PNG is asked for twice", () => {
    it("asks Kroki each time, since PNGs are not cached", async () => {
      const { kroki, request } = client(true, vi.fn(async () => ok("PNG")));
      await kroki.png("graphviz", "digraph{}");
      await kroki.png("graphviz", "digraph{}");
      expect(request).toHaveBeenCalledTimes(2);
    });

    it("posts to /png asking for image/png", async () => {
      const { kroki, request } = client(true, vi.fn(async () => ok("PNG")));
      await kroki.png("graphviz", "digraph{}");
      expect(request.mock.calls[0][0]).toMatchObject({ url: "https://kroki.io/graphviz/png", headers: { Accept: "image/png" } });
    });
  });
});

describe("Testing the connection", () => {
  describe("when Kroki answers", () => {
    it("is ok", async () => {
      expect(await client().kroki.test()).toEqual({ ok: true });
    });

    it("renders a small Mermaid diagram on the server", async () => {
      const { kroki, request } = client();
      await kroki.test();
      expect(request.mock.calls[0][0]).toMatchObject({ url: "https://kroki.io/mermaid/svg", body: "graph TD\nA-->B\n" });
    });

    it("contacts the server on every test", async () => {
      const { kroki, request } = client();
      await kroki.test();
      await kroki.test();
      expect(request).toHaveBeenCalledTimes(2);
    });
  });

  describe("when Kroki fails", () => {
    it("reports the error", async () => {
      const failing = client(true, vi.fn(async () => ({ status: 500, text: "boom", arrayBuffer: enc("boom") })));
      expect(await failing.kroki.test()).toEqual({ ok: false, message: "boom" });
    });
  });
});

describe("Turning Kroki off during a request", () => {
  const setup = () => {
    let resolve!: (value: ReturnType<typeof ok>) => void;
    const request = vi.fn()
      .mockImplementationOnce(() => new Promise((r) => { resolve = r; }))
      .mockImplementation(async () => ok("<svg/>"));
    const fake = client(true, request as unknown as KrokiRequest);
    const pending = fake.kroki.svg("d2", "a").catch((error: Error) => error);
    fake.settings.enabled = false;
    resolve(ok("<svg/>"));
    return { ...fake, pending };
  };

  it("drops a response that arrives afterwards, saying Kroki is off", async () => {
    expect(((await setup().pending) as Error).message).toBe(OFF);
  });

  it("does not cache the dropped response", async () => {
    const { pending, settings, kroki, request } = setup();
    await pending;
    settings.enabled = true;
    await kroki.svg("d2", "a");
    expect(request).toHaveBeenCalledTimes(2);
  });
});
