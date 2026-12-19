import { vi } from "vitest";
import { blankPrinciple } from "../../src/principles/model/principles";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { uiPortsContext } from "../../src/ui/ports";
import { ProjectState } from "../../src/ui/state";
import { RecordingNotifier } from "./doubles/RecordingNotifier";
import { StubDialogs } from "./doubles/StubDialogs";
import { makeApp, seedProject } from "./vault";

/** A project over the fake vault for the principles screens' tests, built afresh for each test. */
const FILE = "P/principles/principles.json";
export const existing = () => ({ ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", category: "technology" as const });

export async function principlesProject(items: unknown[]) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (items.length) await env.vault.seed(FILE, JSON.stringify({ items }));
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Use Kafka"\n---\n');
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const state = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const saved = () => JSON.parse(env.vault.text(FILE)!).items;
  const context = (extra?: Map<unknown, unknown>) => uiPortsContext({ notifier, dialogs }, extra);
  return { env, state, host, saved, notifier, dialogs, context };
}
