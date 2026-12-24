#!/usr/bin/env python3
"""라인업 엑셀을 그대로 PDF 로 (LP 제공용, 사용자 요청 2026-12-18: '엑셀을 그대로 pdf 한 것처럼').

  python3 scripts/lineup_xlpdf.py <라인업.xlsx> <out.pdf> [--ac 'Private Equity,Private Credit'] [--drop-status '모집 완료'] [--all] [--a4]

**'마케팅 라인업' 시트가 있으면 그 시트 모양(사용자 확인 2026-12-24)** — A4 가로, 펀드 묶음은 쪽에서 안 갈림, 자산군마다 새 쪽.
- 기본으로 모집 완료 펀드와 '투자 하이라이트' 줄이 아직 없는 펀드는 뺀다(12/24 PDF 와 같은 펀드). --all = 모두. 묶음 줄·부제의 펀드 수도 맞춤.
- 글꼴에 따라 폭이 넘치면(쪽이 두 배) 배율을 1%씩 줄여 다시 뽑는다.
'마케팅 라인업' 시트가 없는 예전 파일(또는 --a4)은 아래처럼 'A4 인쇄' 시트로.

- 'A4 인쇄' 시트는 lineup_a4.py 가 메인 시트에서 만든다(펀드마다 항목/내용 표 5줄, 펀드명·운용사 열 따로, 로고 — 사용자 요청 2026-12-18).
  lineup_apply.py 가 매번 다시 만들므로 그 파일을 쓰면 된다. 예전 시트(제목이 B2)면 멈춘다.
- 엑셀 파일은 건드리지 않는다. 사본에서 'A4 인쇄' 시트만 남기고 LibreOffice 로 PDF.
- --ac: 그 자산군만(번호는 전체 라인업 번호 그대로), --drop-status: 그 모집 상태 펀드를 뺌(여러 개는 쉼표). 자산군 묶음 줄의 'N개 펀드'·부제의 펀드 수도 맞춤.
- 쪽 나눔은 lineup_a4.paginate(펀드 5줄 묶음이 쪽에서 갈리지 않게, 큰 자산군은 새 쪽). 뽑은 PDF 쪽 수가 예상과 다르면
  (LibreOffice 가 쪽을 더 나눔) 한 쪽 높이를 2%씩 줄여 다시 뽑는다.
"""
import argparse, os, re, shutil, subprocess, sys, tempfile, zipfile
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


MK = '마케팅 라인업'


def to_pdf(x, tmp):
    pdf = os.path.splitext(x)[0] + '.pdf'
    if os.path.exists(pdf): os.remove(pdf)
    r = subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', tmp, x], capture_output=True, text=True, timeout=240)
    if not os.path.exists(pdf):
        sys.exit('PDF 변환 실패: ' + r.stderr[-500:])
    return pdf


def use_font(x):
    '''맑은 고딕이 없는 환경에서는 사본의 글꼴 이름을 Noto Sans CJK KR 로 — 대신 고르는 글꼴이 환경마다 달라 열 폭이 바뀌는 것을 막는다'''
    have = subprocess.run(['fc-list', ':', 'family'], capture_output=True, text=True).stdout
    if '맑은 고딕' in have or 'Malgun Gothic' in have or 'Noto Sans CJK KR' not in have: return
    with zipfile.ZipFile(x) as zi, zipfile.ZipFile(x + '.t', 'w', zipfile.ZIP_DEFLATED) as zo:
        for it in zi.infolist():
            b = zi.read(it.filename)
            if it.filename.endswith(('styles.xml', 'sharedStrings.xml')) or it.filename.startswith('xl/worksheets/'):
                b = b.replace('"맑은 고딕"'.encode(), b'"Noto Sans CJK KR"')
            zo.writestr(it, b)
    os.replace(x + '.t', x)


