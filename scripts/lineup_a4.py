#!/usr/bin/env python3
"""라인업 엑셀 'A4 인쇄' 시트를 메인 시트(Fund Line-up)에서 다시 만든다 — LP용 PDF(lineup_xlpdf.py)는 이 시트를 그대로 뽑는다.

  python3 scripts/lineup_a4.py <in.xlsx> <out.xlsx>      # 한 번만 따로 돌릴 때(그 뒤 lineup_apply.py 로 다시 계산)
  (lineup_apply.py 가 저장 전에 rebuild() 를 부르므로 매주 갱신에서는 따로 돌릴 필요 없음)

사용자 요청 2026-12-18: '펀드 주요 내용은 가독성이 너무 떨어져 — 표 셀 안에 표를 만들어서', '펀드명과 운용사는 별도의 열로, 열 간격 최적화'.
- 펀드 하나 = 5줄 묶음. 왼쪽 No·펀드명·운용사·자산군/유형, 오른쪽 모집 상태·모집 일정은 5줄 병합.
  가운데 '주요 내용' = 항목/내용 표: 전략 | 투자대상 / 지역 | 구조 / 목표규모 | 목표수익률 / 개요(한 줄 전체) / 주요 실적(한 줄 전체).
- 글자는 메인 시트 그대로, 줄만 나눈다: 괄호 밖 ' / '·줄바꿈 → 한 줄씩('· '), 개요 '[투자 포인트]' 뒤 ①②③ 한 줄씩(괄호 속 번호는 그대로).
- 운용사는 짧은 이름(사용자 요청 2026-12-14 'full name 안 적어도 돼' — GP_SHORT, 없으면 법인 꼬리를 뗌). 메인 시트·앱은 그대로.
- 값으로 쓴다(수식 아님 — 괄호 밖만 나누는 줄바꿈은 수식으로 못 함). 메인 시트를 고치면 lineup_apply.py 가 다시 만든다.
- 행 높이는 LibreOffice 가 쓰는 Noto Sans CJK 글자 폭으로 잰다(열 너비 1 = 5.545pt, 8.5pt 한 줄 = 12.3pt — 2026-12-18 측정).
- 인쇄: A4 가로, 배율 고정(SCALE), 머리글 줄(5행) 쪽마다, 펀드 묶음이 쪽에서 갈리지 않게 손으로 쪽 나눔(paginate) —
  Private Credit·Real Estate·Infrastructure·Aviation 은 새 쪽, 자산군 묶음 줄은 첫 펀드와 같은 쪽.
- 제목: '[KB Securities]' 글자 대신 로고(scripts/assets/kb_securities_logo.png, 사용자 요청 2026-12-18), 제목·부제는 D열부터.
"""
import os, re, sys
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.styles.differential import DifferentialStyle
from openpyxl.formatting.rule import Rule
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont
from openpyxl.drawing.image import Image as XLImage
from openpyxl.drawing.spreadsheet_drawing import OneCellAnchor, AnchorMarker
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.utils.units import pixels_to_EMU
from openpyxl.worksheet.pagebreak import Break, RowBreak

SHEET = 'A4 인쇄'
HERE = os.path.dirname(os.path.abspath(__file__))
LOGO = os.path.join(HERE, 'assets', 'kb_securities_logo.png')
KEYS = ['no', 'fund', 'gp', 'ac', 'type', 'strategy', 'target', 'geo', 'structure', 'size',
        'ret', 'status', 'timeline', 'overview', 'details', 'track', 'lastmod']          # 메인 시트 B..R
