import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, toggleComment } from "@codemirror/commands";
import { bracketMatching, StringStream, type StreamParser } from "@codemirror/language";
import { openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { Annotation, EditorSelection, EditorState, RangeSet, RangeSetBuilder, StateEffect, StateField, type Text } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  GutterMarker,
  gutterLineClass,
  keymap,
  lineNumbers,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { normalizeLineEndings } from "../../domain/diagrams";
import type { ClaimKeys } from "./claim-keys";
import { diagramComments, diagramSyntax } from "./syntax";

/**
 * The diagram source editor on Obsidian's own CodeMirror 6 (the @codemirror and @lezer packages are external in
 * esbuild.config.mjs, so the copy Obsidian loads is used and nothing is bundled). Tokens get ac-tok-* classes,
 * which styles.css colours with Obsidian's --code-* variables, so the editor follows the theme.
 */

/**
 * Token style → ac-tok-* class. The plugin runs the rules itself and adds mark decorations, rather than going
 * through CodeMirror's tag-based highlighter: Obsidian's runtime @lezer/highlight tags need not be the same
 * objects its @codemirror/language uses internally, and then a HighlightStyle silently matches nothing.
 */
const TOKEN_CLASS: Record<string, string> = {
  keyword: "keyword",
  string: "string",
  comment: "comment",
  number: "value",
  operator: "operator",
  bracket: "punctuation",
  punctuation: "punctuation",
  meta: "meta",
  tagName: "tag",
  attributeName: "property",
  propertyName: "property",
};
const MARKS = new Map(Object.entries(TOKEN_CLASS).map(([style, name]) => [style, Decoration.mark({ class: `ac-tok-${name}` })]));

/** Marks every token in the document; diagram sources are small, so the whole text is re-tokenized on change. */
export function highlightDecorations(doc: Text, parser: StreamParser<unknown>): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const state = parser.startState ? parser.startState(2) : null;
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    const stream = new StringStream(line.text, 2, 2);
    if (line.text === "") parser.blankLine?.(state, 2);
    while (!stream.eol()) {
      const style = parser.token(stream, state);
      if (stream.pos === stream.start) stream.next(); // never loop on a token that consumed nothing
      const mark = style ? MARKS.get(style) : undefined;
      if (mark) builder.add(line.from + stream.start, line.from + stream.pos, mark);
      stream.start = stream.pos;
    }
  }
  return builder.finish();
}

function highlighting(parser: StreamParser<unknown>) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = highlightDecorations(view.state.doc, parser);
      }
      update(update: ViewUpdate) {
        if (update.docChanged) this.decorations = highlightDecorations(update.state.doc, parser);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

/**
 * The changes that turn the document into `text`. When the line count is the same (a reformat), each differing line
 * is changed on its own, so the cursor stays on its line; otherwise the whole document is replaced.
 */
function changesTo(doc: Text, text: string): { from: number; to: number; insert: string }[] {
  const lines = text.split("\n");
  if (lines.length !== doc.lines) return [{ from: 0, to: doc.length, insert: text }];
  return lines.flatMap((next, index) => {
    const line = doc.line(index + 1);
    if (line.text === next) return [];
    const limit = Math.min(line.length, next.length);
    let end = 0;
    while (end < limit && line.text[line.length - 1 - end] === next[next.length - 1 - end]) end += 1;
    let start = 0;
    while (start < limit - end && line.text[start] === next[start]) start += 1;
    return [{ from: line.from + start, to: line.to - end, insert: next.slice(start, next.length - end) }];
  });
}

/** Sets the line a diagram error is about (counted from 1), or clears it with null. */
const setErrorLine = StateEffect.define<number | null>();
const ERROR_LINE = Decoration.line({ class: "ac-source-error-line" });

/**
 * The line marked as the error's, as a decoration so it moves with the text: typing above it before the next render
 * keeps the mark on the line the error is about. Cleared by setting null.
 */
const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    let next = marks.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setErrorLine)) continue;
      const line = effect.value;
      next = line === null || line > tr.state.doc.lines ? Decoration.none : Decoration.set([ERROR_LINE.range(tr.state.doc.line(line).from)]);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

class ErrorGutterMarker extends GutterMarker {
  elementClass = "ac-source-error-gutter";
}
const ERROR_GUTTER = new ErrorGutterMarker();

/** The error's line number is marked in the gutter too, so it can be found while the line is scrolled sideways. */
const errorGutter = gutterLineClass.compute([errorLineField], (state) => {
  const marks = state.field(errorLineField);
  const builder = new RangeSetBuilder<GutterMarker>();
  for (let cursor = marks.iter(); cursor.value; cursor.next()) builder.add(cursor.from, cursor.from, ERROR_GUTTER);
  return builder.finish() as RangeSet<GutterMarker>;
});