def marketing(a, acs, drops):
    from openpyxl.worksheet.pagebreak import Break, RowBreak
    tmp = tempfile.mkdtemp(); x = os.path.join(tmp, 'lineup_print.xlsx')
    for pct in range(100, 79, -1):                             # 배율 줄이기(100% = 시트에 적힌 배율)
        wb = openpyxl.load_workbook(a.xlsx, rich_text=True)    # 읽어 온 그림은 한 번 저장하면 못 씀 → 매번 새로 연다
        ws = wb[MK]
        for name in list(wb.sheetnames):
            if name != MK: del wb[name]
        wb.active = 0
        B = lambda r: str(ws.cell(r, 2).value or '').strip()
        starts = [r for r in range(6, ws.max_row + 1) if B(r)]
        secs, notes = [], None                                 # [띠 줄, 이름, [(번호, 첫 줄, 끝 줄)…]]
        for i, r in enumerate(starts):
            end = (starts[i + 1] if i + 1 < len(starts) else ws.max_row + 1) - 1
            if B(r).startswith('■'): secs.append([r, re.sub(r'\s*·\s*\d+개 펀드\s*$', '', B(r).lstrip('■')).strip(), []])
            elif B(r).isdigit(): secs[-1][2].append((int(B(r)), r, end))
            elif B(r).startswith('※') and notes is None: notes = (r, ws.max_row)
        H = lambda r0, r1: sum(ws.row_dimensions[r].height or 15 for r in range(r0, r1 + 1))
        def keep(f):
            st = str(ws.cell(f[1], 5).value or '').strip()
            hi = any('하이라이트' in str(ws.cell(r, 6).value or '') for r in range(f[1], f[2] + 1))
            return st not in drops and (a.all or (st != '모집 완료' and hi))
        cap = (595.3 - 72 * (ws.page_margins.top + ws.page_margins.bottom)) / ((ws.page_setup.scale or 86) * pct / 10000)
        ws.row_breaks = RowBreak(); used, pages, n, names, head = H(1, 5), 1, 0, [], H(5, 5)
        def hide(r0, r1):
            for r in range(r0, r1 + 1): ws.row_dimensions[r].hidden = True
        for r0, name, funds in secs:
            on = [f for f in funds if keep(f)] if not acs or any(name.lower().startswith(q.lower()) for q in acs) else []
            for f in funds:
                if f not in on: hide(f[1], f[2])
            band_end = funds[0][1] - 1 if funds else r0
            if not on: hide(r0, band_end); continue
            ws.cell(r0, 2).value = re.sub(r'\d+개 펀드', f'{len(on)}개 펀드', B(r0))
            for k, f in enumerate(on):
                top = r0 if not k else f[1]; h = H(f[1], f[2]) + (H(r0, band_end) if not k else 0)
                if n and (not k or used + h > cap):
                    ws.row_breaks.append(Break(id=top - 1)); pages += 1; used = head
                used += h; n += 1
            names.append(name)
        if notes and used + H(*notes) > cap: ws.row_breaks.append(Break(id=notes[0] - 1)); pages += 1
        for c in ws[2]:
            if acs and isinstance(c.value, str): c.value = re.sub(r'\s*(\(\d{4}\.\d{2}\))\s*$', ' — ' + ' · '.join(names) + r' \1', c.value)
        for c in ws[3]:
            if c.value: c.value = re.sub(r'총 \d+개 펀드 · \d+개 자산군', f'총 {n}개 펀드 · {len(names)}개 자산군', str(c.value))
        ws.page_setup.scale = int((ws.page_setup.scale or 86) * pct / 100)
        wb.save(x); use_font(x)
        pdf = to_pdf(x, tmp); got = pages_of(pdf)
        if got == pages: break
    shutil.copy(pdf, a.out); shutil.rmtree(tmp, ignore_errors=True)
    warn = '' if got == pages else f' — 경고: 예상 {pages}쪽과 다름(쪽 이미지 확인)'
    print(f"PDF {a.out} · '{MK}' 시트 · 펀드 {n}개 · 자산군 {len(names)}개 · {got}쪽 (배율 {ws.page_setup.scale}%){warn}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('xlsx'); ap.add_argument('out')
    ap.add_argument('--ac', default='')
    ap.add_argument('--drop-status', default='')
    ap.add_argument('--all', action='store_true'); ap.add_argument('--a4', action='store_true')
    a = ap.parse_args()
    acs = [x.strip() for x in a.ac.split(',') if x.strip()]
    drops = {x.strip() for x in a.drop_status.split(',') if x.strip()}

    wb = openpyxl.load_workbook(a.xlsx, rich_text=True)
    if MK in wb.sheetnames and not a.a4:
        return marketing(a, acs, drops)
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
