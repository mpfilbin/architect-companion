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

describe("A list field", () => {
  it("has a help icon", () => {
    expectFieldsHelped(mountList([]).target, 1);
  });

  describe("when it is empty", () => {
    it("shows no entries", () => {
      expect(mountList([]).inputs()).toHaveLength(0);
    });

    it("shows only the [+] button", () => {
      expect(mountList([]).target.querySelector('button[aria-label="Add goal"]')?.textContent).toBe("+");
    });
  });

  describe("when it has entries", () => {
    it("shows each in an input", () => {
      expect(mountList(["Close in a day", "Retire two systems"]).inputs().map((input) => input.value)).toEqual(["Close in a day", "Retire two systems"]);
    });

    it("labels each input by its position", () => {
      expect(mountList(["Close in a day"]).inputs()[0].getAttribute("aria-label")).toBe("Goals, entry 1");
    });
  });

  describe("when an entry is edited", () => {
    it("changes it in place", () => {
      const { inputs, current } = mountList(["Close in a day", "Retire two systems"]);
      type(inputs()[1], "Retire three systems");
      expect(current()).toEqual(["Close in a day", "Retire three systems"]);
    });
  });

  describe("when [+] is clicked", () => {
    it("adds an empty entry at the end", () => {
      const { add, current } = mountList(["Close in a day"]);
      add();
      expect(current()).toEqual(["Close in a day", ""]);
    });

    it("shows the new input", () => {
      const { add, inputs } = mountList(["Close in a day"]);
      add();
      expect(inputs()).toHaveLength(2);
    });

    it("puts the cursor in it", async () => {
      const { add, inputs } = mountList(["Close in a day"]);
      add();
      await vi.waitFor(() => expect(document.activeElement).toBe(inputs()[1]));
    });
  });

  describe("when an entry is removed", () => {
    const removed = () => {
      const loaded = mountList(["A", "B", "C"]);
      click(loaded.target.querySelector<HTMLButtonElement>('button[aria-label="Remove goal 2"]')!);
      return loaded;
    };

    it("drops it from the value", () => {
      expect(removed().current()).toEqual(["A", "C"]);
    });

    it("drops its input", () => {
      expect(removed().inputs().map((input) => input.value)).toEqual(["A", "C"]);
    });
  });

  describe("when Enter is pressed in an entry", () => {
    it("adds an entry below it", () => {
      const { inputs, current } = mountList(["A", "C"]);
      press(inputs()[0], "Enter");
      expect(current()).toEqual(["A", "", "C"]);
    });

    it("moves the cursor to it", async () => {
      const { inputs } = mountList(["A", "C"]);
      press(inputs()[0], "Enter");
      await vi.waitFor(() => expect(document.activeElement).toBe(inputs()[1]));
    });

    describe("and the entry is blank", () => {
      it("adds nothing", () => {
        const { inputs, current } = mountList(["A", "", "C"]);
        press(inputs()[1], "Enter");
        expect(current()).toEqual(["A", "", "C"]);
      });
    });
  });

  describe("when another key is pressed", () => {
    it("adds nothing", () => {
      const { inputs, current } = mountList(["A"]);
      press(inputs()[0], "a");
      expect(current()).toEqual(["A"]);
    });
  });
});
