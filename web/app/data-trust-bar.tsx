import { collectionStatusMessage, type CollectionStatus } from "./collection-status";
import { PUBLICATION_FRESHNESS_POLICY, snapshotFreshness, type FreshnessLevel } from "./freshness";

export type FeedTrustKind = "connecting" | "published" | "demo" | "uploaded";
export type ScheduleTrustState = "connecting" | "connected" | "stale" | "unavailable";

type DataTrustBarProps = {
  dataCutoff: string;
  checkedAt: string | null;
  feedKind: FeedTrustKind;
  scheduleRetrievedAt: string | null;
  scheduleState: ScheduleTrustState;
  scheduleSourceUrl: string | null;
  /** LM24: when false (first-launch default) every schedule signal and sentence is left out. Omitted = shown. */
  scheduleEnabled?: boolean;
  collectionStatus: CollectionStatus | null;
};

function formatTimestamp(value: string | null) {
  if (!value) return "확인 중";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "시각 확인 불가";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function dataLabel(feedKind: FeedTrustKind, level: FreshnessLevel) {
  if (feedKind === "connecting") return "데이터 확인 중";
  if (feedKind === "demo") return "예시 데이터";
  if (feedKind === "uploaded") return "불러온 파일";
  if (level === "FRESH") return "최신 데이터";
  if (level === "AGING") return "갱신 대기";
  if (level === "STALE") return "오래된 데이터";
  return "시각 확인 필요";
}

function scheduleLabel(state: ScheduleTrustState) {
  if (state === "connected") return "공식 일정 확인됨";
  if (state === "stale") return "일정 갱신 필요";
  if (state === "unavailable") return "공식 일정 미연결";
  return "공식 일정 확인 중";
}

function collectionGuardLabel(status: CollectionStatus | null) {
  if (status?.state === "SOURCE_DELAYED") return "원천 갱신 지연";
  if (status?.state === "SOURCE_UNAVAILABLE") return "원천 수집 중단";
  if (status?.state === "PUBLICATION_REJECTED") return "품질 게이트 차단";
  if (status?.state === "RUN_FAILED") return "수집 오류 보호";
  return "현재 판단 잠금";
}

export function DataTrustBar({
  dataCutoff,
  checkedAt,
  feedKind,
  scheduleRetrievedAt,
  scheduleState,
  scheduleSourceUrl,
  scheduleEnabled = true,
  collectionStatus,
}: DataTrustBarProps) {
  const showSchedule = scheduleEnabled !== false;
  const data = snapshotFreshness(dataCutoff, checkedAt, PUBLICATION_FRESHNESS_POLICY);
  const schedule = snapshotFreshness(scheduleRetrievedAt, checkedAt, { freshHours: 12, staleHours: 36 });
  const dataLevel = feedKind === "demo" ? "STALE" : feedKind === "connecting" ? "UNKNOWN" : data.level;
  // With the schedule switched off the guard is judged on the analysis data alone.
  const scheduleLevel = !showSchedule
    ? "FRESH"
    : scheduleState === "stale"
      ? "STALE"
      : scheduleState === "connected"
        ? schedule.level
        : "UNKNOWN";
  const protectionActive = showSchedule && (scheduleState === "stale" || scheduleState === "unavailable");
  const reviewOnly = dataLevel === "STALE" || feedKind === "demo";
  const checking = dataLevel === "UNKNOWN" || scheduleLevel === "UNKNOWN";
  const collectionMessage = collectionStatusMessage(collectionStatus, checkedAt);
  const guardClass = reviewOnly || protectionActive ? "guarded" : checking ? "checking" : "ready";
  const guardLabel = feedKind === "demo"
    ? "예시 화면"
    : reviewOnly
      ? collectionGuardLabel(collectionStatus)
      : protectionActive
        ? "일정 보호"
        : checking
          ? "확인 중"
          : "사용 가능";
  const guardDetail = feedKind === "demo"
    ? "예시 데이터는 제품 탐색용이며 실제 팀 판단에 사용하지 않습니다."
    : reviewOnly
      ? `${collectionMessage ? `${collectionMessage} ` : ""}현재 판단 잠금: 마지막 발행본은 과거 검토용이며 새 픽·상대 권고로 사용하지 않습니다.`
      : protectionActive
        ? "오래되거나 없는 일정은 상대 우선순위 계산에서 자동 제외합니다."
        : checking
          ? showSchedule
            ? "데이터와 일정 시각을 확인하고 있습니다. 미확정 상대·오래된 일정은 우선순위에서 자동 제외합니다."
            : "분석 데이터 시각을 확인하고 있습니다."
          : "최신성 경계를 통과한 공개 근거만 현재 검토에 사용합니다.";

  return <section className={showSchedule ? "data-trust-bar" : "data-trust-bar no-schedule"} aria-label={showSchedule ? "데이터 최신성과 일정 신뢰 상태" : "데이터 최신성 상태"} role="status">
    <div className={`trust-signal ${dataLevel.toLowerCase()}`}>
      <span><i />분석 데이터</span>
      <strong>{dataLabel(feedKind, dataLevel)}</strong>
      <small>{feedKind === "connecting" ? "발행본을 확인하고 있습니다." : `${data.ageLabel} · ${formatTimestamp(dataCutoff)} KST`}</small>
    </div>
    {showSchedule && <div className={`trust-signal ${scheduleLevel.toLowerCase()}`}>
      <span><i />공식 일정</span>
      <strong>{scheduleLabel(scheduleState)}</strong>
      <small>{scheduleState === "connecting" ? "일정 원본을 확인하고 있습니다." : scheduleRetrievedAt ? `${schedule.ageLabel} · ${formatTimestamp(scheduleRetrievedAt)} KST` : "분석 점수와 분리해 표시합니다."}</small>
    </div>}
    <div className={`trust-guard ${guardClass}`}>
      <span>자동 보호</span>
      <strong>{guardLabel}</strong>
      <small>{guardDetail}</small>
    </div>
    <details>
      <summary>어떻게 판단했나요? <span>＋</span></summary>
      <div>
        <p><b>경기 데이터</b> 12시간 이내 최신, 24시간 초과 시 오래됨으로 표시합니다. 기준 시각은 분석 컷오프입니다.</p>
        {collectionStatus && <p><b>수집 상태</b> {collectionMessage} 마지막 시도 {formatTimestamp(collectionStatus.last_attempt.finished_at)} KST.</p>}
        {showSchedule && <p><b>공식 일정</b> 36시간을 넘으면 상대 우선순위 계산에서 제외합니다. 일정 변경과 TBD는 다음 수집 때 다시 확인합니다.</p>}
        <p><b>출처</b> 경기 기록은 발행 스냅샷의 원본 해시를 유지합니다.{showSchedule && <> {scheduleSourceUrl ? <a href={scheduleSourceUrl}>공식 일정 원본 보기 →</a> : "일정 원본 연결을 확인 중입니다."}</>}</p>
      </div>
    </details>
  </section>;
}
