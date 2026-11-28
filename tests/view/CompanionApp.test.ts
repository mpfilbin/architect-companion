// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import CompanionApp from "../../src/view/CompanionApp.svelte";
import { render } from "../support/svelte";

describe("CompanionApp", () => {
  it("renders the given title", () => {
    const target = render(CompanionApp, { title: "Hello" });
    expect(target.querySelector("h2")?.textContent).toBe("Hello");
  });
});
