import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** Builds the plugin the tests install, unless it is already built (`E2E_SKIP_BUILD=1` keeps the last build). */
export default function globalSetup(): void {
  const root = process.cwd();
  if (process.env.E2E_SKIP_BUILD && existsSync(join(root, "main.js")) && existsSync(join(root, "styles.css"))) return;
  execFileSync("node", ["esbuild.config.mjs", "production"], { cwd: root, stdio: "inherit" });
}
