import { createProject, dialog, expect, goTo, test, vaultFiles, workspace } from "./support";

test.describe("Diagrams", () => {
  test.beforeEach(async ({ page }) => {
    await createProject(page, "Ledger");
    await goTo(page, "Diagrams");
    await workspace(page).getByRole("button", { name: "New diagram", exact: true }).click();
    await dialog(page).getByPlaceholder("Checkout flow").fill("Context");
    await dialog(page).getByRole("button", { name: "Create" }).click();
    await expect(workspace(page).getByRole("menubar", { name: "Diagram menu" })).toBeVisible();
  });

  test("a new diagram is saved in the project", async ({ page }) => {
    expect((await vaultFiles(page, "ledger/diagrams/")).length).toBe(1);
  });

  test("the diagram menu opens from its button and closes when the user clicks elsewhere", async ({ page }) => {
    const button = workspace(page).locator(".ac-menu-diagram");
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".menu")).toContainText("Delete diagram…");
    await workspace(page).locator(".ac-module").click({ position: { x: 5, y: 5 } });
    await expect(page.locator(".menu")).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("clicking the menu's button again closes it rather than reopening it", async ({ page }) => {
    const button = workspace(page).locator(".ac-menu-diagram");
    await button.click();
    await expect(page.locator(".menu")).toHaveCount(1);
    await button.click();
    await expect(page.locator(".menu")).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("the diagram menu opens with the Down arrow", async ({ page }) => {
    await workspace(page).locator(".ac-menu-diagram").focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.locator(".menu")).toContainText("Delete diagram…");
  });

  test("deleting asks first, and keeps the diagram when the user cancels", async ({ page }) => {
    await workspace(page).locator(".ac-menu-diagram").click();
    await page.locator(".menu").getByText("Delete diagram…").click();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    expect((await vaultFiles(page, "ledger/diagrams/")).length).toBe(1);
  });

  test("deleting removes the diagram once confirmed", async ({ page }) => {
    await workspace(page).locator(".ac-menu-diagram").click();
    await page.locator(".menu").getByText("Delete diagram…").click();
    await dialog(page).getByRole("button", { name: "Delete" }).click();
    await expect.poll(() => vaultFiles(page, "ledger/diagrams/")).toEqual([]);
  });
});

test.describe("Diagram tools", () => {
  test.beforeEach(async ({ page }) => {
    await createProject(page, "Ledger");
    await goTo(page, "Diagrams");
    await workspace(page).getByRole("button", { name: "New diagram", exact: true }).click();
    await dialog(page).getByPlaceholder("Checkout flow").fill("Context");
    await dialog(page).getByRole("button", { name: "Create" }).click();
    await expect(workspace(page).getByRole("menubar", { name: "Diagram menu" })).toBeVisible();
  });

  test("Validate reports on the diagram's source", async ({ page }) => {
    await workspace(page).locator(".ac-menu-tools").click();
    await page.locator(".menu").getByText("Validate", { exact: true }).click();
    // Whatever the diagram type, Validate answers: valid, not valid, or not validated (Kroki is off in this vault).
    await expect(workspace(page)).toContainText(/Valid\.|Not valid|Not validated/);
  });

  test("Export… opens its dialog, and Escape closes it without writing a file", async ({ page }) => {
    await workspace(page).locator(".ac-menu-diagram").click();
    await page.locator(".menu").getByText("Export…", { exact: true }).click();
    await expect(dialog(page)).toContainText("Export diagram");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    expect(await vaultFiles(page, "ledger/diagrams/exports/")).toEqual([]);
  });
});
