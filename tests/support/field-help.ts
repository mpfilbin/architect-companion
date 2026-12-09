import { expect } from "vitest";

/** Asserts a help icon carries non-empty help text as its tooltip and accessible name, and is focusable. */
export function expectHelpIcon(help: Element | null): void {
  expect(help, "help icon").not.toBeNull();
  const text = help!.getAttribute("data-tooltip") ?? "";
  expect(text).toMatch(/\w{3}/);
  expect(help!.getAttribute("aria-label")).toBe(text);
  expect((help as HTMLElement).tabIndex).toBe(0);
  expect(help!.getAttribute("data-icon")).toBe("help-circle");
}

/**
 * Asserts a help icon inside a field's label is hidden from assistive technology and not a Tab stop, and that the
 * field's control has the same text as its description, not as part of its name.
 */
export function expectDescribedHelp(field: Element): void {
  const icon = field.querySelector(".ac-field-label .ac-help-icon");
  expect(icon, "help icon").not.toBeNull();
  const text = icon!.getAttribute("data-tooltip") ?? "";
  expect(text).toMatch(/\w{3}/);
  expect(icon!.getAttribute("aria-hidden")).toBe("true");
  expect(icon!.hasAttribute("aria-label")).toBe(false);
  expect((icon as HTMLElement).tabIndex).toBe(-1);
  expect(icon!.getAttribute("data-icon")).toBe("help-circle");
  const control = field.querySelector("input, select, textarea, button")!;
  expect(control.getAttribute("aria-description")).toBe(text);

}

/**
 * Asserts every input field (an .ac-field holding a form control) under root has a bold label with a help icon,
 * and that there are `count` of them. Read-only .ac-field sections, such as a style's "When to use it", are skipped.
 */
export function expectFieldsHelped(root: HTMLElement, count: number): void {
  const fields = [...root.querySelectorAll(".ac-field")].filter((field) => field.querySelector("input, select, textarea, button"));
  expect(fields.length).toBe(count);
  for (const field of fields) {
    const label = field.querySelector(":scope > .ac-field-label");
    expect(label, field.outerHTML.slice(0, 120)).not.toBeNull();
    expectDescribedHelp(field);
  }
}

/** Asserts an Obsidian Setting row is marked as a field and has a help icon in its name. */
export function expectSettingHelped(setting: { settingEl: HTMLElement; nameEl: HTMLElement }): void {
  expect(setting.settingEl.classList.contains("ac-setting-field")).toBe(true);
  expectHelpIcon(setting.nameEl.querySelector(".ac-help-icon"));
}
