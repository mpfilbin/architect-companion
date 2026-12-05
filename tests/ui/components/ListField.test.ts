// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import ListFieldHost from "./ListFieldHost.svelte";
import { expectFieldsHelped } from "../../support/field-help";
import { click, render } from "../../support/svelte";

beforeEach(() => resetObsidianStandIn());

/** A list kept by a host, as a form keeps it in its draft. */
function mountList(initial: string[]) {
  let value = initial;
  const target = render(ListFieldHost, { initial, onvalue: (next: string[]) => (value = next) });
  const inputs = () => [...target.querySelectorAll<HTMLInputElement>("input[name=goals]")];
  const add = () => {
    click(target.querySelector<HTMLButtonElement>('button[aria-label="Add goal"]')!);
    flushSync();
  };
  return { target, inputs, add, current: () => value };
}

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

function press(input: HTMLInputElement, key: string): void {
  input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flushSync();
}

describe("ListField", () => {
  it("has a help icon, and shows only the [+] when empty", () => {
    const { target, inputs } = mountList([]);
    expectFieldsHelped(target, 1);
    expect(inputs()).toHaveLength(0);
    expect(target.querySelector('button[aria-label="Add goal"]')?.textContent).toBe("+");
  });

  it("adds an empty entry at the end and puts the cursor in it", async () => {
    const { inputs, add, current } = mountList(["Close in a day"]);
    add();
    expect(current()).toEqual(["Close in a day", ""]);
    expect(inputs()).toHaveLength(2);
    await vi.waitFor(() => expect(document.activeElement).toBe(inputs()[1]));
  });

  it("edits an existing entry in place", () => {
    const { inputs, current } = mountList(["Close in a day", "Retire two systems"]);
    expect(inputs().map((input) => input.value)).toEqual(["Close in a day", "Retire two systems"]);
    expect(inputs()[0].getAttribute("aria-label")).toBe("Goals, entry 1");
    type(inputs()[1], "Retire three systems");
    expect(current()).toEqual(["Close in a day", "Retire three systems"]);
  });

  it("removes an entry", () => {
    const { target, inputs, current } = mountList(["A", "B", "C"]);
    click(target.querySelector<HTMLButtonElement>('button[aria-label="Remove goal 2"]')!);
    expect(current()).toEqual(["A", "C"]);
    expect(inputs().map((input) => input.value)).toEqual(["A", "C"]);
  });

  it("adds the next entry below on Enter, but not after a blank one", async () => {
    const { inputs, current } = mountList(["A", "C"]);
    press(inputs()[0], "Enter");
    expect(current()).toEqual(["A", "", "C"]);
    await vi.waitFor(() => expect(document.activeElement).toBe(inputs()[1]));
    press(inputs()[1], "Enter");
    expect(current()).toEqual(["A", "", "C"]);
    press(inputs()[0], "a");
    expect(current()).toEqual(["A", "", "C"]);
  });
});