COL = {k: 2 + i for i, k in enumerate(KEYS)}
WIDTH = {'A': 1.5, 'B': 4.5, 'C': 26.5, 'D': 12, 'E': 11.5, 'F': 8, 'G': 31, 'H': 8, 'I': 31, 'J': 8, 'K': 27, 'L': 1.5}
LAST_COL = 'K'
UNIT_PT = 5.545            # LibreOffice: 열 너비 1 = 1.956mm
SCALE = 86                 # 인쇄 배율(%) — B~K 167 = 926pt → A4 가로 인쇄 폭(805pt)에 맞춤
FONT = '맑은 고딕'
INK, MUT, HEAD, YEL, SEL, LBL, LINE, SEP = '2B2A26', '7A7568', '545045', 'FFBC00', 'FFF4D1', 'F2F1EF', 'DCDAD3', 'A39E93'
SZ, LSZ = 8.5, 8           # 본문 · 항목 이름 글자 크기
LH = 12.4                  # 8.5pt 한 줄 높이(pt)
PAD = 5                    # 칸 위아래 여백(pt)
BREAK_BEFORE = ('Private Credit', 'Real Estate', 'Infrastructure', 'Aviation')
ROWS = [('전략', 'strategy', '투자대상', 'target'), ('지역', 'geo', '구조', 'structure'),
        ('목표규모', 'size', '목표수익률', 'ret'), ('개요', 'overview', None, None), ('주요 실적', 'track', None, None)]
NB = len(ROWS)
SPLIT = ('geo', 'structure', 'size', 'ret', 'track', 'timeline')
GP_SHORT = {
    'Neuberger Berman Group LLC': 'Neuberger Berman', 'Wellington Management Company LLP': 'Wellington',
    'Allianz Global Investors (AllianzGI)': 'AllianzGI', 'Apax Partners LLP': 'Apax', 'Apollo Global Management, Inc.': 'Apollo',
    'Ares Management Corporation': 'Ares', 'The Carlyle Group Inc.': 'Carlyle', 'Crescent Capital Group LP': 'Crescent',
    'Jefferies Credit Partners, LLC': 'Jefferies', 'Oak Hill Advisors, L.P.': 'OHA', 'Pemberton Asset Management': 'Pemberton',
    'EQT Real Estate (EQT AB)': 'EQT', 'Orion Capital Managers LLP': 'Orion', 'PCCP, LLC': 'PCCP',
    'CVC DIF (舊 DIF Capital Partners)': 'CVC DIF', 'Energy Infrastructure Partners AG': 'EIP',
    'Global Infrastructure Partners (BlackRock)': 'GIP (BlackRock)', 'I Squared Capital': 'I Squared', 'InfraRed Capital Partners': 'InfraRed',
    'KKR & Co. Inc.': 'KKR', 'TD Asset Management Inc. (TD Greystone)': 'TD Asset Management',
    'Carlyle Aviation Partners (Carlyle Group)': 'Carlyle Aviation',
}


def gp_short(g):
    g = str(g or '').strip()
    if not g or g == '-': return '-'
    if g in GP_SHORT: return GP_SHORT[g]
    x = re.sub(r'\s*\(.*?\)', '', g).strip()
    x = re.sub(r'^The\s+', '', x)
    return re.sub(r',?\s+(LLP|LLC|L\.P\.|LP|Inc\.|Corporation|Corp\.|AG|S\.A\.|Ltd\.?|Limited|plc)$', '', x).strip() or g


# ── 줄 나누기(글자는 그대로) ─────────────────────────────────────────────
_CONT = re.compile(r'^(?:(?:Net|Gross|Unlevered|Levered|TVPI|DPI|MOIC|Multiple)\b|\d+(?:\.\d+)?(?:%|x\b)|\d+년\s)')

def split_top(s, sep=' / '):
    """괄호 밖의 ' / '·줄바꿈에서만 나눈다. 뒤 조각이 지표(Net·Gross·'8.4%'·'1.1x'…)로 시작하면 앞 줄에 붙인다."""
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

def circled(s):
    out, buf, d = [], '', 0
    for ch in s:
        if ch in '(（[': d += 1
        elif ch in ')）]': d = max(0, d - 1)
        if d == 0 and ch in '①②③④⑤⑥⑦⑧⑨' and buf.strip(): out.append(buf.strip()); buf = ''
        buf += ch
    out.append(buf.strip())
    return [x for x in out if x]

def txt(v):
    s = '' if v is None else str(v).strip()
    return s if s else '-'

