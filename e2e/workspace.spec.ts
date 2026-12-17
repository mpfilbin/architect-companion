import { createFolder, createProject, dialog, expect, goTo, openWorkspace, test, vaultFiles, workspace } from "./support";

test.describe("The workspace tab", () => {
  test("is titled with the project's name", async ({ page }) => {
    await createProject(page, "Ledger");
    await expect(page.locator(".mod-root .workspace-tab-header.is-active .workspace-tab-header-inner-title")).toHaveText("Ledger");
  });

  test("remembers where the user was, so it reopens there", async ({ page }) => {
    await createProject(page, "Ledger");
    await goTo(page, "Risks");
    await expect(workspace(page).locator(".ac-nav-item.is-active")).toHaveText("Risks");
    const saved = await page.evaluate(() => {
      const leaf = app.workspace.getLeavesOfType("architect-companion-workspace")[0];
      const { projectPath, module } = leaf.getViewState().state;
      return { projectPath, module };
    });
    expect(saved).toEqual({ projectPath: "ledger", module: "risks" });
  });

  test("asks before switching project away from unsaved edits", async ({ page }) => {
    await createProject(page, "Ledger");
    await goTo(page, "Risks");
    await workspace(page).getByRole("button", { name: "Add", exact: true }).click();
    await workspace(page).locator("input[name='name']").fill("Checkout cannot cope with a traffic spike");
    await workspace(page).getByRole("button", { name: "Switch project" }).click();
    await expect(dialog(page)).toContainText("Discard unsaved changes?");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(workspace(page).locator("input[name='name']")).toHaveValue("Checkout cannot cope with a traffic spike");
  });

  test("switches project once the user discards", async ({ page }) => {
    await createProject(page, "Ledger");
    await goTo(page, "Risks");
    await workspace(page).getByRole("button", { name: "Add", exact: true }).click();
    await workspace(page).locator("input[name='name']").fill("Checkout cannot cope with a traffic spike");
    await workspace(page).getByRole("button", { name: "Switch project" }).click();
    await dialog(page).getByRole("button", { name: "Discard" }).click();
    await expect(workspace(page).getByRole("button", { name: "New project…" })).toBeVisible();
  });
});

test.describe("The Welcome screen", () => {
  test("lists the projects in the vault, and opens one", async ({ page }) => {
    await createProject(page, "Ledger");
    await workspace(page).getByRole("button", { name: "Switch project" }).click();
    await expect(workspace(page).locator(".ac-project-row")).toHaveCount(2); // once as recent, once in the vault
    await workspace(page).locator(".ac-project-row").first().getByRole("button").first().click();
    await expect(workspace(page).locator(".ac-nav-title")).toHaveText("Ledger");
  });

  test("shows a recent project whose folder is gone as not found, and will not open it", async ({ page }) => {
    await createProject(page, "Ledger");
    await workspace(page).getByRole("button", { name: "Switch project" }).click();
    await page.evaluate(async () => {
      await app.vault.adapter.rmdir("ledger", true);
    });
    await openWorkspace(page);
    // The tab re-reads nothing by itself: leave the Welcome screen and come back to redraw it.
    await page.evaluate(() => app.workspace.getLeavesOfType("architect-companion-workspace")[0].detach());
    await openWorkspace(page);
    const row = workspace(page).locator(".ac-project-row").first();
    await expect(row).toContainText("Folder not found");
    await expect(row.getByRole("button").first()).toBeDisabled();
    expect(await vaultFiles(page, "ledger/")).toEqual([]);
  });

  test("an existing folder is not offered as a project until it is initialized", async ({ page }) => {
    await createFolder(page, "Existing");
    await openWorkspace(page);
    await expect(workspace(page)).toContainText("No projects found in this vault.");
  });
});
