import { createProject, dialog, expect, goTo, test, vaultFiles, workspace } from "./support";

test.describe("Sketches", () => {
  test("a new sketch opens the drawing canvas and is saved in the project", async ({ page }) => {
    await createProject(page, "Ledger");
    await goTo(page, "Sketches");
    await workspace(page).getByRole("button", { name: "New sketch", exact: true }).click();
    await dialog(page).getByRole("textbox").first().fill("Context");
    await dialog(page).getByRole("button", { name: "Create" }).click();
    await expect(workspace(page).locator(".tl-canvas")).toBeVisible({ timeout: 20_000 });
    expect((await vaultFiles(page, "ledger/sketches/")).length).toBe(1);
  });
});