def lines_of(key, v):
    """칸 글자 → [(굵게 여부, 한 줄)]"""
    s = txt(v)
    if s == '-': return [(False, '-')]
    if key == 'overview':
        out = []
        for ln in [x.strip() for x in s.split('\n') if x.strip()]:
            m = re.match(r'^(\[(?:펀드|투자 포인트)\])\s*(.*)$', ln)
            if not m: out.append((False, ln)); continue
            lab, body = m.groups()
            if lab == '[투자 포인트]':
                out.append((True, lab))
                out += [(False, x) for x in circled(body)]
            else:
                out.append((None, (lab, body)))          # 같은 줄: 굵은 이름 + 본문
        return out
    if key in SPLIT:
        segs = split_top(s)
        return [(False, ('· ' if len(segs) > 1 else '') + x) for x in segs]
    return [(False, x) for x in s.split('\n')]

def cell_value(parts):
    if all(b is False for b, _ in parts):               # 굵은 조각 없음 → 그냥 글자
        return '\n'.join(x for _, x in parts)
    reg = InlineFont(rFont=FONT, sz=SZ, color=INK)
    bold = InlineFont(rFont=FONT, sz=SZ, color=INK, b=True)
    rt = []
    for i, (b, x) in enumerate(parts):
        nl = '\n' if i < len(parts) - 1 else ''
        if b is None:
            rt.append(TextBlock(bold, x[0] + ' ')); rt.append(TextBlock(reg, x[1] + nl))
        else:
            rt.append(TextBlock(bold if b else reg, x + nl))
    return CellRichText(rt)

def plain(parts):
    return [(' '.join(x) if isinstance(x, tuple) else x) for _, x in parts]


# ── 글자 폭으로 줄 수 재기 ────────────────────────────────────────────────
_FONTS = {}
def _font(bold, size):
    k = (bold, size)
    if k not in _FONTS:
        from PIL import ImageFont
        path = '/usr/share/fonts/opentype/noto/NotoSansCJK-%s.ttc' % ('Bold' if bold else 'Regular')
        try:
            _FONTS[k] = ImageFont.truetype(path, int(size * 20), index=1)       # index 1 = KR
        except Exception:
            _FONTS[k] = None
    return _FONTS[k]

def text_w(s, bold=False, size=SZ):
    f = _font(bold, size)
    if f is None:                                        # 글꼴이 없으면 대략(한글 0.92em, 그 밖 0.55em)
        return sum((0.92 if ord(c) > 0x2E80 else 0.55) * size for c in s)
    return f.getlength(s) / 20 * 1.04                   # 맑은 고딕 차이·여유 4%

def n_lines(s, width_units, bold=False, size=SZ):
    avail = width_units * UNIT_PT - 4
    total = 0
    for para in str(s).split('\n'):
        if not para.strip(): total += 1; continue
        toks = re.split(r'(\s+)', para)
        cur, n = 0.0, 1
        for t in toks:
            if not t: continue
            w = text_w(t, bold, size)
            if t.isspace():
                cur += w; continue
            if cur + w <= avail:
                cur += w; continue
            if w <= avail:                                # 다음 줄로
                n += 1 if cur > 0 else 0; cur = w; continue
            for ch in t:                                  # 칸보다 긴 낱말은 글자 단위로
                cw = text_w(ch, bold, size)
                if cur + cw > avail and cur > 0: n += 1; cur = cw
                else: cur += cw
        total += n
    return total

def wsum(*cols): return sum(WIDTH[c] for c in cols)


# ── 메인 시트 읽기 ───────────────────────────────────────────────────────
def read_main(wb):
    m = wb.worksheets[0]
    secs, notes, last = [], [], 0
    for r in range(6, m.max_row + 1):
        b = m.cell(r, 2).value
        if isinstance(b, str) and '■' in b:
            mm = re.search(r'■\s+(.+?)\s+·', b)
            secs.append({'ac': mm.group(1).strip() if mm else b, 'funds': []})
        elif isinstance(b, (int, float)) and secs:
            f = {k: m.cell(r, COL[k]).value for k in KEYS}
            secs[-1]['funds'].append(f); last = r
        elif isinstance(b, str) and b.strip().startswith('※') and r > last:
            notes.append(b.strip())
    title = re.sub(r'^\s*\[KB Securities\]\s*', '', str(m['B2'].value or '').strip())
    b3 = str(m['B3'].value or '')
    a = re.search(r'기준일:\s*(\d{4}\.\d{2}\.\d{2})', b3)
    asof = a.group(1) if a else ''
    return title, asof, secs, notes


