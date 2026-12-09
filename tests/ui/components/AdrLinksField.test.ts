// @vitest-environment jsdom
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import AdrLinksField from "../../../src/ui/components/AdrLinksField.svelte";
import { sampleAdr } from "../../support/fixtures";
import { click, render } from "../../support/svelte";
import { navigationContext } from "../../../src/ui/navigation";

const adrs = () => [sampleAdr(), sampleAdr({ id: "0002", fileName: "0002-b.md", title: "Pick Postgres", status: "accepted" })];

describe("The decision links field", () => {
  describe("when decisions are linked, one of them missing", () => {
    const shown = () => {
      const onchange = vi.fn();
      const target = render(AdrLinksField, { adrs: adrs(), value: ["0001", "0099"], onchange });
      return { onchange, target };
    };

    it("lists a link by id and title", () => {
      expect(shown().target.textContent).toContain("0001 Use a modular monolith");
    });

    it("marks a missing decision", () => {
      expect(shown().target.textContent).toContain("0099 (missing decision)");
    });

    it("unlinks a decision", () => {
      const { onchange, target } = shown();
      click(target.querySelector<HTMLButtonElement>('[aria-label="Unlink decision 0001"]')!);
      expect(onchange).toHaveBeenLastCalledWith(["0099"]);
    });

    it("offers only the decisions not linked", () => {
      const select = shown().target.querySelector<HTMLSelectElement>("select")!;
      expect([...select.options].map((o) => o.textContent)).toEqual(["Link a decision…", "0002 Pick Postgres"]);
    });

    it("links a decision from the list", () => {
      const { onchange, target } = shown();
      const select = target.querySelector<HTMLSelectElement>("select")!;
      select.value = "0002";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      flushSync();
      expect(onchange).toHaveBeenLastCalledWith(["0001", "0099", "0002"]);
    });
  });

  describe("when there is nothing to link", () => {
    it("says there are no decisions yet", () => {
      expect(render(AdrLinksField, { adrs: [], value: [], onchange: vi.fn() }).querySelector("select")!.options[0].textContent).toBe("No decisions yet");
    });

    it("says all decisions are linked", () => {
      expect(render(AdrLinksField, { adrs: adrs(), value: ["0001", "0002"], onchange: vi.fn() }).querySelector("select")!.options[0].textContent).toBe("All decisions are linked");
    });
  });

  describe("when the field can navigate", () => {
    const shown = () => {
      const navigate = vi.fn();
      const target = render(AdrLinksField, { adrs: adrs(), value: ["0001", "0099"], onchange: vi.fn(), help: "risk.adrIds" }, navigationContext(navigate));
      return { navigate, target, links: [...target.querySelectorAll<HTMLButtonElement>("button.ac-link")] };
    };

    it("links only the decisions that exist", () => {
      expect(shown().links.map((l) => l.textContent)).toEqual(["0001 Use a modular monolith"]);
    });

    it("opens a decision's record when its link is clicked", () => {
      const { navigate, links } = shown();
      click(links[0]);
      expect(navigate).toHaveBeenCalledWith("decisions", adrs()[0].fileName);
    });

    it("keeps a missing decision as plain text", () => {
      expect(shown().target.textContent).toContain("0099 (missing decision)");
    });
  });

  describe("when there is no navigation", () => {
    it("shows plain text", () => {
      const target = render(AdrLinksField, { adrs: adrs(), value: ["0001"], onchange: vi.fn(), help: "risk.adrIds" });
      expect(target.querySelector("button.ac-link")).toBeNull();
    });
  });
});
