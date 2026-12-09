import type { StreamParser, StringStream } from "@codemirror/language";

/**
 * Light syntax highlighting for diagram sources: per-language comment markers, quotes and keywords, plus shared
 * rules for arrows, numbers and brackets. Token names are CodeMirror's standard ones ("keyword", "string", …);
 * source-editor.ts maps them to classes that src/styles/modules/_diagram-source.scss colours with Obsidian's --code-* variables.
 * Type-only CodeMirror imports: this file has no runtime dependency, so it is tested with a plain stream.
 */

interface TextLanguage {
  lineComments: string[];
  blockComments: [string, string][];
  quotes: string[];
  keywords: string[];
  caseInsensitive?: boolean;
  /** Line-leading directives such as PlantUML's @startuml or !include. */
  directive?: RegExp;
}

interface TextState {
  /** The end marker of an open block comment. */
  blockEnd: string | null;
}

const MERMAID_C4 = ["Person", "Person_Ext", "System", "System_Ext", "SystemDb", "SystemQueue", "Container", "ContainerDb", "ContainerQueue", "Component", "Rel", "BiRel", "Boundary", "System_Boundary", "Container_Boundary", "Enterprise_Boundary"];
const PLANTUML = [
  "participant", "actor", "boundary", "control", "entity", "database", "collections", "queue", "usecase", "class", "interface",
  "abstract", "enum", "package", "namespace", "node", "component", "rectangle", "cloud", "frame", "folder", "artifact", "storage",
  "note", "end", "as", "of", "over", "left", "right", "top", "bottom", "title", "skinparam", "alt", "else", "opt", "loop", "par",
  "group", "activate", "deactivate", "return", "autonumber", "legend", "header", "footer", "start", "stop", "if", "then", "endif",
  "elseif", "while", "endwhile", "fork", "repeat", "partition", "together", "hide", "show", "ref", "box",
];
const C4_PLANTUML = [
  ...MERMAID_C4, "Rel_D", "Rel_U", "Rel_L", "Rel_R", "Rel_Down", "Rel_Up", "Rel_Left", "Rel_Right", "Rel_Back", "Rel_Neighbor",
  "Lay_D", "Lay_U", "Lay_L", "Lay_R", "LAYOUT_WITH_LEGEND", "LAYOUT_TOP_DOWN", "LAYOUT_LEFT_RIGHT", "SHOW_LEGEND", "AddElementTag",
  "AddRelTag", "UpdateElementStyle", "UpdateRelStyle",
];

