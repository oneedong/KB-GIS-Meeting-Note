# KB-GIS-Meeting-Note — Claude 작업 메모

**KB GIS**(2026-11-15 'KB GIS Meeting Note' 에서 이름 변경 — 사용자 요청. 저장소·주소·APK 파일 이름·패키지는 예전 그대로): 글로벌상품영업부 LP·GP 미팅노트 DB 앱. 공개 저장소 + GitHub Pages(main 브랜치 루트, 빌드 없음).
**데이터 원본은 이 저장소의 암호문 `data.enc.json`** 이다(2026-10-30 claude.ai 아티팩트 DB에서 옮겨 온 뒤로 아티팩트는 쓰지 않음).
**DB는 2026년 미팅만 담는다(사용자 요청).** 2026-11-02 카톡 원문(2025-11-28~2026-10-27)으로 기존 미팅 223건에 `raw`(원문)를
붙였다(정리본은 그대로, `legacyBody`). 2025-12 원문은 넣지 않는다. 아티팩트에서 직접 입력한 4건(10/20·21·28·29)은 카톡 원문이 없다.
카톡 직급 약어: TJ=팀장, BJ=부장, CJ=차장, GJ=과장(검색 `SYN`에도 있음).
앱 탭(2026-11-27 순서): 미팅노트·대시보드(엑셀 대시보드, `dash.enc.json` + 수수료 원장 `fees.enc.json` — 2026-11-17 추가, 사용자 요청)·기관·인물·조직도·전략 수요판·태핑 플랜(2027 자산군별 태핑 대상, DB 의 `tap` — 2026-11-27 추가, 사용자 요청)·리서치(구독 리포트 정리, `research.enc.json`)·운용보고서(LP 관점 운용보고서 분석, `reports.enc.json`)·라인업(해외대체 펀드 라인업 엑셀, `lineup.enc.json` — 2026-11-17 추가, 사용자 요청)·지방이전(2차 공공기관 지방이전 지도, 명단은 Market 앱의 공개 `relocation.json` — 2026-12-23 추가, 사용자 요청)·GP 캘린더(해외 GP 공식행사·업계 행사 일정, `gpcal.enc.json` — 2026-12-22 추가, 맨 끝, 사용자 요청).
자매 앱: KB GIS Market(`oneedong/KB-GIS-App`).

## 절대 규칙
- 평문 데이터(복호화한 data.json, patch.json, 사용자가 준 미팅노트 원문 txt 등)는 저장소 밖(스크래치패드)에만 두고 커밋하지 않는다.
  저장소에 들어가는 데이터는 암호문 `data.enc.json`·`dash.enc.json`·`fees.enc.json`·`research.enc.json`·`reports.enc.json`·`lineup.enc.json`·`fundnews.enc.json`·`gpcal.enc.json` 여덟뿐(+ 월말 대시보드 보관본 `dash-hist/YYYY-MM.enc.json` = dash.enc.json 과 같은 암호문, `dash-hist/index.json` = 달·기준일만). 대시보드 엑셀 원본은 암호문 하나를 main 이 아닌 브랜치 `dash-xlsm` 에만(2026-12-24 사용자 확인, `scripts/xlsm.mjs` 로만). 커밋 전 `git status`로 확인.
  (`.gitignore`·CI 가 data/dash/fees/patch/posts/research/reports/gpcal .json·reports-src/·txt·eml·zip·엑셀·csv·pdf 를 막는다. 사용자가 준 리포트·운용보고서 PDF 도 평문이다)
- 비밀번호를 파일·커밋·코드·로그·커밋 메시지에 남기지 않는다. 환경변수 `MEETING_DB_PASSWORD`로만 넘긴다
  (환경 설정에 있으면 그대로, 없으면 사용자에게 묻는다).
- `tests/fixture.json`·`tests/dash-fixture.json`·`tests/fees-fixture.json`·`tests/research-fixture.json`·`tests/reports-fixture.json`·`tests/gpcal-fixture.json`은 가상 데이터만.
- **원문은 그대로, 앞에는 요약정리(사용자 요청).** 원문 메시지는 `raw`에 한 글자도 고치지 않고(앱 '원문' 탭).
  `body`는 먼저 보이는 요약정리 — 기존 미팅처럼 섹션으로 나눈 요약(2026-11-05부터 새 미팅도). 원문에 없는 사실·숫자·해석 금지,
  숫자·고유명사·영문 용어는 원문 그대로. 화면은 요약정리를 섹션 순서대로 보여주고 강조를 덧붙이지 않는다.

