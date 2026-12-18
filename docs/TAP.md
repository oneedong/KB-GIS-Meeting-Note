# 태핑 플랜 탭 — 데이터 형식과 갱신 순서

> 2026-12-18 CLAUDE.md 에서 글자 그대로 옮김(사용자 요청: 'CLAUDE.md 가 너무 길어 — 분야별 문서로 나누고 색인만'). 예약 작업이 'CLAUDE.md ‘…’ N번' 이라고 가리키면 이 절의 같은 번호.

## "태핑 플랜 업데이트" (내년 자산군별로 어떤 기관을 태핑할지 — 2026-11-27 추가, 사용자 요청)
앱 '태핑 플랜' 탭 = 자산군(Private Credit·PE·인프라·부동산)마다 구분별 기관 표 + 요약 + 태핑 일정(안) + '플랜 밖 신호'. 데이터는 **암호화된 DB `data.enc.json` 의 `tap`**(기관명·발언이라 공개 코드에 두지 않음):
`{ year, asof, basis, classes[]: { key(PC·PE·INFRA·RE), name, subs[](전략 수요판 신호 이름), summary[], sched[{t,org,do}], items[]: { org, orgId, tier, strat, said, cond?, when?, act?, src[미팅 id], hear? } } }`.
- tier: 1 우선 태핑(그 해 투자 의향을 직접 밝힘) · 2 계획 확인(올해 진행·관심, 내년 계획 미확인) · 3 재개 대기·조건부 · 4 제외(안 하겠다고 밝힘). GP·내부는 넣지 않는다.
- said·cond 는 미팅노트 발언 그대로의 요지 + 괄호 날짜(M/D). 다른 기관·운용사에게 들은 내용은 `hear: 1`(앱·PDF 에 '전언'). 당부서 의견은 `act`·`sched`·'(당부서 계획·판단)'으로만 — 발언과 섞지 않는다.
  문장은 보고서체(~함·~임), 대시('—') 대신 마침표·쉼표.
- 고치는 순서: `vault.mjs decrypt` → `<SP>/data.json` 의 `tap` 을 고침(org = DB 기관 이름 그대로, orgId = 기관 id, src = 근거 미팅 id — 날짜로 찾고 다른 기관 미팅이면 그 미팅 id)
  → `node scripts/vault.mjs encrypt <SP>/data.json data.enc.json` → 커밋(`data: 태핑 플랜 MM/DD`, 기관명 쓰지 말 것) → push. upsert.mjs 는 `tap` 을 그대로 둔다.
- PDF(사용자 요청: AI 티 안 나게 표 위주): `python3 scripts/tap_pdf.py <SP>/data.json <SP>/out --font-dir <Pretendard woff2>` → 자산군별 A4 가로 보고서. PDF 는 평문 — 스크래치패드에만, 사용자에게 파일로.
- 화면 `tap.js`·`tap.css`: PC 는 한 줄 표, 휴대폰은 같은 표를 카드로. '현재 신호' = 기관 signals 중 그 자산군 subs(전략 수요판과 같은 짧은 이름 `SHORT`), 기관 이름 → 기관 상세(app.js `goOrg`), 날짜 → 미팅.
  '플랜 밖 신호' = 그 자산군 신호(진행·관심·약정)가 있는데 플랜에 없는 기관 — 새 미팅으로 생긴 수요를 놓치지 않게, 보이면 플랜에 넣을지 검토.
  **주 1회 알림(사용자 요청 2026-12-18)**: 이 저장소 cloud 세션의 예약 작업 '태핑 플랜 밖 신호 주간 알림'(매주 월 08:23 KST)이
  `node scripts/tap_watch.mjs <SP>/data.json --seen <SP>/tapwatch/seen.txt` — 지난번 뒤 새로 생긴 플랜 밖 신호만(seen 없으면 플랜 작성일 뒤 신호) 알리고, 없으면 조용히. 넣으라고 하면 위 순서로 tap 에 추가.
  기관 상세에 '{year} 태핑 플랜' 줄(app.js `tapOrgHtml`, 누르면 그 자산군 탭). 가상 데이터는 `tests/fixture.json` 의 `tap`.
