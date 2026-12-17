import { createFolder, createProject, dialog, expect, openWorkspace, test, vaultFiles, workspace } from "./support";

test.describe("Starting a project", () => {
  test("creates one from the Welcome screen and opens it", async ({ page }) => {
    await createProject(page, "Ledger");
    expect(await vaultFiles(page, "ledger/")).toContain("ledger/architect.json");
  });

  test("lists the new project among the recent ones when the user switches project", async ({ page }) => {
    await createProject(page, "Ledger");
    await workspace(page).getByRole("button", { name: "Switch project" }).click();
    await expect(workspace(page).locator(".ac-project-row").first()).toContainText("Ledger");
  });

  test("asks for a name, and keeps the dialog open without one", async ({ page }) => {
    await openWorkspace(page);
    await workspace(page).getByRole("button", { name: "New project…" }).click();
    await dialog(page).getByRole("button", { name: "Create" }).click();
    await expect(dialog(page)).toBeVisible();
    expect(await vaultFiles(page)).toEqual([]);
  });

  test("makes an existing folder a project, naming it after the folder", async ({ page }) => {
    await createFolder(page, "Existing");
    await openWorkspace(page);
    await workspace(page).getByRole("button", { name: "Initialize a folder…" }).click();
    await page.locator(".prompt-input").fill("Existing");
    await page.keyboard.press("Enter");
    await expect(dialog(page).getByRole("textbox").first()).toHaveValue("Existing");
    await dialog(page).getByRole("button", { name: "Initialize" }).click();
    await expect(workspace(page).locator(".ac-nav-title")).toHaveText("Existing");
    expect(await vaultFiles(page, "Existing/")).toContain("Existing/architect.json");
  });
});
