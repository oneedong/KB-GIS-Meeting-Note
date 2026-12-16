#!/usr/bin/env python3
"""해외대체 펀드 라인업 엑셀 → LP 제공용 PDF (A4 세로, KB GIS 앱과 같은 톤).

    python3 scripts/lineup_pdf.py <KB_Securities_Offshore_Fund_Line-Up_YYMM.xlsx> <out.pdf> [--font-dir <Pretendard otf 폴더>] [--ac 'Private Equity,Private Credit']

- 내용은 엑셀 'A4 인쇄' 시트와 같은 칸만: 전략·투자대상·지역·구조·목표규모·목표수익률·개요·실적 + 모집 상태·일정
  (비고·최종 수정일 같은 내부용 칸은 넣지 않는다). 셀 글자는 그대로, 빈 칸('-')은 줄째 뺀다.
- A4 세로(사용자 요청 2026-12-14). ① 제목 + 자산군별 현황 표(제목 오른쪽 기준일·펀드 수 줄은 뺌 — 사용자 요청 2026-12-16, 기준일은 매 쪽 머리에) ② 펀드 목록 표(No·펀드명·운용사·투자유형·모집 상태)
  ③ 펀드별 상세 = 항목/내용 4열 표(번호·펀드명 | 모집 상태 → 운용사·투자유형 / 전략·투자대상 / 지역·구조 / 목표규모·목표수익률 → 모집 일정·개요·주요 실적).
  머리·꼬리(기준일·쪽 번호)는 매 쪽.
- 디자인(사용자 요청 2026-12-14: 'AI 티 안 나게', '색 표시 없애고 표로 가독성 좋게'): 표지·타일·알약·색 네모 없음, 머리 아래 노랑 줄 하나,
  표 = KB 회색 윗선 · 옅은 바탕 머리/항목 칸 · 가는 선. 모집 상태는 글자만.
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
ONLY = None  # --ac 'Private Equity,Private Credit' → 그 자산군만(사용자 요청 2026-12-16)
if '--ac' in args:
    i = args.index('--ac'); ONLY = [x.strip() for x in args[i + 1].split(',') if x.strip()]; del args[i:i + 2]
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
if ONLY:
    bad = [a for a in ONLY if a not in ACS]
    if bad: sys.exit(f'모르는 자산군: {bad} (가능: {ACS})')
    funds = [f for f in funds if f['ac'] in ONLY]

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

# 상세 표 칸 읽기 좋게(사용자 요청 2026-12-16: 지역·구조·개요·주요 실적 등 줄 띄움). 글자는 그대로, 나누기만 한다.
#  - 괄호 밖의 ' / '·줄바꿈 → 한 줄씩(2줄 이상이면 앞에 '–'). 'Gross IRR 22.4% / Net IRR 14.0%'·'20.8% / 1.1x' 처럼
#    뒤 조각이 지표(Net·Gross·Levered·TVPI…·'8.4%'·'1.1x'·'5년 …')로 시작하면 앞 줄에 붙여 둔다(한 쌍).
#    전략·투자대상·투자유형은 짧은 이름이라 나누지 않는다.
#  - 지역·규모·수익률·실적 끝의 근거 괄호('(… 기준)'·'('26.09말, … 공시)'·'(목표 배분)') → 아래 흐린 작은 줄(_BASIS).
#    괄호에 수치(%·x·금액)·':' 가 있거나 내용('(미국·캐나다)'·'('17 마감)')이면 그대로 둔다.
#  - 개요 '[펀드] …' / '[투자 포인트] ① … ② …' → 굵은 항목 이름 + ①②③ 한 줄씩(내어쓰기)
def _split_top(s, sep=' / '):
    out, buf, d, i = [], '', 0, 0
    while i < len(s):
        ch = s[i]
        if ch in '(（[': d += 1
        elif ch in ')）]': d = max(0, d - 1)
        if d == 0 and (s.startswith(sep, i) or ch == '\n'):
            out.append(buf.strip()); buf = ''; i += (len(sep) if ch != '\n' else 1); continue
        buf += ch; i += 1
    out.append(buf.strip())
    segs = []
    for x in (x for x in out if x):
        if segs and _CONT.match(x): segs[-1] += sep + x
        else: segs.append(x)
    return segs
_CONT = re.compile(r'^(?:(?:Net|Gross|Unlevered|Levered|TVPI|DPI|MOIC|Multiple)\b|\d+(?:\.\d+)?(?:%|x\b)|\d+년\s)')
_BASIS = re.compile(r"'\d\d(?:\.\d\d|\.Q\d|\.\dQ|\.H\d)?말|기준|공시|자료|가이던스|응답|K-BIZ|경력|목표 배분|목표 범위|Time-weighted")   # 근거 표기로 볼 괄호
_NUM = re.compile(r'%|\d(?:\.\d+)?x\b|[$€£]\s?\d')
def _tail_paren(s):
    """끝의 괄호 묶음(근거 표기)을 떼어 낸다: '북미 60% · 유럽 40% (목표 배분)' → ('북미 60% · 유럽 40%', '목표 배분')"""
    s = s.rstrip()
    if not s.endswith(')') or len(s) < 4: return s, ''
    d = 0
    for i in range(len(s) - 1, -1, -1):
        if s[i] == ')': d += 1
        elif s[i] == '(':
            d -= 1
            if d == 0:
                head, tail = s[:i].rstrip(), s[i + 1:-1]
                ok = head and _BASIS.search(tail) and not _NUM.search(tail) and ':' not in tail
                return (head, tail) if ok else (s, '')
    return s, ''
def _lines(segs, basis=False):
    parts = []
    for x in segs:
        h, b = _tail_paren(x) if basis else (x, '')
        parts.append(E(h) + (f'<span class="bs">({E(b)})</span>' if b else ''))
    if len(parts) == 1: return parts[0]
    return ''.join(f'<div class="ln">{x}</div>' for x in parts)
def _circled(s):
    """괄호 밖의 ①②③ 앞에서만 나눈다 — '(①② KKR 판단)' 같은 근거 괄호 속 번호는 그대로."""
    out, buf, d = [], '', 0
    for ch in s:
        if ch in '(（[': d += 1
        elif ch in ')）]': d = max(0, d - 1)
        if d == 0 and ch in '①②③④⑤⑥⑦⑧⑨' and buf.strip(): out.append(buf.strip()); buf = ''
        buf += ch
    out.append(buf.strip())
    return [x for x in out if x]
def _overview(s):
    out = []
    for ln in [x.strip() for x in str(s).split('\n') if x.strip()]:
        m = re.match(r'^\[(펀드|투자 포인트)\]\s*(.*)$', ln)
        if not m: out.append(f'<div class="ovp">{E(ln)}</div>'); continue
        lab, body = m.groups()
        if lab == '펀드':
            out.append(f'<div class="ovp"><b class="lb">펀드</b>{E(body)}</div>')
        else:
            items = _circled(body)
            out.append('<div class="ovp ovk"><b class="lb">투자 포인트</b></div>'
                       + ''.join(f'<div class="it">{E(x)}</div>' for x in items))
    return ''.join(out)
def R(k, x):
    if not t(x): return NA
    s = str(x)
    if k == 'overview' and ('[펀드]' in s or '[투자 포인트]' in s): return _overview(s)
    if k in ('strategy', 'target', 'type', 'gp'): return E(s)
    return _lines(_split_top(s), basis=k in ('geo', 'size', 'ret', 'track'))
STATUS = list(TONE)

# 운용사는 짧은 이름만(사용자 요청 2026-12-14: 'full name 안 적어도 돼'). 엑셀·앱은 그대로 둔다.
# 새 운용사가 표에 없으면 법인 꼬리(LLP·LLC·Inc.·AG·괄호 등)를 떼고 쓰니, 어색하면 여기에 더한다.
GP_SHORT = {
    'Neuberger Berman Group LLC': 'Neuberger Berman', 'Wellington Management Company LLP': 'Wellington',
    'Allianz Global Investors (AllianzGI)': 'AllianzGI', 'Apax Partners LLP': 'Apax', 'Apollo Global Management, Inc.': 'Apollo',
    'Ares Management Corporation': 'Ares', 'The Carlyle Group Inc.': 'Carlyle', 'Crescent Capital Group LP': 'Crescent',
    'Jefferies Credit Partners, LLC': 'Jefferies', 'Oak Hill Advisors, L.P.': 'OHA', 'Pemberton Asset Management': 'Pemberton',
    'EQT Real Estate (EQT AB)': 'EQT', 'Orion Capital Managers LLP': 'Orion', 'PCCP, LLC': 'PCCP',
    'CVC DIF (舊 DIF Capital Partners)': 'CVC DIF', 'Energy Infrastructure Partners AG': 'EIP',
    'Global Infrastructure Partners (BlackRock)': 'GIP', 'I Squared Capital': 'I Squared', 'InfraRed Capital Partners': 'InfraRed', 'KKR & Co. Inc.': 'KKR',
    'TD Asset Management Inc. (TD Greystone)': 'TD Asset Management', 'Carlyle Aviation Partners (Carlyle Group)': 'Carlyle Aviation',
}
def gp_short(g):
    g = t(g)
    if not g: return g
    if g in GP_SHORT: return GP_SHORT[g]
    x = re.sub(r'\s*\(.*?\)', '', g).strip()
    x = re.sub(r'^The\s+', '', x)
    x = re.sub(r',?\s+(LLP|LLC|L\.P\.|LP|Inc\.|Corporation|Corp\.|AG|S\.A\.|Ltd\.?|Limited|plc)$', '', x).strip()
    return x
for f in funds: f['gp'] = gp_short(f['gp'])
gps = len({f['gp'] for f in funds})

# 1) 자산군별 현황(펀드 수·모집 상태별 수·주요 전략) — 엑셀 'By Asset Class' 와 같은 내용
def srow(a):
    fs = [f for f in funds if f['ac'] == a]
    c = [sum(1 for f in fs if f['status'] == s) for s in STATUS]
    return (f'<tr><td class="b">{E(a)}</td><td class="n">{len(fs)}</td>'
            + ''.join(f'<td class="n">{x or NA}</td>' for x in c) + f'<td>{v(strat.get(a, ""))}</td></tr>')
tot = [sum(1 for f in funds if f['status'] == s) for s in STATUS]
SUMMARY = ('<table class="lst"><colgroup><col style="width:28mm"><col style="width:12mm">'
           + '<col style="width:15mm">' * 4 + '<col></colgroup><thead><tr><th>자산군</th><th class="n">펀드</th>'
           + ''.join(f'<th class="n">{s}</th>' for s in STATUS) + '<th>주요 전략</th></tr></thead><tbody>'
           + ''.join(srow(a) for a in acs) + '</tbody><tfoot><tr><td>합계</td>'
           + f'<td class="n">{len(funds)}</td>' + ''.join(f'<td class="n">{x or NA}</td>' for x in tot)
           + f'<td class="mut">운용사 {gps}곳</td></tr></tfoot></table>')

# 2) 펀드 목록(한눈에): No·펀드명·운용사·투자유형·모집 상태, 자산군별 묶음 줄
LIST = ('<table class="lst"><colgroup><col style="width:9mm"><col><col style="width:34mm"><col style="width:20mm">'
        '<col style="width:19mm"></colgroup><thead><tr><th class="c">No</th><th>펀드명</th><th>운용사</th>'
        '<th>투자유형</th><th>모집 상태</th></tr></thead><tbody>'
        + ''.join(f'<tr class="grp"><td colspan="5">{E(a)} <span>{sum(1 for f in funds if f["ac"] == a)}개 펀드</span></td></tr>'
                  + ''.join(f'<tr><td class="c mut">{f["no"]}</td><td class="b">{E(f["fund"])}</td><td>{v(f["gp"])}</td>'
                            f'<td>{v(f["type"])}</td><td>{v(f["status"])}</td></tr>' for f in funds if f['ac'] == a)
                  for a in acs) + '</tbody></table>')

# 3) 펀드별 상세 = 항목/내용 4열 표(쪽을 넘기지 않음). 맨 윗줄 = 번호·펀드명 | 모집 상태
def fund(f):
    note = f'<div class="fnote">{E(f["note"])}</div>' if f['note'] else ''
    pair = lambda l1, k1, l2, k2: f'<tr><th>{l1}</th><td>{R(k1, f[k1])}</td><th>{l2}</th><td>{R(k2, f[k2])}</td></tr>'
    wide = lambda l, k: f'<tr><th>{l}</th><td colspan="3">{R(k, f[k])}</td></tr>'
    return (f'<table class="spec"><colgroup><col style="width:19mm"><col><col style="width:19mm"><col></colgroup>'
            f'<tr class="nm"><td colspan="3"><span class="no">{f["no"]}</span><span class="fn">{E(f["fund"])}</span>{note}</td>'
            f'<td class="sv">{v(f["status"])}</td></tr>'
            + pair('운용사', 'gp', '투자유형', 'type') + pair('전략', 'strategy', '투자대상', 'target')
            + pair('지역', 'geo', '구조', 'structure') + pair('목표규모', 'size', '목표수익률', 'ret')
            + wide('모집 일정', 'timeline') + wide('개요', 'overview') + wide('주요 실적', 'track') + '</table>')

sections = ''.join(
    f'<h2{" class=page" if i == 0 else ""}>{E(a)}<small>{sum(1 for f in funds if f["ac"] == a)}개 펀드</small></h2>'
    + ''.join(fund(f) for f in funds if f['ac'] == a) for i, a in enumerate(acs))

HTML = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@page {{ size: A4 portrait; margin: 15mm 12mm 12mm 12mm; }}
/* KB GIS 앱과 같은 토큰. 색 표시 없이 표·선으로만 나눈다(사용자 요청 2026-12-14) */
:root {{ --y:#FFBC00; --fg:#2A2621; --muted:#6E665B; --line:#DDD8CE; --head:#F4F1EB; --rule:#A39A8C; --kb:#60584C; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; font-family:Pretendard,'Noto Sans CJK KR',sans-serif; color:var(--fg); font-size:7.4pt; line-height:1.45;
  -webkit-print-color-adjust:exact; print-color-adjust:exact; word-break:keep-all; overflow-wrap:anywhere; }}
.top {{ display:flex; justify-content:space-between; align-items:flex-end; padding-bottom:2.6mm; border-bottom:2px solid var(--y); }}
h1 {{ margin:0; font-size:15pt; font-weight:800; letter-spacing:-.01em; line-height:1.2; }}
.top .en {{ margin-top:.8mm; font-size:7.8pt; color:var(--muted); }}
h2 {{ break-after:avoid; page-break-after:avoid; margin:6mm 0 2mm; font-size:10.5pt; font-weight:800; }}
h2 small {{ margin-left:2mm; font-size:7.6pt; font-weight:500; color:var(--muted); }}
h2.page {{ break-before:page; page-break-before:always; margin-top:0; }}
table {{ width:100%; border-collapse:collapse; table-layout:fixed; }}
thead {{ display:table-header-group; }}
tr {{ break-inside:avoid; page-break-inside:avoid; }}
.n {{ text-align:right; font-variant-numeric:tabular-nums; }}
.c {{ text-align:center; font-variant-numeric:tabular-nums; }}
.b {{ font-weight:700; }}
.mut {{ color:var(--muted); }}
.na {{ color:#B3AB9E; }}
/* 목록 표: 머리 = 옅은 바탕 + 아래 회색 선, 줄 사이 가는 선, 합계 = 위 회색 선 */
.lst th {{ background:var(--head); border-top:1px solid var(--kb); border-bottom:1px solid var(--rule); color:#4E473E;
  font-weight:700; font-size:7pt; text-align:left; padding:1.6mm 1.8mm; white-space:nowrap; }}
.lst th.n {{ text-align:right; }} .lst th.c {{ text-align:center; }}
.lst td {{ vertical-align:top; padding:1.35mm 1.8mm; border-bottom:.6px solid var(--line); }}
.lst tfoot td {{ border-top:1px solid var(--rule); border-bottom:1px solid var(--kb); font-weight:700; }}
.lst tfoot td.mut {{ font-weight:500; }}
.lst tr.grp td {{ padding-top:2mm; font-weight:800; font-size:7.6pt; border-bottom:1px solid var(--rule); }}
.lst tr.grp td span {{ margin-left:1.5mm; font-weight:500; color:var(--muted); font-size:7pt; }}
/* 펀드별 상세: 항목(옅은 바탕) / 내용 4열 격자 */
.spec {{ margin:0 0 3.6mm; break-inside:avoid; page-break-inside:avoid; border-top:1.2px solid var(--kb); border-bottom:1px solid var(--rule); }}
.spec th, .spec td {{ vertical-align:top; padding:1.1mm 2mm; border-bottom:.6px solid var(--line); text-align:left; }}
.spec th {{ background:var(--head); color:#4E473E; font-weight:700; font-size:7pt; border-right:.6px solid var(--line); }}
.spec td + th {{ border-left:.6px solid var(--line); }}
.spec tr.nm td {{ padding:1.7mm 2mm 1.6mm; border-bottom:1px solid var(--rule); vertical-align:middle; }}
.spec .no {{ display:inline-block; min-width:6mm; color:var(--muted); font-weight:700; font-variant-numeric:tabular-nums; }}
.spec .fn {{ font-weight:800; font-size:9pt; }}
.spec .fnote {{ margin:.5mm 0 0 6mm; font-size:6.8pt; color:var(--muted); }}
.spec td.sv {{ text-align:right; font-weight:700; white-space:nowrap; }}
.spec .ln {{ position:relative; padding-left:2.6mm; }}
.spec .ln::before {{ content:'–'; position:absolute; left:0; color:var(--muted); }}
.spec .ln + .ln {{ margin-top:.45mm; }}
.spec .bs {{ display:block; color:var(--muted); font-size:6.7pt; line-height:1.35; margin-top:.2mm; }}
.spec .ovp + .ovp {{ margin-top:.9mm; }}
.spec .lb {{ display:inline-block; margin-right:1.6mm; font-weight:700; color:#4E473E; }}
.spec .ovk .lb {{ margin-bottom:.2mm; }}
.spec .it {{ padding-left:3.3mm; text-indent:-3.3mm; }}
.spec .it + .it {{ margin-top:.45mm; }}
.notes {{ margin-top:4mm; color:var(--muted); font-size:6.8pt; break-inside:avoid; }}
</style></head><body>
<div class="top">
  <div><h1>해외대체 펀드 라인업{(' — ' + ' · '.join(ONLY)) if ONLY else ''}</h1><div class="en">KB Securities Offshore Alternative Fund Line-up · 글로벌상품영업부</div></div>
</div>
<h2>자산군별 현황</h2>
{SUMMARY}
<h2>펀드 목록</h2>
{LIST}
{sections}
<div class="notes">{'<br>'.join(E(n) for n in notes)}</div>
</body></html>"""

head = (f'<div style="width:100%;font-family:Pretendard,sans-serif;font-size:6.5px;color:#6E665B;padding:0 12mm;'
        f'display:flex;justify-content:space-between;"><span>KB증권 글로벌상품영업부</span>'
        f'<span>해외대체 펀드 라인업 &nbsp;|&nbsp; 기준일 {ASOF}</span></div>')
foot = ('<div style="width:100%;font-family:Pretendard,sans-serif;font-size:6.5px;color:#6E665B;padding:0 12mm;'
        'text-align:right;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>')

from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.set_content(HTML, wait_until='load')
    pg.evaluate('document.fonts.ready')
    pg.pdf(path=OUT, format='A4', landscape=False, print_background=True, display_header_footer=True,
           header_template=head, footer_template=foot, prefer_css_page_size=True)
    b.close()
print(f'PDF {OUT} · 기준일 {ASOF} · 펀드 {len(funds)}개 · 자산군 {len(acs)}개')