# ── 시트 만들기 ──────────────────────────────────────────────────────────
def _side(c, style='thin'): return Side(style=style, color=c)

def rebuild(wb, logo=LOGO):
    title, asof, secs, notes = read_main(wb)
    nf = sum(len(s['funds']) for s in secs)
    nac = sum(1 for s in secs if s['funds'])
    sub = f'해외 대체투자 펀드 라인업   |   총 {nf}개 펀드 · {nac}개 자산군' + (f'   |   기준일: {asof}' if asof else '')

    idx = wb.sheetnames.index(SHEET) if SHEET in wb.sheetnames else len(wb.sheetnames)
    if SHEET in wb.sheetnames: del wb[SHEET]
    ws = wb.create_sheet(SHEET, idx)
    ws.sheet_view.showGridLines = False
    for c, w in WIDTH.items(): ws.column_dimensions[c].width = w

    thin, sep = _side(LINE), _side(SEP)
    grid = Border(left=thin, right=thin, top=thin, bottom=thin)
    F = lambda **k: Font(name=FONT, size=k.pop('size', SZ), color=k.pop('color', INK), **k)
    A = lambda h='left', v='center', wrap=True: Alignment(horizontal=h, vertical=v, wrap_text=wrap)

    # 제목
    ws.row_dimensions[1].height = 6
    ws.row_dimensions[2].height = 26
    ws.row_dimensions[3].height = 17
    ws.row_dimensions[4].height = 10
    ws['D2'] = title; ws['D2'].font = F(size=14, bold=True); ws['D2'].alignment = A('left', 'bottom', False)
    ws['D3'] = sub;   ws['D3'].font = F(size=9, color=MUT);   ws['D3'].alignment = A('left', 'center', False)
    if logo and os.path.exists(logo):
        img = XLImage(logo)
        h = 28; w = round(img.width * h / img.height)
        img.width, img.height = w, h
        img.anchor = OneCellAnchor(_from=AnchorMarker(col=1, colOff=0, row=1, rowOff=pixels_to_EMU(14)),
                                   ext=XDRPositiveSize2D(pixels_to_EMU(w), pixels_to_EMU(h)))
        ws.add_image(img)

    # 머리글(5행)
    hd = [('B', 'B', 'No.'), ('C', 'C', 'Fund Name\n(펀드명)'), ('D', 'D', 'GP\n(운용사)'), ('E', 'E', 'Asset Class\n/ Type'),
          ('F', 'I', '주요 내용 (Key Terms)'), ('J', 'J', 'Status\n(모집상태)'), ('K', 'K', 'Fundraising Timeline\n(모집 일정·현황)')]
    ws.row_dimensions[5].height = 31.5
    hb = Border(left=_side('6E6A5E'), right=_side('6E6A5E'), top=_side('6E6A5E'), bottom=Side(style='medium', color=YEL))
    for a, b, t in hd:
        if a != b: ws.merge_cells(f'{a}5:{b}5')
        for col in range(ord(a), ord(b) + 1):
            c = ws[f'{chr(col)}5']
            c.fill = PatternFill('solid', fgColor=HEAD); c.border = hb
            c.font = F(size=9, bold=True, color='FFFFFF'); c.alignment = A('center', 'center')
        ws[f'{a}5'] = t

    r = 6
    status_rows = []
    for s in secs:
        if not s['funds']: continue
        # 자산군 묶음 줄
        ws.merge_cells(f'B{r}:{LAST_COL}{r}')
        ws.row_dimensions[r].height = 19.5
        ws[f'B{r}'] = f"■  {s['ac']}   ·   {len(s['funds'])}개 펀드"
        for col in range(ord('B'), ord(LAST_COL) + 1):
            c = ws[f'{chr(col)}{r}']
            c.fill = PatternFill('solid', fgColor=SEL)
            c.border = Border(top=Side(style='thick', color=YEL), bottom=_side('E6C766'))
            c.font = F(size=10, bold=True); c.alignment = A('left', 'center', False)
        r += 1
        for f in s['funds']:
            top = r
            # 가운데 항목/내용 표
            hs = []
            for k, (l1, k1, l2, k2) in enumerate(ROWS):
                rr = top + k
                p1 = lines_of(k1, f[k1])
                wide = k2 is None
                cells = [('F', l1, None), ('G', p1, k1)] + ([] if wide else [('H', l2, None), ('I', lines_of(k2, f[k2]), k2)])
                need = 1
                for col, val, key in cells:
                    c = ws[f'{col}{rr}']
                    c.border = grid
                    if key is None:                       # 항목 이름 칸
                        c.value = val; c.fill = PatternFill('solid', fgColor=LBL)
                        c.font = F(size=LSZ, bold=True, color=HEAD); c.alignment = A('center', 'center')
                        need = max(need, n_lines(val, WIDTH[col], True, LSZ))
                    else:
                        c.value = cell_value(val); c.font = F(); c.alignment = A('left', 'center')
                        wu = wsum('G', 'H', 'I') if wide else WIDTH[col]
                        need = max(need, n_lines('\n'.join(plain(val)), wu))
                if wide:
                    ws.merge_cells(f'G{rr}:I{rr}')
                    for col in 'HI': ws[f'{col}{rr}'].border = grid
                hs.append(need * LH + PAD)
            # 왼쪽·오른쪽 병합 칸
            left = [('B', txt(f['no']), F(color=MUT), A('center', 'center')),
                    ('C', txt(f['fund']), F(bold=True), A('left', 'center')),
                    ('D', gp_short(f['gp']), F(), A('center', 'center')),
                    ('E', f"{txt(f['ac'])}\n{txt(f['type'])}", F(), A('center', 'center')),
                    ('J', txt(f['status']), F(bold=True), A('center', 'center')),
                    ('K', cell_value(lines_of('timeline', f['timeline'])), F(), A('left', 'center'))]
            need_side = 0
            for col, val, font, al in left:
                ws.merge_cells(f'{col}{top}:{col}{top + NB - 1}')
                c = ws[f'{col}{top}']; c.value = int(val) if col == 'B' and str(val).isdigit() else val
                c.font, c.alignment = font, al
                for rr in range(top, top + NB): ws[f'{col}{rr}'].border = grid
                s_ = '\n'.join(plain(lines_of('timeline', f['timeline']))) if col == 'K' else str(val)
                need_side = max(need_side, n_lines(s_, WIDTH[col], col in 'CJ') * LH + PAD)
            extra = max(0.0, need_side - sum(hs))
            for k in range(NB):
                ws.row_dimensions[top + k].height = round(hs[k] + extra / NB, 1)
            # 펀드 사이 구분선(묶음 아래)
            for col in range(ord('B'), ord(LAST_COL) + 1):
                c = ws[f'{chr(col)}{top + NB - 1}']
                b = c.border
                c.border = Border(left=b.left, right=b.right, top=b.top, bottom=sep)
            status_rows.append(top)
            r = top + NB
    last_fund_row = r - 1
    r += 1
    for t in notes:
        ws[f'B{r}'] = t; ws[f'B{r}'].font = F(size=8, color=MUT); ws[f'B{r}'].alignment = A('left', 'center', False)
        ws.row_dimensions[r].height = 15; r += 1
    last = r - 1

    # 모집 상태 색(메인 시트와 같은 색)
    rng = f'J6:J{last_fund_row}'
    for val, bg, fg in (('모집 중', 'FFE699', '7F5F00'), ('상시 모집', 'DDEBF7', '1F4E79'),
                        ('모집 완료', 'E7E6E6', '595959'), ('모집 예정', 'E2EFDA', '375623')):
        dxf = DifferentialStyle(font=Font(color=fg, bold=True), fill=PatternFill(bgColor=bg, fill_type='solid'))
        ws.conditional_formatting.add(rng, Rule(type='cellIs', operator='equal', formula=[f'"{val}"'], dxf=dxf))

    # 인쇄
    ws.print_area = f'B1:{LAST_COL}{last}'
    ws.print_title_rows = '5:5'
    ws.freeze_panes = 'A6'
    ws.page_setup.orientation = 'landscape'
    ws.page_setup.paperSize = 9
    ws.sheet_properties.pageSetUpPr.fitToPage = False
    ws.page_setup.scale = SCALE
    ws.page_margins.left = ws.page_margins.right = 0.25
    ws.page_margins.top = ws.page_margins.bottom = 0.4
    ws.page_margins.header = ws.page_margins.footer = 0.2
    ws.print_options.horizontalCentered = True
    ws.oddFooter.center.text = '&P / &N'
    ws.oddFooter.center.size = 8
    paginate(ws)
    return ws


