import { createProject, dialog, expect, test, vaultFiles, workspace } from "./support";

test.describe("Exporting the report", () => {
  test("prints a PDF into the project folder", async ({ page }) => {
    await createProject(page, "Ledger");
    await workspace(page).getByRole("button", { name: "Export report" }).click();
    await dialog(page).locator("select").first().selectOption("pdf");
    await dialog(page).getByRole("button", { name: "Export", exact: true }).click();
    // Printing goes through a hidden Electron window, which no unit test can open.
    await expect.poll(() => vaultFiles(page, "ledger/Architecture report"), { timeout: 30_000 }).toEqual(["ledger/Architecture report.pdf"]);
    const header = await page.evaluate(async () => {
      const bytes: ArrayBuffer = await app.vault.adapter.readBinary("ledger/Architecture report.pdf");
      return String.fromCharCode(...new Uint8Array(bytes.slice(0, 5)));
    });
    expect(header).toBe("%PDF-");
  });
});