const TEXT_LANGUAGES: Record<string, TextLanguage> = {
  mermaid: {
    lineComments: ["%%"],
    blockComments: [],
    quotes: ['"'],
    keywords: [
      "graph", "flowchart", "subgraph", "end", "sequenceDiagram", "classDiagram", "stateDiagram", "stateDiagram-v2", "erDiagram",
      "gantt", "pie", "journey", "gitGraph", "mindmap", "timeline", "quadrantChart", "C4Context", "C4Container", "C4Component",
      "C4Dynamic", "C4Deployment", "participant", "actor", "note", "loop", "alt", "else", "opt", "par", "and", "rect", "critical",
      "break", "activate", "deactivate", "autonumber", "class", "state", "direction", "TD", "TB", "BT", "RL", "LR", "title",
      "section", "style", "classDef", "linkStyle", "click", "as", "of", "over", "left", "right", "dateFormat", "axisFormat",
      ...MERMAID_C4,
    ],
  },
  plantuml: { lineComments: ["'"], blockComments: [["/'", "'/"]], quotes: ['"'], keywords: PLANTUML, directive: /^(@\w+|![\w]+)/ },
  c4plantuml: {
    lineComments: ["'"],
    blockComments: [["/'", "'/"]],
    quotes: ['"'],
    keywords: [...PLANTUML, ...C4_PLANTUML],
    directive: /^(@\w+|![\w]+)/,
  },
  graphviz: {
    lineComments: ["//", "#"],
    blockComments: [["/*", "*/"]],
    quotes: ['"'],
    keywords: ["strict", "graph", "digraph", "subgraph", "node", "edge"],
    caseInsensitive: true,
  },
  d2: {
    lineComments: ["#"],
    blockComments: [['"""', '"""']],
    quotes: ['"', "'"],
    keywords: [
      "direction", "shape", "label", "style", "icon", "near", "width", "height", "classes", "class", "vars", "layers", "scenarios",
      "steps", "link", "tooltip", "constraint", "grid-rows", "grid-columns", "sql_table", "sequence_diagram",
    ],
  },
  structurizr: {
    lineComments: ["//", "#"],
    blockComments: [["/*", "*/"]],
    quotes: ['"'],
    keywords: [
      "workspace", "model", "views", "styles", "person", "softwareSystem", "container", "component", "deploymentEnvironment",
      "deploymentNode", "infrastructureNode", "containerInstance", "softwareSystemInstance", "group", "tags", "description",
      "technology", "url", "properties", "perspectives", "systemLandscape", "systemContext", "dynamic", "deployment", "filtered",
      "include", "exclude", "autoLayout", "element", "relationship", "theme", "themes", "branding", "terminology", "configuration",
      "title", "this",
    ],
    directive: /^![\w]+/,
  },
  blockdiag: {
    lineComments: ["//", "#"],
    blockComments: [["/*", "*/"]],
    quotes: ['"'],
    keywords: [
      "blockdiag", "seqdiag", "actdiag", "nwdiag", "packetdiag", "rackdiag", "diagram", "group", "network", "lane", "label", "color",
      "shape", "style", "orientation", "default_shape", "node_width", "node_height", "span_width", "span_height", "address",
    ],
  },
  erd: {
    lineComments: ["#"],
    blockComments: [],
    quotes: ['"'],
    keywords: ["title", "header", "entity", "relationship", "label", "color", "size", "font", "bgcolor", "border-color"],
  },
};

// An "o" or "x" end marker at the start needs two connector characters, so words like x-axis stay words.
const ARROW = /^(?:(?:<<|<\|?|\*)?(?:-+|=+|\.+|~+)|[ox](?:-{2,}|={2,}|\.{2,}|~{2,}))(?:\|?>>?|>|o|\*|x)?/;
const NUMBER = /^-?\d+(?:\.\d+)?/;
const WORD = /^[A-Za-z_][\w-]*/;

function textParser(language: TextLanguage): StreamParser<TextState> {
  const keywords = new Set(language.caseInsensitive ? language.keywords.map((k) => k.toLowerCase()) : language.keywords);
  const isKeyword = (word: string) => keywords.has(language.caseInsensitive ? word.toLowerCase() : word);

  function blockComment(stream: StringStream, state: TextState, end: string): string {
    const rest = stream.string.slice(stream.pos);
    const at = rest.indexOf(end);
    if (at === -1) {
      stream.skipToEnd();
      state.blockEnd = end;
    } else {
      stream.pos += at + end.length;
      state.blockEnd = null;
    }
    return "comment";
  }

  return {
    name: "diagram",
    startState: () => ({ blockEnd: null }),
    copyState: (state) => ({ ...state }),
    token(stream, state) {
      if (state.blockEnd !== null) return blockComment(stream, state, state.blockEnd);
      if (stream.eatSpace()) return null;
      for (const [start, end] of language.blockComments) {
        if (stream.match(start)) return blockComment(stream, state, end);
      }
      for (const marker of language.lineComments) {
        if (stream.match(marker)) {
          stream.skipToEnd();
          return "comment";
        }
      }
      if (language.directive && stream.match(language.directive)) return "meta";
      const quote = stream.peek();
      if (quote !== undefined && language.quotes.includes(quote)) {
        stream.next();
        let escaped = false;
        let ch: string | void;
        while ((ch = stream.next()) !== undefined) {
          if (ch === quote && !escaped) break;
          escaped = !escaped && ch === "\\";
        }
        return "string";
      }
      if (stream.match(NUMBER)) return "number";
      const arrow = stream.match(ARROW, false) as RegExpMatchArray | null;
      if (arrow && arrow[0].length >= 2) {
        stream.pos += arrow[0].length;
        return "operator";
      }
      if (stream.match(/^[{}[\]()]/)) return "bracket";
      if (stream.match(/^[;:,=|]/)) return "punctuation";
      const word = stream.match(WORD) as RegExpMatchArray | null;
      if (word) return isKeyword(word[0]) ? "keyword" : null;
      stream.next();
      return null;
    },
  };
}