/**
 * What the editor knows of the diagram's language. Cmd/Ctrl+/ comments lines out with the type's own marker
 * (toggleComment, in the default keymap, reads commentTokens), and brackets and double quotes close themselves. A
 * single quote does not: it starts a comment in PlantUML and is an apostrophe in labels everywhere.
 */
function languageData(type: string) {
  const comments = diagramComments(type);
  const data = { closeBrackets: { brackets: ["(", "[", "{", '"'] }, ...(comments ? { commentTokens: comments } : {}) };
  return EditorState.languageData.of(() => [data]);
}

/** Marks a change that came from outside (a reload from disk), which must not be reported as an edit. */
const external = Annotation.define<boolean>();

/** Tab indents the selected lines; with only a cursor it inserts two spaces where it is. */
const tab = (view: EditorView): boolean => {
  if (view.state.selection.ranges.some((range) => !range.empty)) return indentMore(view);
  view.dispatch(view.state.replaceSelection("  "), { scrollIntoView: true, userEvent: "input" });
  return true;
};

export interface SourceEditor {
  /**
   * Replaces the text without reporting it as an edit; does nothing when the text is unchanged. A change that is
   * undoable (the default, as for Format) can be undone with the keyboard; a `fresh` one (a reload from disk)
   * starts the history again, because undoing back past a reload would bring back text the file no longer holds
   * and save it over the newer file.
   */
  setText(text: string, options?: { fresh?: boolean }): void;
  /** Marks the line a diagram error is about (counted from 1); null clears it. A line the text does not have is not marked. */
  markErrorLine(line: number | null): void;
  /** Puts the cursor at the start of a line (counted from 1), scrolled into view, and focuses the editor. */
  goToLine(line: number): void;
  destroy(): void;
}

export function createSourceEditor(
  parent: HTMLElement,
  options: {
    text: string;
    type: string;
    onchange: (text: string) => void;
    /** Takes ⌘/Ctrl-F (find) and ⌘/Ctrl-/ (comment) from Obsidian's hotkeys while the editor has focus. */
    claimKeys?: ClaimKeys;
  },
): SourceEditor {
  const syntax = diagramSyntax(options.type);
  const createState = (doc: string, anchor = 0) =>
    EditorState.create({
      doc,
      selection: { anchor: Math.min(anchor, doc.length) },
      extensions: [
        lineNumbers(),
        history(),
        bracketMatching(),
        EditorView.lineWrapping,
        EditorState.tabSize.of(2),
        closeBrackets(),
        search({ top: true }),
        languageData(options.type),
        errorLineField,
        errorGutter,
        keymap.of([{ key: "Tab", run: tab, shift: indentLess }, ...closeBracketsKeymap, ...searchKeymap, ...defaultKeymap, ...historyKeymap]),
        ...(syntax ? [highlighting(syntax)] : []),
        EditorView.contentAttributes.of({ "aria-label": "Diagram source", spellcheck: "false" }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(external))) {
            options.onchange(update.state.doc.toString());
          }
        }),
      ],
    });
  const view = new EditorView({ parent, state: createState(normalizeLineEndings(options.text)) });

  // Claimed while focus is anywhere in the editor, its find bar included; given back when focus leaves it.
  let release: (() => void) | null = null;
  const giveBack = (): void => {
    release?.();
    release = null;
  };
  const claimKeys = options.claimKeys;
  if (claimKeys) {
    view.dom.addEventListener("focusin", () => {
      release ??= claimKeys([
        { modifiers: ["Mod"], key: "f", run: () => openSearchPanel(view) },
        { modifiers: ["Mod"], key: "/", run: () => toggleComment(view) },
      ]);
    });
    view.dom.addEventListener("focusout", (event) => {
      if (!(event.relatedTarget instanceof Node && view.dom.contains(event.relatedTarget))) giveBack();
    });
  }

  return {
    setText(text, { fresh = false } = {}) {
      const next = normalizeLineEndings(text);
      if (next === view.state.doc.toString()) return;
      if (fresh) {
        // A new state has no history; the cursor stays where it was, as far as the new text allows.
        view.setState(createState(next, view.state.selection.main.head));
        return;
      }
      view.dispatch({ changes: changesTo(view.state.doc, next), annotations: external.of(true) });
    },
    markErrorLine(line) {
      view.dispatch({ effects: setErrorLine.of(line) });
    },
    goToLine(line) {
      const { doc } = view.state;
      if (line < 1 || line > doc.lines) return;
      view.dispatch({ selection: EditorSelection.cursor(doc.line(line).from), scrollIntoView: true });
      view.focus();
    },
    destroy() {
      giveBack();
      view.destroy();
    },
  };
}
