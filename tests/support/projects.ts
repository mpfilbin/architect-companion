import { ProjectStore } from "../../src/storage/ProjectStore";
import type { makeApp } from "./vault";

/** What the plugin passes the New and Initialize project dialogs, over a fake vault. */
export function projectMaker(env: ReturnType<typeof makeApp>) {
  return {
    create: async (parent: string, name: string, description: string) => (await ProjectStore.create(env.ports, parent, name, description)).root,
    initialize: async (folder: string, name: string, description: string) => (await ProjectStore.initialize(env.ports, folder, name, description)).root,
  };
}
