#!/usr/bin/env python3
"""라인업 엑셀 'A4 인쇄' 시트를 그대로 PDF 로 (LP 제공용, 사용자 요청 2026-12-18: '엑셀을 그대로 pdf 한 것처럼' 이전 디자인).

  python3 scripts/lineup_xlpdf.py <라인업.xlsx> <out.pdf> [--ac 'Private Equity,Private Credit'] [--drop-status '모집 완료']
                                   [--logo scripts/assets/kb_securities_logo.png] [--no-breaks]

- 엑셀은 건드리지 않는다. 사본에서 'A4 인쇄' 시트만 남기고 수식 칸을 계산된 값으로 바꾼 뒤 LibreOffice 로 PDF.
  (엑셀에 계산값이 없으면 멈춤 — lineup_apply.py 를 거친 파일을 쓴다)
- 제목 '[KB Securities] …' 의 '[KB Securities]' 는 로고 그림으로(사용자 요청 2026-12-18). 로고는 왼쪽 위(제목·부제 두 줄 높이),
  제목·부제는 로고 오른쪽(D열)부터.
- --ac: 그 자산군만(번호는 전체 라인업 번호 그대로), --drop-status: 그 모집 상태 펀드를 뺌(여러 개는 쉼표). 자산군 묶음 줄의 'N개 펀드'·부제의 펀드 수도 맞춤.
- 쪽 나눔: Private Equity 다음부터 Private Credit·Real Estate·Infrastructure·Aviation 은 새 쪽에서 시작(묶음 줄만 쪽 끝에 남지 않게), Multi-Asset 은 Aviation 에 이어서.
  폭은 한 쪽 너비에 맞추고 세로는 쪽 수 제한 없음(fitToHeight=0 — 8 등으로 두면 손으로 넣은 쪽 나눔이 무시됨). 머리글 줄(5행)은 쪽마다.
"""
import argparse, os, re, shutil, subprocess, sys, tempfile
import openpyxl
from openpyxl.drawing.image import Image as XLImage
from openpyxl.drawing.spreadsheet_drawing import OneCellAnchor, AnchorMarker
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.utils.units import pixels_to_EMU
from openpyxl.worksheet.pagebreak import Break, RowBreak

