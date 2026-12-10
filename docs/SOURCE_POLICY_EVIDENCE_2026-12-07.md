# 원천 약관·정책 원문 조사 기록 — 2026-12-07 (LM6 준비 자료)

- 조사: AIWS 운영 세션(Claude), 공식 페이지 직접 열람(2026-12-07). 인용은 원문 그대로 짧게, 해석은 '판단'으로 따로 적는다.
- 이 문서는 법률 자문이 아니다. `policy_reviewed_at` 갱신과 자동 수집 재개는 대표가 원문을 직접 확인하고 승인한 뒤에만 한다(LM6).
- 열람 실패는 '미확인'으로 적었다. 추정으로 채우지 않는다.

## 1. 열람한 공식 페이지

| 출처 | 주소 | 최종 갱신 표시 | 열람 결과 |
|---|---|---|---|
| Riot 개발자 정책(공통) | https://developer.riotgames.com/policies/general | LAST UPDATED: MAY 29, 2025 | 열람 |
| Riot 게임별 정책 목록 | https://developer.riotgames.com/policies/game-specific | LAST UPDATED: AUGUST 21, 2026 | 열람(LoL 정책은 아래 문서로 연결) |
| Riot LoL 개발자 문서(Developer API Policy·Game Policy·Data Dragon) | https://developer.riotgames.com/docs/lol | 표시 없음 | 열람(긴 문서 앞부분 약 4만 자 원문 확인) |
| Riot 팬 콘텐츠 정책(Legal Jibber Jabber) | https://www.riotgames.com/en/legal | Last Updated: August 2018 | 열람 |
| Riot 서비스 약관 | https://www.riotgames.com/en/terms-of-service | Last Modified: December 1, 2024 | 앞부분 약 4만 자 원문 확인(12~19조는 미확인) |
| (구) LoL 정책 주소 | https://developer.riotgames.com/policies/lol | — | 404(폐지) |
| Oracle's Elixir | https://oracleselixir.com/ , /tools/downloads , /about , /terms , /faq | — | **미확인**: 화면이 스크립트로 그려져 자동 열람으로 본문이 보이지 않음. 이용 조건·출처 표기·상업 이용·재배포·자동 내려받기 규정 모두 미확인 |
| LoL Esports | https://lolesports.com/ | — | **미확인**: 본문·하단 약관 링크 추출 실패, /en-US/terms는 404 |

## 2. 조항 원문(짧은 인용)

### 2.1 등록
- LoL 문서 Registration: "If your product serves players, you must register it with us regardless of whether or not your product uses" (공식 API 사용 여부와 무관)
- 공통 정책: "All products must be registered in, and audited by Riot Games through the Developer Portal"
- 공통 정책: "Any new features or changes to a product must be audited through the product's page in the Developer Portal."
- 판단: 롤 매니저는 이용자에게 제공되는 제품이라 **Riot 개발자 포털 제품 등록 대상일 가능성이 높다.** 현재 등록표 메모도 "Internal ENABLED status is not Riot product approval"이라고 적고 있다. 비영리 팬 사이트가 'product'에 해당하는지는 원문에 명시가 없다(미확인).

### 2.2 게임·앱 제한
- 공통 정책·LoL 문서: "Do not create or develop games utilizing Riot's Intellectual Property (IP)"
- 공통 정책·LoL 문서: "Products cannot closely resemble Riot's games or products in style or function."
- Legal Jibber Jabber 3절: "We prohibit the use of our IP in games and apps."
- Legal Jibber Jabber 3절: 앱 스토어(Apple·Google Play)는 서면 라이선스 또는 유효한 Riot API 키 없이는 불가.
- 판단: 구단 경영·선수 육성·친구 대결 같은 **게임 기능은 Riot IP로 만들 수 없다**(대표 결정으로 이번 범위 제외). 밴픽 전략 검증 분석 도구는 '게임'이 아니도록 설계해야 한다(점수·보상·진행·경쟁 요소 없이 분석 결과와 근거·불확실성만 표시).

### 2.3 수익화
- Legal Jibber Jabber 2절: "You may not create commercial Projects, including any Project that crowdsources any portion of its funding" — 예외: 적절한 광고 수동 수익, 방송 후원, API 약관을 지키고 유효한 API 키를 가진 상업 프로젝트.
- LoL 문서 Monetization: "You must have a free tier of access for players, which may include advertising." / "Your content must be transformative if you are charging players for it."
- 공통 정책: 수익화 전 제품 상태가 "Approved or Acknowledged"여야 함. 허용 예: "Subscriptions, donations, or crowdfunding."
- LoL 문서: "Your product cannot feature betting or gambling functionality."
- 판단: **무료 출시**는 팬 콘텐츠 범위 + 고지문으로 가능성이 있다. **수익화**(광고 이상)는 개발자 포털 등록·승인(Approved/Acknowledged)이 먼저다. 베팅·승부 예측 내기 형태는 금지.

