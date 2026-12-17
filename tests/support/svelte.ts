import { flushSync, mount, unmount } from "svelte";
import { afterEach } from "vitest";
import { ICONS } from "../../src/ui/ports";
import { workspaceContext, type WorkspaceControls } from "../../src/ui/workspace";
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
  // A test describes the tab it is rendered in as a `host` prop (guard, confirmLeave, setProject, persist); the
  // screens read those from the workspace context, so it is provided from that. An explicit context wins.
  const host = props.host as Partial<WorkspaceControls> | undefined;
  const withWorkspace = host
    ? workspaceContext(
        { guard: host.guard as never, confirmLeave: host.confirmLeave ?? (async () => true), setProject: host.setProject ?? (() => {}), persist: host.persist ?? (() => {}) },
        withIcons,
      )
    : withIcons;
  const merged = new Map<unknown, unknown>([...withWorkspace, ...(context ?? [])]);
  mounted.push({ component: mount(Component, { target, props, context: merged } as never), target });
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
