import { Fragment, createContext, useContext, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import {
  DefaultContextMenu,
  DefaultContextMenuContent,
  TldrawUiMenuGroup,
  TldrawUiMenuItem,
  TldrawUiMenuSubmenu,
  TldrawUiToolbarButton,
  useEditor,
  useReadonly,
  useValue,
  type Editor,
  type TLUiContextMenuProps,
} from "tldraw";
import { BASE_LAYER_ID, type SketchLayer } from "../../../domain/sketch-layers";
import { controllerFor, type LayerShape } from "./layer-controller";

interface Layers {
  open: boolean;
  toggle(): void;
}

export const LayersContext = createContext<Layers | null>(null);

/** Holds whether the panel is open. Without `enabled` (the hidden export) the editor has no layer UI. */
export function LayersProvider({ enabled, children }: { enabled?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const layers = enabled ? { open, toggle: () => setOpen((was) => !was) } : null;
  return <LayersContext.Provider value={layers}>{children}</LayersContext.Provider>;
}

/** Lucide icons (ISC), drawn here because nothing under react/ may use Obsidian's icons. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="ac-layers-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const LAYERS_ICON = (
  <Icon>
    <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
    <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
    <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
  </Icon>
);
const EYE = (
  <Icon>
    <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
);
const EYE_OFF = (
  <Icon>
    <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
    <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
    <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
    <path d="m2 2 20 20" />
  </Icon>
);
const RIGHT = (
  <Icon>
    <path d="m9 18 6-6-6-6" />
  </Icon>
);
const UP = (
  <Icon>
    <path d="m18 15-6-6-6 6" />
  </Icon>
);
const DOWN = (
  <Icon>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);
const PENCIL = (
  <Icon>
    <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
    <path d="m15 5 4 4" />
  </Icon>
);
const TRASH = (
  <Icon>
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
  </Icon>
);
const PLUS = (
  <Icon>
    <path d="M5 12h14" />
    <path d="M12 5v14" />
  </Icon>
);
const MOVE_HERE = (
  <Icon>
    <path d="M12 17V3" />
    <path d="m6 11 6 6 6-6" />
    <path d="M19 21H5" />
  </Icon>
);

/** Wrapped in a div: tldraw gives the number keys to the toolbar's own buttons in order, and 1 must stay Select. */
export function LayersButton() {
  const layers = useContext(LayersContext);
  if (!layers) return null;
  return (
    <div className="ac-layers-tool">
      <TldrawUiToolbarButton type="tool" className="ac-layers-toggle" aria-label="Layers" data-tooltip-position="top" aria-pressed={layers.open} onClick={layers.toggle}>
        {LAYERS_ICON}
      </TldrawUiToolbarButton>
    </div>
  );
}

/** The floating panel: a child of the editor, so it hides with tldraw's own UI in focus mode. */
export function LayersPanel() {
  const layers = useContext(LayersContext);
  const editor = useEditor();
  const focusMode = useValue("ac-layers-focus-mode", () => editor.getInstanceState().isFocusMode, [editor]);
  return layers?.open && !focusMode ? <LayerList editor={editor} /> : null;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A layer's name as a menu shows it: shortened as tldraw shortens page names, and saying when it is hidden. */
function menuLabel(layer: SketchLayer): string {
  const name = layer.name.length > 30 ? `${layer.name.slice(0, 30)}…` : layer.name;
  return layer.hidden ? `${name} (hidden)` : name;
}

/**
 * "Move to layer", a submenu of the layers, top first as in the panel. Shown when the sketch has more than one layer
 * and shapes that can change layer are selected (top-level and unlocked, as tldraw's "Move to page"). The layer that
 * everything selected is already on is greyed out. A label tldraw does not know is shown as written.
 */
export function MoveToLayerMenu() {
  const enabled = useContext(LayersContext) !== null;
  const editor = useEditor();
  const readonly = useReadonly();
  const controller = controllerFor(editor);
  const layers = useValue("ac-menu-layers", controller.layers, [controller]);
  const on = useValue("ac-menu-selection-layers", controller.selectionLayers, [controller]);
  if (!enabled || readonly || layers.length < 2 || on.length === 0) return null;
  return (
    <TldrawUiMenuGroup id="ac-layers">
      <TldrawUiMenuSubmenu id="ac-move-to-layer" label="Move to layer" size="small">
        <TldrawUiMenuGroup id="ac-layer-targets">
          {[...layers].reverse().map((layer) => (
            <TldrawUiMenuItem
              key={layer.id}
              id={`ac-layer-${layer.id}`}
              label={menuLabel(layer)}
              disabled={on.length === 1 && on[0] === layer.id}
              onSelect={() => {
                controller.moveSelectionTo(layer.id);
              }}
            />
          ))}
        </TldrawUiMenuGroup>
      </TldrawUiMenuSubmenu>
    </TldrawUiMenuGroup>
  );
}

/** tldraw's context menu with "Move to layer" first, so tldraw's own entries stay as tldraw makes them. */
export function SketchContextMenu(props: TLUiContextMenuProps) {
  return (
    <DefaultContextMenu {...props}>
      <MoveToLayerMenu />
      <DefaultContextMenuContent />
    </DefaultContextMenu>
  );
}

/** tldraw takes Escape to cancel on the canvas, which would pull focus out of the panel. */
function keepEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") event.stopPropagation();
}

function LayerList({ editor }: { editor: Editor }) {
  const controller = controllerFor(editor);
  const layers = useValue("ac-layers", controller.layers, [controller]);
  const counts = useValue("ac-layer-counts", controller.counts, [controller]);
  const contents = useValue("ac-layer-contents", controller.contents, [controller]);
  const selectedIds = useValue("ac-layers-selection", () => editor.getSelectedShapeIds(), [editor]);
  const selected = new Set<string>(selectedIds);
  const active = useSyncExternalStore(controller.subscribe, controller.activeId);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  // Layers whose shapes are listed. Not saved: every sketch opens with them all closed.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggleExpanded = (id: string) =>
    setExpanded((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // Listed as they draw: the top layer first.
  const rows = [...layers].reverse();
  const addLayer = () => {
    setConfirming(null);
    setEditing(controller.add());
  };

  return (
    <div className="ac-layers-panel" role="region" aria-label="Layers" onKeyDown={keepEscape} onKeyUp={keepEscape}>
      <ul className="ac-layer-list">
        {rows.map((layer, row) => (
          <LayerRow
            key={layer.id}
            layer={layer}
            count={counts[layer.id] ?? 0}
            isActive={layer.id === active}
            isTop={row === 0}
            isBottom={row === rows.length - 1}
            hasSelection={selected.size > 0}
            shapes={contents[layer.id] ?? []}
            expanded={expanded.has(layer.id) && (contents[layer.id]?.length ?? 0) > 0}
            selected={selected}
            onToggleExpanded={() => toggleExpanded(layer.id)}
            onReveal={(id) => controller.reveal(id)}
            editing={editing === layer.id}
            confirming={confirming === layer.id}
            onActivate={() => controller.setActive(layer.id)}
            onEdit={() => setEditing(layer.id)}
            onRename={(name) => {
              controller.rename(layer.id, name);
              setEditing(null);
            }}
            onCancelEdit={() => setEditing(null)}
            onToggle={() => controller.toggleHidden(layer.id)}
            onMove={(by) => controller.move(layer.id, by)}
            onMoveSelection={() => controller.moveSelectionTo(layer.id)}
            onAskDelete={() => setConfirming(layer.id)}
            onCancelDelete={() => setConfirming(null)}
            onDelete={() => {
              controller.remove(layer.id);
              setConfirming(null);
            }}
          />
        ))}
      </ul>
      <button className="ac-layer-add" onClick={addLayer}>
        {PLUS}
        <span>Add layer</span>
      </button>
    </div>
  );
}

interface RowProps {
  layer: SketchLayer;
  count: number;
  isActive: boolean;
  isTop: boolean;
  isBottom: boolean;
  hasSelection: boolean;
  /** The layer's top-level shapes, top first. */
  shapes: LayerShape[];
  expanded: boolean;
  selected: ReadonlySet<string>;
  onToggleExpanded(): void;
  onReveal(id: string): void;
  editing: boolean;
  confirming: boolean;
  onActivate(): void;
  onEdit(): void;
  onRename(name: string): void;
  onCancelEdit(): void;
  onToggle(): void;
  onMove(by: 1 | -1): void;
  onMoveSelection(): void;
  onAskDelete(): void;
  onCancelDelete(): void;
  onDelete(): void;
}

function LayerRow(props: RowProps) {
  const { layer, count } = props;
  const listId = useId();
  const [draft, setDraft] = useState(layer.name);
  // Escape cancels; the box losing focus as it goes away must not then save what was typed.
  const cancelled = useRef(false);

  if (props.confirming) {
    return (
      <li className="ac-layer-row is-confirming" data-layer={layer.id}>
        <span className="ac-layer-confirm">{count > 0 ? `Delete ${layer.name} and its ${plural(count, "shape", "shapes")}?` : `Delete ${layer.name}?`}</span>
        <button className="ac-layer-confirm-delete" onClick={props.onDelete}>
          Delete
        </button>
        <button className="ac-layer-confirm-cancel" onClick={props.onCancelDelete}>
          Cancel
        </button>
      </li>
    );
  }

  return (
    <Fragment>
      <li className={`ac-layer-row${props.isActive ? " is-active" : ""}${layer.hidden ? " is-hidden" : ""}`} data-layer={layer.id}>
        <button className="ac-layer-eye" aria-label={`${layer.hidden ? "Show" : "Hide"} ${layer.name}`} aria-pressed={layer.hidden} onClick={props.onToggle}>
          {layer.hidden ? EYE_OFF : EYE}
        </button>
        <button
          className={`ac-layer-expand${props.expanded ? " is-expanded" : ""}`}
          aria-label={`Shapes on ${layer.name}`}
          aria-expanded={props.expanded}
          aria-controls={props.expanded ? listId : undefined}
          disabled={count === 0}
          onClick={props.onToggleExpanded}
        >
          {props.expanded ? DOWN : RIGHT}
        </button>
        {props.editing ? (
          <input
            className={`ac-layer-name-input${draft.trim() === "" ? " ac-invalid" : ""}`}
            aria-label={`Name of ${layer.name}`}
            aria-invalid={draft.trim() === ""}
            autoFocus
            value={draft}
            onFocus={(event) => {
              cancelled.current = false;
              event.currentTarget.select();
            }}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onBlur={() => {
              if (!cancelled.current) props.onRename(draft);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") props.onRename(draft);
              if (event.key === "Escape") {
                cancelled.current = true;
                props.onCancelEdit();
              }
            }}
          />
        ) : (
          <button
            className="ac-layer-name"
            aria-current={props.isActive}
            title={props.isActive ? "The layer new shapes go to" : "Draw on this layer"}
            onClick={props.onActivate}
            onDoubleClick={() => {
              setDraft(layer.name);
              props.onEdit();
            }}
          >
            {layer.name}
          </button>
        )}
        <span className="ac-layer-count" aria-label={plural(count, "shape", "shapes")}>
          {count}
        </span>
        <button
          className="ac-layer-rename"
          aria-label={`Rename ${layer.name}`}
          onClick={() => {
            setDraft(layer.name);
            props.onEdit();
          }}
        >
          {PENCIL}
        </button>
        <button className="ac-layer-here" aria-label={`Move selection to ${layer.name}`} title="Move the selected shapes here" disabled={!props.hasSelection} onClick={props.onMoveSelection}>
          {MOVE_HERE}
        </button>
        <button className="ac-layer-up" aria-label={`Move ${layer.name} up`} disabled={props.isTop} onClick={() => props.onMove(1)}>
          {UP}
        </button>
        <button className="ac-layer-down" aria-label={`Move ${layer.name} down`} disabled={props.isBottom} onClick={() => props.onMove(-1)}>
          {DOWN}
        </button>
        {layer.id === BASE_LAYER_ID ? (
          <span className="ac-layer-delete-spacer" />
        ) : (
          <button className="ac-layer-delete" aria-label={`Delete ${layer.name}`} onClick={props.onAskDelete}>
            {TRASH}
          </button>
        )}
      </li>
      {props.expanded ? (
        <li className="ac-layer-shapes-item" data-layer-shapes={layer.id}>
          <ul className={`ac-layer-shapes${layer.hidden ? " is-hidden" : ""}`} id={listId} aria-label={`Shapes on ${layer.name}`}>
            {props.shapes.map((shape) => (
              <li key={shape.id}>
                <button
                  className={`ac-layer-shape${props.selected.has(shape.id) ? " is-selected" : ""}`}
                  aria-current={props.selected.has(shape.id) ? "true" : undefined}
                  // tldraw does not select what a hidden layer holds.
                  disabled={layer.hidden}
                  title={layer.hidden ? "Show the layer to select it" : "Select it"}
                  onClick={() => props.onReveal(shape.id)}
                >
                  <span className="ac-layer-shape-title">{shape.title}</span>
                  {shape.title !== shape.kind ? <span className="ac-layer-shape-kind">{shape.kind}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </li>
      ) : null}
    </Fragment>
  );
}
