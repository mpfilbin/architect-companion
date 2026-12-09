import { describe, expect, it } from "vitest";
import { DIAGRAM_STARTERS } from "../../src/domain/catalog";
import { canFormatDiagram, formatDiagram } from "../../src/domain/format";

/** Strips every line's indentation: formatting the result must restore it. */
const flat = (text: string) => text.split("\n").map((line) => line.trim()).join("\n");

function restores(type: string, formatted: string): void {
  expect(formatDiagram(type, flat(formatted))).toBe(formatted);
  expect(formatDiagram(type, formatted)).toBe(formatted);
}

describe("formatDiagram", () => {
  it("is stable on every starter example", () => {
    for (const starter of DIAGRAM_STARTERS) {
      const once = formatDiagram(starter.type, starter.source);
      expect(formatDiagram(starter.type, once), starter.id).toBe(once);
      // Only whitespace may differ (JSON and XML starters included).
      expect(once.replace(/\s/g, ""), starter.id).toBe(starter.source.replace(/\s/g, ""));
    }
  });

  it("indents Mermaid flowcharts under the header and subgraphs", () => {
    restores("mermaid", "flowchart LR\n  %% a note\n  subgraph one\n    A --> B\n  end\n  B --> C\n");
  });

  it("keeps Mermaid multi-line labels and front matter exactly", () => {
    const source = '---\ntitle: x\nconfig:\n    theme: dark\n---\nflowchart TD\n  A["first   \n      second"] --> B\n  B --> C\n';
    expect(formatDiagram("mermaid", source)).toBe(source);
  });

  it("indents Mermaid sequence blocks, leaving participants named like keywords", () => {
    restores("mermaid", "sequenceDiagram\n  loop->>B: hi\n  alt ok\n    A->>B: yes\n  else no\n    A->>B: no\n  end\n");
  });

  it("does not count ER cardinality braces as blocks", () => {
    restores("mermaid", "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  CUSTOMER {\n    string name\n  }\n  ORDER ||--|{ LINE : has\n");
  });

  it("leaves Mermaid mind maps' indentation alone", () => {
    const source = "mindmap\n  root\n      child\n        leaf\n";
    expect(formatDiagram("mermaid", source)).toBe(source);
  });

  it("indents PlantUML sequence and class blocks", () => {
    restores(
      "plantuml",
      '@startuml\nloop -> B : GET /users/{id}\nalt found\n  loop 3 times\n    A -> B\n  end\nelse missing\n  A -> B\nend\nclass A {\n  +name\n}\n@enduml\n',
    );
  });

  it("indents PlantUML activity blocks, where a bare end is a node", () => {
    restores("plantuml", "@startuml\nstart\nif (ok?) then (yes)\n  repeat\n    :work;\n  repeat while (more?)\n  end\nelse (no)\n  fork\n    :a;\n  fork again\n    :b;\n  end fork\nendif\nstop\n@enduml\n");
  });

  it("indents multi-line C4 macros", () => {
    restores("c4plantuml", '@startuml\nSystem_Boundary(b, "B") {\n  Container(\n    a, "A"\n  )\n}\n@enduml\n');
  });

  it("copies PlantUML notes, multi-line activities and mind maps exactly", () => {
    const note = "@startuml\nnote left of A\n      art   \n  {\nend note\n:one\n    two;\nA -> B\n@enduml\n";
    expect(formatDiagram("plantuml", note)).toBe(note);
    const mindmap = "@startmindmap\n* a\n   ** b\n@endmindmap\n";
    expect(formatDiagram("plantuml", mindmap)).toBe(mindmap);
  });

  it("indents Graphviz by bracket, ignoring braces in strings and comments", () => {
    restores("graphviz", 'digraph G {\n  // {\n  a [\n    label="{x"\n  ]\n  subgraph s {\n    b -> c\n  }\n}\n');
  });

  it("copies Graphviz multi-line strings and HTML labels exactly", () => {
    const source = 'digraph {\n  a [label="one   \n      two"]\n  b [label=<\n<table>\n      <tr/>\n</table>>]\n  c\n}\n';
    expect(formatDiagram("graphviz", source)).toBe(source);
  });

  it("keeps D2 block strings and apostrophes", () => {
    const source = "a: Bob's {\n  b: |md\n      # Title {\n  |\n  c\n}\nd\n";
    expect(formatDiagram("d2", source)).toBe(source);
  });

  it("indents Structurizr without treating URLs as comments", () => {
    restores("structurizr", "workspace {\n  model {\n    s = softwareSystem http://x {\n    }\n  }\n}\n");
  });

  it("only trims line ends for ERD, and never touches ditaa", () => {
    expect(formatDiagram("erd", "[A]   \n  *id\n")).toBe("[A]\n  *id\n");
    expect(canFormatDiagram("ditaa")).toBe(false);
    expect(formatDiagram("ditaa", "  +--+  \r\n")).toBe("  +--+  \r\n");
  });

  it("writes LF line ends only when it changes something", () => {
    expect(formatDiagram("graphviz", "digraph {\r\na\r\n}\r\n")).toBe("digraph {\n  a\n}\n");
    expect(formatDiagram("graphviz", "digraph {\r\n  a\r\n}\r\n")).toBe("digraph {\r\n  a\r\n}\r\n");
  });

  it("lays out XML, keeping elements with text exactly", () => {
    const source = '<?xml version="1.0"?><a x="1>2"><!-- c --><b><c/></b><d>  keep\n me </d><e><![CDATA[ <x> ]]></e></a>';
    const formatted = '<?xml version="1.0"?>\n<a x="1>2">\n  <!-- c -->\n  <b>\n    <c/>\n  </b>\n  <d>  keep\n me </d>\n  <e><![CDATA[ <x> ]]></e>\n</a>\n';
    expect(formatDiagram("bpmn", source)).toBe(formatted);
    expect(formatDiagram("bpmn", formatted)).toBe(formatted);
    expect(formatDiagram("bpmn", "<a><b></a>")).toBe("<a><b></a>");
  });

  it("pretty-prints JSON and leaves broken JSON alone", () => {
    expect(formatDiagram("excalidraw", '{"a":[1]}')).toBe('{\n  "a": [\n    1\n  ]\n}\n');
    expect(formatDiagram("excalidraw", "{")).toBe("{");
    // A string's own spaces and escapes are not layout.
    expect(formatDiagram("excalidraw", '{"a":"x  \\" y"}')).toBe('{\n  "a": "x  \\" y"\n}\n');
  });

  it("leaves JSON alone when writing it again would change more than layout", () => {
    const bigInteger = '{"id":12345678901234567890}';
    expect(formatDiagram("excalidraw", bigInteger)).toBe(bigInteger);
    const integerKeys = '{"a":1,"10":2,"2":3}';
    expect(formatDiagram("excalidraw", integerKeys)).toBe(integerKeys);
    expect(formatDiagram("excalidraw", '{"x":1.0}')).toBe('{"x":1.0}');
  });

  it("copies Structurizr text blocks as they are", () => {
    const source = 'workspace {\n  model {\n    s = softwareSystem "S" {\n      description """\n  line one {\n    indented }\n"""\n    }\n  }\n}\n';
    expect(formatDiagram("structurizr", source)).toBe(source);
    expect(formatDiagram("structurizr", flat(source).replace('"""\nline one {\nindented }\n"""', '"""\n  line one {\n    indented }\n"""'))).toContain('"""\n  line one {\n    indented }\n"""');
  });

  it("leaves PlantUML alone when the indentation is part of the text", () => {
    const description = "@startuml\ncomponent Foo [\n  line one\n    indented creole\n]\n@enduml\n";
    expect(formatDiagram("plantuml", description)).toBe(description);
    const several = "@startuml\n  A -> B\n@enduml\n@startmindmap\n* root\n** child\n@endmindmap\n";
    expect(formatDiagram("plantuml", several)).toBe(several);
    // An ordinary one is still tidied.
    expect(formatDiagram("plantuml", "@startuml\nif (x) then (yes)\nA\nendif\n@enduml\n")).toBe("@startuml\nif (x) then (yes)\n  A\nendif\n@enduml\n");
  });

  it("stays linear on long hostile input", () => {
    const started = Date.now();
    for (const type of ["mermaid", "plantuml", "graphviz", "d2", "bpmn"]) {
      formatDiagram(type, `${" ".repeat(200_000)}x\nnote${" ".repeat(200_000)}\n${"<".repeat(100_000)}\nflowchart${"|".repeat(100_000)}\n${"\n".repeat(100_000)}${"a=<".repeat(50_000)}`);
    }
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
