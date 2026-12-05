import { INDENT } from "./lines";

/**
 * XML (BPMN) layout. Only whitespace between elements changes: an element that holds text or CDATA is copied
 * exactly. Source that does not nest properly is returned unchanged. Each character is scanned a fixed number of
 * times.
 */

interface Node {
  kind: "element" | "markup" | "text";
  start: number;
  end: number;
  /** An element's tag name, and where its start tag ends. */
  name: string;
  openEnd: number;
  closeStart: number;
  children: Node[];
}

const node = (kind: Node["kind"], start: number, end: number, name = ""): Node => ({ kind, start, end, name, openEnd: end, closeStart: end, children: [] });

/** The index just past the ">" that ends the tag at `from`, ignoring ">" inside quoted attribute values. */
function tagEnd(source: string, from: number): number {
  let quote = "";
  let brackets = 0;
  for (let i = from + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "[") brackets += 1;
    else if (ch === "]") brackets -= 1;
    else if (ch === ">" && brackets <= 0) return i + 1;
  }
  return -1;
}

function after(source: string, marker: string, from: number): number {
  const at = source.indexOf(marker, from);
  return at === -1 ? -1 : at + marker.length;
}

function parse(source: string): Node | null {
  const root = node("element", 0, source.length);
  const stack = [root];
  let i = 0;
  while (i < source.length) {
    const parent = stack[stack.length - 1];
    if (source[i] !== "<") {
      const next = source.indexOf("<", i);
      const end = next === -1 ? source.length : next;
      if (source.slice(i, end).trim() !== "") parent.children.push(node("text", i, end));
      i = end;
      continue;
    }
    let end: number;
    if (source.startsWith("<!--", i)) end = after(source, "-->", i + 4);
    else if (source.startsWith("<![CDATA[", i)) end = after(source, "]]>", i + 9);
    else if (source.startsWith("<?", i)) end = after(source, "?>", i + 2);
    else end = tagEnd(source, i);
    if (end === -1) return null;

    if (source.startsWith("<![CDATA[", i)) parent.children.push(node("text", i, end));
    else if (source[i + 1] === "!" || source[i + 1] === "?") parent.children.push(node("markup", i, end));
    else if (source[i + 1] === "/") {
      if (stack.length === 1 || source.slice(i + 2, end - 1).trim() !== parent.name) return null;
      parent.closeStart = i;
      parent.end = end;
      stack.pop();
    } else {
      const name = /^<([^\s/>]+)/.exec(source.slice(i, end))?.[1];
      if (!name) return null;
      const element = node("element", i, end, name);
      parent.children.push(element);
      if (source[end - 2] !== "/") stack.push(element);
    }
    i = end;
  }
  return stack.length === 1 ? root : null;
}

export function formatXml(source: string): string {
  const root = parse(source);
  if (!root || root.children.some((child) => child.kind === "text")) return source;
  const lines: string[] = [];
  // A stack rather than recursion, so very deep nesting cannot overflow.
  const todo: { item: Node | string; depth: number }[] = root.children.map((item) => ({ item, depth: 0 })).reverse();
  while (todo.length) {
    const { item, depth } = todo.pop()!;
    const indent = INDENT.repeat(Math.min(depth, 40));
    if (typeof item === "string") lines.push(indent + item);
    else if (item.kind !== "element" || item.children.length === 0 || item.children.some((child) => child.kind === "text")) {
      lines.push(indent + source.slice(item.start, item.end));
    } else {
      lines.push(indent + source.slice(item.start, item.openEnd));
      todo.push({ item: source.slice(item.closeStart, item.end), depth });
      for (let n = item.children.length - 1; n >= 0; n -= 1) todo.push({ item: item.children[n], depth: depth + 1 });
    }
  }
  return `${lines.join("\n")}\n`;
}
