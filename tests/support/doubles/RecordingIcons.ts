import type { Icons } from "../../../src/kernel/ports/Icons";

/** An `Icons` that marks each element with what it was asked, so a test can see it. */
export class RecordingIcons implements Icons {
  setIcon(el: HTMLElement, name: string): void {
    el.setAttribute("data-icon", name);
  }

  setTooltip(el: HTMLElement, text: string): void {
    el.setAttribute("data-tooltip", text);
  }
}