# ── 쪽 나눔(펀드 묶음이 쪽에서 갈리지 않게) ─────────────────────────────────
CAP = 625.0                # 한 쪽에 들어가는 높이(pt, 배율 적용 전) — LibreOffice 로 확인해 맞춤

def blocks(ws):
    """[(종류, 첫 행, 끝 행, 자산군)] — 종류: sec(묶음 줄)·fund(펀드 5줄)·note(각주)"""
    out, last_ac = [], ''
    mr = {(m.min_row, m.min_col): m.max_row for m in ws.merged_cells.ranges}
    r, end = 6, ws.max_row
    while r <= end:
        v = ws.cell(r, 2).value
        if isinstance(v, str) and v.startswith('■'):
            mm = re.match(r'■\s*(.+?)\s+·', v); last_ac = mm.group(1) if mm else v
            out.append(('sec', r, r, last_ac)); r += 1
        elif isinstance(v, (int, float)):
            e = mr.get((r, 2), r); out.append(('fund', r, e, last_ac)); r = e + 1
        elif isinstance(v, str) and v.strip().startswith('※'):
            out.append(('note', r, end, '')); break
        else:
            r += 1
    return out

def _h(ws, a, b, hidden):
    return sum((ws.row_dimensions[x].height or 15) for x in range(a, b + 1) if x not in hidden)

