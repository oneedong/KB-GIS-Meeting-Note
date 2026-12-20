# 판매·라인업 펀드 기사 (`fundnews.enc.json`)

사용자 요청(2026-12-20): "이거 우리 부서에서 판매한 펀드인데, 이런것도 앱에다가 반영해줘 이런 기사 있으면 잘 모르겠으면 그냥 반영하지 말고 /
마켓앱에 있는 기사가 우리 부서가 판매한 펀드와 연관이 있다면 KB GIS App (DM) 앱에다가도 반영해줘".

- 기사 출처 = 자매 앱 KB GIS Market(`oneedong/KB-GIS-App`)의 `news.json` + `bodies/<id>.json`(공개 저장소, 이미 모은 기사).
  Market 이 못 모은 기사는 Market 저장소 `extra-urls.json`(주소 목록)에 넣으면 다음 수집 회차에 일반 기사로 들어온다.
- 펀드 목록 = 대시보드 약정내역(2022~현재 `cm`·2010~2021 `hi`, 판매 펀드) + 라인업(`lineup.enc.json`). 펀드·기관 이름은 암호문에만 —
  `scripts/fundnews.mjs` 에는 맞추는 규칙과 일반 운용사 한글 표기(`GP_KO`)만 둔다.
- 데이터는 암호문 `fundnews.enc.json` 하나(미팅노트와 같은 비밀번호·salt). 후보·검토·평문(`fn-cand.json`·`fn-ok.json`·`fundnews.json`)은 스크래치패드에만.

## 맞추는 규칙 (`scripts/fundnews.mjs`, 점검 `--selftest`)
운용사 이름(영문·한글 표기)이 기사에 있어야 하고, 그 펀드를 가리키는 표시가 운용사 가까이에 있어야 한다.
- A: 약칭(`IPF VIII-B` 꼴 — 운용사 근처, 5자 이상이면 기사 어디든) · 이름 본체(`Infrastructure Partners Fund VIII`, 끝이 그 펀드 번호) · 이름 고유 낱말 전부 + 번호(낱말 바로 뒤 60자 안).
- B: 운용사 바로 뒤 40자 안의 호수(`아크라이트 8호`·`EQT Infrastructure VI`) — 사이 영문 낱말이 모두 그 펀드 이름 안의 낱말이고, 그 운용사에 같은 호수 펀드(판매·라인업 양쪽에 같은 펀드면 하나로 셈)가 하나뿐일 때만.
- 다른 운용사의 같은 호수(`CVC … Fund VII` 옆 Blackstone), 다른 시리즈(`Strategic Partners X` ≠ IX), 금액 숫자는 맞추지 않는다.

## 검토 — 잘 모르겠으면 넣지 않는다
후보마다 제목·근거 문장(필요하면 Market `bodies/<id>.json` 본문)을 읽고 **같은 펀드가 확실할 때만** 고른다.
- 넣음: 그 펀드의 모집·클로징·출자약정, 그 펀드 이름으로 한 투자·매각(기사에 펀드 이름이 행위 주체로 나옴).
- 뺌: 같은 운용사의 다른 전략·다른 시리즈(예: 운용사·호수는 같아도 '선순위 다이렉트 렌딩 3호' ≠ 'Special Situations III'), 채용 공고·뉴스레터 모음 페이지의 예고 문장,
  운용사·호수만 같고 전략이 안 맞거나 확인이 안 되는 것. 한글 기사의 B 등급은 전략·자산군까지 맞는지 꼭 본다.

## 갱신 순서 (<SP> = 스크래치패드)
1. 두 저장소 최신으로: 이 저장소 `git fetch origin && git rebase origin/main`, Market 저장소 `git pull`.
2. 풀기: `node scripts/vault.mjs decrypt dash.enc.json <SP>/dash.json` · `lineup.enc.json <SP>/lineup.json` · (있으면) `fundnews.enc.json <SP>/fundnews.json`
3. 후보: `node scripts/fundnews.mjs cand <Market 폴더> <SP>/dash.json <SP>/lineup.json <SP>/fn-cand.json --days 45 --seen <SP>/fundnews.json`
   (`--seen` = 이미 넣은 기사·펀드는 다시 안 나옴)
4. 검토(위 기준) → 고른 후보의 `cid` 만 `<SP>/fn-ok.json` = `["기사id|펀드키", …]`. 하나도 없으면 여기서 끝(커밋 없음).
5. `node scripts/fundnews.mjs apply <SP>/fn-cand.json <SP>/fn-ok.json <SP>/fundnews.json(없으면 -) <SP>/fundnews.new.json`
6. `node scripts/vault.mjs encrypt <SP>/fundnews.new.json fundnews.enc.json --salt-from data.enc.json`(비밀번호는 `MEETING_DB_PASSWORD` 로만)
7. `git status` 로 `fundnews.enc.json` 만 → 커밋 `data: 판매 펀드 기사 연동 MM/DD`(펀드명·기관명·숫자 쓰지 않음) → push → App check 성공 → 평문 전부 삭제.

## 화면 (`lineup.js`)
- 라인업 탭 위 '판매·라인업 펀드 기사': 최근 4건 + 더 보기. 줄 = 날짜·제목(영문 기사는 Market 번역 제목)·매체·근거 문장, 누르면 기사 원문(새 창, http(s) 주소만).
  줄 아래 표시: '판매 · 운용사 약칭'(약정내역 펀드) / '라인업 · 약칭'(누르면 그 펀드 연동 서랍).
- 펀드 연동 서랍(#luDd) '관련 기사': 라인업 번호로 맞은 기사 + 그 펀드에 연동된 약정내역 행(운용사|약칭)으로 맞은 판매 펀드 기사. 서랍 단추 요약에 '기사 N건'.
- 파일이 없거나 못 열면 목록을 숨긴다. smoke '펀드 기사:'·'연동 서랍: 약정내역 행으로 맞은 판매 펀드 기사'(가상 `tests/fundnews-fixture.json`).

## 예약 작업
KB GIS Market 대화(이 기능을 만든 대화)의 예약 작업 '판매 펀드 기사 → DM 앱'(평일 1회)이 위 갱신 순서를 돈다. 넣을 기사가 없으면 조용히 끝.
