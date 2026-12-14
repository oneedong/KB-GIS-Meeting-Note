"""엑셀 원본 격자의 칸 ↔ 엑셀 주소 + 칸마다 수식 (사용자 요청 2026-12-14: '엑셀 원본에서 셀을 누르거나 F2 → 수식, 진짜 엑셀처럼').

dash_extract.py 가 시트마다 부른다. 결과는 시트의 `xl`:
    {"r": [[엑셀 행, 개수], …],   격자 행 순서대로의 엑셀 행 번호(이어지는 구간으로 묶음)
     "c": [[엑셀 열, 개수], …],   격자 열 순서대로의 엑셀 열 번호(1 = A)
     "u": ["=SUM(«-3,0»:«-1,0»)", …],   시트 안 서로 다른 수식(한 번씩만)
     "f": {"격자 행": [격자 열, u 번호, 격자 열, u 번호, …], …}}
- 수식 속 칸 참조는 «행,열» 꼴: 숫자 = 그 칸에서 떨어진 칸 수(상대), '$n' = 고정(절대), 빈칸 = 열 전체(A:A)·행 전체(1:1).
  같은 열을 따라 내려가는 수식은 한 글자가 되어 u 에 한 번만 담긴다. 앱(dash.js decodeF)이 칸 주소로 A1 꼴로 되돌린다.
- LibreOffice HTML 내보내기는 숨긴 행·열과 앞쪽 빈 행·열을 빼고 내보낸다 → 보이는 엑셀 행·열 목록에서 시작 자리를
  글자 칸 대조로 찾고, 맞지 않으면(90% 미만) 그 시트는 수식 없이 둔다(경고).
- '_xlfn.' 같은 저장용 접두어는 엑셀 화면처럼 뺀다. 배열 수식은 {=…}.
"""
import re
from openpyxl.formula.tokenizer import Tokenizer, Token
from openpyxl.utils import column_index_from_string
from openpyxl.worksheet.formula import ArrayFormula

CELL = re.compile(r"^(\$?)([A-Z]{1,3})(\$?)(\d{1,7})$")
COLR = re.compile(r"^(\$?)([A-Z]{1,3})$")
ROWR = re.compile(r"^(\$?)(\d{1,7})$")
PFX = re.compile(r"_xlfn\.|_xlws\.|_xlpm\.")
NUMLIKE = re.compile(r"^[-+(]?\s*[₩$€¥]?\s*[\d,]*\.?\d+\s*%?\)?$|^\d{4}[-./]\d{1,2}([-./]\d{1,2})?$|^#|^Err:")


def _part(v, R, C):
    """'B5'·'$B$5'·'B'·'5' 하나 → «행,열» (안 되면 None)"""
    m = CELL.match(v)
    if m:
        ca, col, ra, row = m.groups(); c = column_index_from_string(col); r = int(row)
        if not (1 <= c <= 16384 and 1 <= r <= 1048576): return None
        return "«%s,%s»" % (f"${r}" if ra else str(r - R), f"${c}" if ca else str(c - C))
    return None


def _range(v, R, C):
    """참조 토큰(시트 이름 포함) → 상대 꼴. 이름·표 참조 등은 그대로."""
    i = v.rfind("!")
    pre, ref = (v[:i + 1], v[i + 1:]) if i >= 0 else ("", v)
    parts = ref.split(":")
    if len(parts) == 1:
        p = _part(parts[0], R, C)
        return pre + p if p else None
    if len(parts) != 2: return None
    a, b = parts
    pa, pb = _part(a, R, C), _part(b, R, C)
    if pa and pb: return f"{pre}{pa}:{pb}"
    ma, mb = COLR.match(a), COLR.match(b)
    if ma and mb:   # A:C
        enc = lambda m: "«,%s»" % (f"${column_index_from_string(m.group(2))}" if m.group(1) else str(column_index_from_string(m.group(2)) - C))
        return f"{pre}{enc(ma)}:{enc(mb)}"
    ma, mb = ROWR.match(a), ROWR.match(b)
    if ma and mb:   # 3:5
        enc = lambda m: "«%s,»" % (f"${m.group(2)}" if m.group(1) else str(int(m.group(2)) - R))
        return f"{pre}{enc(ma)}:{enc(mb)}"
    return None


