/**
 * Tracks whether an open editor has unsaved changes, so navigation can ask before discarding them.
 * Pure: the caller supplies `ask`, which shows the prompt.
 */
export class NavigationGuard {
  private readonly checks = new Set<() => boolean>();

  register(hasUnsavedChanges: () => boolean): () => void {
    this.checks.add(hasUnsavedChanges);
    return () => {
      this.checks.delete(hasUnsavedChanges);
    };
  }

  hasUnsavedChanges(): boolean {
    return [...this.checks].some((check) => check());
  }

  /** Resolves true when navigation may proceed: at once if nothing is unsaved, otherwise when `ask` agrees. */
  async confirm(ask: () => Promise<boolean>): Promise<boolean> {
    return this.hasUnsavedChanges() ? ask() : true;
  }
}
