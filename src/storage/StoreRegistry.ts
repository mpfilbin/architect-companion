import type { Vault } from "../kernel/ports/Vault";
import { assertProjectRoot } from "./paths";
import { ProjectStore } from "./ProjectStore";

interface Entry {
  promise: Promise<ProjectStore>;
  refs: number;
}

/**
 * One ProjectStore per project root, shared by every workspace tab showing it, so the store's
 * write queue serializes saves across tabs.
 */
export class StoreRegistry {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly vault: Vault) {}

  async acquire(path: string): Promise<ProjectStore> {
    const root = assertProjectRoot(path);
    let entry = this.entries.get(root);
    if (!entry) {
      entry = { promise: ProjectStore.open(this.vault, root), refs: 0 };
      this.entries.set(root, entry);
      entry.promise.catch(() => {
        if (this.entries.get(root) === entry) this.entries.delete(root);
      });
    }
    entry.refs += 1;
    return entry.promise;
  }

  release(store: { root: string }): void {
    const entry = this.entries.get(store.root);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs <= 0) this.entries.delete(store.root);
  }

  size(): number {
    return this.entries.size;
  }
}
