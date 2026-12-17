import { createProject, dialog, expect, goTo, test, workspace } from "./support";

/**
 * Every editor that keeps unsaved edits (the others save as the user types) asks before navigation discards them:
 * leaving through the module navigation or switching project. Each case opens a new item, types in its first
 * field, and leaves.
 */
const EDITORS: { module: string; tab?: string; add: string }[] = [
  { module: "Principles", add: "Add" },
  { module: "Requirements", add: "Add" },
  { module: "Risks", add: "Add" },
  { module: "Decisions", add: "New decision" },
  { module: "Governance", add: "Add compliance review" },
  { module: "Governance", tab: "Change requests", add: "Add change request" },
  { module: "Roadmap", tab: "Work packages", add: "Add work package" },
  { module: "Vision", tab: "Stakeholders", add: "Add" },
];

for (const { module, tab, add } of EDITORS) {
  test.describe(`The ${tab ?? module} editor with an unsaved edit`, () => {
    test.beforeEach(async ({ page }) => {
      await createProject(page, "Ledger");
      await goTo(page, module);
      if (tab) await workspace(page).getByRole("tab", { name: tab }).click();
      await workspace(page).getByRole("button", { name: add, exact: true }).click();
      const field = workspace(page).locator(".ac-module input[type='text']").first();
      await field.fill("Unsaved");
      await workspace(page).getByRole("navigation", { name: "Modules" }).getByRole("button", { name: "Overview", exact: true }).click();
    });

    test("asks before leaving for another module", async ({ page }) => {
      await expect(dialog(page)).toContainText("Discard unsaved changes?");
    });

    test("stays on the editor, with the edit, when the user cancels", async ({ page }) => {
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      await expect(workspace(page).locator(".ac-module input[type='text']").first()).toHaveValue("Unsaved");
      await expect(workspace(page).locator(".ac-nav-item.is-active")).toHaveText(module);
    });

    test("moves on when the user discards", async ({ page }) => {
      await dialog(page).getByRole("button", { name: "Discard" }).click();
      await expect(workspace(page).locator(".ac-nav-item.is-active")).toHaveText("Overview");
    });
  });
}
