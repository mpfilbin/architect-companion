import { getContext } from "svelte";
import type { NavigationGuard } from "./navigation-guard";
import type { Route } from "./routes";

/** What the screens may ask of the tab that shows them, apart from the platform: leaving, switching project, remembering the route. */
export interface WorkspaceControls {
  /** Open editors register here; navigation asks it before discarding unsaved edits. */
  guard: NavigationGuard;
  /** Resolves true when navigation may proceed (asks the user only if an editor has unsaved changes). */
  confirmLeave(): Promise<boolean>;
  /** Switches the tab to a project, or to the welcome screen with null. */
  setProject(path: string | null): void;
  /** Records the route so the tab reopens where it was. */
  persist(route: Route): void;
}

const KEY = Symbol("ac-workspace");

/** A mount context providing the tab's controls: for `mount(..., { context })`, and for rendering a screen on its own (tests). */
export function workspaceContext(controls: WorkspaceControls, extra: Map<unknown, unknown> = new Map()): Map<unknown, unknown> {
  return new Map([...extra, [KEY, controls]]);
}

/** The tab's controls. Call during component setup. */
export function useWorkspace(): WorkspaceControls {
  const controls = getContext<WorkspaceControls | undefined>(KEY);
  if (!controls) throw new Error("No workspace was provided to this screen");
  return controls;
}
