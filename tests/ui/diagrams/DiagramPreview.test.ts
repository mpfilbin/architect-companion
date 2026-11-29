// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, markdownRenders, resetObsidianStandIn } from "obsidian";
import { KrokiClient } from "../../../src/services/kroki";
import DiagramPreview from "../../../src/ui/diagrams/DiagramPreview.svelte";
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
});
