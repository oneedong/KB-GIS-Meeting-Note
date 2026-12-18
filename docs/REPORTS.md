# 운용보고서 탭 — 데이터 형식과 작성 원칙

국내 재간접·멀티에셋 펀드(당부서 판매·관리 펀드)의 **운용보고서를 LP 관점으로 표준화**해 보여준다.
데이터는 암호문 `reports.enc.json` 하나(미팅노트와 같은 비밀번호·salt). 평문(운용보고서 PDF·펀드별 JSON·reports.json)은 스크래치패드에만.

> 2026-12-18 CLAUDE.md 에서 글자 그대로 옮김(사용자 요청: 'CLAUDE.md 가 너무 길어 — 분야별 문서로 나누고 색인만'). 예약 작업이 'CLAUDE.md ‘…’ N번' 이라고 가리키면 이 절의 같은 번호.

## "운용보고서 업데이트" (사용자가 국내 재간접 펀드 운용보고서 PDF·GP 자료를 줌)
앱 '운용보고서' 탭(2026-11-16 추가, 사용자 요청: claude.ai 'GIS LP 미팅노트' 아티팩트의 운용보고서 탭을 앱 카테고리로) =
펀드별 10개 표준 항목(A 식별~J 거버넌스)·이슈자산(자산 단위: 사유·핵심 수치·경과·GP 대응·LP 확인 질문)·펀드 단위 이슈·공시 누락·수치 확인.
형식·원칙·순서는 `docs/REPORTS.md`. 요점:
- `reports_build.mjs <SP>/reports-src <SP>/reports.json` → `vault.mjs encrypt … reports.enc.json --salt-from data.enc.json` → 커밋(`reports: …`, 펀드명·수치 쓰지 말 것) → push.
- **자동 감지(사용자 요청 2026-12-15)**: 부서 시딩 16개 펀드 운용보고서가 운용사 메일로 오면 30분마다 메일 확인 예약 작업이 감지해 묻지 않고 바로 반영(대시보드 기타정보 Z~AC + 이 탭) — `docs/REPORTS.md` '자동 감지'. 펀드 목록은 저장소 밖.
- 숫자는 보고서 그대로, 계산값은 '(산출)'. 기준일이 다르면 `asOfNote`. 수준·추이는 분석 판단(GP 등급 아님). 보고서를 미팅노트(시장정보)로 기록하지 않는다(사용자 요청).
- 화면은 `reports.js`·`reports.css`. 통합 검색에 펀드·이슈자산(`Reports.open({fund}|{issue})`).
  **2026-12-11 다시 짬(사용자 요청: 'AI 티 나는 디자인 말고 전문 디자이너가 한 것처럼 업무하면서 가독성 좋게, 색은 KB 그대로')**:
  펀드 고르기(2026-11-17, 사용자 요청: 각 펀드별로 보기) = PC(1180px~) 왼쪽 목록 `#rpNav`(전체 개요 + 펀드·기준일·이슈자산 건수) · 좁으면 머리의 선택 상자 `#rpFsel`(펀드 한 장에서는 '← 전체' + 상자).
  전체 개요 = 밑줄 탭(요약·이슈자산·비교표·공시·확인). 요약 = 지표 줄(`.rp-stat` 6칸)·기준일 차이 안내·주의 사항(Non-accrual·높음·여러 펀드 공통 차주)·펀드 현황 표(줄을 누르면 그 펀드)·주요 이슈자산.
  이슈자산 = 표(details 줄 — 누르면 핵심 수치·경과·GP 대응·LP 확인 질문), '펀드별' 묶음이 기본(수준순 전환, `kbnote-rpgrp`). 펀드 하나 = 한 장(부실·Watchlist 줄·핵심 지표 8칸·바로가기 밑줄 줄(스크롤 따라 표시)·이전/다음).
  색은 수준(높음 빨강·중간 주황 — 작은 네모 + 글자)·추이(악화 빨강·개선 초록)에만, 나머지는 잉크·가는 선, 선택은 KB 노랑(토큰 `--r-*`, 다크 모드 두 곳). 기준일이 예전인 보고서는 펀드 한 장 머리에만 주황으로.
  표는 좁으면 카드로(`@container` rpb·rpt·rpw). 클래스는 모두 `rp-` 로 시작(dash.css 의 `.cards` 같은 공용 이름과 부딪혀 표가 깨진 적 있음).
  휴대폰 펀드 쪽은 `openDetail`(뒤로가기 → 들어온 보기). '부실' 칸(E.na)은 부실 여부를 한 줄로 답하게 쓴다(없으면 '없음 — 근거').
