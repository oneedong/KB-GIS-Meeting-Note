#!/usr/bin/env python3
"""해외대체 펀드 라인업 엑셀 → 앱 '라인업' 탭용 평문 JSON (저장소 밖에 둘 것).

    python3 scripts/lineup_build.py <KB_Securities_Offshore_Fund_Line-Up_YYMM.xlsx> <SP>/lineup.json

- 첫 시트(Fund Line-up (전체 라인업))의 B~R열을 펀드 하나씩 옮긴다. 셀 글자는 그대로(줄바꿈 포함), 고치지 않는다.
- 기준일은 B3 머리글의 '기준일: YYYY.MM.DD', 각주는 표 아래 '※' 줄.
- 펀드 수·번호 연속·자산군·최종 수정일 형식을 확인하고, 어긋나면 멈춘다.
- 평문 JSON은 커밋하지 않는다. 암호화: node scripts/vault.mjs encrypt <SP>/lineup.json lineup.enc.json --salt-from data.enc.json
- 환경변수 MEETING_DB_PASSWORD 가 있으면 끝에 scripts/lineup_diff.mjs 를 불러 직전 갱신과 칸 단위로 비교한 결과(chg·nw·diff — 앱 '이번 갱신 변동')를
  같은 파일에 넣는다(사용자 요청 2026-12-21). 비교에 실패해도 라인업 파일은 그대로 쓸 수 있다(변동 표시만 빠짐).
- '마케팅 라인업' 시트(LP용 PDF 의 원본, 2026-12-24)를 칸 나눔 그대로 funds[].mk 와 mks 에 옮긴다 — 앱 'A4 인쇄'가 이 시트 모양으로 그린다.
  이 시트가 없는 예전 파일이면 멈춘다(옛 파일로 앱을 덮어쓰지 않게). 그래도 넣으려면 --no-mk.
필요: openpyxl
"""
import sys, re, json, datetime, os, subprocess
import openpyxl

ARGS = [a for a in sys.argv[1:] if a != '--no-mk']
NO_MK = '--no-mk' in sys.argv
SRC, OUT = ARGS[0], ARGS[1]
KEYS = ['no', 'fund', 'gp', 'ac', 'type', 'strategy', 'target', 'geo', 'structure', 'size',
        'ret', 'status', 'timeline', 'overview', 'details', 'track', 'lastmod']   # B..R
ACS = ['Private Equity', 'Private Credit', 'Real Estate', 'Infrastructure', 'Aviation', 'Multi-Asset']
STATUS = {'모집 중', '상시 모집', '모집 예정', '모집 완료', '-'}

wb = openpyxl.load_workbook(SRC)
ws = wb.worksheets[0]

def txt(v):
    if v is None:
        return '-'
    s = str(v).strip()
    return s if s else '-'

asof = None
m = re.search(r'기준일:\s*(\d{4})\.(\d{2})\.(\d{2})', str(ws['B3'].value or ''))
if m:
    asof = f'{m[1]}-{m[2]}-{m[3]}'
title = str(ws['B2'].value or '').strip()

funds, notice, errs = [], [], []
for r in range(1, ws.max_row + 1):
    b = ws.cell(r, 2).value
    if isinstance(b, str) and b.strip().startswith('※'):
        notice.append(b.strip())
        continue
    if not isinstance(b, int):
        continue
    d = {k: txt(ws.cell(r, 2 + i).value) for i, k in enumerate(KEYS)}
    d['no'] = b
    # 펀드명 셀 2번째 줄이 '※ …'·'舊 …' 이면 보조 설명(note), 아니면 이름의 일부(줄바꿈만 공백으로)
    lines = [x.strip() for x in d['fund'].split('\n') if x.strip()]
    name, note = [], []
    for x in lines:
        (note if (name and x[:1] in ('※', '舊')) else name).append(x)
    d['fund'] = ' '.join(name)
    if note:
        d['note'] = ' '.join(note)
    if d['ac'] not in ACS:
        errs.append(f"No.{b} 자산군 '{d['ac']}'")
    if d['status'] not in STATUS:
        errs.append(f"No.{b} 상태 '{d['status']}'")
    lm = re.fullmatch(r"'(\d{2})\.(\d{2})\.(\d{2})", d['lastmod'])
    d['lm'] = f'20{lm[1]}-{lm[2]}-{lm[3]}' if lm else None
    if not lm:
        errs.append(f"No.{b} 최종 수정일 '{d['lastmod']}'")
    funds.append(d)