## 작업 전에 — 해당 문서를 먼저 읽는다 (2026-12-18, 사용자 요청: 'CLAUDE.md 는 색인만')
이 파일은 매 작업에 자동으로 읽히므로 색인·공통 규칙만 둔다. 작업별 순서·화면 규칙은 아래 문서에 **글자 그대로** 옮겼다 — 작업을 시작하기 전에 해당 문서를 처음부터 끝까지 읽는다(훑거나 요약하지 말 것, 여러 분야에 걸치면 모두).
예약 작업·다른 대화가 "CLAUDE.md '대시보드 업데이트' 1번"처럼 가리키면 = 아래 표의 그 문서에서 같은 제목 절의 같은 번호.

| 요청·작업 (예전 CLAUDE.md 절 제목) | 문서 |
|---|---|
| "미팅노트 업데이트해줘" — txt·텍스트 → 미팅·인물·기관, 전략 신호, 기관 이름 정리 · 앱 '정정 요청'(`[DB 정정]` 글·메일 → upsert `fixes`) | `docs/CONVERT.md` (맨 앞 작업 순서 + 변환 규칙, '앱 정정 요청') |
| "대시보드 업데이트"·대시보드 엑셀 고치기·당일 환율 — 원본 함께 쓰기(`scripts/xlsm.mjs`, 여러 대화가 최신본 하나를 받아 고침), 엑셀 xlsm → `dash.enc.json`, 월말 보관(dash-hist)·지난 달 채우기·A3 PDF, 정리 화면(dash_curate·dash_views), 한눈에(A3)·근거 서랍·엑셀 원본(F2 수식) | `docs/DASHBOARD.md` |
| "수수료 원장 앱에 반영" — `fees.enc.json`, 계약 조건 terms, 계약 → 입금 흐름(flow.js) | `docs/FEES.md` |
| "리서치 업데이트" — 리포트 PDF → `research.enc.json` | `docs/RESEARCH.md` |
| "운용보고서 업데이트" — 운용보고서 PDF → `reports.enc.json`, 메일 자동 감지, 분기별 변동 추이(`trend`) | `docs/REPORTS.md` |
| "라인업 업데이트해서 앱에 반영" — 라인업 엑셀 → `lineup.enc.json`, LP용 PDF, 펀드 연동 서랍 | `docs/LINEUP.md` |
| "판매 펀드 기사 반영" — 마켓 앱 기사 중 판매(약정내역)·라인업 펀드 기사 → `fundnews.enc.json`, 라인업 탭 목록·서랍 '관련 기사' | `docs/FUNDNEWS.md` |
| "GP 캘린더 업데이트" — 해외 GP 공식행사(AGM·Investor Day)·업계 행사, 2027년부터·로드쇼 제외 → `gpcal.enc.json`, 매일 예약 작업 | `docs/GPCAL.md` |
| "지방이전 명단 업데이트" — 2차 공공기관 지방이전 지도·명단(명단은 Market 저장소 `relocation.json` 하나, 두 앱이 함께 읽음) | `docs/RELOC.md` |
| "GP 한국 오피스 인사 업데이트" — 해외 GP 한국 오피스 위계도·인사 변동(인물·조직도 탭의 두 번째 갈래, 자료는 Market 저장소 `gp-korea.json` 하나, 두 앱이 함께 읽음) | `docs/GPKOREA.md` |
| "태핑 플랜 업데이트" — DB 의 `tap`, PDF, 플랜 밖 신호 주간 알림 | `docs/TAP.md` |
| "메일 서명 → 인물·조직도" — 서명 → `people`, 매시 예약 작업 · "명함 넣어줘" — 명함 앱·주소록 파일·명함 사진 → `people`(`scripts/cards.mjs`) | `docs/MAILSIG.md` |
| "조직개편·인사 기사 반영" — `orgs[].reorg`, 주간 기사 점검 | `docs/REORG.md` |
| "위탁 공고 이력" — 기관별 해외대체 RFP·선정 결과 `orgs[].rfp`, 기관 상세 '해외대체 위탁 공고' | `docs/RFP.md` |
| 화면 수정 — 디자인 원칙(두 앱 공용 `kb.css`)·메뉴·검색·조직도·지분·기준일 줄·기관 목록 등 화면 규칙 | `docs/UI.md` |
| 안드로이드 APK — WebView 앱, 빌드·서명 키 | `docs/ANDROID.md` |
| 비밀번호 바꾸기·기기 잠금 | 아래 '보안' |