- **변동 추이(2026-12-18, 사용자 요청: '우리가 투자하고 있는 16개 펀드 운용보고서 다 반영하고 변동 추이도 분석')**:
  전체 개요 탭 '변동 추이' = 맨 위 '분기별 변동 요약'(`trendSummary` — 한 줄·요인·보고서가 없어 비어 있는 칸) → 지표 고르기(역외 IRR·수익률 / 역외 배수 / 국내 수익률 / 기준가 / 소진율 / Watchlist,
  `kbnote-rptm`)·방향 거르기 → 표(펀드 × 분기, 값 있는 분기만 칸 · 최근 변화 = 마지막 두 값의 차이와 작은 선 · 방향 · KB증권 XIRR(대시보드 26.10말)). 펀드 이름 아래에 그 펀드의 지표 이름과 한 줄.
  펀드 한 장 '변동 추이' 절(바로가기 '변동 추이') = 지표 × 분기 표(열 머리에 국문·역외 기준일) + 주요 변화 줄 + 변동 요인 + KB증권 지분 줄. 요약 탭에는 '분기 변동'(방향별 펀드).
  `qcmp` 가 있는 펀드는 그 아래 '직전 분기 비교'(묶음별 표 — 항목·이전·이번·변화·해석·출처, 바로가기 'nQ → nQ').
  색은 변화 방향에만(좋아짐 초록·나빠짐 빨강, 소진율·순자산처럼 방향이 없는 지표는 잉크).

## 갱신 순서 ("운용보고서 업데이트해줘" + PDF)
1. 지금 데이터 풀기: `node scripts/vault.mjs decrypt reports.enc.json <SP>/reports.json` → 펀드별로 나눠 `<SP>/reports-src/<id>.json`
   (`python3 -c` 등으로 `funds[]` 를 파일 하나씩, 머리의 `trendSummary` 는 `<SP>/reports-src/_head.json` 으로. 새 펀드는 새 파일, 같은 펀드의 새 분기는 **같은 id 를 새 기준일 내용으로 바꾸고** 이전 수치는 이슈자산 `history`·`derived` 에 남긴다)
   **변동 추이**: 새 분기면 그 펀드 `trend.q` 에 한 줄을 더하고(지난 줄은 지우지 않음) `dir`·`note`·`points` 를 다시 쓴다. `trend.kb` 는 대시보드 '해외대체 시딩 관리판_금액, 수익률'(KB증권 지분 소진율·NAV·XIRR·MOIC·DPI)의 새 값으로.
   펀드 여럿이 바뀌면 `_head.json` 의 `trendSummary`(lead·points·missing)도 고친다.
2. PDF 를 읽어 아래 형식으로 채운다. 표·차트가 그림인 쪽은 쪽 이미지를 보고 읽는다.
3. `node scripts/reports_build.mjs <SP>/reports-src <SP>/reports.json` — 오류(필수 칸·level·trend 값)는 고치고, 경고는 확인
4. `node scripts/vault.mjs encrypt <SP>/reports.json reports.enc.json --salt-from data.enc.json`
5. `git status` 로 reports.enc.json 만 → 커밋(`reports: 운용보고서 MM/DD 기준 …`, 펀드명·수치 쓰지 말 것) → push. 평문 삭제.
6. 사용자에게 **기준일 불일치·가정·수치 확인 사항을 먼저** 알리고, 바뀐 이슈자산(수준·추이)을 짧게.

## 자동 감지 (사용자 요청 2026-12-15: 부서 시딩 16개 펀드 운용보고서가 메일로 오면 자동으로 앱에)
- 30분마다 메일 확인 예약 작업(평일 08~19시)이 운용사 메일을 찾는다 — 제목·본문·첨부 이름에 운용보고서류 말(운용보고서·분기보고서·Quarterly Report·Investor Report 등)과 펀드 말이 함께 있고 첨부가 있는 것.
  펀드 목록·감지 말은 저장소 밖(작업 폴더 `report_watch.json`, 예약 작업 문구에도 같은 목록) — 공개 저장소에 펀드 목록을 두지 않는다. 당부서가 보낸 자료 요청 메일·헤지펀드 월간 보고서는 뺀다.
