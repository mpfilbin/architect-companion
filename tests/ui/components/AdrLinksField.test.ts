// @vitest-environment jsdom
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import AdrLinksField from "../../../src/ui/components/AdrLinksField.svelte";
import { sampleAdr } from "../../support/fixtures";
import { click, render } from "../../support/svelte";

const adrs = [sampleAdr(), sampleAdr({ id: "0002", fileName: "0002-b.md", title: "Pick Postgres", status: "accepted" })];

describe("AdrLinksField", () => {
  it("lists links, marks missing ones, unlinks and links", () => {
    const onchange = vi.fn();
    const target = render(AdrLinksField, { adrs, value: ["0001", "0099"], onchange });
    expect(target.textContent).toContain("0001 Use a modular monolith");
    expect(target.textContent).toContain("0099 (missing decision)");
    click(target.querySelector<HTMLButtonElement>('[aria-label="Unlink decision 0001"]')!);
    expect(onchange).toHaveBeenLastCalledWith(["0099"]);
    const select = target.querySelector<HTMLSelectElement>("select")!;
    expect([...select.options].map((o) => o.textContent)).toEqual(["Link a decision…", "0002 Pick Postgres"]);
    select.value = "0002";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(onchange).toHaveBeenLastCalledWith(["0001", "0099", "0002"]);
  });

  it("explains when there is nothing to link", () => {
    expect(render(AdrLinksField, { adrs: [], value: [], onchange: vi.fn() }).querySelector("select")!.options[0].textContent).toBe("No decisions yet");
    expect(render(AdrLinksField, { adrs, value: ["0001", "0002"], onchange: vi.fn() }).querySelector("select")!.options[0].textContent).toBe("All decisions are linked");
  });
});
