// @vitest-environment jsdom
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import DecisionList from "../../../src/ui/decisions/DecisionList.svelte";
import { sampleAdr } from "../../support/fixtures";
import { click, render } from "../../support/svelte";

const adrs = [
  sampleAdr({ id: "0001", fileName: "0001-a.md", title: "Use Kafka", status: "accepted" }),
  sampleAdr({ id: "0002", fileName: "0002-b.md", title: "Pick Postgres" }),
];

describe("DecisionList", () => {
  it("filters, searches, opens and creates", () => {
    const onopen = vi.fn();
    const onnew = vi.fn();
    const target = render(DecisionList, { adrs, onopen, onnew });
    expect(target.textContent).toContain("2 records");
    expect(target.querySelectorAll(".ac-list-row")).toHaveLength(2);

    const select = target.querySelector<HTMLSelectElement>("select")!;
    select.value = "accepted";
    select.dispatchEvent(new Event("change"));
    flushSync();
    expect(target.querySelectorAll(".ac-list-row")).toHaveLength(1);

    select.value = "all";
    select.dispatchEvent(new Event("change"));
    const search = target.querySelector<HTMLInputElement>("input[type=search]")!;
    search.value = "postgres";
    search.dispatchEvent(new Event("input"));
    flushSync();
    const rows = target.querySelectorAll<HTMLButtonElement>(".ac-list-row");
    expect(rows).toHaveLength(1);
    click(rows[0]);
    expect(onopen).toHaveBeenCalledWith("0002-b.md");

    search.value = "nothing";
    search.dispatchEvent(new Event("input"));
    flushSync();
    expect(target.textContent).toContain("No decisions match.");

    click(target.querySelector<HTMLButtonElement>(".mod-cta")!);
    expect(onnew).toHaveBeenCalled();
  });
});