- 감지되면 묻지 않고 바로: 첨부는 스크래치패드에만 → 대시보드 '해외대체 시딩 관리판_기타정보' Z~AC(최신 국문·현지 기준·받은 날·비고)와 X3 확인일 → 위 '갱신 순서' 1~5 → 사용자에게 6번(기준일 불일치·가정·수치 확인 먼저).
- 그 펀드가 아직 이 탭에 없으면 새 id 로 추가(order = 기타정보 No). 역외 GP 자료만 따로 오면 기존 펀드에 보강(`asOfNote`), 정정본이면 덮어쓰고 메시지에 '정정'.

## 원칙
- 숫자·고유명사·영문 용어는 보고서 그대로. 계산한 값은 끝에 `(산출)`, 계산식은 `derived`.
- **기준일을 늘 함께**: 국내 기준일(`asOf`)과 역외·편입자산 기준일이 다르면 `asOfNote` 에 모두. 다른 자료(GP 리포트 등)로 보강했으면 그 기준일도.
- 보고서에 없는 칸은 `null`(화면에 '미기재') — 추정해서 채우지 않는다. 빠진 공시는 `gaps`, 보고서 안 수치가 서로 안 맞으면 `checks`.
- **이슈자산(`issues`) vs 펀드 단위 이슈(`flags`)**: 특정 자산·차주 한 건이면 issues, 포트폴리오 전체·차입·환헤지·환매·공시 수준이면 flags.
- 수준 `level`: high(손상·Non-accrual·MOIC<1.0x 큰 폭·구조조정 진행) / mid(실적 Plan 하회 지속·평가 급변·워치리스트 상위) / low(참고·GP 워치리스트 단순 편입).
  추이 `trend`: 악화·신규·유지·개선·비교불가(직전 기준일 대비 자산 실적·평가 방향). **분석 판단이며 GP 공식 등급이 아니다**(화면에 명시).
- `gp` = 보고서·GP 자료에 적힌 대응(없으면 null → '보고서상 GP 코멘트 없음'), `question` = LP 가 운용사에 확인할 질문(①②③).
- EQT 'Net Debt vs Plan': Above Plan = 계획보다 차입 10% 이상 적음(양호), Below Plan = 10% 이상 많음 — 라벨을 반대로 읽지 않게 괄호로 풀어 쓴다.
- 운용사·GP 자료에 Confidential 표기가 있어도 내부 앱(암호화)에는 요약을 둔다. 원문 문장·그림을 그대로 옮기지 않는다.

