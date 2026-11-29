export type FitTone = "red" | "orange" | "yellow" | "green";

/**
 * The colour for a Compare "Fit" score (1 to 5), by the whole number of the value as shown to one decimal:
 * 1.x red, 2.x orange, 3.x yellow, 4.0 and up green. No score, no colour.
 */
export function fitTone(score: number | null | undefined): FitTone | null {
  if (score == null) return null;
  const shown = Math.round(score * 10) / 10;
  if (shown >= 4) return "green";
  if (shown >= 3) return "yellow";
  if (shown >= 2) return "orange";
  return "red";
}
