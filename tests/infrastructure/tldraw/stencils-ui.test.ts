// @vitest-environment jsdom
import { act, createElement, Fragment } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, onTestFinished, vi } from "vitest";

const focusMode = vi.hoisted(() => ({ on: false }));
vi.mock("tldraw", async () => {
  const { createElement } = await import("react");
  return {
    useEditor: () => ({ getInstanceState: () => ({ isFocusMode: focusMode.on }) }),
    useValue: (_name: string, read: () => unknown) => read(),
    TldrawUiToolbarButton: ({ type: _type, ...props }: { type: string }) => createElement("button", props),
    DefaultToolbar: ({ children, ...limits }: { children: unknown }) => createElement("div", { "data-toolbar": JSON.stringify(limits) }, children as never),
    DefaultToolbarContent: () => createElement("button", { "data-tool": "select" }),
  };
});

import { StencilsPanel, StencilsProvider, StencilsToolbar, type MountStencilPanel } from "../../../src/infrastructure/tldraw/Stencils";

/** An editor with the stencils parts in it, which cleans up after the test that made it. */
function setup() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  focusMode.on = false;
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  let mounted = true;
  const unmount = () => {
    if (mounted) act(() => root.unmount());
    mounted = false;
  };
  onTestFinished(() => {
    unmount();
    el.remove();
    vi.unstubAllGlobals();
  });
  const teardown = vi.fn();
  const mountPanel = vi.fn((target: HTMLElement) => {
    target.innerHTML = "<input>";
    return teardown;
  });
  const show = (mount?: MountStencilPanel) =>
    act(() => root.render(createElement(StencilsProvider, { mountPanel: mount, children: createElement(Fragment, null, createElement(StencilsToolbar), createElement(StencilsPanel)) })));
  const toggle = () => el.querySelector<HTMLButtonElement>(".ac-stencils-toggle")!;
  return {
    el, show, mountPanel, teardown, unmount, toggle,
    click: () => act(() => void toggle().click()),
    slot: () => el.querySelector<HTMLElement>(".ac-stencil-slot"),
  };
}

describe("Stencils inside the editor", () => {
  describe("when there is no panel to fill, as in the hidden export", () => {
    it("shows nothing", () => {
      const { show, el } = setup();
      show();
      expect(el.querySelector(".ac-stencils-toggle, .ac-stencil-slot")).toBeNull();
    });
  });

  describe("when there is a panel to fill", () => {
    const shown = () => {
      const world = setup();
      world.show(world.mountPanel);
      return world;
    };

    it("names the button Stencils", () => {
      expect(shown().toggle().getAttribute("aria-label")).toBe("Stencils");
    });

    it("hides the button's icon from assistive technology, as the label names it", () => {
      expect(shown().toggle().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    });

    it("starts closed", () => {
      expect(shown().slot()).toBeNull();
    });

    it("starts unpressed", () => {
      expect(shown().toggle().getAttribute("aria-pressed")).toBe("false");
    });

    it("puts the button first in tldraw's toolbar, outside the buttons that get number keys", () => {
      const { el, toggle } = shown();
      const toolbar = el.querySelector<HTMLElement>("[data-toolbar]")!;
      expect([...toolbar.children].map((child) => child.tagName)).toEqual(["DIV", "BUTTON"]);
      expect(toolbar.firstElementChild!.contains(toggle())).toBe(true);
    });

    it("limits tldraw's own buttons to make room", () => {
      expect(JSON.parse(shown().el.querySelector<HTMLElement>("[data-toolbar]")!.dataset.toolbar!)).toEqual({ maxItems: 9, maxSizePx: 510 });
    });
  });

  describe("when the button is clicked", () => {
    const opened = () => {
      const world = setup();
      world.show(world.mountPanel);
      world.click();
      return world;
    };

    it("presses the button", () => {
      expect(opened().toggle().getAttribute("aria-pressed")).toBe("true");
    });

    it("mounts the panel once, in the slot", () => {
      const { mountPanel, slot } = opened();
      expect(mountPanel.mock.calls).toEqual([[slot()]]);
    });

    it("keeps the same panel on a re-render", () => {
      const { show, mountPanel } = opened();
      show(mountPanel);
      expect(mountPanel).toHaveBeenCalledTimes(1);
    });

    describe("and again", () => {
      it("removes the slot", () => {
        const world = opened();
        world.click();
        expect(world.slot()).toBeNull();
      });

      it("tears the panel down", () => {
        const world = opened();
        world.click();
        expect(world.teardown).toHaveBeenCalledTimes(1);
      });
    });

    describe("and the editor is unmounted", () => {
      it("tears the panel down", () => {
        const world = opened();
        world.unmount();
        expect(world.teardown).toHaveBeenCalledTimes(1);
      });
    });

    describe("and focus mode starts", () => {
      const focused = () => {
        const world = opened();
        focusMode.on = true;
        world.show(world.mountPanel);
        return world;
      };

      it("hides the panel", () => {
        expect(focused().slot()).toBeNull();
      });

      it("tears it down", () => {
        expect(focused().teardown).toHaveBeenCalledTimes(1);
      });
    });

    describe("and a key is pressed inside the panel", () => {
      const pressed = (key: string) => {
        const { el, slot } = opened();
        const heard: string[] = [];
        el.addEventListener("keydown", (event) => heard.push(event.key));
        slot()!.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        return heard;
      };

      it("keeps Escape inside the panel", () => {
        expect(pressed("Escape")).toEqual([]);
      });

      it("lets other keys through", () => {
        expect(pressed("a")).toEqual(["a"]);
      });
    });
  });
});