## 형식 (`reports-src/<id>.json`, id = 파일 이름: 영문 소문자·숫자·-)
```
{ "order": 1, "short": "약칭(12자 안팎)", "manager": "국내 운용사", "underlying": "피투자펀드 약칭 | 멀티에셋 N건",
  "fundName": "정식 펀드명", "structure": "feeder|multi", "asOf": "YYYY-MM-DD", "period": "3Q26", "asOfNote": "기준일 차이 설명|null",
  "fileName": "원본 PDF 이름|null", "updatedAt": "YYYY-MM-DD",
  "A": {off, gp, structure, strategy, target, incept, maturity},          // 식별
  "B": {commit, called, deploy, unfunded, recovered},                      // 약정·소진·회수
  "C": {nav, dnav, irr, tvpi, moic, dpi, dist, tnr},                       // 성과
  "D": {cos, firstlien, floating, lev, ebitda, cover, yield, sector},      // 포트폴리오 건전성
  "E": {na, wl}, "F": {redeem}, "G": {issue, resolution}, "H": {hedge, fwd},
  "I": {offFee, domFee}, "J": {person, lpa, org},                           // 부실·유동성·이슈·환헤지·보수·거버넌스
  "holdings": [{name, type, size, terms, asOf, level: ok|watch|concern, status}],   // 편입자산(멀티에셋·자산 카드가 있는 재간접)
  "nonaccrual": [{name, ind, principal, fv, pct, note}],
  "watchlist": [{name, ind, principal, pct, rating: 3|4|5|null, tag}],              // GP 공시 그대로(등급 없으면 null → 'W')
  "issues": [{asset, type: [..], level, trend, exposure, asOf, summary, metrics: [..], history: [{d, t}], gp, question, related}],
  "flags": [{level, title, target, detail, response, question}],
  "gaps": [..], "checks": [..], "derived": [..],
  "trend": { "dir": "악화|혼조|유지|개선|신규|비교불가", "note": "한 줄", "points": ["변동 요인", ..],
             "cols": [["bp", "기준가", "원"], ["gIrr", "AOP II Net IRR", "%"], ..],        // 펀드 한 장 표의 줄(키·이름·단위 %|x|건|원|억원|USD …)
             "q": [{ "q": "4Q25", "d": "국문 기준일|null", "off": "역외 기준일|null", "ev": "그 분기 주요 변화", "bp": 975.72, "gIrr": 11.0, .. }],
             "kb": { "asOf": "2026-10-31", "deploy": "43.13%", "nav": "…원", "xirr": 9.1, "moic": "1.11x", "dpi": "0.52x" } } }
// (선택) "qcmp": { "a": "2Q26", "b": "3Q26", "aD", "bD", "lead", "groups": [{ "t": "묶음", "rows": [{ "k": 항목, "a": 이전, "b": 이번, "c": 변화(산출), "n": 해석·출처(쪽), "tone": "better|worse|flat" }] }], "points": [..] }
//   = 펀드 한 장 '직전 분기 비교' 절(2026-12-18 추가, 사용자 요청: '37호 2분기·3분기 비교분석해서 반영'). 두 분기 보고서를 나란히 읽고 국내 펀드·역외 펀드·이슈자산·그 밖의 자산 순으로.
// reports-src/_head.json (선택) = { "trendSummary": { "asOf", "lead", "points": [..], "missing": [..] } }
```
- `trend.q[].q` = **국문 운용보고서 기준 분기**('4Q25'·'1Q26' … 또는 '26.10말'). 역외 수치가 한 분기 늦으면 `off` 에 그 기준일. 보고서가 없는 분기는 `{q, d: null, ev: '… 확인 안 됨'}` 처럼 빈 줄로 남긴다.
- 펀드를 가로질러 비교하는 표준 키: `gIrr` 역외 IRR·수익률 · `gMul` 역외 배수 · `dIrr` 국내 수익률 · `bp` 기준가 · `called` 소진율(%) · `wl` Watchlist(건). 그 밖의 키(`nav`·`abp` 수정기준가·`nps` 주당 NAV·`itd`·`qret`·`tmc` 등)는 펀드 한 장 표에만.
  같은 키라도 펀드마다 정의가 다르면(ADS 1Y Net Return·EQT VI Gross IRR 등) `cols` 의 이름에 그대로 적는다 — 화면이 펀드 이름 아래에 보여 준다.
- 값은 보고서 그대로(숫자 칸은 숫자). 계산값은 `ev`·`points` 에 '(산출)'. `dir` 은 분석 판단(직전 분기 대비 펀드 성과·건전성 방향)이며 GP 등급이 아니다.
- `issues` 가 비어 있으면 화면이 nonaccrual(중간)·watchlist(참고)·holdings 의 watch/concern 에서 기본값으로 채운다. 명시한 issues 가 있으면 holdings 는 안 옮긴다.
- 펀드를 가로질러 **같은 자산은 한 줄**(이름을 소문자·기호 제거·끝의 Inc/LLC/Ltd/Corp 제거로 맞춤) — 여러 펀드면 '공통'. 같은 차주는 펀드마다 같은 표기로.
- 화면: 맨 위 펀드 줄(전체 | 펀드 하나씩). 전체 = 요약(지표 카드·먼저 볼 것·펀드 카드·주요 이슈자산) / 이슈자산(펀드별 묶음 기본·수준순, 수준·추이·펀드 필터, GP 공시 원장) / 비교표(PC 표, 휴대폰 A~J 접이식) / 공시·확인.
  펀드 하나 = 그 펀드 한 쪽: 부실·Watchlist 줄(E.na·E.wl + Non-accrual·이슈 수준 건수) → 핵심 지표 → 이슈자산 → 펀드 이슈 → 편입자산 → GP 공시 → A~J → 공시 누락·확인, 바로가기 줄·이전/다음 펀드.
- `E.na` 는 '부실자산 있나?'에 한 줄로 답하게: 있으면 건수·자산, 없으면 '없음 — 근거'(Equity 펀드는 원가 하회 자산 수 등).
- 점검용 가상 데이터: `tests/reports-fixture.json`(가상만).