SHEET = 'A4 인쇄'
HERE = os.path.dirname(os.path.abspath(__file__))
BREAK_BEFORE = ('Private Credit', 'Real Estate', 'Infrastructure', 'Aviation')   # Multi-Asset 은 Aviation 에 이어서


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('xlsx'); ap.add_argument('out')
    ap.add_argument('--ac', default='')
    ap.add_argument('--drop-status', default='')
    ap.add_argument('--logo', default=os.path.join(HERE, 'assets', 'kb_securities_logo.png'))
    ap.add_argument('--no-breaks', action='store_true')
    a = ap.parse_args()
    acs = [x.strip() for x in a.ac.split(',') if x.strip()]
    drops = {x.strip() for x in a.drop_status.split(',') if x.strip()}

    wv = openpyxl.load_workbook(a.xlsx, data_only=True)
    wb = openpyxl.load_workbook(a.xlsx)
    vs, ws = wv[SHEET], wb[SHEET]
    for name in list(wb.sheetnames):
        if name != SHEET:
            del wb[name]
    wb.active = 0

    # 수식 → 계산값
    miss = 0
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str) and c.value.startswith('='):
                v = vs[c.coordinate].value
                if v is None:
                    miss += 1
                c.value = v
    if miss:
        sys.exit(f'계산값 없는 수식 칸 {miss}개 — lineup_apply.py(LibreOffice 재계산)를 거친 파일을 쓰세요')

    # 묶음 줄 · 펀드 줄 찾기
    last = max(r for r in range(1, ws.max_row + 1) if ws.cell(r, 2).value not in (None, ''))
    secs = []  # [header_row, ac_name, [fund_rows]]
    for r in range(6, last + 1):
        b, c = ws.cell(r, 2).value, ws.cell(r, 3).value
        if isinstance(b, str) and b.startswith('■'):
            m = re.match(r'■\s*(.+?)\s+·\s+\d+개 펀드', b)
            secs.append([r, m.group(1).strip() if m else b, []])
        elif isinstance(b, (int, float)) and c not in (None, '') and secs:
            secs[-1][2].append(r)
    if not secs:
        sys.exit('A4 인쇄 시트에서 자산군 묶음 줄을 찾지 못함')
    first_fund = secs[0][0]
    foot_from = max(fr for s in secs for fr in s[2]) + 1   # 각주 줄은 그대로

    keep_n, keep_ac = 0, 0
    for s in secs:
        hr, ac, rows = s
        on = (not acs) or any(ac.lower().startswith(x.lower()) for x in acs)
        kept = [r for r in rows if on and str(ws.cell(r, 6).value or '').strip() not in drops]
        for r in rows:
            if r not in kept:
                ws.row_dimensions[r].hidden = True
        if not kept:
            ws.row_dimensions[hr].hidden = True
        else:
            ws.cell(hr, 2).value = re.sub(r'\d+개 펀드', f'{len(kept)}개 펀드', ws.cell(hr, 2).value)
            keep_n += len(kept); keep_ac += 1
        s.append(kept)

    # 제목 · 부제
    title = str(ws['B2'].value or '')
    title = re.sub(r'^\s*\[KB Securities\]\s*', '', title)
    if acs:
        title = re.sub(r'\s*(\(\d{4}\.\d{2}\))\s*$', ' — ' + ' · '.join(s[1] for s in secs if s[3]) + r' \1', title)
    sub = str(ws['B3'].value or '')
    if acs or drops:
        note = ' · '.join(s[1] for s in secs if s[3]) if acs else ''
        if drops:
            note = (note + ', ' if note else '') + '·'.join(sorted(drops)) + ' 제외'
        sub = re.sub(r'^(해외 대체투자 펀드 라인업)', rf'\1 ({note})', sub)
    sub = re.sub(r'총 \d+개 펀드 · \d+개 자산군', f'총 {keep_n}개 펀드 · {keep_ac}개 자산군', sub)

    # 제목·부제를 로고 오른쪽(D열)으로
    from copy import copy
    for src, dst, val in (('B2', 'D2', title), ('B3', 'D3', sub)):
        s_, d_ = ws[src], ws[dst]
        d_.font, d_.alignment, d_.fill, d_.border = copy(s_.font), copy(s_.alignment), copy(s_.fill), copy(s_.border)
        d_.value = val
        s_.value = None
    for mr in list(ws.merged_cells.ranges):
        if str(mr).startswith(('B2:', 'B3:')):
            ws.unmerge_cells(str(mr))
    from openpyxl.styles import Alignment
    ws['D2'].alignment = Alignment(horizontal='left', vertical='bottom')
    ws['D3'].alignment = Alignment(horizontal='left', vertical='center')
    ws.row_dimensions[2].height = 26
    ws.row_dimensions[3].height = 17

    # 로고 (두 줄 높이 안, 왼쪽은 표 왼쪽 끝에 맞춤)
    if a.logo and os.path.exists(a.logo):
        img = XLImage(a.logo)
        h = 34                                    # px (≈ 25.5pt)
        w = round(img.width * h / img.height)
        img.width, img.height = w, h
        img.anchor = OneCellAnchor(_from=AnchorMarker(col=1, colOff=0, row=1, rowOff=pixels_to_EMU(4)),
                                   ext=XDRPositiveSize2D(pixels_to_EMU(w), pixels_to_EMU(h)))
        ws.add_image(img)

    # 쪽 나눔 · 맞춤
    ws.row_breaks = RowBreak()
    if not a.no_breaks:
        seen_first = False
        for hr, ac, rows, kept in secs:
            if not kept:
                continue
            if seen_first and any(ac.startswith(x) for x in BREAK_BEFORE):
                ws.row_breaks.append(Break(id=hr - 1))
            seen_first = True
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0

    tmp = tempfile.mkdtemp()
    x = os.path.join(tmp, 'lineup_print.xlsx')
    wb.save(x)
    r = subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', tmp, x],
                       capture_output=True, text=True, timeout=180)
    pdf = os.path.join(tmp, 'lineup_print.pdf')
    if not os.path.exists(pdf):
        sys.exit('PDF 변환 실패: ' + r.stderr[-500:])
    shutil.copy(pdf, a.out)
    shutil.rmtree(tmp, ignore_errors=True)
    try:
        n = subprocess.run(['pdfinfo', a.out], capture_output=True, text=True).stdout
        pages = re.search(r'Pages:\s+(\d+)', n).group(1)
    except Exception:
        pages = '?'
    print(f'PDF {a.out} · {title} · 펀드 {keep_n}개 · 자산군 {keep_ac}개 · {pages}쪽')


if __name__ == '__main__':
    main()
