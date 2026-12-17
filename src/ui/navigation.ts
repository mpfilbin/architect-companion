import { getContext, setContext } from "svelte";
import type { ModuleId } from "./routes";

/** Opens a module, optionally at one item. In the project view this is the guarded go(): unsaved edits ask first. */
export type Navigate = (module: ModuleId, item: string | null) => void;

const KEY = Symbol("ac-navigate");

/** Called once by ProjectShell so any form below it can link to another record. */
export function provideNavigation(navigate: Navigate): void {
  setContext(KEY, navigate);
}

/** The project view's navigation, or null when a form is shown outside it (links then render as plain text). */
export function useNavigation(): Navigate | null {
  return getContext<Navigate | undefined>(KEY) ?? null;
}

/** A mount context providing navigation, for rendering a form on its own (tests). */
export function navigationContext(navigate: Navigate): Map<unknown, unknown> {
  return new Map([[KEY, navigate]]);
}
