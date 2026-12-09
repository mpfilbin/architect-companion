// @vitest-environment jsdom
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import DecisionList from "../../../src/ui/decisions/DecisionList.svelte";
import { sampleAdr } from "../../support/fixtures";
import { click, render } from "../../support/svelte";

const adrs = () => [
  sampleAdr({ id: "0001", fileName: "0001-a.md", title: "Use Kafka", status: "accepted" }),
  sampleAdr({ id: "0002", fileName: "0002-b.md", title: "Pick Postgres" }),
];

function shown() {
  const onopen = vi.fn();
  const onnew = vi.fn();
  const target = render(DecisionList, { adrs: adrs(), onopen, onnew });
  const rows = () => target.querySelectorAll<HTMLButtonElement>(".ac-list-row");
  const choose = (status: string) => {
    const select = target.querySelector<HTMLSelectElement>("select")!;
    select.value = status;
    select.dispatchEvent(new Event("change"));
    flushSync();
  };
  const search = (text: string) => {
    const input = target.querySelector<HTMLInputElement>("input[type=search]")!;
    input.value = text;
    input.dispatchEvent(new Event("input"));
    flushSync();
  };
  return { target, rows, choose, search, onopen, onnew };
}

describe("The decision list", () => {
  describe("when it opens", () => {
    it("counts the records", () => {
      expect(shown().target.textContent).toContain("2 records");
    });

    it("lists every decision", () => {
      expect(shown().rows()).toHaveLength(2);
    });
  });

  describe("when filtering by status", () => {
    it("lists only that status", () => {
      const { choose, rows } = shown();
      choose("accepted");
      expect(rows()).toHaveLength(1);
    });
  });

  describe("when searching", () => {
    it("lists only the matches", () => {
      const { search, rows } = shown();
      search("postgres");
      expect(rows()).toHaveLength(1);
    });

    it("opens a match when its row is clicked", () => {
      const { search, rows, onopen } = shown();
      search("postgres");
      click(rows()[0]);
      expect(onopen).toHaveBeenCalledWith("0002-b.md");
    });

    it("says when nothing matches", () => {
      const { search, target } = shown();
      search("nothing");
      expect(target.textContent).toContain("No decisions match.");
    });
  });

  describe("when the new button is clicked", () => {
    it("asks for a new decision", () => {
      const { target, onnew } = shown();
      click(target.querySelector<HTMLButtonElement>(".mod-cta")!);
      expect(onnew).toHaveBeenCalled();
    });
  });
});