def encode(f, R, C):
    """'=SUM(B2:B5)' (칸 R행 C열) → '=SUM(«-3,-1»:«0,-1»)'. 읽지 못하면 접두어만 뺀 원래 글자."""
    try:
        items = Tokenizer(f).items
    except Exception:
        return PFX.sub("", f)
    out = []
    for t in items:
        v = t.value
        if t.type == Token.OPERAND and t.subtype == Token.RANGE:
            v = _range(v, R, C) or PFX.sub("", v)
        elif t.type == Token.FUNC:
            v = PFX.sub("", v)
        out.append(v)
    return "=" + "".join(out)


def _axes(ws):
    """보이는(숨기지 않은) 엑셀 행·열 번호 목록"""
    hr = {r for r, d in ws.row_dimensions.items() if d.hidden}
    hc = set()
    for k, d in ws.column_dimensions.items():
        if d.hidden or (d.customWidth and d.width is not None and d.width <= 0):
            lo = d.min or column_index_from_string(k); hi = d.max or lo
            hc.update(range(lo, hi + 1))
    return [r for r in range(1, ws.max_row + 1) if r not in hr], [c for c in range(1, ws.max_column + 1) if c not in hc]


def lo_cells(rows):
    """LibreOffice 내보내기 행들 → [(행, 열, 칸)] (병합 칸 자리 반영)"""
    occ = set(); out = []
    for r, row in enumerate(rows):
        c = 0
        for cell in row:
            while (r, c) in occ: c += 1
            for a in range(cell["rs"]):
                for b in range(cell["cs"]): occ.add((r + a, c + b))
            out.append((r, c, cell)); c += cell["cs"]
    return out


def _norm(s):
    return re.sub(r"\s+", " ", str(s)).strip()



def _num(t):
    """'1,234.5'·'(12)'·'82.38%' → (값, 허용 오차) — 화면 글자의 소수 자리만큼"""
    s = t.replace(",", "").replace("₩", "").replace("$", "").replace("€", "").replace(" ", "")
    neg = s.startswith("(") and s.endswith(")"); s = s.strip("()")
    pct = s.endswith("%"); s = s.rstrip("%")
    try: x = float(s)
    except ValueError: return None
    dec = len(s.split(".")[1]) if "." in s else 0
    tol = 10 ** -dec * 0.51
    if pct: x, tol = x / 100, tol / 100
    return (-x if neg else x), tol


def _align(raw_rows, wv, VR, VC):
    """LibreOffice 격자의 (0,0) 이 보이는 엑셀 행·열 목록의 몇 번째인지 — 글자 칸(적으면 숫자 칸도) 대조. (i0, j0, 맞은 비율, 대조 칸 수)"""
    cells = [(r, c, _norm(cell["t"])) for r, c, cell in lo_cells(raw_rows) if cell["t"]]
    probe = [(r, c, t, None) for r, c, t in cells if not NUMLIKE.match(t)][:400]
    if len(probe) < 10:
        probe += [(r, c, t, n) for r, c, t in cells if NUMLIKE.match(t) for n in [_num(t)] if n][:200]
    vals = {}
    def val(r, c):
        if (r, c) not in vals: vals[(r, c)] = wv.cell(r, c).value
        return vals[(r, c)]
    def hit(v, t, n):
        if n is None:
            return (_norm(v) == t) if isinstance(v, str) else (v is True and t == "TRUE") or (v is False and t == "FALSE")
        return isinstance(v, (int, float)) and not isinstance(v, bool) and abs(v - n[0]) <= n[1] + abs(v) * 1e-9
    def score(i0, j0):
        return sum(1 for r, c, t, n in probe if i0 + r < len(VR) and j0 + c < len(VC) and hit(val(VR[i0 + r], VC[j0 + c]), t, n))
    # 먼저 '값이 있는 첫 보이는 행·열'(LibreOffice 내보내기의 보통 시작 자리), 다 맞지 않으면 넓게 찾는다(서식만 있는 앞 칸 등)
    vr, vc = set(VR), set(VC); fr = fc = None
    for row in wv.iter_rows():
        for x in row:
            if x.value is not None and x.value != "" and x.row in vr and x.column in vc:
                fr = x.row if fr is None else min(fr, x.row); fc = x.column if fc is None else min(fc, x.column)
    start = (VR.index(fr) if fr else 0, VC.index(fc) if fc else 0)
    if not probe: return start[0], start[1], 1.0, 0
    best = (start[0], start[1], score(*start))
    if best[2] < len(probe):
        for i0 in range(min(len(VR), 60)):
            for j0 in range(min(len(VC), 30)):
                sc = score(i0, j0)
                if sc > best[2]: best = (i0, j0, sc)
                if sc == len(probe): break
            if best[2] == len(probe): break
    return best[0], best[1], best[2] / len(probe), len(probe)


