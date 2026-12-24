#!/usr/bin/env python3
"""라인업 엑셀에 확인된 변경을 넣고 기준일을 바꾼다(매일 갱신용).

    python3 scripts/lineup_apply.py <in.xlsx> <changes.json> <out.xlsx>

changes.json = {"asof": "2026.12.14",
                "funds": {"22": {"details": "…"}, …},   # 펀드 번호 → 칸 키(lineup_build.py 와 같은 이름) → 새 글자
                "touch": [41]}                           # 글자는 그대로, 최종 수정일만 바꿀 펀드
- 고친 펀드·touch 펀드의 R열 최종 수정일 = asof('YY.MM.DD). 모든 시트 B3 '기준일: YYYY.MM.DD' = asof, 메인 B2 제목의 '(YYYY.MM)' = asof 달.
- '마케팅 라인업' 시트(LP용 PDF·앱 A4 인쇄의 원본, 2026-12-24~)는 기준일·제목 달만 바꾼다. 주요 내용은 글이 달라 자동으로 못 옮기므로
  메인에서 고친 펀드를 끝에 '마케팅 라인업 시트도 고칠 펀드'로 알려 준다 → 같은 사실로 손으로 맞춘다.
- 'A4 인쇄' 시트는 '마케팅 라인업' 시트가 없는 예전 파일에서만 메인 시트에서 다시 만든다(lineup_a4.rebuild, 2026-12-18).
- 그 뒤 LibreOffice 로 다시 계산(/mnt/skills/public/xlsx/scripts/recalc.py 가 있으면)하고, 글꼴을 전부 맑은 고딕으로 맞춘다.
- 바뀐 칸은 '전 → 후'로 출력한다(대화 보고·변경 이력에 그대로 쓴다).
"""
import sys, os, re, json, zipfile, subprocess
import openpyxl

SRC, CH, OUT = sys.argv[1:4]
C = json.load(open(CH))
KEYS = ['no', 'fund', 'gp', 'ac', 'type', 'strategy', 'target', 'geo', 'structure', 'size',
        'ret', 'status', 'timeline', 'overview', 'details', 'track', 'lastmod']
COL = {k: 2 + i for i, k in enumerate(KEYS)}
y, m, d = C['asof'].split('.')
LM = f"'{y[2:]}.{m}.{d}"

wb = openpyxl.load_workbook(SRC, rich_text=True)      # 칸 안의 굵은 글자(마케팅 라인업·메인 개요)를 잃지 않게
ws = wb.worksheets[0]
rows = {ws.cell(r, 2).value: r for r in range(6, ws.max_row + 1) if isinstance(ws.cell(r, 2).value, int)}
log = []
for no, kv in C.get('funds', {}).items():
    r = rows[int(no)]
    name = str(ws.cell(r, 3).value).split('\n')[0]
    for k, v in kv.items():
        old = ws.cell(r, COL[k]).value
        if old != v:
            ws.cell(r, COL[k]).value = v
            log.append(f'No.{no} {name} | {k} | {old} → {v}')
    ws.cell(r, COL['lastmod']).value = LM
for no in C.get('touch', []):
    ws.cell(rows[int(no)], COL['lastmod']).value = LM
for w in wb.worksheets:
    v = w['B3'].value
    if isinstance(v, str) and '기준일:' in v:
        w['B3'].value = re.sub(r'기준일: \d{4}\.\d{2}\.\d{2}', f'기준일: {C["asof"]}', v)
t = ws['B2'].value
if isinstance(t, str):
    ws['B2'].value = re.sub(r'\(\d{4}\.\d{2}\)', f'({y}.{m})', t)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
MK = '마케팅 라인업'
if MK in wb.sheetnames:                               # LP용 PDF 원본 — 제목 달·기준일만
    for row in wb[MK]['B2:N3']:
        for c in row:
            if isinstance(c.value, str):
                c.value = re.sub(r'기준일: \d{4}\.\d{2}\.\d{2}', f'기준일: {C["asof"]}', re.sub(r'\(\d{4}\.\d{2}\)', f'({y}.{m})', c.value))
else:
    import lineup_a4                                  # 예전 파일: 'A4 인쇄' 시트를 메인 시트에서 다시 만든다
    lineup_a4.rebuild(wb)
wb.save(OUT)

rc = '/mnt/skills/public/xlsx/scripts/recalc.py'
if os.path.exists(rc):
    r = subprocess.run([sys.executable, rc, OUT, '150'], capture_output=True, text=True, timeout=300)
    if '"total_errors": 0' not in r.stdout:
        sys.exit('다시 계산 오류: ' + r.stdout[-400:])

tmp = OUT + '.tmp'                                    # 글꼴 → 맑은 고딕 (LibreOffice 가 바꾼 것까지)
with zipfile.ZipFile(OUT) as zi, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zo:
    for it in zi.infolist():
        b = zi.read(it.filename)
        if it.filename in ('xl/styles.xml', 'xl/sharedStrings.xml') or it.filename.startswith('xl/worksheets/'):
            b = re.sub(r'(<(?:\w+:)?(?:name|rFont) val=")[^"]*(")', r'\1맑은 고딕\2', b.decode('utf-8')).encode('utf-8')
        zo.writestr(it, b)
os.replace(tmp, OUT)
print(f'기준일 {C["asof"]} · 바뀐 칸 {len(log)}개')
print('\n'.join(log))
if log and MK in wb.sheetnames:
    print(f"'{MK}' 시트도 고칠 펀드(같은 사실로): No." + ', '.join(sorted({l.split()[0][3:] for l in log}, key=int)))
