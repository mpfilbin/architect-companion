import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";

export const PLUGIN_ID = "architect-companion";

/** Where Obsidian is installed; `OBSIDIAN_PATH` overrides it. Undefined when it is not found. */
export function obsidianExecutable(): string | undefined {
  const candidates = [
    process.env.OBSIDIAN_PATH,
    "/Applications/Obsidian.app/Contents/MacOS/Obsidian",
    "/opt/Obsidian/obsidian",
    "/usr/bin/obsidian",
    join(process.env.LOCALAPPDATA ?? "", "Programs", "Obsidian", "Obsidian.exe"),
  ];
  return candidates.find((path) => path && existsSync(path));
}

export interface ObsidianApp {
  /** The Obsidian window. */
  page: Page;
  /** The throwaway vault it has open. */
  vaultPath: string;
  /** Stops Obsidian and deletes everything it was given. */
  close(): Promise<void>;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

async function untilListening(port: number, process: ChildProcess): Promise<void> {
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline) {
    if (process.exitCode !== null) throw new Error(`Obsidian exited with code ${process.exitCode} before it was ready`);
    try {
      if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Obsidian did not open its debugging port in time");
}

/**
 * Starts a second Obsidian that shares nothing with the one the developer uses: its own user-data folder (so its own
 * list of vaults, settings and single-instance lock), a throwaway vault holding the built plugin, and a debugging
 * port Playwright attaches to. The vault's "trust this author" prompt is accepted, as a person would.
 */
export async function launchObsidian(executable: string): Promise<ObsidianApp> {
  const root = mkdtempSync(join(tmpdir(), "ac-e2e-"));
  const dataDir = join(root, "user-data");
  const vaultPath = join(root, "vault");
  const pluginDir = join(vaultPath, ".obsidian", "plugins", PLUGIN_ID);
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(pluginDir, { recursive: true });
  for (const file of ["main.js", "manifest.json", "styles.css"]) cpSync(join(process.cwd(), file), join(pluginDir, file));
  writeFileSync(join(vaultPath, ".obsidian", "community-plugins.json"), JSON.stringify([PLUGIN_ID]));
  // Native menus are drawn by the operating system, out of the page's reach; DOM menus can be driven and read.
  writeFileSync(join(vaultPath, ".obsidian", "app.json"), JSON.stringify({ nativeMenus: false }));
  // `updateDisabled` keeps the run on the installed version instead of downloading a newer one into the data folder.
  writeFileSync(
    join(dataDir, "obsidian.json"),
    JSON.stringify({ vaults: { e2e00000000000001: { path: vaultPath, ts: Date.now(), open: true } }, updateDisabled: true }),
  );

  const port = await freePort();
  const child = spawn(executable, [`--user-data-dir=${dataDir}`, `--remote-debugging-port=${port}`], { stdio: "ignore" });
  let browser: Browser | undefined;
  const close = async (): Promise<void> => {
    await browser?.close().catch(() => {});
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        const hard = setTimeout(() => child.kill("SIGKILL"), 5_000);
        child.once("exit", () => {
          clearTimeout(hard);
          resolve();
        });
      });
    }
    rmSync(root, { recursive: true, force: true });
  };

  try {
    await untilListening(port, child);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const context = browser.contexts()[0];
    // The main window; Obsidian's other windows (Settings, pop-outs) are separate pages of the same context.
    const isMain = (candidate: Page) => candidate.url().startsWith("app://obsidian.md/index.html");
    const page = context.pages().find(isMain) ?? (await context.waitForEvent("page", { predicate: isMain }));
    await page.waitForFunction(() => Boolean((window as unknown as { app?: { workspace?: { layoutReady?: boolean } } }).app?.workspace?.layoutReady));
    // Trusting the vault opens Obsidian's Settings window a moment later, and Obsidian then treats that window as the
    // active one: dialogs open in it, out of reach of the main window. Wait for it, and close it.
    const settingsWindow = context.waitForEvent("page", { timeout: 15_000 }).catch(() => undefined);
    await page.getByRole("button", { name: "Trust author and enable plugins" }).click({ timeout: 15_000 });
    await settingsWindow;
    await page.waitForFunction((id) => Boolean((window as unknown as { app: { plugins: { plugins: Record<string, unknown> } } }).app.plugins.plugins[id]), PLUGIN_ID);
    await page.evaluate(() => (window as unknown as { app: { setting: { close(): void } } }).app.setting.close());
    await page.waitForFunction(() => (window as unknown as { activeDocument: Document }).activeDocument === document);
    return { page, vaultPath, close };
  } catch (error) {
    await close();
    throw error;
  }
}
