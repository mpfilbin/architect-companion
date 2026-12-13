import { flushSync, mount, unmount } from "svelte";
import { afterEach } from "vitest";
import { ICONS } from "../../src/ui/ports";
import { RecordingIcons } from "./doubles/RecordingIcons";

const mounted: { component: object; target: HTMLElement }[] = [];

/** Mounts a Svelte component into a fresh element attached to the document. */
export function render<P extends Record<string, unknown>>(
  Component: Parameters<typeof mount>[0],
  props: P,
  context?: Map<unknown, unknown>
): HTMLElement {
  const target = document.body.appendChild(document.createElement("div"));
  // Icons only decorate, but some tests assert on them: every screen rendered here draws into a RecordingIcons.
  const withIcons = new Map<unknown, unknown>([[ICONS, new RecordingIcons()], ...(context ?? [])]);
  mounted.push({ component: mount(Component, { target, props, context: withIcons } as never), target });
  // mount() leaves effects (actions, bindings) queued; run them so the DOM is final.
  flushSync();
  return target;
}

/** Unmounts everything rendered so far, as when a pane closes. */
export function unmountAll(): void {
  for (const { component, target } of mounted.splice(0)) {
    unmount(component);
    target.remove();
  }
}

afterEach(() => {
  unmountAll();
  document.body.replaceChildren();
});

/** Dispatches a click and applies the resulting state changes synchronously. */
export function click(el: Element): void {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
}
