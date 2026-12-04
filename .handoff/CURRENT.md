# 현재 인계 상태

- 갱신: 2026-12-04 · 브랜치 `dev/launch`
- 방금 끝낸 작업: LM4 — 출시 점검 항목 자동 확인(`web/tests/rendered-html.test.mjs`의 `launch checklist: ...` 1건).
  - 확인하는 것: 홈 `/`의 친구 방은 '실시간 대전 준비 중'만 보이고 진입 버튼이 없다(빌드에 `VITE_DRAFT_ROOM_ENDPOINT`가 없을 때). 작업실 하단에 Data Dragon 출처와 Riot 비제휴 고지, '의견 보내기'가 있다. 양식 링크가 없으면 메신저로 보내라는 안내가 나온다. 오래된 피드는 머리말에 '· 갱신 지연'으로 표시된다.
  - 주의: 출시 빌드에 방 서버 주소를 넣으면 이 테스트의 친구 방 단언이 실패한다. 의도된 동작이다. 방을 공개할 때 테스트도 함께 바꿔야 한다.
  - 앱 변경: `draft-lab.tsx` 하단에 Data Dragon 출처 문장 추가(다른 화면과 같게). `tester-feedback.ts`에 `feedbackSendHint()`를 빼냈다(문구 동일, `tester-feedback-panel.tsx`가 사용).
  - 기록: `docs/DEVELOPMENT_LOG.md` 2026-12-04 LM4 항목
  - 교차 검수 1차 반영: Riot 고지는 전문을 글자 그대로 비교한다. 의견 링크 미설정 입력은 `""`·`null`로 고정했다.
  - 교차 검수 2차 반영: `tester-feedback-panel.tsx`의 양식 링크·전송 안내를 `TesterFeedbackFormLink`·`TesterFeedbackSendHint`로 분리했다. 링크 유무별 HTML은 SSR로 검사하고, 양식이 두 부품을 쓰는지는 소스로 보조 확인한다. 개발일지 위치는 기존 최신순(맨 위)을 유지했다.
- 검증:
  - pytest 941 통과·10 건너뜀(AIWS).
  - `npm --prefix web test`(운영자 실행, 2026-12-04 오후, 빌드 포함): tests 801, pass 801, fail 0, skipped 0. 약 83초(node duration 74.1초).
- 개발일지 위치: 기존 최신순(맨 위)이 맞다고 운영자가 확인했다. ROADMAP 운영 규칙 문구도 운영자가 수정했다.
- 참고(LM3부터 이어짐): 일정(8시간)·감시(6시간) 예약 누락은 공개 산출물에 마지막 시도 시각이 없어서 아직 판정하지 못한다.
- 참고(LM2부터 이어짐): 기본 레지스트리의 ENABLED 원천 3개는 2026-12-03T14:05Z에 만료됐다. `POLICY_REVIEW_EXPIRED` 경고는 LM6 전까지 정상이다.
- 커밋 SHA: 미생성(AIWS 커밋 시 확정).
- 다음: ROADMAP 자동 작업 목록의 LM5 이후(AIWS 선택).
