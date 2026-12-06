import { createContext, useContext, type ReactNode } from "react";
import { DefaultMainMenu, DefaultMainMenuContent, TldrawUiMenuGroup, TldrawUiMenuItem } from "tldraw";

/** What the sketch's menu does that tldraw does not: both open a dialog of the plugin's own. */
export interface SketchMenuActions {
  onExport(): void;
  onDelete(): void;
}

export const SketchMenuContext = createContext<SketchMenuActions | null>(null);

/** Holds the menu's actions. Without them (the hidden export) the editor keeps tldraw's menu as it is. */
export function SketchMenuProvider({ actions, children }: { actions?: SketchMenuActions; children: ReactNode }) {
  return <SketchMenuContext.Provider value={actions ?? null}>{children}</SketchMenuContext.Provider>;
}

/**
 * tldraw's menu with this sketch's own entries first. A label tldraw does not know is shown as written, so these
 * need no translations.
 */
export function SketchMainMenu() {
  const actions = useContext(SketchMenuContext);
  return (
    <DefaultMainMenu>
      {actions ? (
        <TldrawUiMenuGroup id="ac-sketch">
          <TldrawUiMenuItem id="ac-export" label="Export…" readonlyOk onSelect={() => actions.onExport()} />
          <TldrawUiMenuItem id="ac-delete" label="Delete sketch…" readonlyOk onSelect={() => actions.onDelete()} />
        </TldrawUiMenuGroup>
      ) : null}
      <DefaultMainMenuContent />
    </DefaultMainMenu>
  );
}