interface XmlState {
  inTag: boolean;
  inComment: boolean;
}

const xmlParser: StreamParser<XmlState> = {
  name: "xml",
  startState: () => ({ inTag: false, inComment: false }),
  copyState: (state) => ({ ...state }),
  token(stream, state) {
    if (state.inComment) {
      if (stream.skipTo("-->")) {
        stream.pos += 3;
        state.inComment = false;
      } else stream.skipToEnd();
      return "comment";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("<!--")) {
      state.inComment = true;
      return "comment";
    }
    if (!state.inTag) {
      if (stream.match(/^<[/?!]?[\w:.-]*/)) {
        state.inTag = true;
        return "tagName";
      }
      stream.eatWhile((ch) => ch !== "<");
      return null;
    }
    if (stream.match(/^[/?]?>/)) {
      state.inTag = false;
      return "tagName";
    }
    if (stream.match(/^"[^"]*"?/) || stream.match(/^'[^']*'?/)) return "string";
    if (stream.match("=")) return "punctuation";
    if (stream.match(/^[\w:.-]+/)) return "attributeName";
    stream.next();
    return null;
  },
};

const jsonParser: StreamParser<null> = {
  name: "json",
  startState: () => null,
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) {
      // A string followed by a colon is a property name.
      return stream.match(/^\s*:/, false) ? "propertyName" : "string";
    }
    if (stream.match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/)) return "number";
    if (stream.match(/^(?:true|false|null)\b/)) return "keyword";
    if (stream.match(/^[{}[\]]/)) return "bracket";
    if (stream.match(/^[:,]/)) return "punctuation";
    stream.next();
    return null;
  },
};

/** A diagram type's keywords, as the highlighter knows them; none for XML, JSON and plain-text types. */
export function diagramKeywords(type: string): string[] {
  return [...new Set(TEXT_LANGUAGES[type]?.keywords ?? [])];
}

/** How a diagram type comments out a line, or a stretch, in CodeMirror's terms: what Cmd/Ctrl+/ adds and removes. */
export interface CommentTokens {
  line?: string;
  block?: { open: string; close: string };
}

/** A diagram type's comment markers (its first line marker, and its block markers), or null when it has none. */
export function diagramComments(type: string): CommentTokens | null {
  if (type === "bpmn") return { block: { open: "<!--", close: "-->" } };
  const language = TEXT_LANGUAGES[type];
  if (!language) return null;
  const tokens: CommentTokens = {};
  if (language.lineComments.length > 0) tokens.line = language.lineComments[0];
  const [block] = language.blockComments;
  if (block) tokens.block = { open: block[0], close: block[1] };
  return tokens.line || tokens.block ? tokens : null;
}

/** The highlighting rules for a diagram type, or null for types shown as plain text (ditaa, unknown types). */
export function diagramSyntax(type: string): StreamParser<unknown> | null {
  if (type === "bpmn") return xmlParser as StreamParser<unknown>;
  if (type === "excalidraw") return jsonParser as StreamParser<unknown>;
  const language = TEXT_LANGUAGES[type];
  return language ? (textParser(language) as StreamParser<unknown>) : null;
}
