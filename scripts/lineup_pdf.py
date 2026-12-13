#!/usr/bin/env python3
"""해외대체 펀드 라인업 엑셀 → LP 제공용 PDF (A4 가로, KB 톤의 깔끔한 표).

    python3 scripts/lineup_pdf.py <KB_Securities_Offshore_Fund_Line-Up_YYMM.xlsx> <out.pdf> [--font-dir <Pretendard otf 폴더>]

- 내용은 엑셀 'A4 인쇄' 시트와 같은 칸만: 전략·투자대상·지역·구조·목표규모·목표수익률·개요·실적 + 모집 상태·일정
  (비고·최종 수정일 같은 내부용 칸은 넣지 않는다). 셀 글자는 그대로, 빈 칸('-')은 줄째 뺀다.
- 1쪽 = 요약(자산군별 펀드 수·주요 전략·모집 상태), 2쪽부터 자산군별 목록. 머리·꼬리(기준일·쪽 번호)는 매 쪽.
- 글꼴: Pretendard(없으면 Noto Sans CJK KR). --font-dir 에 Pretendard-*.otf 가 있으면 ~/.fonts 로 복사해 쓴다
  (npm pack pretendard 로 받을 수 있음). PDF 는 평문 — 저장소에 두지 않는다.
필요: openpyxl, playwright(chromium)
"""
import sys, re, os, html, shutil, glob, subprocess, datetime
import openpyxl

args = sys.argv[1:]
font_dir = None
if '--font-dir' in args:
    i = args.index('--font-dir'); font_dir = args[i + 1]; del args[i:i + 2]
SRC, OUT = args[0], args[1]

if font_dir:
    os.makedirs(os.path.expanduser('~/.fonts'), exist_ok=True)
    for f in glob.glob(os.path.join(font_dir, 'Pretendard-*.otf')):
        dst = os.path.join(os.path.expanduser('~/.fonts'), os.path.basename(f))
        if not os.path.exists(dst): shutil.copy(f, dst)
    subprocess.run(['fc-cache', '-f'], capture_output=True)

KEYS = ['no', 'fund', 'gp', 'ac', 'type', 'strategy', 'target', 'geo', 'structure', 'size',
        'ret', 'status', 'timeline', 'overview', 'details', 'track', 'lastmod']
ACS = ['Private Equity', 'Private Credit', 'Real Estate', 'Infrastructure', 'Aviation', 'Multi-Asset']
TONE = {'모집 중': 'go', '상시 모집': 'ever', '모집 예정': 'soon', '모집 완료': 'done'}

wb = openpyxl.load_workbook(SRC, data_only=True)
ws = wb.worksheets[0]
wf = openpyxl.load_workbook(SRC).worksheets[0]          # 기준일은 수식 글자(B3)에서
m = re.search(r'기준일:\s*(\d{4})\.(\d{2})\.(\d{2})', str(wf['B3'].value or ''))
if not m: sys.exit('B3 에서 기준일을 찾지 못함')
ASOF = f'{m[1]}.{m[2]}.{m[3]}'

def t(v):
    s = '' if v is None else str(v).strip()
    return '' if s in ('', '-') else s

funds, notes = [], []
for r in range(1, ws.max_row + 1):
    b = ws.cell(r, 2).value
    if isinstance(b, str) and b.strip().startswith('※'): notes.append(b.strip()); continue
    if not isinstance(b, int): continue
    d = {k: ws.cell(r, 2 + i).value for i, k in enumerate(KEYS)}
    lines = [x.strip() for x in str(d['fund']).split('\n') if x.strip()]
    name, note = [], []
    for x in lines: (note if (name and x[:1] in ('※', '舊')) else name).append(x)
    d['fund'], d['note'] = ' '.join(name), ' '.join(note)
    funds.append(d)
nos = [f['no'] for f in funds]
if nos != list(range(1, len(funds) + 1)): sys.exit(f'번호가 연속이 아님: {nos}')

