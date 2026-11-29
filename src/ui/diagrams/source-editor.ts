import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { bracketMatching, HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { Annotation, EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { diagramSyntax } from "./syntax";

/**
 * The diagram source editor on Obsidian's own CodeMirror 6 (the @codemirror and @lezer packages are external in
 * esbuild.config.mjs, so the copy Obsidian loads is used and nothing is bundled). Tokens get ac-tok-* classes,
 * which styles.css colours with Obsidian's --code-* variables, so the editor follows the theme.
 */

const HIGHLIGHT = HighlightStyle.define([
  { tag: tags.keyword, class: "ac-tok-keyword" },
  { tag: tags.string, class: "ac-tok-string" },
  { tag: tags.comment, class: "ac-tok-comment" },
  { tag: tags.number, class: "ac-tok-value" },
  { tag: tags.operator, class: "ac-tok-operator" },
  { tag: [tags.bracket, tags.punctuation], class: "ac-tok-punctuation" },
  { tag: tags.meta, class: "ac-tok-meta" },
  { tag: tags.tagName, class: "ac-tok-tag" },
  { tag: [tags.attributeName, tags.propertyName], class: "ac-tok-property" },
]);

/** Marks a change that came from outside (a reload from disk), which must not be reported as an edit. */
const external = Annotation.define<boolean>();

const insertTwoSpaces = (view: EditorView): boolean => {
  view.dispatch(view.state.replaceSelection("  "), { scrollIntoView: true, userEvent: "input" });
  return true;
};

export interface SourceEditor {
  /** Replaces the text without reporting it as an edit; does nothing when the text is unchanged. */
  setText(text: string): void;
  destroy(): void;
}

export function createSourceEditor(parent: HTMLElement, options: { text: string; type: string; onchange: (text: string) => void }): SourceEditor {
  const syntax = diagramSyntax(options.type);
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: options.text,
      extensions: [
        lineNumbers(),
        history(),
        bracketMatching(),
        EditorView.lineWrapping,
        EditorState.tabSize.of(2),
        keymap.of([{ key: "Tab", run: insertTwoSpaces }, ...defaultKeymap, ...historyKeymap]),
        ...(syntax ? [StreamLanguage.define(syntax), syntaxHighlighting(HIGHLIGHT)] : []),
        EditorView.contentAttributes.of({ "aria-label": "Diagram source", spellcheck: "false" }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(external))) {
            options.onchange(update.state.doc.toString());
          }
        }),
      ],
    }),
  });
  return {
    setText(text) {
      if (text === view.state.doc.toString()) return;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: external.of(true) });
    },
    destroy() {
      view.destroy();
    },
  };
}
