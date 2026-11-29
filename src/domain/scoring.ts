import { effectiveRatings, type StyleProfile } from "./catalog";
import type { QualityItem } from "./types";

const PRIORITY_WEIGHT: Record<QualityItem["priority"], number> = { high: 3, medium: 2, low: 1 };

/**
 * The app's Compare "Fit": the style's ratings (with the integration pattern applied) averaged over the
 * drivers, weighted high 3 / medium 2 / low 1, plus 2 when driving. Unrated characteristics are skipped;
 * null when none is rated.
 */
export function scoreStyle(style: StyleProfile, drivers: QualityItem[], integrationPattern: string): number | null {
  const ratings = effectiveRatings(style, integrationPattern);
  const parts = drivers.flatMap((item) => {
    const rating = ratings[item.catalogId];
    if (rating == null) return [];
    return [{ rating, weight: PRIORITY_WEIGHT[item.priority] + (item.driving ? 2 : 0) }];
  });
  if (parts.length === 0) return null;
  const total = parts.reduce((sum, part) => sum + part.weight, 0);
  return parts.reduce((sum, part) => sum + part.rating * part.weight, 0) / total;
}
