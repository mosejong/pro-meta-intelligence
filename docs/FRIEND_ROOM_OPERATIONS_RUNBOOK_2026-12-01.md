# 친구 방 서버 운영·복구 절차 · 2026-12-01

[출시 체크리스트](FRIEND_ROOM_LAUNCH_CHECKLIST_2026-11-27.md)의 U1~U4(호스팅·공개 주소·영속화·운영 책임) 결정 뒤에 그대로 쓰는 절차다. 계정 생성·비용·공개 주소 결정은 하지 않았다. 아래 명령은 `web/` 기준.

## 1. 설정 (환경 변수)

| 변수 | 공개 운영 값 | 비고 |
|---|---|---|
| `DRAFT_ROOM_HOST` | `0.0.0.0` 등 비 loopback | 설정하면 "공개 바인딩"으로 보고 아래 검사를 강제 |
| `DRAFT_ROOM_PORT` 또는 `PORT` | 호스팅이 주는 포트 | 둘 다 있으면 `DRAFT_ROOM_PORT` 우선 |
| `DRAFT_ROOM_ALLOWED_ORIGINS` | `https://mosejong.github.io` | 공개 바인딩에서 필수. https·정확한 출처만. localhost 금지 |
| `DRAFT_ROOM_TRUSTED_PROXIES` | 호스팅 프록시의 정확한 IP | 없으면 경고(프록시 뒤면 생성 제한이 한 묶음) |
| `DRAFT_ROOM_STATE_FILE` | 서버 전용 폴더의 파일 | 없으면 경고(재시작 시 방 사라짐, U3 메모리). 공개·배포 폴더 안이면 거부 |
| `DRAFT_ROOM_FEED`, `DRAFT_ROOM_FEED_RELOAD_SECONDS` | 자료 파일, 60초 이상 | 기존과 같음 |
| `DRAFT_ROOM_PID_FILE` | (선택) 서버 전용 폴더의 파일 | 실행 중 서버가 자기 PID를 기록, 정상 종료 시 삭제. 프로세스 관리·재시작 때 이 PID만 종료 |

## 2. 시작 전 검사

```
npm run build:room
npm run room:check          # 설정만 검사, 듣지 않음. 0=READY, 1=NOT READY
npm run start:room          # 같은 검사를 통과해야 시작. 실패하면 코드만 출력하고 종료(경로·토큰 미출력)
```

공개 바인딩에서 출처를 빠뜨리면(개발용 localhost 기본값) 예전에는 `/health`는 정상인데 실제 사이트 요청이 모두 `ORIGIN_DENIED`였다. 이제 시작 자체를 거부한다.

## 3. 외부 점검 (읽기 전용)

```
npm run room:smoke -- https://<방 서버 주소> --origin https://mosejong.github.io [--json out.json]
```

자료 파일은 서버 자체와 같은 기준(`isRadarReport` + 팀 근거)으로 검사하므로 READY면 실제로 시작된다.

검사: `/health`(protocol 1·저장 방식) · 사이트 출처 CORS 사전 요청 · 외부 출처 거부 · 없는 방 JSON 404 · 주소 쿼리 비밀값 거부. 방을 만들거나 참여하지 않아 생성 제한을 쓰지 않는다. 0=HEALTHY, 1=UNHEALTHY, 2=사용법 오류.

**감시**: 저장소 변수 `DRAFT_ROOM_ENDPOINT`가 설정되면 `production-watchdog.yml`(6시간마다)이 같은 점검을 돌리고 실패 시 기존 운영 장애 이슈(`ops:publication-watchdog`)를 열거나 갱신한다. 변수가 없으면 "not configured"로 건너뛴다. 공개 자료 상태와 방 실패 항목이 **둘 다** 직전 이슈와 같을 때만 반복으로 보고 알림을 다시 보내지 않는다(자료 장애가 이어지는 중에 방이 새로 실패하면 다시 알림).

## 4. 장애·재시작 복구

| 상황 | 사용자 화면 | 조치 |
|---|---|---|
| 서버 재시작(배포·크래시), 상태 파일 있음 | "연결을 다시 확인"→ 자동 재연결, 자리·진행 유지(새로고침·클릭 불필요) | 같은 설정으로 `room:check` → 시작 → `room:smoke`. 방 전용 e2e `draft-room-restart`로 확인 |
| 서버 재시작, 메모리 모드 | "방이 종료되었거나 만료" → `혼자 연습으로 돌아가기`로 마지막 보드 유지 | 시작 → `room:smoke`. 진행 중 방은 복구되지 않음(U3 결정 사항) |
| 상태 파일 손상·과대(8 MiB) | 서버가 시작하지 않음(오류 코드만) | 직전 백업으로 교체하거나 파일을 치우고 메모리로 시작(진행 중 방 포기). 파일 내용은 방 토큰이므로 공유 금지 |
| 출처 오류(`ORIGIN_DENIED`) | 방 만들기·참여 실패 | `DRAFT_ROOM_ALLOWED_ORIGINS` 수정 → `room:check` → 재시작 |
| 서버를 당분간 내림 | — | 저장소 변수 `DRAFT_ROOM_ENDPOINT` 삭제 → Pages 다시 배포 → 방 만들기 대신 준비 안내(링크 공유·혼자 연습은 그대로) |

상태 파일 백업: 서버를 멈춘 상태에서 파일 1개를 서버 전용 위치로 복사. 방은 2시간 뒤 만료되므로 오래된 백업은 복구 가치가 없다.

## 5. 확인한 것과 남은 것

- 로컬 확인(자동·격리): 방 전용 설정(`npm run test:room:e2e`, 이번부터 상태 파일 사용)에서 2클라이언트+관전자 교대 20턴, 관전 읽기 전용, 오프라인→재연결, 새로고침 복귀, 참가 응답 유실 복구, **서버 프로세스 재시작 후 자동 재연결·진행 유지**.
- 남은 사용자 결정: U1 호스팅, U2 공개 주소, U3 영속화 방식, U4 장애 알림 수신·되돌릴 버전. 운영 주소에서 서로 다른 실제 기기 검사는 결정 뒤.
