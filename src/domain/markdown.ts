/** A code fence that `text` cannot close early: one backtick longer than its longest run, at least three (the app's rule). */
export function fence(text: string): string {
  // A loop, not Math.max(...runs): spreading a run per argument overflows the stack on a hostile file.
  let longest = 2;
  for (const match of text.matchAll(/`+/g)) if (match[0].length > longest) longest = match[0].length;
  return "`".repeat(longest + 1);
}