def _runs(nums):
    out = []
    for n in nums:
        if out and out[-1][0] + out[-1][1] == n: out[-1][1] += 1
        else: out.append([n, 1])
    return out


def sheet_xl(raw_rows, keep_rows, ncol, wv, wf):
    """한 시트의 xl(위 머리 주석) 과 경고(없으면 None). raw_rows = LibreOffice 내보내기 행, keep_rows = 격자에 남긴 행 번호들."""
    VR, VC = _axes(wv)
    if not VR or not VC: return None, "보이는 행·열 없음"
    i0, j0, ratio, n = _align(raw_rows, wv, VR, VC)
    if n >= 3 and ratio < 0.9:
        return None, f"엑셀 칸 자리를 맞추지 못함(글자 칸 {n}개 중 {ratio:.0%} 일치)"
    # 시트 전체 글자 칸으로 한 번 더(앞쪽만 맞고 아래가 밀리면 — 숨김 처리가 다른 행 등 — 수식을 붙이지 않는다)
    bad = tot = 0
    for r, c, cell in lo_cells(raw_rows):
        t = _norm(cell["t"])
        if not t or NUMLIKE.match(t): continue
        tot += 1
        v = wv.cell(VR[i0 + r], VC[j0 + c]).value if i0 + r < len(VR) and j0 + c < len(VC) else None
        if not ((isinstance(v, str) and _norm(v) == t) or (v is True and t == "TRUE") or (v is False and t == "FALSE")): bad += 1
    if tot >= 3 and bad > max(2, tot * 0.03):
        return None, f"엑셀 칸 자리가 시트 아래쪽에서 어긋남(글자 칸 {tot}개 중 {bad}개 불일치)"
    xr = [VR[i0 + lr] if i0 + lr < len(VR) else None for lr in keep_rows]
    xc = [VC[j0 + c] if j0 + c < len(VC) else None for c in range(ncol)]
    if None in xr or None in xc:   # 엑셀보다 격자가 길다 = 자리 계산이 어긋남
        return None, "격자 행·열이 엑셀보다 많음"
    g_of = {r: g for g, r in enumerate(xr)}; c_of = {c: i for i, c in enumerate(xc)}
    uniq, ui, fm, cnt = [], {}, {}, 0
    def put(g, gc, enc):
        nonlocal cnt
        if enc not in ui: ui[enc] = len(uniq); uniq.append(enc)
        fm.setdefault(str(g), []).extend([gc, ui[enc]]); cnt += 1
    rmin, rmax, cmin, cmax = min(xr), max(xr), min(xc), max(xc)
    for row in wf.iter_rows(min_row=rmin, max_row=rmax, min_col=cmin, max_col=cmax):
        for x in row:
            v = x.value
            if v is None: continue
            g, gc = g_of.get(x.row), c_of.get(x.column)
            if g is None or gc is None: continue
            if isinstance(v, ArrayFormula):
                if not v.text: continue
                put(g, gc, "{" + encode(v.text if str(v.text).startswith("=") else "=" + v.text, x.row, x.column) + "}")
            elif isinstance(v, str) and v.startswith("=") and len(v) > 1 and x.data_type == "f":
                put(g, gc, encode(v, x.row, x.column))
    for k in fm:   # 열 순서대로
        a = fm[k]; pairs = sorted(zip(a[0::2], a[1::2])); fm[k] = [y for p in pairs for y in p]
    return {"r": _runs(xr), "c": _runs(xc), "u": uniq, "f": fm, "n": cnt}, None