# ── '마케팅 라인업' 시트 → 앱 'A4 인쇄' (칸 나눔·글자 그대로) ─────────────────────────────
# 펀드 한 묶음: B 번호 | C 펀드명\n한 줄 설명 | D 운용사 | E 상태 | F~N 주요 내용(이름표·값·성과 표 — 병합한 칸).
#   mk = { d: 한 줄 설명, g: 운용사(짧은 이름), r: [ 줄: [ [차지하는 열 수(F~N 9열 중), 꼴, 글자, 줄 수?], … ], … ] }
#   꼴 = l 이름표(F2F1EF) · h 표 머리(F7F6F3) · n 작은 주석(7.5pt) · c 가운데 · t 왼쪽
def market(wb):
    ws = next((w for w in wb.worksheets if w.title == '마케팅 라인업'), None)
    if ws is None:
        return None
    span, inner = {}, set()
    for m in ws.merged_cells.ranges:
        span[(m.min_row, m.min_col)] = (m.max_row - m.min_row + 1, m.max_col - m.min_col + 1)
        inner.update((r, c) for r in range(m.min_row, m.max_row + 1) for c in range(m.min_col, m.max_col + 1) if (r, c) != (m.min_row, m.min_col))
    def kind(x):
        bg = x.fill.fgColor.rgb if x.fill.fill_type else ''
        if str(bg).endswith('F2F1EF'): return 'l'
        if str(bg).endswith('F7F6F3'): return 'h'
        if x.font.sz and x.font.sz < 8: return 'n'
        return 'c' if x.alignment.horizontal == 'center' else 't'
    blocks, bands, notes, cur = {}, {}, [], None
    for r in range(1, ws.max_row + 1):
        b = ws.cell(r, 2).value
        b = '' if b is None else str(b).strip()
        if b.isdigit():
            name, _, desc = txt(ws.cell(r, 3).value).partition('\n')
            cur = {'fund': name.strip(), 'd': desc.strip(), 'g': txt(ws.cell(r, 4).value), 'st': txt(ws.cell(r, 5).value), 'r': []}
            blocks[int(b)] = cur
        elif b:
            cur = None
            if b.startswith('■'):
                lab = re.sub(r'\s*·\s*\d+개 펀드\s*$', '', b.lstrip('■')).strip()
                bands[next((a for a in ACS if lab.startswith(a)), lab)] = lab
            elif b.startswith('※'):
                notes.append(b)
        if cur is None:
            continue
        row = []
        for c in range(6, 15):
            if (r, c) in inner:
                continue
            x = ws.cell(r, c)
            rs, cs = span.get((r, c), (1, 1))
            row.append([cs, kind(x), '' if x.value is None else str(x.value).strip()] + ([rs] if rs > 1 else []))
        if any(c[2] for c in row):
            cur['r'].append(row)
    head = [str(c.value).strip() for r in (2, 3) for c in ws[r] if c.value]   # 제목 줄(로고 오른쪽 칸이라 열은 정해 두지 않음)
    return {'title': next((h for h in head if '기준일' not in h), ''), 'bands': bands, 'notice': notes, 'blocks': blocks}

mks = market(wb)
if mks is None and not NO_MK:
    errs.append("'마케팅 라인업' 시트가 없음 — 2026-12-24 이전 파일입니다. 프로젝트의 최신 파일로 다시 하세요(그래도 넣으려면 --no-mk)")
if mks:
    one = lambda s: re.sub(r'\s+', '', s)
    for f in funds:
        k = mks['blocks'].pop(f['no'], None)
        if not k:
            errs.append(f"No.{f['no']} 가 마케팅 라인업 시트에 없음")
        elif one(k['fund']) != one(f['fund']):
            errs.append(f"No.{f['no']} 펀드명이 시트마다 다름: '{f['fund']}' / '{k['fund']}'")
        elif k['st'] != f['status']:
            errs.append(f"No.{f['no']} 상태가 시트마다 다름: '{f['status']}' / '{k['st']}'")
        elif any(sum(c[0] for c in r) not in (8, 9) for r in k['r']):
            errs.append(f"No.{f['no']} 마케팅 라인업 칸 나눔이 F~N 9열과 다름")
        else:
            f['mk'] = {'d': k['d'], 'g': k['g'], 'r': k['r']}
    if mks['blocks']:
        errs.append(f"마케팅 라인업 시트에만 있는 번호: {sorted(mks['blocks'])}")
    del mks['blocks']

nos = [f['no'] for f in funds]
if nos != list(range(1, len(funds) + 1)):
    errs.append(f'번호가 1부터 연속이 아님: {nos}')
if not asof:
    errs.append('B3 에서 기준일을 찾지 못함')
if errs:
    sys.exit('멈춤 — ' + ' / '.join(errs))

out = {
    'kind': 'lineup', 'v': 1,
    'generatedAt': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%Y-%m-%d %H:%M'),
    'asof': asof, 'title': title, 'source': SRC.rsplit('/', 1)[-1],
    'acs': [a for a in ACS if any(f['ac'] == a for f in funds)],
    'notice': notice, 'funds': funds,
}
if mks:
    out['mks'] = mks
json.dump(out, open(OUT, 'w'), ensure_ascii=False, indent=1)
cnt = {a: sum(f['ac'] == a for f in funds) for a in out['acs']}
print(f'라인업 {len(funds)}개 펀드 · 기준일 {asof} · ' + ' · '.join(f'{a} {n}' for a, n in cnt.items()))
if os.environ.get('MEETING_DB_PASSWORD'):
    diff = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lineup_diff.mjs')
    r = subprocess.run(['node', diff, OUT])
    if r.returncode:
        print('경고 — 직전 갱신과 비교하지 못했습니다(앱의 이번 갱신 변동 표시만 빠짐). scripts/lineup_diff.mjs 를 따로 돌려 보세요.')
else:
    print('MEETING_DB_PASSWORD 가 없어 직전 갱신과 비교하지 않았습니다 — 암호화 전에 node scripts/lineup_diff.mjs <lineup.json>')