# 요약 시트(By Asset Class): 자산군별 주요 전략
strat = {}
s2 = wb.worksheets[1]
for r in range(1, s2.max_row + 1):
    a, s = s2.cell(r, 2).value, s2.cell(r, 3).value
    if isinstance(a, str):
        key = 'Multi-Asset' if a.startswith('Multi-Asset') else a
        if key in ACS and s: strat[key] = str(s)

E = lambda s: html.escape(str(s)).replace('\n', '<br>')
acs = [a for a in ACS if any(f['ac'] == a for f in funds)]
gps = len({f['gp'] for f in funds})
cnt = lambda pred: sum(1 for f in funds if pred(f))

def tile(a):
    fs = [f for f in funds if f['ac'] == a]
    st = [(s, sum(1 for f in fs if f['status'] == s)) for s in TONE]
    chips = ''.join(f'<span class="chip {TONE[s]}">{s} {n}</span>' for s, n in st if n)
    return (f'<div class="tile"><div class="tn">{E(a)}</div><div class="tc">{len(fs)}<small>개 펀드</small></div>'
            f'<div class="ts">{E(strat.get(a, ""))}</div><div class="tchips">{chips}</div></div>')

def kv(label, val):
    return f'<div class="kv"><span class="k">{label}</span><span class="v">{E(val)}</span></div>' if t(val) else ''

def row(f):
    pill = f'<span class="pill {TONE.get(f["status"], "")}">{E(f["status"])}</span>' if t(f['status']) else '<span class="na">-</span>'
    typ = f'<span class="tag">{E(f["type"])}</span>' if t(f['type']) else ''
    note = f'<div class="fnote">{E(f["note"])}</div>' if f['note'] else ''
    c3 = kv('전략', f['strategy']) + kv('투자대상', f['target']) + kv('지역', f['geo']) + kv('구조', f['structure'])
    c4 = kv('목표규모', f['size']) + kv('목표수익률', f['ret'])
    c5 = (f'<div class="ov">{E(f["overview"])}</div>' if t(f['overview']) else '') + \
         (f'<div class="tr"><span class="k">실적</span>{E(f["track"])}</div>' if t(f['track']) else '')
    tl = f'<div class="tl">{E(f["timeline"])}</div>' if t(f['timeline']) else ''
    return (f'<tr><td class="no">{f["no"]}</td>'
            f'<td class="fd"><div class="fn">{E(f["fund"])}</div>{note}<div class="gp">{E(f["gp"])}</div>{typ}</td>'
            f'<td>{c3 or "<span class=na>-</span>"}</td><td>{c4 or "<span class=na>-</span>"}</td>'
            f'<td>{c5 or "<span class=na>-</span>"}</td><td class="st">{pill}{tl}</td></tr>')

THEAD = ('<thead><tr><th class="no">No</th><th>펀드 / 운용사</th><th>전략 · 투자대상 · 지역 · 구조</th>'
         '<th>목표규모 · 목표수익률</th><th>개요 · 실적</th><th>모집 상태 · 일정</th></tr></thead>')
sections = ''.join(
    f'<section class="sec"><h2><span class="bar"></span>{E(a)}<small>{cnt(lambda f, a=a: f["ac"] == a)}개 펀드</small></h2>'
    f'<table class="lt"><colgroup><col style="width:7mm"><col style="width:47mm"><col style="width:63mm">'
    f'<col style="width:44mm"><col style="width:78mm"><col style="width:34mm"></colgroup>{THEAD}<tbody>'
    + ''.join(row(f) for f in funds if f['ac'] == a) + '</tbody></table></section>' for a in acs)

