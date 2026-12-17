// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { flushSync, mount } from "svelte";
import { Component, MarkdownRenderer, markdownRenders, menus, mermaidStub, resetObsidianStandIn } from "obsidian";
import { KrokiClient } from "../../../src/infrastructure/obsidian/kroki";
import DiagramPreview from "../../../src/ui/diagrams/DiagramPreview.svelte";
import PreviewHarness from "./PreviewHarness.svelte";
import { realUiPorts } from "../../support/real-ui-ports";
import { click, render } from "../../support/svelte";
import { makeApp } from "../../support/vault";

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
const ok = (text = "<svg/>") => ({ status: 200, text, arrayBuffer: enc(text) });

type Settings = { enabled: boolean; url: string };
/** A host whose Kroki client answers with `request` (a successful empty SVG by default) under live `settings`. */
function hostWith(request: (...args: never[]) => Promise<{ status: number; text: string; arrayBuffer: ArrayBuffer }> = vi.fn(async () => ok()), settings: Settings = { enabled: true, url: "https://kroki.io" }) {
  const plugin = { kroki: new KrokiClient(() => settings, request as never), openSettings: vi.fn() };
  const env = makeApp();
  return { context: realUiPorts(env, plugin as never), plugin, request, settings };
}

function setup(type: string, source: string, enabled: boolean, response = ok()) {
  const request = vi.fn(async () => response);
  const world = hostWith(request, { enabled, url: "https://kroki.io" });
  const target = render(DiagramPreview, { type, source }, world.context);
  return { target, request, plugin: world.plugin };
}

/** A preview that can be given new source, mounted outside `render` so the harness can set props. */
function harness(context: Map<unknown, unknown>, type: string, source: string, extra: object = {}) {
  const target = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => target.remove());
  const api = mount(PreviewHarness, { target, props: { type, source, ...extra }, context } as never) as { set(t: string, s: string): void };
  flushSync();
  return { target, set: (t: string, s: string) => { api.set(t, s); flushSync(); } };
}

