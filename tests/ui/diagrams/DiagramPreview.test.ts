// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync, mount } from "svelte";
import { App, MarkdownRenderer, markdownRenders, resetObsidianStandIn } from "obsidian";
import { KrokiClient } from "../../../src/services/kroki";
import DiagramPreview from "../../../src/ui/diagrams/DiagramPreview.svelte";
import PreviewHarness from "./PreviewHarness.svelte";
import { click, render } from "../../support/svelte";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

function setup(type: string, source: string, enabled: boolean, response = { status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }) {
  const request = vi.fn(async () => response);
  const plugin = { kroki: new KrokiClient(() => ({ enabled, url: "https://kroki.io" }), request), openSettings: vi.fn() };
  const host = { app: new App(), plugin, setProject: vi.fn(), persist: vi.fn() };
  const target = render(DiagramPreview, { host, type, source });
  return { target, request, plugin };
}

describe("DiagramPreview", () => {
  it("renders Mermaid locally after 700 ms with a safe fence", async () => {
    vi.useFakeTimers();
    const { target, request } = setup("mermaid", "graph TD\n%% ``` x\nA-->B", true);
    await vi.advanceTimersByTimeAsync(699);
    expect(markdownRenders).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(markdownRenders).toHaveLength(1));
    expect(markdownRenders[0].markdown).toBe("````mermaid\ngraph TD\n%% ``` x\nA-->B\n````");
    expect(target.querySelector(".ac-mermaid pre")).not.toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("explains that other types need Kroki while it is off, and makes no request", async () => {
    vi.useFakeTimers();
    const { target, request, plugin } = setup("plantuml", "@startuml\n@enduml", false);
    await vi.advanceTimersByTimeAsync(700);
    expect(target.querySelector(".ac-kroki-off")?.textContent).toContain(
      "Rendering PlantUML needs Kroki. Enable it in Settings → Architect Companion.",
    );
    click(target.querySelector<HTMLButtonElement>(".ac-open-settings")!);
    expect(plugin.openSettings).toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it("follows Kroki being turned on in settings when the window regains focus", async () => {
    vi.useFakeTimers();
    const settings = { enabled: false, url: "https://kroki.io" };
    const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }));
    const plugin = { kroki: new KrokiClient(() => settings, request), openSettings: vi.fn() };
    const host = { app: new App(), plugin, setProject: vi.fn(), persist: vi.fn() };
    const target = render(DiagramPreview, { host, type: "plantuml", source: "@startuml\n@enduml" });
    await vi.advanceTimersByTimeAsync(700);
    expect(target.querySelector(".ac-kroki-off")).not.toBeNull();
    expect(request).not.toHaveBeenCalled();

    settings.enabled = true;
    window.dispatchEvent(new Event("focus"));
    flushSync();
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelector("img.ac-diagram-image")).not.toBeNull());
    expect(target.querySelector(".ac-kroki-off")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when Kroki is turned off before a scheduled render fires", async () => {
    vi.useFakeTimers();
    const settings = { enabled: true, url: "https://kroki.io" };
    const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }));
    const plugin = { kroki: new KrokiClient(() => settings, request), openSettings: vi.fn() };
    const host = { app: new App(), plugin, setProject: vi.fn(), persist: vi.fn() };
    const target = render(DiagramPreview, { host, type: "plantuml", source: "@startuml\n@enduml" });
    settings.enabled = false;
    await vi.advanceTimersByTimeAsync(700);
    flushSync();
    expect(request).not.toHaveBeenCalled();
    expect(target.querySelector(".ac-kroki-off")).not.toBeNull();
  });

  it("shows a Kroki SVG only as a data-URL image", async () => {
    vi.useFakeTimers();
    const { target } = setup("plantuml", "@startuml\n@enduml", true, { status: 200, text: "<svg><script>x</script></svg>", arrayBuffer: enc("<svg><script>x</script></svg>") });
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelector("img.ac-diagram-image")).not.toBeNull());
    const img = target.querySelector<HTMLImageElement>("img.ac-diagram-image")!;
    expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(img.alt).toBe("Rendered diagram");
    expect(target.querySelector("script")).toBeNull();
    expect(target.querySelector("svg")).toBeNull();
  });

  it("shows Kroki errors in a callout", async () => {
    vi.useFakeTimers();
    const { target } = setup("d2", "a ->", true, { status: 400, text: "syntax error", arrayBuffer: enc("syntax error") });
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelector(".ac-preview-error")?.textContent).toBe("syntax error"));
  });

  it("keeps only the newest Mermaid render when an older one finishes late", async () => {
    vi.useFakeTimers();
    const original = MarkdownRenderer.render.bind(MarkdownRenderer);
    let release!: () => void;
    let calls = 0;
    vi.spyOn(MarkdownRenderer, "render").mockImplementation(async (...args) => {
      calls += 1;
      if (calls === 1) await new Promise<void>((resolve) => (release = resolve));
      return original(...args);
    });
    const host = { app: new App(), plugin: { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), vi.fn()), openSettings: vi.fn() }, setProject: vi.fn(), persist: vi.fn() };
    const target = document.body.appendChild(document.createElement("div"));
    const api = mount(PreviewHarness, { target, props: { host, type: "mermaid", source: "graph TD\nA-->B" } } as never) as { set(t: string, s: string): void };
    flushSync();
    await vi.advanceTimersByTimeAsync(700);
    expect(calls).toBe(1);
    api.set("mermaid", "graph TD\nC-->D");
    flushSync();
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelectorAll(".ac-mermaid pre")).toHaveLength(1));
    release();
    await vi.advanceTimersByTimeAsync(10);
    const pres = target.querySelectorAll(".ac-mermaid pre");
    expect(pres).toHaveLength(1);
    expect(pres[0].textContent).toContain("C-->D");
    vi.restoreAllMocks();
  });

  it("drops the previous image when a later render fails", async () => {
    vi.useFakeTimers();
    let ok = true;
    const request = vi.fn(async () => (ok ? { status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") } : { status: 400, text: "bad", arrayBuffer: enc("bad") }));
    const host = { app: new App(), plugin: { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request), openSettings: vi.fn() }, setProject: vi.fn(), persist: vi.fn() };
    const target = document.body.appendChild(document.createElement("div"));
    const api = mount(PreviewHarness, { target, props: { host, type: "d2", source: "a -> b" } } as never) as { set(t: string, s: string): void };
    flushSync();
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelector("img.ac-diagram-image")).not.toBeNull());
    ok = false;
    api.set("d2", "a -> c");
    flushSync();
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelector(".ac-preview-error")?.textContent).toBe("bad"));
    expect(target.querySelector("img")).toBeNull();
  });

  it("starts each new Kroki render fitted", async () => {
    vi.useFakeTimers();
    const host = { app: new App(), plugin: { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }))), openSettings: vi.fn() }, setProject: vi.fn(), persist: vi.fn() };
    const target = document.body.appendChild(document.createElement("div"));
    const api = mount(PreviewHarness, { target, props: { host, type: "d2", source: "a -> b" } } as never) as { set(t: string, s: string): void };
    flushSync();
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelector(".ac-zoom img.ac-diagram-image")).not.toBeNull());
    const view = target.querySelector<HTMLElement>(".ac-zoom-view")!;
    const img = view.querySelector("img")!;
    for (const [el, key, value] of [[view, "clientWidth", 500], [view, "clientHeight", 400], [img, "naturalWidth", 1000], [img, "naturalHeight", 500]] as const) Object.defineProperty(el, key, { value, configurable: true });
    click(target.querySelector(".ac-zoom-in")!);
    expect(target.querySelector(".is-zoomed")).not.toBeNull();
    api.set("d2", "a -> c");
    flushSync();
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(target.querySelector(".ac-zoom img")).not.toBeNull());
    expect(target.querySelector(".is-zoomed")).toBeNull();
  });

  describe("fitting a Mermaid diagram to its room", () => {
    let resized: () => void = () => {};
    beforeEach(() => vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { resized = callback; } observe() {} disconnect() {} }));
    afterEach(() => vi.unstubAllGlobals());

    const define = (el: Element, values: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { value, writable: true, configurable: true });
    };
    const size = (svg: Element) => [(svg as SVGElement).style.getPropertyValue("width"), (svg as SVGElement).style.getPropertyValue("height")];

    async function rendered() {
      vi.useFakeTimers();
      const { target } = setup("mermaid", "graph TD\nA-->B", true);
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-mermaid pre")).not.toBeNull());
      return target.querySelector<HTMLElement>(".ac-mermaid")!;
    }
    const drawn = (box: HTMLElement, viewBox = { width: 1000, height: 500 }) => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      define(svg, { viewBox: { baseVal: viewBox } });
      box.append(svg);
      return svg;
    };

    it("sizes the diagram to the largest that fits its room, from its viewBox, as the diagram is drawn", async () => {
      const box = await rendered();
      define(box, { clientWidth: 500, clientHeight: 400 });
      const svg = drawn(box);
      await vi.waitFor(() => expect(size(svg)).toEqual(["500px", "250px"]));
      expect(svg.style.getPropertyPriority("width")).toBe("important");
    });

    it("follows the room as it grows and shrinks, in width as well as height", async () => {
      const box = await rendered();
      define(box, { clientWidth: 500, clientHeight: 400 });
      const svg = drawn(box);
      await vi.waitFor(() => expect(size(svg)).toEqual(["500px", "250px"]));
      define(box, { clientWidth: 900, clientHeight: 400 });
      resized();
      expect(size(svg)).toEqual(["800px", "400px"]);
      define(box, { clientWidth: 200, clientHeight: 400 });
      resized();
      expect(size(svg)).toEqual(["200px", "100px"]);
      define(box, { clientWidth: 2000, clientHeight: 2000 });
      resized();
      expect(size(svg)).toEqual(["2000px", "1000px"]);
    });

    it("leaves a diagram without a usable viewBox, or a room without size, to the styles", async () => {
      const box = await rendered();
      define(box, { clientWidth: 500, clientHeight: 400 });
      const bare = drawn(box, { width: 0, height: 0 });
      await Promise.resolve();
      resized();
      expect(size(bare)).toEqual(["", ""]);
      bare.remove();
      define(box, { clientWidth: 0, clientHeight: 0 });
      const svg = drawn(box);
      await Promise.resolve();
      resized();
      expect(size(svg)).toEqual(["", ""]);
    });
  });
});
