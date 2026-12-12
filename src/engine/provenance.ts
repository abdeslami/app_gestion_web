export interface ExtractedFactCandidate {
  fact_code: string;
  normalized_value: number | null;
  currency: string;
  unit: string;
  validation_status: string;
}

/**
 * Select only reviewer-verified, finite facts for publication into the authoritative
 * financial fact store. If two verified source values disagree, omit that fact so
 * the discrepancy is resolved by a reviewer instead of silently choosing a winner.
 */
export function selectPublishableFacts<T extends ExtractedFactCandidate>(
  candidates: readonly T[],
): T[] {
  const verifiedByCode = new Map<string, T[]>();
  for (const candidate of candidates) {
    if (
      candidate.validation_status !== 'VERIFIED' ||
      candidate.normalized_value === null ||
      !Number.isFinite(candidate.normalized_value) ||
      !candidate.fact_code.trim()
    ) {
      continue;
    }
    const rows = verifiedByCode.get(candidate.fact_code) ?? [];
    rows.push(candidate);
    verifiedByCode.set(candidate.fact_code, rows);
  }

  const publishable: T[] = [];
  for (const rows of verifiedByCode.values()) {
    const first = rows[0];
    const agrees = rows.every(
      (row) =>
        row.normalized_value === first.normalized_value &&
        row.currency === first.currency &&
        row.unit === first.unit,
    );
    if (agrees) publishable.push(first);
  }
  return publishable;
}
