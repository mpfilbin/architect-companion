/** A code fence that `text` cannot close early: one backtick longer than its longest run, at least three (the app's rule). */
export function fence(text: string): string {
  const longest = Math.max(2, ...Array.from(text.matchAll(/`+/g), (match) => match[0].length));
  return "`".repeat(longest + 1);
}
