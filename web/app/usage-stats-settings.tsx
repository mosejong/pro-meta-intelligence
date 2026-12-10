"use client";

import { useEffect, useSyncExternalStore } from "react";
import { browserUsageStorage, readOptOut, setOptOut, subscribeOptOut, usageAnalytics, usageSiteCode } from "./usage-analytics";

export const USAGE_STATS_OPT_OUT_LABEL = "이용 통계 보내지 않기";
export const USAGE_STATS_SENT_NOTE = "체크하면 이용 통계를 보내지 않습니다. 체크하지 않으면 방문한 화면 종류(밴픽·팀 분석 등, 검색어·밴픽·방 정보 제외), 들어온 경로 구분, 밴픽 완료·가정 비교·공유 링크 만들기·7일 안 재방문 횟수만 보냅니다. 이름·계정·밴픽 내용·입력한 글은 보내지 않습니다. 체크해도 밴픽 기능은 그대로입니다.";
export const USAGE_STATS_OFF_NOTE = "지금은 이용 통계를 보내지 않습니다(연결 전).";
/** Placeholder only: the privacy policy wording is the owner's decision (LM22). */
export const PRIVACY_POLICY_PLACEHOLDER = "개인정보 처리방침 문구를 준비하고 있습니다. 확정된 문구는 이 자리에 게시됩니다.";

/** Sends the page view once per page load (and `return_7d` when due). Renders nothing. */
export function UsagePageview() {
  useEffect(() => { usageAnalytics().pageview(); }, []);
  return null;
}

/** '이용 통계 보내지 않기' setting plus the privacy policy slot. */
export function UsageStatsSettings({ siteCode = usageSiteCode() }: { siteCode?: string | null }) {
  const optedOut = useSyncExternalStore(subscribeOptOut, () => readOptOut(browserUsageStorage()), () => false);
  return <section className="usage-stats-settings" aria-label="이용 통계 설정" lang="ko">
    <label><input type="checkbox" checked={optedOut} onChange={(event) => setOptOut(browserUsageStorage(), event.currentTarget.checked)} /><span>{USAGE_STATS_OPT_OUT_LABEL}</span></label>
    <p>{siteCode ? USAGE_STATS_SENT_NOTE : USAGE_STATS_OFF_NOTE}</p>
    <details className="privacy-policy"><summary>개인정보 처리방침</summary><p data-privacy-policy="placeholder">{PRIVACY_POLICY_PLACEHOLDER}</p></details>
  </section>;
}