describe("The diagram preview", () => {
  beforeEach(() => {
    resetObsidianStandIn();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("when a Mermaid diagram is shown", () => {
    const shown = () => setup("mermaid", "graph TD\n%% ``` x\nA-->B", true);

    it("waits 700 ms before rendering", async () => {
      shown();
      await vi.advanceTimersByTimeAsync(699);
      expect(markdownRenders).toHaveLength(0);
    });

    it("renders it locally with a safe fence", async () => {
      shown();
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(markdownRenders).toHaveLength(1));
      expect(markdownRenders[0].markdown).toBe("````mermaid\ngraph TD\n%% ``` x\nA-->B\n````");
    });

    it("shows the rendered diagram", async () => {
      const { target } = shown();
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-mermaid pre")).not.toBeNull());
    });

    it("makes no Kroki request", async () => {
      const { request } = shown();
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(markdownRenders).toHaveLength(1));
      expect(request).not.toHaveBeenCalled();
    });
  });

  describe("when Kroki is off and another type is shown", () => {
    const off = async () => {
      const world = setup("plantuml", "@startuml\n@enduml", false);
      await vi.advanceTimersByTimeAsync(700);
      return world;
    };

    it("explains that the type needs Kroki", async () => {
      expect((await off()).target.querySelector(".ac-kroki-off")?.textContent).toContain("Rendering PlantUML needs Kroki. Enable it in Settings → Architect Companion.");
    });

    it("opens the settings", async () => {
      const { target, plugin } = await off();
      click(target.querySelector<HTMLButtonElement>(".ac-open-settings")!);
      expect(plugin.openSettings).toHaveBeenCalled();
    });

    it("makes no request", async () => {
      expect((await off()).request).not.toHaveBeenCalled();
    });
  });

  describe("when Kroki is turned on in the settings", () => {
    const turnedOn = async () => {
      const world = hostWith(undefined, { enabled: false, url: "https://kroki.io" });
      const target = render(DiagramPreview, { type: "plantuml", source: "@startuml\n@enduml" }, world.context);
      await vi.advanceTimersByTimeAsync(700);
      const before = world.request as ReturnType<typeof vi.fn>;
      const idle = target.querySelector(".ac-kroki-off") !== null && before.mock.calls.length === 0;
      world.settings.enabled = true;
      window.dispatchEvent(new Event("focus"));
      flushSync();
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector("img.ac-diagram-image")).not.toBeNull());
      return { ...world, target, idle };
    };

    it("was idle, with an explanation, while it was off", async () => {
      expect((await turnedOn()).idle).toBe(true);
    });

    it("renders when the window regains focus", async () => {
      expect((await turnedOn()).target.querySelector("img.ac-diagram-image")).not.toBeNull();
    });

    it("drops the explanation", async () => {
      expect((await turnedOn()).target.querySelector(".ac-kroki-off")).toBeNull();
    });

    it("makes one request", async () => {
      expect(((await turnedOn()).request as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
    });
  });

  describe("when Kroki is turned off before a scheduled render fires", () => {
    const turnedOff = async () => {
      const world = hostWith();
      const target = render(DiagramPreview, { type: "plantuml", source: "@startuml\n@enduml" }, world.context);
      world.settings.enabled = false;
      await vi.advanceTimersByTimeAsync(700);
      flushSync();
      return { ...world, target };
    };

    it("sends nothing", async () => {
      expect(((await turnedOff()).request as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
    });

    it("explains that Kroki is off", async () => {
      expect((await turnedOff()).target.querySelector(".ac-kroki-off")).not.toBeNull();
    });
  });

  describe("when Kroki returns an SVG", () => {
    const shown = async () => {
      const { target } = setup("plantuml", "@startuml\n@enduml", true, ok("<svg><script>x</script></svg>"));
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector("img.ac-diagram-image")).not.toBeNull());
      return target;
    };

    it("shows it as a data-URL image", async () => {
      expect((await shown()).querySelector("img.ac-diagram-image")!.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it("describes the image", async () => {
      expect((await shown()).querySelector<HTMLImageElement>("img.ac-diagram-image")!.alt).toBe("Rendered diagram");
    });

    it("lets no script into the page", async () => {
      expect((await shown()).querySelector("script")).toBeNull();
    });

    it("lets no SVG into the page", async () => {
      expect((await shown()).querySelector("svg")).toBeNull();
    });
  });

  describe("when Kroki returns an error", () => {
    it("shows it in a callout", async () => {
      const { target } = setup("d2", "a ->", true, { status: 400, text: "syntax error", arrayBuffer: enc("syntax error") });
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-preview-error")?.textContent).toBe("syntax error"));
    });
  });

  describe("when an older Mermaid render finishes late", () => {
    const late = async () => {
      const original = MarkdownRenderer.render.bind(MarkdownRenderer);
      let release!: () => void;
      let calls = 0;
      vi.spyOn(MarkdownRenderer, "render").mockImplementation(async (...args) => {
        calls += 1;
        if (calls === 1) await new Promise<void>((resolve) => (release = resolve));
        return original(...args);
      });
      const { context } = hostWith(vi.fn());
      const { target, set } = harness(context, "mermaid", "graph TD\nA-->B");
      await vi.advanceTimersByTimeAsync(700);
      const startedFirst = calls === 1;
      set("mermaid", "graph TD\nC-->D");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelectorAll(".ac-mermaid pre")).toHaveLength(1));
      release();
      await vi.advanceTimersByTimeAsync(10);
      return { target, startedFirst };
    };

    it("started the first render", async () => {
      expect((await late()).startedFirst).toBe(true);
    });

    it("keeps one drawing", async () => {
      expect((await late()).target.querySelectorAll(".ac-mermaid pre")).toHaveLength(1);
    });

    it("keeps the newest", async () => {
      expect((await late()).target.querySelector(".ac-mermaid pre")!.textContent).toContain("C-->D");
    });
  });

  describe("when the next image renders", () => {
    const rendering = async () => {
      let release!: () => void;
      let calls = 0;
      const request = vi.fn(async () => {
        calls += 1;
        if (calls === 2) await new Promise<void>((resolve) => (release = resolve));
        return ok(`<svg id="${calls}"/>`);
      });
      const { context } = hostWith(request);
      const { target, set } = harness(context, "d2", "a -> b");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector("img.ac-diagram-image")).not.toBeNull());
      const first = target.querySelector("img")!.getAttribute("src");
      set("d2", "a -> c");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(calls).toBe(2));
      return { target, first, release: () => release() };
    };

    it("keeps the last image, so there is no gap", async () => {
      const { target, first } = await rendering();
      expect(target.querySelector("img")!.getAttribute("src")).toBe(first);
    });

    it("dims it", async () => {
      expect((await rendering()).target.querySelector(".ac-diagram-preview.is-rendering")).not.toBeNull();
    });

    describe("and it arrives", () => {
      const arrived = async () => {
        const world = await rendering();
        world.release();
        await vi.waitFor(() => expect(world.target.querySelector("img")!.getAttribute("src")).not.toBe(world.first));
        return world;
      };

      it("replaces the image", async () => {
        const { target, first } = await arrived();
        expect(target.querySelector("img")!.getAttribute("src")).not.toBe(first);
      });

      it("stops dimming", async () => {
        expect((await arrived()).target.querySelector(".is-rendering")).toBeNull();
      });
    });
  });

  describe("when a Mermaid render fails", () => {
    const failed = async () => {
      const unload = vi.spyOn(Component.prototype, "unload");
      vi.spyOn(MarkdownRenderer, "render").mockRejectedValue(new Error("Parse error"));
      const { target } = setup("mermaid", "graph TD\nA-->", true);
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-preview-error")?.textContent).toContain("Parse error"));
      return { target, unload };
    };

    it("shows the error", async () => {
      expect((await failed()).target.querySelector(".ac-preview-error")?.textContent).toContain("Parse error");
    });

    it("lets go of the renderer's owner", async () => {
      expect((await failed()).unload).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the tab was moved to its own window", () => {
    const moved = async () => {
      const frame = document.body.appendChild(document.createElement("iframe"));
      onTestFinished(() => frame.remove());
      const world = hostWith(undefined, { enabled: false, url: "https://kroki.io" });
      const target = frame.contentDocument!.body;
      mount(DiagramPreview, { target, props: { type: "plantuml", source: "@startuml\n@enduml" }, context: world.context } as never);
      flushSync();
      await vi.advanceTimersByTimeAsync(700);
      world.settings.enabled = true;
      return { target, frame };
    };

    it("explains that Kroki is off at first", async () => {
      expect((await moved()).target.querySelector(".ac-kroki-off")).not.toBeNull();
    });

    it("ignores the focus of the main window", async () => {
      const { target } = await moved();
      window.dispatchEvent(new Event("focus"));
      flushSync();
      expect(target.querySelector(".ac-kroki-off")).not.toBeNull();
    });

    it("follows the focus of its own window", async () => {
      const { target, frame } = await moved();
      frame.contentWindow!.dispatchEvent(new Event("focus"));
      flushSync();
      expect(target.querySelector(".ac-kroki-off")).toBeNull();
    });
  });

  describe("when a later render fails", () => {
    const failed = async () => {
      let works = true;
      const request = vi.fn(async () => (works ? ok() : { status: 400, text: "bad", arrayBuffer: enc("bad") }));
      const { context } = hostWith(request);
      const { target, set } = harness(context, "d2", "a -> b");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector("img.ac-diagram-image")).not.toBeNull());
      works = false;
      set("d2", "a -> c");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-preview-error")?.textContent).toBe("bad"));
      return { target, set, fix: () => { works = true; } };
    };

    it("shows the error", async () => {
      expect((await failed()).target.querySelector(".ac-preview-error")?.textContent).toBe("bad");
    });

    it("keeps the previous image under it", async () => {
      expect((await failed()).target.querySelector("img.ac-diagram-image")).not.toBeNull();
    });

    it("fades it", async () => {
      expect((await failed()).target.querySelector(".ac-diagram-preview.has-error")).not.toBeNull();
    });

    describe("and a render works again", () => {
      const fixed = async () => {
        const world = await failed();
        world.fix();
        world.set("d2", "a -> d");
        await vi.advanceTimersByTimeAsync(700);
        await vi.waitFor(() => expect(world.target.querySelector(".ac-preview-error")).toBeNull());
        return world;
      };

      it("drops the error", async () => {
        expect((await fixed()).target.querySelector(".ac-preview-error")).toBeNull();
      });

      it("stops fading the image", async () => {
        expect((await fixed()).target.querySelector(".has-error")).toBeNull();
      });
    });
  });

  describe("when the error names a line", () => {
    const named = async () => {
      const onerror = vi.fn();
      const ongoto = vi.fn();
      const request = vi.fn(async () => ({ status: 400, text: "Syntax Error? (Assumed diagram type: sequence) (line: 2)", arrayBuffer: enc("") }));
      const { context } = hostWith(request);
      const target = render(DiagramPreview, { type: "plantuml", source: "@startuml\nA -> \n@enduml", onerror, ongoto }, context);
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith(2));
      return { target, onerror, ongoto, go: target.querySelector<HTMLButtonElement>(".ac-preview-error .ac-goto-line")! };
    };

    it("reports the line", async () => {
      expect((await named()).onerror).toHaveBeenLastCalledWith(2);
    });

    it("offers to go there", async () => {
      expect((await named()).go.textContent).toBe("Go to line 2");
    });

    it("goes there", async () => {
      const { go, ongoto } = await named();
      click(go);
      expect(ongoto).toHaveBeenCalledWith(2);
    });
  });

  describe("when the error names a line past the end of the source", () => {
    const past = async () => {
      const onerror = vi.fn();
      const request = vi.fn(async () => ({ status: 400, text: "Syntax Error? (line: 9)", arrayBuffer: enc("") }));
      const { context } = hostWith(request);
      const target = render(DiagramPreview, { type: "plantuml", source: "@startuml\n@enduml", onerror, ongoto: vi.fn() }, context);
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-preview-error")).not.toBeNull());
      return { target, onerror };
    };

    it("reports no line", async () => {
      expect((await past()).onerror).toHaveBeenLastCalledWith(null);
    });

    it("offers no line to go to", async () => {
      expect((await past()).target.querySelector(".ac-goto-line")).toBeNull();
    });
  });

  describe("when a Mermaid source is broken", () => {
    const broken = async () => {
      const onerror = vi.fn();
      const { context } = hostWith(vi.fn());
      const { target, set } = harness(context, "mermaid", "graph TD\nA-->B", { onerror, ongoto: vi.fn() });
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-mermaid pre")?.textContent).toContain("A-->B"));
      onerror.mockClear();
      const parse = vi.spyOn(mermaidStub, "parse").mockRejectedValue(new Error("Parse error on line 2:\nA-->\n----^\nExpecting 'AMP', got 'EOF'"));
      set("mermaid", "graph TD\nA-->");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-preview-error")).not.toBeNull());
      return { target, onerror, parse };
    };

    it("checks the source before drawing it", async () => {
      expect((await broken()).parse).toHaveBeenCalledWith("graph TD\nA-->");
    });

    it("draws nothing for it", async () => {
      await broken();
      expect(markdownRenders).toHaveLength(1);
    });

    it("keeps the last drawing", async () => {
      expect((await broken()).target.querySelector(".ac-mermaid pre")?.textContent).toContain("A-->B");
    });

    it("says which line is wrong", async () => {
      expect((await broken()).onerror).toHaveBeenLastCalledWith(2);
    });

    it("offers to go to it", async () => {
      expect((await broken()).target.querySelector(".ac-goto-line")?.textContent).toBe("Go to line 2");
    });

    it("marks the preview as in error", async () => {
      expect((await broken()).target.querySelector(".ac-diagram-preview.has-error")).not.toBeNull();
    });
  });

  describe("when the preview is right-clicked", () => {
    const previewed = () => {
      const oncopydiagram = vi.fn();
      const { context } = hostWith();
      const target = render(DiagramPreview, { type: "d2", source: "a -> b", oncopydiagram }, context);
      const preview = target.querySelector<HTMLElement>(".ac-diagram-preview")!;
      const rightClick = () => {
        const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 });
        preview.dispatchEvent(event);
        return event;
      };
      return { target, oncopydiagram, rightClick };
    };
    const drawn = async () => {
      const world = previewed();
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(world.target.querySelector("img.ac-diagram-image")).not.toBeNull());
      return world;
    };

    describe("before it is drawn", () => {
      it("leaves the browser's menu alone", () => {
        expect(previewed().rightClick().defaultPrevented).toBe(false);
      });

      it("opens no menu", () => {
        previewed().rightClick();
        expect(menus).toHaveLength(0);
      });
    });

    describe("once it is drawn", () => {
      it("keeps the browser's menu away", async () => {
        expect((await drawn()).rightClick().defaultPrevented).toBe(true);
      });

      it("offers to copy the image or the SVG", async () => {
        (await drawn()).rightClick();
        expect(menus.at(-1)!.titles).toEqual(["Copy image", "Copy SVG"]);
      });

      it("opens under the mouse", async () => {
        (await drawn()).rightClick();
        expect(menus.at(-1)!.position).toEqual({ x: 5, y: 6 });
      });

      it("copies the image as a PNG", async () => {
        const { rightClick, oncopydiagram } = await drawn();
        rightClick();
        menus.at(-1)!.choose("Copy image");
        expect(oncopydiagram).toHaveBeenLastCalledWith("png");
      });

      it("copies the SVG", async () => {
        const { rightClick, oncopydiagram } = await drawn();
        rightClick();
        menus.at(-1)!.choose("Copy SVG");
        expect(oncopydiagram).toHaveBeenLastCalledWith("svg");
      });
    });
  });

  describe("when a new Kroki image arrives after zooming", () => {
    const zoomed = async () => {
      let calls = 0;
      const request = vi.fn(async () => {
        calls += 1;
        return ok(`<svg id="${calls}"/>`);
      });
      const { context } = hostWith(request);
      const { target, set } = harness(context, "d2", "a -> b");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(target.querySelector(".ac-zoom img.ac-diagram-image")).not.toBeNull());
      const view = target.querySelector<HTMLElement>(".ac-zoom-view")!;
      const img = view.querySelector("img")!;
      for (const [el, key, value] of [[view, "clientWidth", 500], [view, "clientHeight", 400], [img, "naturalWidth", 1000], [img, "naturalHeight", 500]] as const) Object.defineProperty(el, key, { value, configurable: true });
      click(target.querySelector(".ac-zoom-in")!);
      const wasZoomed = target.querySelector(".is-zoomed") !== null;
      set("d2", "a -> c");
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(calls).toBe(2));
      await vi.waitFor(() => expect(target.querySelector(".is-zoomed")).toBeNull());
      return { target, wasZoomed };
    };

    it("had been zoomed", async () => {
      expect((await zoomed()).wasZoomed).toBe(true);
    });

    it("starts the new image fitted", async () => {
      expect((await zoomed()).target.querySelector(".is-zoomed")).toBeNull();
    });

    it("still shows an image", async () => {
      expect((await zoomed()).target.querySelector(".ac-zoom img")).not.toBeNull();
    });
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
    const fitted = async (room = { clientWidth: 500, clientHeight: 400 }) => {
      const box = await rendered();
      define(box, room);
      const svg = drawn(box);
      return { box, svg };
    };

    describe("when the diagram is drawn", () => {
      it("sizes it to the largest that fits its room, from its viewBox", async () => {
        const { svg } = await fitted();
        await vi.waitFor(() => expect(size(svg)).toEqual(["500px", "250px"]));
      });

      it("makes the size important, over the styles", async () => {
        const { svg } = await fitted();
        await vi.waitFor(() => expect(size(svg)).toEqual(["500px", "250px"]));
        expect(svg.style.getPropertyPriority("width")).toBe("important");
      });
    });

    describe("when the room changes", () => {
      const resizedTo = async (room: { clientWidth: number; clientHeight: number }) => {
        const { box, svg } = await fitted();
        await vi.waitFor(() => expect(size(svg)).toEqual(["500px", "250px"]));
        define(box, room);
        resized();
        return svg;
      };

      it("grows within the height", async () => {
        expect(size(await resizedTo({ clientWidth: 900, clientHeight: 400 }))).toEqual(["800px", "400px"]);
      });

      it("shrinks with the width", async () => {
        expect(size(await resizedTo({ clientWidth: 200, clientHeight: 400 }))).toEqual(["200px", "100px"]);
      });

      it("grows in both directions", async () => {
        expect(size(await resizedTo({ clientWidth: 2000, clientHeight: 2000 }))).toEqual(["2000px", "1000px"]);
      });
    });

    describe("when the diagram has no usable viewBox", () => {
      it("leaves it to the styles", async () => {
        const box = await rendered();
        define(box, { clientWidth: 500, clientHeight: 400 });
        const bare = drawn(box, { width: 0, height: 0 });
        await Promise.resolve();
        resized();
        expect(size(bare)).toEqual(["", ""]);
      });
    });

    describe("when the room has no size", () => {
      it("leaves it to the styles", async () => {
        const box = await rendered();
        define(box, { clientWidth: 0, clientHeight: 0 });
        const svg = drawn(box);
        await Promise.resolve();
        resized();
        expect(size(svg)).toEqual(["", ""]);
      });
    });
  });
});
