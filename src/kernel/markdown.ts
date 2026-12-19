/** A code fence that `text` cannot close early: one backtick longer than its longest run, at least three (the app's rule). */
export function fence(text: string): string {
  // A loop, not Math.max(...runs): spreading a run per argument overflows the stack on a hostile file.
  let longest = 2;
  for (const match of text.matchAll(/`+/g)) if (match[0].length > longest) longest = match[0].length;
  return "`".repeat(longest + 1);
}

/** Free text with each heading line (outside a code fence) escaped, so it stays text in the Markdown it is put into. */
export function escapeHeadings(text: string): string {
  let fenceMarker: string | null = null;
  return text
    .split("\n")
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (fenceMarker === null) fenceMarker = marker[0];
        else if (marker[0] === fenceMarker) fenceMarker = null;
        return line;
      }
      return fenceMarker === null && /^ {0,3}#{1,6}(\s|$)/.test(line) ? line.replace("#", "\\#") : line;
    })
    .join("\n");
}

/** A fenced mermaid block that the source cannot close early. */
export function mermaidMarkdown(source: string): string {
  const marks = fence(source);
  return `${marks}mermaid\n${source}\n${marks}`;
}
