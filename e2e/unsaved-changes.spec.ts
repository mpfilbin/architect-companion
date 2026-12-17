import { createProject, dialog, expect, goTo, test, workspace } from "./support";

test.describe("Leaving an editor with unsaved changes", () => {
  test.beforeEach(async ({ page }) => {
    await createProject(page, "Ledger");
    await goTo(page, "Risks");
    await workspace(page).getByRole("button", { name: "Add", exact: true }).click();
    await workspace(page).locator("input[name='name']").fill("Checkout cannot cope with a traffic spike");
    await workspace(page).getByRole("button", { name: "All risks" }).click();
  });

  test("asks before discarding them", async ({ page }) => {
    await expect(dialog(page)).toContainText("Discard unsaved changes?");
    await expect(dialog(page)).toContainText("Your edits to this item have not been saved.");
  });

  test("keeps the editor, and the edits, when the user cancels", async ({ page }) => {
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(workspace(page).locator("input[name='name']")).toHaveValue("Checkout cannot cope with a traffic spike");
  });

  test("returns to the list when the user discards", async ({ page }) => {
    await dialog(page).getByRole("button", { name: "Discard" }).click();
    await expect(workspace(page).getByRole("button", { name: "Add", exact: true })).toBeVisible();
    await expect(workspace(page).locator("input[name='name']")).toHaveCount(0);
  });
});