def paginate(ws, hidden=frozenset(), cap=CAP):
    """손으로 쪽 나눔을 넣고 예상 쪽 수를 돌려준다."""
    ws.row_breaks = RowBreak()
    head = ws.row_dimensions[5].height or 31.5
    used = _h(ws, 1, 5, hidden)
    bl = [b for b in blocks(ws) if not all(x in hidden for x in range(b[1], b[2] + 1))]
    pages, first_sec = 1, True
    for i, (kind, a, b, ac) in enumerate(bl):
        h = _h(ws, a, b, hidden)
        need = h
        if kind == 'sec' and i + 1 < len(bl):
            need += _h(ws, bl[i + 1][1], bl[i + 1][2], hidden)          # 묶음 줄은 첫 펀드와 함께
        force = kind == 'sec' and not first_sec and any(ac.startswith(x) for x in BREAK_BEFORE)
        if kind == 'sec': first_sec = False
        if force or used + need > cap:
            ws.row_breaks.append(Break(id=a - 1)); pages += 1; used = head + h
        else:
            used += h
    return pages


def main():
    src, out = sys.argv[1], sys.argv[2]
    wb = openpyxl.load_workbook(src)
    ws = rebuild(wb)
    wb.save(out)
    n = sum(1 for b in blocks(ws) if b[0] == 'fund')
    print(f"A4 인쇄 시트: 펀드 {n}개 · 쪽 나눔 {len(ws.row_breaks.brk)}개 → {out} (수식 다시 계산은 lineup_apply.py)")


if __name__ == '__main__':
    main()
