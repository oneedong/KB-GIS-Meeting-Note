#!/usr/bin/env python3
"""라인업 엑셀 'A4 인쇄' 시트를 그대로 PDF 로 (LP 제공용, 사용자 요청 2026-12-18: '엑셀을 그대로 pdf 한 것처럼' 이전 디자인).

  python3 scripts/lineup_xlpdf.py <라인업.xlsx> <out.pdf> [--ac 'Private Equity,Private Credit'] [--drop-status '모집 완료']

- 'A4 인쇄' 시트는 lineup_a4.py 가 메인 시트에서 만든다(펀드마다 항목/내용 표 5줄, 펀드명·운용사 열 따로, 로고 — 사용자 요청 2026-12-18).
  lineup_apply.py 가 매번 다시 만들므로 그 파일을 쓰면 된다. 예전 시트(제목이 B2)면 멈춘다.
- 엑셀 파일은 건드리지 않는다. 사본에서 'A4 인쇄' 시트만 남기고 LibreOffice 로 PDF.
- --ac: 그 자산군만(번호는 전체 라인업 번호 그대로), --drop-status: 그 모집 상태 펀드를 뺌(여러 개는 쉼표). 자산군 묶음 줄의 'N개 펀드'·부제의 펀드 수도 맞춤.
- 쪽 나눔은 lineup_a4.paginate(펀드 5줄 묶음이 쪽에서 갈리지 않게, 큰 자산군은 새 쪽). 뽑은 PDF 쪽 수가 예상과 다르면
  (LibreOffice 가 쪽을 더 나눔) 한 쪽 높이를 2%씩 줄여 다시 뽑는다.
"""
import argparse, os, re, shutil, subprocess, sys, tempfile
import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lineup_a4 as A4
from openpyxl.drawing.image import Image as XLImage
from openpyxl.drawing.spreadsheet_drawing import OneCellAnchor, AnchorMarker
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.utils.units import pixels_to_EMU


def pages_of(pdf):
    out = subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout
    m = re.search(r'Pages:\s+(\d+)', out)
    return int(m.group(1)) if m else -1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('xlsx'); ap.add_argument('out')
    ap.add_argument('--ac', default='')
    ap.add_argument('--drop-status', default='')
    a = ap.parse_args()
    acs = [x.strip() for x in a.ac.split(',') if x.strip()]
    drops = {x.strip() for x in a.drop_status.split(',') if x.strip()}

    wb = openpyxl.load_workbook(a.xlsx, rich_text=True)
    if A4.SHEET not in wb.sheetnames:
        sys.exit("'A4 인쇄' 시트가 없음")
    ws = wb[A4.SHEET]
    if not ws['D2'].value or ws['B2'].value:
        sys.exit("예전 'A4 인쇄' 시트(제목이 B2) — 먼저 lineup_apply.py(또는 lineup_a4.py)로 다시 만드세요")
    for name in list(wb.sheetnames):
        if name != A4.SHEET:
            del wb[name]
    wb.active = 0

    bl = A4.blocks(ws)
    hidden, keep_n, keep_acs = set(), 0, []
    i = 0
    while i < len(bl):
        kind, r0, r1, ac = bl[i]
        if kind != 'sec':
            i += 1; continue
        funds = []
        j = i + 1
        while j < len(bl) and bl[j][0] == 'fund':
            funds.append(bl[j]); j += 1
        on = (not acs) or any(ac.lower().startswith(x.lower()) for x in acs)
        kept = [f for f in funds if on and str(ws.cell(f[1], 10).value or '').strip() not in drops]
        for f in funds:
            if f not in kept:
                hidden.update(range(f[1], f[2] + 1))
        if not kept:
            hidden.add(r0)
        else:
            ws.cell(r0, 2).value = re.sub(r'\d+개 펀드', f'{len(kept)}개 펀드', ws.cell(r0, 2).value)
            keep_n += len(kept); keep_acs.append(ac)
        i = j
    for r in hidden:
        ws.row_dimensions[r].hidden = True

    title, sub = str(ws['D2'].value or ''), str(ws['D3'].value or '')
    if acs:
        title = re.sub(r'\s*(\(\d{4}\.\d{2}\))\s*$', ' — ' + ' · '.join(keep_acs) + r' \1', title)
    if acs or drops:
        note = ' · '.join(keep_acs) if acs else ''
        if drops:
            note = (note + ', ' if note else '') + '·'.join(sorted(drops)) + ' 제외'
        sub = re.sub(r'^(해외 대체투자 펀드 라인업)', rf'\1 ({note})', sub)
    sub = re.sub(r'총 \d+개 펀드 · \d+개 자산군', f'총 {keep_n}개 펀드 · {len(keep_acs)}개 자산군', sub)
    ws['D2'].value, ws['D3'].value = title, sub

    def put_logo():                                            # 읽어 온 그림은 한 번 저장하면 못 씀 → 저장마다 새로
        ws._images = []
        if not os.path.exists(A4.LOGO): return
        img = XLImage(A4.LOGO); h = 28; w = round(img.width * h / img.height)
        img.width, img.height = w, h
        img.anchor = OneCellAnchor(_from=AnchorMarker(col=1, colOff=0, row=1, rowOff=pixels_to_EMU(14)),
                                   ext=XDRPositiveSize2D(pixels_to_EMU(w), pixels_to_EMU(h)))
        ws.add_image(img)

    tmp = tempfile.mkdtemp()
    x, pdf = os.path.join(tmp, 'lineup_print.xlsx'), os.path.join(tmp, 'lineup_print.pdf')
    cap, got, want = A4.CAP, -1, 0
    for _ in range(10):
        want = A4.paginate(ws, frozenset(hidden), cap)
        put_logo()
        wb.save(x)
        if os.path.exists(pdf): os.remove(pdf)
        r = subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', tmp, x],
                           capture_output=True, text=True, timeout=240)
        if not os.path.exists(pdf):
            sys.exit('PDF 변환 실패: ' + r.stderr[-500:])
        got = pages_of(pdf)
        if got == want:
            break
        cap *= 0.98
    shutil.copy(pdf, a.out)
    shutil.rmtree(tmp, ignore_errors=True)
    warn = '' if got == want else f' — 경고: 예상 {want}쪽과 다름(펀드 묶음이 쪽에서 갈렸을 수 있음, 쪽 이미지 확인)'
    print(f'PDF {a.out} · {title} · 펀드 {keep_n}개 · 자산군 {len(keep_acs)}개 · {got}쪽 (한 쪽 높이 {cap:.0f}pt){warn}')


if __name__ == '__main__':
    main()
