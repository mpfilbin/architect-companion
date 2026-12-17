import { expect, type Locator, type Page } from "@playwright/test";

/** The open dialog. */
export const dialog = (page: Page): Locator => page.locator(".modal-container .modal");

/** The workspace tab's content: what the plugin draws. */
export const workspace = (page: Page): Locator => page.locator(".workspace-leaf-content[data-type='architect-companion-workspace']");

export async function openWorkspace(page: Page): Promise<void> {
  await page.evaluate(() => app.commands.executeCommandById("architect-companion:open-workspace"));
  await expect(workspace(page).getByRole("button", { name: "New project…" })).toBeVisible();
}

/** Creates a project from the Welcome screen, as a person would, and waits for its screen. */
export async function createProject(page: Page, name: string): Promise<void> {
  await openWorkspace(page);
  await workspace(page).getByRole("button", { name: "New project…" }).click();
  await dialog(page).getByPlaceholder("Payments platform").fill(name);
  await dialog(page).getByRole("button", { name: "Create" }).click();
  await expect(workspace(page).locator(".ac-nav-title")).toHaveText(name);
}

/** Opens a module from the project's navigation. */
export async function goTo(page: Page, module: string): Promise<void> {
  await workspace(page).getByRole("navigation", { name: "Modules" }).getByRole("button", { name: module, exact: true }).click();
}

/** The paths of the vault's files that start with `prefix`. */
export function vaultFiles(page: Page, prefix = ""): Promise<string[]> {
  return page.evaluate((start) => app.vault.getFiles().map((file: { path: string }) => file.path).filter((path: string) => path.startsWith(start)).sort(), prefix);
}

/** Makes a folder in the vault. (Not returning the folder: Obsidian's objects are too big to hand back to the test.) */
export async function createFolder(page: Page, path: string): Promise<void> {
  await page.evaluate(async (folder) => {
    await app.vault.createFolder(folder);
  }, path);
}
