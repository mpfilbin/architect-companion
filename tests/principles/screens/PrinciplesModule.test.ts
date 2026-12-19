// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import PrinciplesModule from "../../../src/principles/screens/PrinciplesModule.svelte";
import { principlesProject, existing } from "../../support/principles";
import { click, render } from "../../support/svelte";

async function module(items: unknown[]) {
  const { state, host, context } = await principlesProject(items);
  const onroute = vi.fn();
  return { onroute, target: render(PrinciplesModule, { host, project: state, item: null, onroute }, context()) };
}

describe("The Principles module", () => {
  beforeEach(() => resetObsidianStandIn());

  describe("when there are no principles", () => {
    it("explains itself", async () => {
      expect((await module([])).target.textContent).toContain("No principles yet");
    });

    it("starts a new one from Add", async () => {
      const { target, onroute } = await module([]);
      click(target.querySelector<HTMLButtonElement>(".ac-add")!);
      expect(onroute).toHaveBeenCalledWith("");
    });
  });

  describe("when there are principles", () => {
    const loaded = () => module([existing(), { ...existing(), id: "PRN-002", name: "Data has one owner", status: "accepted" }]);
    const rows = (target: HTMLElement) => [...target.querySelectorAll("tbody tr")];

    it("counts those accepted", async () => {
      expect((await loaded()).target.textContent).toContain("1 of 2 accepted");
    });

    it("lists a principle's name", async () => {
      expect(rows((await loaded()).target)[0].textContent).toContain("Buy before build");
    });

    it("lists its category", async () => {
      expect(rows((await loaded()).target)[0].textContent).toContain("Technology");
    });

    it("lists its status", async () => {
      expect(rows((await loaded()).target)[1].textContent).toContain("Accepted");
    });

    it("opens a principle when its row is clicked", async () => {
      const { target, onroute } = await loaded();
      click(rows(target)[1] as HTMLElement);
      expect(onroute).toHaveBeenCalledWith("PRN-002");
    });
  });
});
