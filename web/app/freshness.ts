export type FreshnessLevel = "FRESH" | "AGING" | "STALE" | "UNKNOWN";

export type FreshnessPolicy = {
  freshHours: number;
  staleHours: number;
};

export type FreshnessStatus = {
  level: FreshnessLevel;
  ageHours: number | null;
  ageLabel: string;
};

export const PUBLICATION_FRESHNESS_POLICY: FreshnessPolicy = {
  freshHours: 12,
  staleHours: 24,
};

function formatAge(ageHours: number) {
  if (ageHours < 1) return "1시간 이내";
  if (ageHours < 24) return `${Math.floor(ageHours)}시간 전`;
  return `${Math.floor(ageHours / 24)}일 전`;
}

export function snapshotFreshness(
  snapshotAt: string | null,
  checkedAt: string | null,
  policy: FreshnessPolicy,
): FreshnessStatus {
  if (!snapshotAt || !checkedAt || policy.freshHours < 0 || policy.staleHours < policy.freshHours) {
    return { level: "UNKNOWN", ageHours: null, ageLabel: "확인 중" };
  }

  const snapshotTime = Date.parse(snapshotAt);
  const checkedTime = Date.parse(checkedAt);
  if (!Number.isFinite(snapshotTime) || !Number.isFinite(checkedTime)) {
    return { level: "UNKNOWN", ageHours: null, ageLabel: "시각 확인 불가" };
  }

  // A snapshot later than the check time cannot be verified (bad timestamp or client clock behind);
  // it must never be clamped to age 0 and shown as fresh. Equal instants remain age 0.
  if (snapshotTime > checkedTime) {
    return { level: "UNKNOWN", ageHours: null, ageLabel: "시각 확인 불가" };
  }

  const ageHours = (checkedTime - snapshotTime) / (60 * 60 * 1000);
  const level = ageHours <= policy.freshHours
    ? "FRESH"
    : ageHours <= policy.staleHours
      ? "AGING"
      : "STALE";

  return { level, ageHours, ageLabel: formatAge(ageHours) };
}