### 2.4 고지문
- 공통 정책(등록 제품): "[Your product] isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games" + "or anyone officially involved in producing or managing Riot Games properties." + "Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc."
- Legal Jibber Jabber 6절(팬 프로젝트): "[Project] was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games." + "Riot Games does not endorse or sponsor this project."

### 2.5 자동 수집
- 서비스 약관 7.1조 11항: "Using any unauthorized third party programs, including mods, hacks, cheats, scripts, bots, trainers and automation programs that interact with the Riot Services in any way, for any purpose"
- 서비스 약관 7.1조 17항: "Using the Riot Services for any business purpose without our express written consent"
- 공통 정책 Product Registration: "Products should use supported services from Riot Games for data ingestion."
- 판단: **LoL Esports 일정 HTML 자동 수집(`lol-esports-schedule`, FETCH_SCHEDULE_HTML)이 가장 위험한 항목이다.** lolesports.com이 'Riot Services'에 포함되는지, 공개 페이지 읽기가 'automation programs'에 해당하는지는 원문만으로 확정할 수 없다(미확인). Data Dragon은 LoL 문서가 "can be used by third-party developers"라고 적은 공식 정적 자료라 상대적으로 위험이 낮다.

### 2.6 이미지·재배포
- 서비스 약관 3.2조: "Any reproduction, redistribution, or modification of the Riot Services ... is expressly prohibited"
- Legal Jibber Jabber 5절: 서면 라이선스 없이 Riot 로고·상표 사용 불가, 상표·이름을 검색 키워드로 쓰지 않음.
- 판단: 스플래시 아트가 들어간 PNG를 사용자에게 내려받게 하는 크리에이터 기능은 위험이 가장 크다(LM14 문서의 B·E안과 같은 결론).

### 2.7 금지 사용 예(LoL 문서 'Examples of Unapproved Use Cases')
- "Apps that dictate player decisions." / "Products may not provide any game-session-specific information that would be previously unknown to the player."
- 판단: 프로 경기 사후 분석·밴픽 연습은 게임 중 정보 제공이 아니다. 다만 '이 픽을 하라'는 지시형 표현보다 '이 가정에서의 결과 분포와 근거' 표현이 안전하다.

## 3. 대표가 직접 확인해야 할 것
1. Oracle's Elixir 사이트 하단·내려받기 페이지의 이용 조건(브라우저로 직접 열기). 출처 표기 문구, 상업 이용, 가공 자료 재배포, 정기 자동 내려받기 허용 여부.
2. lolesports.com 하단의 이용 약관 링크와 자동 접근 규정.
3. Riot 서비스 약관 12~19조(자동 열람으로 원문 미확인).
4. Riot 개발자 포털 제품 등록 여부(계정 작업 = 대표 결정).

## 추가 수집 2026-12-11 — Oracle's Elixir 공개 페이지 원문(운영 세션, 헤드리스 브라우저로 화면 렌더 후 본문 열람)

이전 조사에서 '스크립트 화면이라 본문 미열람'이던 OE 페이지를 시스템 Edge 헤드리스로 렌더해 읽었다. 별도의 이용약관(Terms) 페이지·링크는 홈·다운로드·FAQ·About 어디에도 없었다(링크 목록 확인).

- 다운로드 페이지 https://oracleselixir.com/tools/downloads
  - "All data has been aggregated and released by Tim Sevenhuysen of OraclesElixir.com. It is provided free of charge, and is intended for use by analysts, commentators, and fans."
  - "Data files are updated EVERY SIX HOURS. There is no value in downloading the files more frequently than this." (현재 구현 주기 86400초 = 24시간, 이 안내보다 드묾)
  - "Game statistics are the property of Riot Games, and any usage of such data must follow Riot Games' terms and policies." (링크: developer.riotgames.com/policies/general)
- About https://oracleselixir.com/about
  - "If usage terms regarding specific Oracle's Elixir content are unclear, contact Tim Sevenhuysen with your questions to clarify what is and is not permitted."
- 모든 페이지 하단: "Some content is provided courtesy of Leaguepedia, under a CC-BY-SA 3.0 license."
- FAQ https://oracleselixir.com/faq: 이용 조건 문항 없음(데이터 출처: Match History, lolesports.com, lpl.QQ.com, Leaguepedia, Riot 솔로 랭크 API 등).

정리(법률 자문 아님): OE 자체의 명시 조건은 '무료 제공·분석가·해설자·팬 용도 의도', '6시간보다 잦은 다운로드 불필요', '경기 통계는 Riot 소유 — Riot 약관·정책 준수'뿐이다. 상업 이용·가공 결과 재공개·원본 보관에 대한 명시 허용·금지는 없고, 불명확하면 운영자에게 문의하라고 안내한다 → 기존 OE 문의 메일 초안이 OE가 안내한 확인 경로다. Leaguepedia 유래 항목이 CSV에 포함되는지는 미확인(CC-BY-SA 3.0이면 출처 표시·동일 조건 의무 검토 필요).