legend = ''.join(f'<span class="pill {v}">{k}</span>' for k, v in TONE.items())
HTML = f'''<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@page {{ size: A4 landscape; margin: 17mm 12mm 13mm 12mm; }}
:root {{ --y:#FFBC00; --ink:#26221D; --mut:#6E665B; --line:#E4DED3; --soft:#F8F6F1; --dark:#3F3A33; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; font-family:Pretendard,'Noto Sans CJK KR',sans-serif; color:var(--ink); font-size:7.4pt; line-height:1.42;
  -webkit-print-color-adjust:exact; print-color-adjust:exact; word-break:keep-all; overflow-wrap:anywhere; }}
.cover {{ page-break-after:always; padding-top:4mm; }}
.eyebrow {{ font-size:7.5pt; letter-spacing:.12em; color:var(--mut); font-weight:600; }}
h1 {{ margin:3mm 0 0; font-size:24pt; font-weight:800; letter-spacing:-.01em; }}
.sub {{ font-size:12pt; font-weight:500; color:var(--mut); margin-top:1mm; }}
.asof {{ display:inline-block; margin-top:5mm; padding:1.6mm 3.6mm; background:var(--y); font-weight:700; font-size:9pt; border-radius:1mm; }}
.stats {{ display:flex; gap:9mm; margin:8mm 0 7mm; padding:4.5mm 0; border-top:1px solid var(--line); border-bottom:1px solid var(--line); }}
.stat b {{ display:block; font-size:18pt; font-weight:800; line-height:1.1; }}
.stat span {{ color:var(--mut); font-size:8pt; }}
.tiles {{ display:grid; grid-template-columns:repeat(3,1fr); gap:4mm; }}
.tile {{ border:1px solid var(--line); border-top:2.2px solid var(--y); border-radius:1.4mm; padding:3.6mm 4mm; background:#fff; }}
.tn {{ font-weight:700; font-size:9.5pt; }}
.tc {{ font-size:17pt; font-weight:800; margin:1mm 0 1.2mm; line-height:1.1; }}
.tc small {{ font-size:8pt; font-weight:500; color:var(--mut); margin-left:1mm; }}
.ts {{ color:var(--mut); font-size:7.6pt; min-height:9mm; }}
.tchips {{ margin-top:2mm; display:flex; gap:1.5mm; flex-wrap:wrap; }}
.chip {{ font-size:7pt; padding:.5mm 2mm; border-radius:5mm; background:var(--soft); color:var(--mut); font-weight:600; }}
.legend {{ margin-top:7mm; color:var(--mut); font-size:7.5pt; display:flex; align-items:center; gap:2mm; }}
.sec {{ margin-bottom:5mm; }}
.sec + .sec {{ margin-top:7mm; }}
h2 {{ break-after:avoid; page-break-after:avoid; font-size:12pt; font-weight:800; margin:0 0 2.5mm; display:flex; align-items:center; gap:2.4mm; }}
h2 .bar {{ width:1.4mm; height:4.6mm; background:var(--y); display:inline-block; }}
h2 small {{ font-size:8pt; font-weight:500; color:var(--mut); }}
table.lt {{ width:100%; border-collapse:collapse; table-layout:fixed; }}
.lt thead {{ display:table-header-group; }}
.lt th {{ background:var(--dark); color:#fff; font-weight:600; font-size:7pt; text-align:left; padding:1.8mm 2mm; }}
.lt th.no {{ text-align:center; padding:1.8mm 0; }}
.lt td {{ vertical-align:top; padding:2mm 2mm; border-bottom:1px solid var(--line); }}
.lt tr {{ break-inside:avoid; page-break-inside:avoid; }}
.lt tbody tr:nth-child(even) td {{ background:#FCFBF8; }}
.no {{ text-align:center; color:var(--mut); font-variant-numeric:tabular-nums; }}
.lt td.no {{ padding-left:0; padding-right:0; white-space:nowrap; }}
.fn {{ font-weight:700; font-size:8.3pt; line-height:1.35; }}
.fnote {{ color:var(--mut); font-size:7pt; margin-top:.4mm; }}
.gp {{ color:var(--mut); margin-top:.8mm; }}
.tag {{ display:inline-block; margin-top:1.2mm; font-size:6.6pt; padding:.2mm 1.6mm; border:1px solid var(--line); border-radius:.8mm; color:var(--mut); }}
.kv {{ display:grid; grid-template-columns:12mm 1fr; gap:1.4mm; margin-bottom:.6mm; }}
.k {{ color:var(--mut); font-size:6.9pt; font-weight:600; }}
.ov {{ margin-bottom:1mm; }}
.tr .k {{ margin-right:1.6mm; }}
.st .tl {{ margin-top:1.4mm; }}
.pill {{ display:inline-block; font-size:7pt; font-weight:700; padding:.5mm 2.2mm; border-radius:5mm; background:#EEEBE5; color:#5C564D; white-space:nowrap; }}
.pill.go {{ background:#FFE9A8; color:#6B4E00; }}
.pill.ever {{ background:#E3ECF5; color:#2C4A66; }}
.pill.soon {{ background:#E2F0E6; color:#2E6340; }}
.pill.done {{ background:#EEEBE5; color:#6E665B; }}
.chip.go {{ background:#FFF3CC; color:#6B4E00; }} .chip.ever {{ background:#EAF1F8; color:#2C4A66; }}
.chip.soon {{ background:#EAF4ED; color:#2E6340; }}
.na {{ color:#B8B0A3; }}
.notes {{ margin-top:5mm; padding-top:2.5mm; border-top:1px solid var(--line); color:var(--mut); font-size:7pt; break-inside:avoid; }}
</style></head><body>
<section class="cover">
  <div class="eyebrow">KB SECURITIES · GLOBAL INVESTMENT SOLUTIONS</div>
  <h1>Offshore Alternative Fund Line-up</h1>
  <div class="sub">해외대체 펀드 라인업</div>
  <div class="asof">기준일 {ASOF}</div>
  <div class="stats">
    <div class="stat"><b>{len(funds)}</b><span>펀드</span></div>
    <div class="stat"><b>{len(acs)}</b><span>자산군</span></div>
    <div class="stat"><b>{gps}</b><span>운용사</span></div>
    <div class="stat"><b>{cnt(lambda f: f["status"] == "모집 중")}</b><span>모집 중</span></div>
    <div class="stat"><b>{cnt(lambda f: f["status"] == "상시 모집")}</b><span>상시 모집 (Evergreen·BDC 등)</span></div>
  </div>
  <div class="tiles">{''.join(tile(a) for a in acs)}</div>
  <div class="legend">모집 상태 {legend}</div>
</section>
{sections}
<div class="notes">{'<br>'.join(E(n) for n in notes)}</div>
</body></html>'''

head = (f'<div style="width:100%;font-family:Pretendard,sans-serif;font-size:7px;color:#6E665B;padding:0 12mm;'
        f'display:flex;justify-content:space-between;align-items:center;">'
        f'<span><b style="color:#26221D">KB증권</b> &nbsp;글로벌상품영업부</span>'
        f'<span>해외대체 펀드 라인업 &nbsp;·&nbsp; 기준일 {ASOF}</span></div>')
foot = ('<div style="width:100%;font-family:Pretendard,sans-serif;font-size:7px;color:#9A9286;padding:0 12mm;'
        'display:flex;justify-content:space-between;"><span>KB Securities · Global Investment Solutions</span>'
        '<span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>')

from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.set_content(HTML, wait_until='load')
    pg.evaluate('document.fonts.ready')
    pg.pdf(path=OUT, format='A4', landscape=True, print_background=True, display_header_footer=True,
           header_template=head, footer_template=foot, prefer_css_page_size=True)
    b.close()
print(f'PDF {OUT} · 기준일 {ASOF} · 펀드 {len(funds)}개 · 자산군 {len(acs)}개')
