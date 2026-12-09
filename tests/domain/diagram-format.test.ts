import { describe, expect, it } from "vitest";
import { DIAGRAM_STARTERS } from "../../src/domain/catalog";
import { canFormatDiagram, formatDiagram } from "../../src/domain/format";

/** Strips every line's indentation: formatting the result must restore it. */
const flat = (text: string) => text.split("\n").map((line) => line.trim()).join("\n");

/** Declares the two behaviors of a well-formed source: it restores lost indentation and leaves good indentation alone. */
function restoring(what: string, type: string, formatted: string): void {
  describe(what, () => {
    it("restores the indentation of a source that has none", () => {
      expect(formatDiagram(type, flat(formatted))).toBe(formatted);
    });

    it("leaves a source that is already formatted as it is", () => {
      expect(formatDiagram(type, formatted)).toBe(formatted);
    });
  });
}

/** Declares that a source whose layout is part of its meaning comes back unchanged. */
function keeping(what: string, type: string, source: string): void {
  describe(what, () => {
    it("copies it exactly", () => {
      expect(formatDiagram(type, source)).toBe(source);
    });
  });
}

describe("Formatting a starter example", () => {
  describe.each(DIAGRAM_STARTERS.map((starter) => [starter.id, starter] as const))("when it is the %s starter", (_id, starter) => {
    it("is stable, so formatting it twice changes nothing more", () => {
      const once = formatDiagram(starter.type, starter.source);
      expect(formatDiagram(starter.type, once)).toBe(once);
    });

    it("changes only whitespace, JSON and XML starters included", () => {
      expect(formatDiagram(starter.type, starter.source).replace(/\s/g, "")).toBe(starter.source.replace(/\s/g, ""));
    });
  });
});

describe("Formatting Mermaid", () => {
  restoring("when it is a flowchart with subgraphs", "mermaid", "flowchart LR\n  %% a note\n  subgraph one\n    A --> B\n  end\n  B --> C\n");
  restoring("when it is a sequence diagram with blocks and a participant named like a keyword", "mermaid", "sequenceDiagram\n  loop->>B: hi\n  alt ok\n    A->>B: yes\n  else no\n    A->>B: no\n  end\n");
  restoring("when it is an ER diagram, whose cardinality braces are not blocks", "mermaid", "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  CUSTOMER {\n    string name\n  }\n  ORDER ||--|{ LINE : has\n");
  keeping("when it has multi-line labels and front matter", "mermaid", '---\ntitle: x\nconfig:\n    theme: dark\n---\nflowchart TD\n  A["first   \n      second"] --> B\n  B --> C\n');
  keeping("when it is a mind map, whose indentation is its structure", "mermaid", "mindmap\n  root\n      child\n        leaf\n");
});

describe("Formatting PlantUML", () => {
  restoring(
    "when it has sequence and class blocks",
    "plantuml",
    "@startuml\nloop -> B : GET /users/{id}\nalt found\n  loop 3 times\n    A -> B\n  end\nelse missing\n  A -> B\nend\nclass A {\n  +name\n}\n@enduml\n",
  );
  restoring(
    "when it has activity blocks, where a bare end is a node",
    "plantuml",
    "@startuml\nstart\nif (ok?) then (yes)\n  repeat\n    :work;\n  repeat while (more?)\n  end\nelse (no)\n  fork\n    :a;\n  fork again\n    :b;\n  end fork\nendif\nstop\n@enduml\n",
  );
  keeping("when it has notes and multi-line activities", "plantuml", "@startuml\nnote left of A\n      art   \n  {\nend note\n:one\n    two;\nA -> B\n@enduml\n");
  keeping("when it is a mind map", "plantuml", "@startmindmap\n* a\n   ** b\n@endmindmap\n");
  keeping("when the indentation is part of a description's text", "plantuml", "@startuml\ncomponent Foo [\n  line one\n    indented creole\n]\n@enduml\n");
  keeping("when it holds several diagrams", "plantuml", "@startuml\n  A -> B\n@enduml\n@startmindmap\n* root\n** child\n@endmindmap\n");

  describe("when it is an ordinary diagram with an unindented block", () => {
    it("is still tidied", () => {
      expect(formatDiagram("plantuml", "@startuml\nif (x) then (yes)\nA\nendif\n@enduml\n")).toBe("@startuml\nif (x) then (yes)\n  A\nendif\n@enduml\n");
    });
  });
});

describe("Formatting C4 PlantUML", () => {
  restoring("when it has multi-line macros", "c4plantuml", '@startuml\nSystem_Boundary(b, "B") {\n  Container(\n    a, "A"\n  )\n}\n@enduml\n');
});