## 모든 작업 공통
- 저장소를 최신으로 시작한다: `git fetch origin && git rebase origin/main`(dash-hist bot 커밋·다른 예약 작업의 커밋이 자주 생김). 암호문은 합칠 수 없으니 push 가 거절되면 fetch·rebase 뒤 암호문을 다시 만든다.
- 커밋 메시지에 기관명·사람 이름·펀드명·숫자를 쓰지 않는다. push 뒤 GitHub Actions 'App check' 성공을 확인한다.
- 화면 파일을 바꾸면 `sw.js` 의 `CACHE` 버전을 올린다(앱 파일은 기기 캐시에서 바로 열려 — 안 올리면 반영 안 됨, App check 가 막음). 인라인 `<script>`를 고치거나 외부 주소를 더하면 `node scripts/csp.mjs`(점검은 `--check`).
- **디자인은 항상 KB GIS Market 과 같게(2026-12-24, 사용자 요청)**: 공용 파일(`kb.css` 등)은 Market 이 원본 — Market 을 고치고 이 저장소로 복사해 함께 올린다(Market 먼저). 순서·원칙은 `docs/UI.md`, 점검 `node scripts/same-design.mjs ../kb-gis-app`(App check 가 올릴 때마다 견줌).
- 점검: `node tests/smoke.mjs`(Playwright, 가상 데이터) — 끝 줄 '모두 통과'.
- 공개 코드·문서에 고객 기관명·인물 이름을 새로 쓰지 않는다(검색 `SYN` 도 일반 GP명·업계 용어만). 기관별 사정은 암호화된 DB(`ref.convertSpec`·`orgs`)에.
- 평문은 스크래치패드에만 두고, 쓰고 나면 지운다.

## 보안 — 기억된 키·비밀번호 바꾸기 (2026-12-18, 사용자 요청)
- 앱의 '이 기기에서 30일 기억하기': 키는 IndexedDB 에 내보낼 수 없는 형태로, 비밀번호를 넣은 날부터 30일(쓰는 동안 늘어나지 않음 — vault.js `KEEP_DAYS`). 기한이 생기기 전에 기억한 키는 처음 열 때부터 센다. 잠그기 단추 설명에 기한.
- 비밀번호 바꾸기 = `MEETING_DB_PASSWORD=<지금> MEETING_DB_PASSWORD_NEW=<새> node scripts/rekey.mjs [--dry-run]`(환경변수가 없으면 터미널에서 입력, 화면에 안 보임) — 저장소 암호문 전부(여덟 + `dash-hist/*.enc.json`)를 새 salt 하나로 다시 잠근다.
  하나라도 지금 비밀번호로 안 열리면 아무것도 바꾸지 않고, 새 비밀번호는 12자 이상(16자 이상 권장 — 암호문이 공개라 대입 공격에 버텨야 함). 같은 바이트이던 보관본은 같은 바이트로.
  이어서 엑셀 원본(브랜치 `dash-xlsm`)도: 같은 두 환경변수로 `node scripts/xlsm.mjs rekey`(바로 올라감).
  → 환경 설정의 `MEETING_DB_PASSWORD` 를 새 값으로(예약 작업·다른 대화도 같은 값 — 다른 대화가 쓰는 `/home/claude/.secrets/meeting_db_pw` 파일도) → 바뀐 파일만 커밋 'data: 비밀번호 변경' → push.
- 앱(vault.js): 기억된 키의 salt 가 암호문과 다르면 지우고 '비밀번호가 바뀌었습니다'. 열어 둔 화면도 1시간 넘게 떠났다 돌아오면(visibilitychange) 암호문을 다시 받아 salt·기한을 확인해 잠근다(`recheck`).
  예전 커밋의 암호문은 git 기록에 남아 예전 비밀번호로 그때까지의 내용이 열린다(공개 저장소). smoke '보안:'·'비밀번호 바꾸기:'.
