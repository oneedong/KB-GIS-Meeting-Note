#!/usr/bin/env python3
"""해외대체 펀드 라인업 엑셀 → LP 제공용 PDF (A4 가로, KB GIS 앱과 같은 톤의 표).

    python3 scripts/lineup_pdf.py <KB_Securities_Offshore_Fund_Line-Up_YYMM.xlsx> <out.pdf> [--font-dir <Pretendard otf 폴더>]

- 내용은 엑셀 'A4 인쇄' 시트와 같은 칸만: 전략·투자대상·지역·구조·목표규모·목표수익률·개요·실적 + 모집 상태·일정
  (비고·최종 수정일 같은 내부용 칸은 넣지 않는다). 셀 글자는 그대로, 빈 칸('-')은 줄째 뺀다.
- 1쪽 머리 = 제목·기준일 + 자산군별 현황 표, 이어서 자산군별 목록(열 = 엑셀 칸). 머리·꼬리(기준일·쪽 번호)는 매 쪽.
- 디자인은 KB GIS 앱 원칙 그대로(사용자 요청 2026-12-14: 'AI 티 안 나게'): 표지·타일·알약·색 바탕 없음, 머리 아래 노랑 줄 하나,
  표 머리 = 옅은 바탕 + 아래 회색 선, 상태 = 작은 네모(상태색) + 글자, 나머지는 잉크·가는 선.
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

# 줄바꿈 자리: '·'·'/' 뒤에 보이지 않는 줄바꿈 기회(좁은 열에서 영어 낱말 가운데가 잘리지 않게). 글자는 그대로
E = lambda s: html.escape(str(s)).replace('\n', '<br>').replace('·', '·\u200b').replace('/', '/\u200b')
acs = [a for a in ACS if any(f['ac'] == a for f in funds)]
gps = len({f['gp'] for f in funds})
NA = '<span class="na">-</span>'
v = lambda x: E(x) if t(x) else NA
st = lambda s: f'<span class="st {TONE.get(s, "")}">{E(s)}</span>' if t(s) else NA

# 1쪽 머리: 자산군별 현황(펀드 수·모집 상태별 수·주요 전략) — 엑셀 'By Asset Class' 와 같은 내용
def srow(a):
    fs = [f for f in funds if f['ac'] == a]
    c = [sum(1 for f in fs if f['status'] == s) for s in TONE]
    return (f'<tr><td class="ac">{E(a)}</td><td class="n">{len(fs)}</td>'
            + ''.join(f'<td class="n">{x or NA}</td>' for x in c) + f'<td>{v(strat.get(a, ""))}</td></tr>')
tot = [sum(1 for f in funds if f['status'] == s) for s in TONE]
SUMMARY = ('<table class="sm"><colgroup><col style="width:34mm"><col style="width:15mm">'
           + '<col style="width:17mm">' * 4 + '<col></colgroup><thead><tr><th>자산군</th><th class="n">펀드</th>'
           + ''.join(f'<th class="n"><span class="st {TONE[s]}">{s}</span></th>' for s in TONE) + '<th>주요 전략</th></tr></thead><tbody>'
           + ''.join(srow(a) for a in acs) + '</tbody><tfoot><tr><td>합계</td>'
           + f'<td class="n">{len(funds)}</td>' + ''.join(f'<td class="n">{x or NA}</td>' for x in tot)
           + f'<td class="mut">운용사 {gps}곳</td></tr></tfoot></table>')

def row(f):
    note = f'<div class="fnote">{E(f["note"])}</div>' if f['note'] else ''
    sub = ' · '.join(E(x) for x in (f['gp'], f['type']) if t(x))
    ov = (f'<div>{E(f["overview"])}</div>' if t(f['overview']) else '') + \
         (f'<div class="trk"><span class="lb">실적</span> {E(f["track"])}</div>' if t(f['track']) else '')
    tl = f'<div class="tl">{E(f["timeline"])}</div>' if t(f['timeline']) else ''
    return (f'<tr><td class="no">{f["no"]}</td>'
            f'<td><div class="fn">{E(f["fund"])}</div>{note}<div class="gp">{sub}</div></td>'
            f'<td>{v(f["strategy"])}</td><td>{v(f["target"])}</td><td>{v(f["geo"])}</td><td>{v(f["structure"])}</td>'
            f'<td>{v(f["size"])}</td><td>{v(f["ret"])}</td><td>{ov or NA}</td><td>{st(f["status"])}{tl}</td></tr>')

COLS = [(6, 'No'), (40, '펀드 / 운용사'), (25, '전략'), (24, '투자대상'), (17, '지역'), (26, '구조'),
        (24, '목표규모'), (20, '목표수익률'), (59, '개요 / 주요 실적'), (36, '모집 상태 / 일정')]
COLG = '<colgroup>' + ''.join(f'<col style="width:{w}mm">' for w, _ in COLS) + '</colgroup>'
THEAD = '<thead><tr>' + ''.join(f'<th{" class=no" if h == "No" else ""}>{h}</th>' for _, h in COLS) + '</tr></thead>'
sections = ''.join(
    f'<h2>{E(a)}<small>{sum(1 for f in funds if f["ac"] == a)}개 펀드</small></h2>'
    f'<table class="lt">{COLG}{THEAD}<tbody>' + ''.join(row(f) for f in funds if f['ac'] == a) + '</tbody></table>'
    for a in acs)

HTML = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@page {{ size: A4 landscape; margin: 14mm 10mm 11mm 10mm; }}
/* KB GIS 앱과 같은 토큰: 색은 뜻이 있을 때만(노랑 = 머리 줄, 상태 = 작은 네모), 나머지는 잉크·가는 선 */
:root {{ --y:#FFBC00; --fg:#2A2621; --muted:#6E665B; --line:#E4E0D8; --head:#F7F5F0; --rule:#A39A8C; --kb:#60584C;
  --s-go:#2F7A4F; --s-ever:#2B5D8A; --s-soon:#8A6A00; --s-done:#6E737B; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; font-family:Pretendard,'Noto Sans CJK KR',sans-serif; color:var(--fg); font-size:7pt; line-height:1.45;
  -webkit-print-color-adjust:exact; print-color-adjust:exact; word-break:keep-all; overflow-wrap:anywhere; }}
.top {{ display:flex; justify-content:space-between; align-items:flex-end; padding-bottom:2.6mm; border-bottom:2px solid var(--y); }}
h1 {{ margin:0; font-size:15pt; font-weight:800; letter-spacing:-.01em; line-height:1.2; }}
.top .en {{ margin-top:.8mm; font-size:8pt; color:var(--muted); }}
.top .r {{ text-align:right; }}
.top .r b {{ display:block; font-size:9.5pt; font-weight:700; }}
.top .r span {{ font-size:7.6pt; color:var(--muted); }}
h2 {{ break-after:avoid; page-break-after:avoid; margin:6.5mm 0 1.8mm; font-size:10pt; font-weight:800; }}
h2 small {{ margin-left:2mm; font-size:7.6pt; font-weight:500; color:var(--muted); }}
h2.first {{ margin-top:5mm; }}
table {{ width:100%; border-collapse:collapse; table-layout:fixed; }}
thead {{ display:table-header-group; }}
th {{ background:var(--head); border-bottom:1px solid var(--rule); color:var(--muted); font-weight:700; font-size:6.7pt;
  text-align:left; padding:1.5mm 1.6mm; white-space:nowrap; }}
td {{ vertical-align:top; padding:1.9mm 1.6mm; border-bottom:.6px solid var(--line); }}
tr {{ break-inside:avoid; page-break-inside:avoid; }}
th.no, td.no {{ text-align:center; padding-left:0; padding-right:0; }}
td.no {{ color:var(--muted); font-variant-numeric:tabular-nums; }}
.n {{ text-align:right; font-variant-numeric:tabular-nums; }}
.sm td {{ padding:1.4mm 1.6mm; }}
.sm td.ac {{ font-weight:700; }}
.sm tfoot td {{ border-top:1px solid var(--rule); border-bottom:0; font-weight:700; }}
.sm tfoot td.mut {{ font-weight:500; color:var(--muted); }}
.fn {{ font-weight:700; font-size:7.6pt; line-height:1.35; }}
.fnote {{ margin-top:.4mm; font-size:6.6pt; color:var(--muted); }}
.gp {{ margin-top:.7mm; color:var(--muted); }}
.trk {{ margin-top:1mm; }}
.lb {{ color:var(--muted); font-weight:700; }}
.st {{ display:inline-flex; align-items:center; gap:1.3mm; font-weight:700; white-space:nowrap; }}
.st::before {{ content:""; width:1.5mm; height:1.5mm; border-radius:.2mm; background:var(--s-done); }}
.st.go::before {{ background:var(--s-go); }} .st.ever::before {{ background:var(--s-ever); }}
.st.soon::before {{ background:var(--s-soon); }}
th .st {{ font-weight:700; }}
.tl {{ margin-top:.9mm; }}
.na {{ color:#B8B0A3; }}
.notes {{ margin-top:5mm; color:var(--muted); font-size:6.6pt; break-inside:avoid; }}
.notes b {{ color:var(--fg); }}
</style></head><body>
<div class="top">
  <div><h1>해외대체 펀드 라인업</h1><div class="en">KB Securities Offshore Alternative Fund Line-up · 글로벌상품영업부</div></div>
  <div class="r"><b>기준일 {ASOF}</b><span>{len(funds)}개 펀드 · {len(acs)}개 자산군 · 운용사 {gps}곳</span></div>
</div>
<h2 class="first">자산군별 현황</h2>
{SUMMARY}
{sections}
<div class="notes">{'<br>'.join(E(n) for n in notes)}</div>
</body></html>"""

head = (f'<div style="width:100%;font-family:Pretendard,sans-serif;font-size:6.5px;color:#6E665B;padding:0 10mm;'
        f'display:flex;justify-content:space-between;"><span>KB증권 글로벌상품영업부</span>'
        f'<span>해외대체 펀드 라인업 &nbsp;|&nbsp; 기준일 {ASOF}</span></div>')
foot = ('<div style="width:100%;font-family:Pretendard,sans-serif;font-size:6.5px;color:#6E665B;padding:0 10mm;'
        'text-align:right;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>')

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