describe("Formatting Graphviz", () => {
  restoring("when it has braces in strings and comments", "graphviz", 'digraph G {\n  // {\n  a [\n    label="{x"\n  ]\n  subgraph s {\n    b -> c\n  }\n}\n');
  keeping("when it has multi-line strings and HTML labels", "graphviz", 'digraph {\n  a [label="one   \n      two"]\n  b [label=<\n<table>\n      <tr/>\n</table>>]\n  c\n}\n');
});

describe("Formatting D2", () => {
  keeping("when it has block strings and apostrophes", "d2", "a: Bob's {\n  b: |md\n      # Title {\n  |\n  c\n}\nd\n");
});

describe("Formatting Structurizr", () => {
  restoring("when it has a URL, which is not a comment", "structurizr", "workspace {\n  model {\n    s = softwareSystem http://x {\n    }\n  }\n}\n");

  describe("when it has a text block", () => {
    const source = 'workspace {\n  model {\n    s = softwareSystem "S" {\n      description """\n  line one {\n    indented }\n"""\n    }\n  }\n}\n';

    it("copies the text block as it is", () => {
      expect(formatDiagram("structurizr", source)).toBe(source);
    });

    it("keeps the block's own indentation when the rest has lost its", () => {
      const lost = flat(source).replace('"""\nline one {\nindented }\n"""', '"""\n  line one {\n    indented }\n"""');
      expect(formatDiagram("structurizr", lost)).toContain('"""\n  line one {\n    indented }\n"""');
    });
  });
});

describe("Formatting ERD", () => {
  it("only trims line ends", () => {
    expect(formatDiagram("erd", "[A]   \n  *id\n")).toBe("[A]\n  *id\n");
  });
});

describe("Formatting ditaa", () => {
  it("cannot be formatted", () => {
    expect(canFormatDiagram("ditaa")).toBe(false);
  });

  it("is never touched", () => {
    expect(formatDiagram("ditaa", "  +--+  \r\n")).toBe("  +--+  \r\n");
  });
});

describe("Writing line ends", () => {
  describe("when the source has CRLF line ends and the layout changes", () => {
    it("writes LF line ends", () => {
      expect(formatDiagram("graphviz", "digraph {\r\na\r\n}\r\n")).toBe("digraph {\n  a\n}\n");
    });
  });

  describe("when the source has CRLF line ends and the layout is already right", () => {
    it("keeps them", () => {
      expect(formatDiagram("graphviz", "digraph {\r\n  a\r\n}\r\n")).toBe("digraph {\r\n  a\r\n}\r\n");
    });
  });
});

describe("Formatting XML", () => {
  const source = '<?xml version="1.0"?><a x="1>2"><!-- c --><b><c/></b><d>  keep\n me </d><e><![CDATA[ <x> ]]></e></a>';
  const formatted = '<?xml version="1.0"?>\n<a x="1>2">\n  <!-- c -->\n  <b>\n    <c/>\n  </b>\n  <d>  keep\n me </d>\n  <e><![CDATA[ <x> ]]></e>\n</a>\n';

  describe("when it is well-formed", () => {
    it("lays out the elements, keeping an element with text exactly", () => {
      expect(formatDiagram("bpmn", source)).toBe(formatted);
    });

    it("is stable", () => {
      expect(formatDiagram("bpmn", formatted)).toBe(formatted);
    });
  });

  describe("when it is not well-formed", () => {
    it("is left alone", () => {
      expect(formatDiagram("bpmn", "<a><b></a>")).toBe("<a><b></a>");
    });
  });
});

describe("Formatting JSON", () => {
  describe("when it is valid", () => {
    it("pretty-prints it", () => {
      expect(formatDiagram("excalidraw", '{"a":[1]}')).toBe('{\n  "a": [\n    1\n  ]\n}\n');
    });

    it("does not treat a string's own spaces and escapes as layout", () => {
      expect(formatDiagram("excalidraw", '{"a":"x  \\" y"}')).toBe('{\n  "a": "x  \\" y"\n}\n');
    });
  });

  describe("when it is broken", () => {
    it("is left alone", () => {
      expect(formatDiagram("excalidraw", "{")).toBe("{");
    });
  });

  describe("when writing it again would change more than layout", () => {
    it.each([
      ["has an integer too big to keep", '{"id":12345678901234567890}'],
      ["has integer keys that would be reordered", '{"a":1,"10":2,"2":3}'],
      ["has a number written as 1.0", '{"x":1.0}'],
    ])("leaves it alone when it %s", (_case, source) => {
      expect(formatDiagram("excalidraw", source)).toBe(source);
    });
  });
});

describe("Formatting long hostile input", () => {
  it.each(["mermaid", "plantuml", "graphviz", "d2", "bpmn"])("stays linear for %s", (type) => {
    const started = Date.now();
    formatDiagram(type, `${" ".repeat(200_000)}x\nnote${" ".repeat(200_000)}\n${"<".repeat(100_000)}\nflowchart${"|".repeat(100_000)}\n${"\n".repeat(100_000)}${"a=<".repeat(50_000)}`);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
