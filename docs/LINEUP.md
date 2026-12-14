# 라인업 탭 — 데이터 형식과 갱신 순서

해외대체 펀드 라인업 엑셀(`KB_Securities_Offshore_Fund_Line-Up_YYMM.xlsx`, 고객 제공용)의 메인 시트 'Fund Line-up (전체 라인업)'을
휴대폰·PC에서 자산군·모집 상태·검색으로 찾아보는 읽기 전용 화면이다.
데이터는 암호문 `lineup.enc.json` 하나(미팅노트와 같은 비밀번호·salt). 평문(엑셀·lineup.json)은 스크래치패드에만.

## 갱신 순서 ("라인업 업데이트해서 앱에 반영해줘")
1. 엑셀을 먼저 최신화한다(사용자 스킬 `kb-fund-lineup-update`: IM 우선·셀 단위 출처·불확실 값 공란·독립 재검증·맑은 고딕).
   펀드를 고치면 R열 '최종 수정일'도 그날로 바꾼다 — 앱의 '최근 수정' 단추가 이 날짜로 이번에 바뀐 펀드를 고른다.
2. `python3 scripts/lineup_build.py <라인업.xlsx> <SP>/lineup.json`
   — 번호 연속·자산군·상태 값·최종 수정일 형식('YY.MM.DD)·기준일(B3 '기준일: YYYY.MM.DD')을 확인하고 어긋나면 멈춘다.
3. `node scripts/vault.mjs encrypt <SP>/lineup.json lineup.enc.json --salt-from data.enc.json`
4. `git status` 로 lineup.enc.json 만 → 커밋(`lineup: 라인업 MM/DD 기준`, 펀드명·수치 쓰지 말 것) → push. 평문 삭제.

## 매일 07:00 갱신 (사용자 요청 2026-12-14)
- 매일 아침 7시(KST) 이 대화로 예약된 작업이 라인업을 최신화한다: 기준일(B3) = 그날, 바뀐 펀드만 R열 최종 수정일 갱신,
  변동 내용(펀드·칸·전→후·출처)은 대화 본문에 보고. 작업이 끝나면 다음 날 07:00 을 다시 예약한다.
- 확인된 변경 넣기: `python3 scripts/lineup_apply.py <in.xlsx> <changes.json> <out.xlsx>` — 칸 글자·R열 최종 수정일·모든 시트 B3 기준일·제목 달을 바꾸고
  LibreOffice 로 다시 계산한 뒤 글꼴을 맑은 고딕으로 맞춘다. 출력된 '전 → 후' 줄을 대화 보고와 변경 이력(Project 문서 claude/lineup_changelog.md)에 쓴다.
  펀드를 빼는 일(사용자 요청)은 행 삭제라 LibreOffice UNO 로 메인·자산군별·A4 인쇄 시트의 해당 행을 함께 지우고 번호를 당긴다.
- LP 제공용 PDF: `python3 scripts/lineup_pdf.py <라인업.xlsx> <out.pdf> [--font-dir <Pretendard otf>]` — A4 세로(사용자 요청 2026-12-14),
  ① 제목·기준일 + 자산군별 현황 표(펀드 수·모집 상태별 수·주요 전략) ② 펀드 목록 표(No·펀드명·운용사·투자유형·모집 상태, 자산군 묶음 줄)
  ③ 펀드별 상세(새 쪽부터) = 펀드마다 항목/내용 4열 표(쪽을 넘기지 않음): 번호·펀드명 | 모집 상태 → 운용사·투자유형 / 전략·투자대상 / 지역·구조 / 목표규모·목표수익률 → 모집 일정·개요·주요 실적(한 줄 전체). 빈 칸은 '-'.
  디자인(사용자 요청 2026-12-14 'AI 티 안 나게' → '색 표시 없애고 표로 가독성 좋게'): 표지·타일·알약·색 네모 없음. 머리 아래 노랑 줄 하나,
  표 = KB 회색 윗선 · 옅은 바탕 머리/항목 칸(`--head`) · 가는 선. 모집 상태는 글자만.
  운용사는 짧은 이름(사용자 요청 2026-12-14: Apollo·Ares·Carlyle·OHA 등 — `lineup_pdf.GP_SHORT`, 없으면 법인 꼬리를 뗌). 엑셀·앱의 운용사 칸은 그대로.
  내용은 엑셀 'A4 인쇄' 시트와 같은 칸만(비고·최종 수정일 제외). PDF 는 평문 — 저장소에 두지 않는다.

## 형식 (`lineup.json`, kind "lineup")
```
{ "kind": "lineup", "v": 1, "generatedAt": "YYYY-MM-DD HH:MM", "asof": "YYYY-MM-DD", "title": "B2 제목", "source": "엑셀 파일 이름",
  "acs": ["Private Equity", "Private Credit", "Real Estate", "Infrastructure", "Aviation", "Multi-Asset"],   // 펀드가 있는 자산군만, 엑셀 순서
  "notice": ["※ …"],                                                                                      // 표 아래 각주
  "funds": [{ "no", "fund", "note?", "gp", "ac", "type", "strategy", "target", "geo", "structure", "size", "ret",
              "status", "timeline", "overview", "details", "track", "lastmod": "'YY.MM.DD", "lm": "YYYY-MM-DD" }] }
```
- 셀 글자는 그대로(빈 칸은 '-'). 펀드명 셀의 둘째 줄이 '※ …'·'舊 …'이면 `note`, 그 밖의 줄바꿈은 공백으로 이어 붙인다.
- 상태 값: 모집 중 / 상시 모집 / 모집 예정 / 모집 완료 / '-'.

## 화면 (`lineup.js`·`lineup.css`)
- 지표 카드(전체·모집 중·상시 모집·모집 완료, `Dash.blocks`) → 검색(여러 단어 모두 포함, `<mark>` 표시)·상태 선택·'최근 수정'(가장 최근 수정일에서 6일 안 — 지난주 갱신분은 빠짐)
  → 자산군 단추 → 자산군별 목록. **모든 칸을 누르지 않고 바로 보여준다**(사용자 요청 2026-11-17: 펼치기 없이). 본문 폭 1700px 이상(넓은 PC)은 엑셀처럼
  한 줄 = 펀드 하나(머리줄 + 13열), 그보다 좁으면 카드(이름·운용사 | 상태·수정일 머리, 목표규모·목표수익률·모집 일정 먼저, 라벨 위·값 아래). 폭 판단은 컨테이너 쿼리(`#luBody`).
  통합 검색에서 고르면 그 펀드로 이동해 잠깐 노랗게 표시(`Lineup.open(no)`).
- 고른 자산군은 이 기기에 기억(`kbnote-lac`). 점검용 가상 데이터: `tests/lineup-fixture.json`(가상만).
