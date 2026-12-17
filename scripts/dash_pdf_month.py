#!/usr/bin/env python3
"""그 달에 보고한 대시보드 A3 PDF → 그 달 월말 대시보드 보관본(요약만).

사용자 요청(2026-12-17: '9월 대시보드 참고하고' — 2026-10-07 에 보고한 9월 말 A3 PDF). 엑셀(xlsm)을 그 달 말 기준으로 다시 계산할 수 없을 때
그 달에 실제로 보고한 A3 한 장의 글자를 그대로 옮겨 '요약'(한눈에·정리 화면)만 있는 보관본을 만든다. 다른 시트는 없다(앱이 위에 안내 — `partial`).

  python3 -I scripts/dash_pdf_month.py <A3.pdf> <SP>/dash-YYYY-MM.json --template <SP>/틀.json --charts <SP>/charts.json [--gen 보고일] [--source 파일 이름]
  node scripts/vault.mjs encrypt <SP>/dash-YYYY-MM.json <SP>/dash-YYYY-MM.enc.json --salt-from data.enc.json
  node scripts/dash_hist.mjs <SP>/dash-YYYY-MM.enc.json

- 틀(--template) = 복호화한 다른 달 대시보드(보관본·최신). 대시보드(Demo) 시트의 한눈에 배치(a3)·서식·정리 화면 블록 정의를 빌리고
  칸 글자·숫자만 PDF 값으로 바꾼다. 바꿀 구역은 먼저 비우고 채워 틀의 숫자가 남지 않는다. 표 행·열이 틀보다 많으면 멈춘다.
- 숫자·글자는 PDF 그대로(계산하지 않음). 차트(연도별·월별 Cash·발생)는 PDF 안에서 그림이라 글자가 없다 — 그림의 값 라벨을 읽어
  --charts 로 준다: {"yr": {"cats": ["2023", …], "Cash": [...], "발생": [...]}, "mo": {"cats": ["1월", …], "Cash": [...], "발생": [...]}}
- 마케팅 리스트: 로드쇼 칸 색 = 칸 오른쪽 위 작은 숫자(로드쇼 횟수 1·2·3+), 흐린(회색 글자) 행 = 클로징. 근거 보기(원본 표)는 없다.
"""
import argparse, copy, json, logging, os, re, sys

import pdfplumber

logging.getLogger("pdfminer").setLevel(logging.ERROR)
ap = argparse.ArgumentParser()
ap.add_argument("pdf"); ap.add_argument("out")
ap.add_argument("--template", required=True); ap.add_argument("--charts", required=True); ap.add_argument("--gen"); ap.add_argument("--source")
A = ap.parse_args()


def die(msg):
    print("멈춤 — " + msg, file=sys.stderr); sys.exit(1)


# ── PDF 글자 ────────────────────────────────────────────────────────────────
pg = pdfplumber.open(A.pdf).pages[0]
W = [{"t": w["text"], "x0": w["x0"], "x1": w["x1"], "y": w["top"], "s": w["size"],
      "g": isinstance(w.get("non_stroking_color"), (list, tuple)) and len(w["non_stroking_color"]) >= 3 and min(w["non_stroking_color"][:3]) > 0.45}
     for w in pg.extract_words(extra_attrs=["size", "non_stroking_color"])]
MED = sorted(w["s"] for w in W)[len(W) // 2]


def lines(ws, tol=2.5):
    out = []
    for w in sorted(ws, key=lambda w: (w["y"], w["x0"])):
        if out and abs(out[-1][0] - w["y"]) < tol: out[-1][1].append(w)
        else: out.append([w["y"], [w]])
    return [(y, sorted(l, key=lambda w: w["x0"])) for y, l in out]


def txt(ws):
    return " ".join(w["t"] for w in sorted(ws, key=lambda w: (round(w["y"] / 3), w["x0"])))


def box(x0, x1, y0, y1):
    return [w for w in W if x0 <= w["x0"] < x1 and y0 <= w["y"] < y1]


def first(rx, ws=None, after=-1):
    c = [w for w in (ws or W) if re.search(rx, w["t"]) and w["y"] > after]
    return min(c, key=lambda w: (w["y"], w["x0"])) if c else None


def cx(w): return (w["x0"] + w["x1"]) / 2


def num(t):
    t = str(t).replace(",", "").strip()
    if t in ("", "-", "·"): return 0
    try: return float(t.rstrip("%"))
    except ValueError: return None


SUMLAB = re.compile(r"^(합계|총합|전체 건수|종합)$|\+")

# 머리: 제목·기준일·환율
t0 = first(r"대시보드$")
hl = [w for w in W if abs(w["y"] - t0["y"]) < 3]
kj = first(r"^기준일$", hl)
title = txt([w for w in hl if w["x0"] < (kj["x0"] if kj else 1e9)])
asof = re.search(r"\d{4}-\d\d-\d\d", txt(hl)).group(0)
fxs = {}
for w in W:
    if w["t"] in ("USDKRW", "EURKRW") and w["y"] < t0["y"] + 30:
        nx = min((v for v in W if abs(v["y"] - w["y"]) < 2 and v["x0"] > w["x0"]), key=lambda v: v["x0"], default=None)
        if nx: fxs[w["t"][:3].lower()] = nx["t"]
if set(fxs) != {"usd", "eur"}: die("머리의 USDKRW·EURKRW 를 찾지 못함")

# ── 틀 ──────────────────────────────────────────────────────────────────────
T = json.load(open(A.template, encoding="utf-8"))
tsh = next((s for s in T["sheets"] if s.get("a3")), None)
if not tsh: die("틀에 한눈에(a3)가 있는 대시보드 시트가 없음")
S = T["styles"]
a3 = copy.deepcopy(tsh["a3"])
CELLS = a3["cells"]          # [R, C, 글자, 서식, 열 병합, 행 병합, 글자 크기, 세로, 줄바꿈]


def at(r, c):
    for x in CELLS:
        if x[0] <= r < x[0] + x[5] and x[1] <= c < x[1] + x[4]: return x
    return None


def put(r, c, t):
    x = at(r, c)
    if x is None: die(f"한눈에 틀에 ({r},{c}) 칸이 없음")
    x[2] = t
    return x


def row_cells(r, c0=0, c1=99):
    return sorted((x for x in CELLS if x[0] == r and c0 <= x[1] < c1), key=lambda x: x[1])


def sty(bg, fg, bold, it, al, bd):
    k = [bg, fg, bold, it, al, bd]
    for i, s in enumerate(S):
        if s == k: return i
    S.append(k); return len(S) - 1


def tview(pred):
    out = []
    def walk(bs):
        for b in bs:
            if b.get("t") == "row": walk(b["blocks"])
            elif pred(b): out.append(b)
    walk(tsh.get("view") or [])
    return out


# ── 지표 카드 ────────────────────────────────────────────────────────────────
k0 = first(r"수수료수익")
sec = first(r"^연도별$", after=k0["y"])
KL = [l for _, l in lines(box(0, 1e4, k0["y"] - 1, sec["y"] - 2))]
if len(KL) != 5: die(f"지표 카드 줄이 5줄(이름·값·단위·설명·메모)이 아님: {len(KL)}")
starts = [w["x0"] for w in KL[1]]
def kpart(li, j):
    a, b = starts[j] - 3, (starts[j + 1] - 3 if j + 1 < len(starts) else 1e4)
    return txt([w for w in KL[li] if a <= w["x0"] < b])
tk = (tview(lambda b: b.get("t") == "kpis" and b.get("big")) or tview(lambda b: b.get("t") == "kpis"))[0]
if len(tk["items"]) != len(starts): die("지표 카드 수가 틀과 다름")
kitems = []
for j, ti in enumerate(tk["items"]):
    l, v, u, s, note = (kpart(i, j) for i in range(5))
    m = re.search(r"달성\s*([\d.]+)%", s) or re.search(r"인식률\s*([\d.]+)%", s)
    pct = min(1.0, float(m.group(1)) / 100) if m else None
    it = {"l": l, "v": num(v), "f": ti.get("f", "m2"), "u": "억원" if u == "억" else u, "s": s, "pct": pct, "note": note}
    kitems.append({k: x for k, x in it.items() if x is not None})
    # 한눈에: 틀 카드의 이름·값·설명·메모 칸
    lab = next((x for x in CELLS if x[2] == ti["l"]), None)
    if not lab: die(f"한눈에 틀에서 카드 '{ti['l']}' 칸을 못 찾음")
    r, c = lab[0], lab[1]
    lab[2] = l
    put(r + 1, c, v + u)
    for key, val in (("s", s), ("note", note)):
        x = next((x for x in CELLS if x[1] == c and x[2] == ti.get(key)), None)
        if x: x[2] = val
    for b in a3.get("bars", []):
        if b["c0"] == c: b["p"] = pct if pct is not None else 0

# 제목·기준일 칸
tt = next(x for x in CELLS if x[0] <= 2 and "대시보드" in x[2])
tt[2] = title
mt = next(x for x in CELLS if x[0] <= 2 and x[2].startswith("기준일"))
mt[2] = f"기준일 {asof}  |  USDKRW {fxs['usd']}  ·  EURKRW {fxs['eur']} ({asof} 매매기준율)"

# ── 위쪽 작은 표 7개(연도별 자산군·자산군별 종합·RFI·시딩·Top 5 ×3) ─────────────────
sl = [w for w in W if abs(w["y"] - sec["y"]) < 3]
grp = []
for w in sorted(sl, key=lambda w: w["x0"]):
    if grp and w["x0"] - grp[-1][-1]["x1"] < 15: grp[-1].append(w)
    else: grp.append([w])
grp = [g for g in grp if not g[0]["t"].startswith("(")]      # 제목 옆 단위 '(억원)' 묶음은 뺀다
nxt = first(r"^월별$", after=sec["y"])
ty0, ty1 = sec["y"] + 1, nxt["y"] - 3
trow = min(x[0] for x in CELLS if x[2].startswith("연도별 자산군별"))
zcells = row_cells(trow)
if len(zcells) != len(grp): die(f"위쪽 표 수가 틀({len(zcells)})과 PDF({len(grp)})가 다름")
nrow = min(x[0] for x in CELLS if x[0] > trow and x[1] == zcells[0][1] and x[2] and x[2].startswith("연도별 수익"))
views = []
for zi, (g, zc) in enumerate(zip(grp, zcells)):
    xa = g[0]["x0"] - 8; xb = grp[zi + 1][0]["x0"] - 8 if zi + 1 < len(grp) else 1e4
    zt, _, zu = zc[2].partition("   ")
    if zt.split()[0] != g[0]["t"]: die(f"위쪽 표 제목이 틀과 다름: {zt} / {txt(g)}")
    L = [l for _, l in lines(box(xa, xb, ty0, ty1)) if not l[0]["t"].startswith("(")]
    c0, c1 = zc[1], zc[1] + zc[4]
    hdr = {x[2]: x[1] for x in row_cells(trow + 1, c0, c1) if x[2]}
    for r in range(trow + 2, nrow):                        # 비우고
        for x in row_cells(r, c0, c1): x[2] = ""
    blk = next((b for b in tview(lambda b: b.get("t") in ("table", "bars", "col") and b.get("id") not in ("yr", "mo"))
                if b.get("title") == zt or (b.get("title", "").startswith(zt) and zu and zu.split()[0] in b["title"])), None)
    if re.fullmatch(r"\d+", L[0][0]["t"]):                # Top 5: 순위 · 이름 · 값
        if len(L) > nrow - trow - 2: die(f"{zt}: 행이 틀보다 많음")
        kc = {k: hdr.get(k) for k in ("#",)}; nm = next(c for h, c in hdr.items() if "/" in h or "운용사" in h)
        vc = max(hdr.values())
        items = []
        for i, l in enumerate(L):
            put(trow + 2 + i, kc["#"], l[0]["t"]); put(trow + 2 + i, nm, txt(l[1:-1])); put(trow + 2 + i, vc, l[-1]["t"])
            items.append({"l": txt(l[1:-1]), "v": num(l[-1]["t"])})
        if blk: blk = dict(blk, items=items)
        views.append(blk); continue
    H = L[0]
    lab_end = (cx(H[0]) + cx(H[1])) / 2
    rows = []
    for l in L[1:]:
        lab = txt([w for w in l if w["x0"] < lab_end])
        vals = {}
        for w in (w for w in l if w["x0"] >= lab_end):
            h = min(H[1:], key=lambda hw: abs(cx(hw) - cx(w)))["t"]
            vals[h] = (vals[h] + " " + w["t"]) if h in vals else w["t"]
        rows.append((lab, vals))
    if len(rows) > nrow - trow - 2: die(f"{zt}: 행이 틀보다 많음")
    lc = min(hdr.values())
    for i, (lab, vals) in enumerate(rows):
        put(trow + 2 + i, lc, lab)
        for h, v in vals.items():
            if h not in hdr: die(f"{zt}: 머리글 '{h}' 이 틀에 없음")
            put(trow + 2 + i, hdr[h], v)
    if blk and blk["t"] == "col":
        cats = [w["t"] for w in H[1:]]
        body = [(lab, vals) for lab, vals in rows if not SUMLAB.search(lab)]
        tot = next((vals for lab, vals in rows if SUMLAB.search(lab)), None)
        blk = dict(blk, cats=cats, series=[{"n": lab, "v": [num(vals.get(c, "")) for c in cats]} for lab, vals in body])
        if tot: blk["tot"] = [num(tot.get(c, "")) for c in cats]
        else: blk.pop("tot", None)
    elif blk and blk["t"] == "table":
        keyof = {c["l"]: c["k"] for c in blk["cols"]}
        lk = blk["cols"][0]["k"]
        def rec(lab, vals):
            c = {lk: lab}
            for h, v in vals.items():
                if h not in keyof: die(f"{zt}: 정리 화면 표에 '{h}' 열이 없음")
                c[keyof[h]] = num(v) if num(v) is not None else v
            return {"c": c}
        blk = dict(blk, rows=[rec(*r) for r in rows if not SUMLAB.search(r[0])], foot=[rec(*r) for r in rows if SUMLAB.search(r[0])])
    views.append(blk)

# ── Hedge Fund(헤지펀드) 시딩손익 요약 ─────────────────────────────────────────
hz = next(x for x in CELLS if "시딩손익" in x[2] and "요약" in x[2])
mk = first(r"마케팅")
mx0 = first(r"^\d{4}년$", [w for w in W if abs(w["y"] - mk["y"]) < 3])["x0"] - 8    # 마케팅 리스트 왼쪽 끝
ht = first(r"시딩손익$", [w for w in W if w["x0"] < mx0], after=nxt["y"])
star = first(r"^\*", [w for w in W if w["x0"] < mx0], after=ht["y"])
htl = [w for w in W if abs(w["y"] - ht["y"]) < 4 and w["x0"] < mx0]
hti = txt([w for w in htl if abs(w["y"] - ht["y"]) < 1.5])
hsub = re.sub(r"^\(|\)$", "", txt([w for w in htl if abs(w["y"] - ht["y"]) >= 1.5])).strip()
hz[2] = f"{hti}   {hsub}" if hsub else hti
HL = [l for _, l in lines(box(0, mx0, ht["y"] + 6, star["y"] - 2))]
H = HL[0]
hr0 = hz[0] + 1
hc0, hc1 = hz[1], hz[1] + hz[4]
th = row_cells(hr0, hc0, hc1)
tnames = [x[2] for x in th]
pnames = [w["t"] for w in H]
un_p = [p for p in pnames if p not in tnames]
un_t = [x for x in th if x[2] not in pnames]
if len(un_p) > len(un_t): die("헤지펀드 표 머리글이 틀보다 많음")
ren = dict(zip([x[1] for x in un_t[::-1]], un_p[::-1]))      # 틀에 없는 PDF 머리글 → 오른쪽 끝 칸부터
drop = [x[1] for x in un_t if x[1] not in ren]
tdata = [r for r in range(hr0 + 1, 99) if at(r, hc0) and at(r, hc0)[0] == r and at(r, hc0)[2] and not at(r, hc0)[2].startswith("*")]
for r in [hr0] + tdata:                                   # 없어진 열(예: 10월·11월)은 오른쪽 칸이 왼쪽으로 넓혀 덮는다
    for dc in sorted(drop, reverse=True):
        dx = at(r, dc)
        if not dx or dx[0] != r: continue
        right = next((x for x in row_cells(r, dx[1] + dx[4], hc1)), None)
        CELLS.remove(dx)
        if right: right[4] += right[1] - dx[1]; right[1] = dx[1]
lab_end = (cx(H[0]) + cx(H[1])) / 2
hcol = {}
for x in row_cells(hr0, hc0, hc1):
    nm = x[2]
    for c, n in ren.items():
        if x[1] <= c < x[1] + x[4]: nm = n
    x[2] = nm; hcol[nm] = x[1]
HR = []
for l in HL[1:]:
    lab = txt([w for w in l if w["x0"] < lab_end])
    vals = {}
    for w in (w for w in l if w["x0"] >= lab_end):
        h = min(H[1:], key=lambda hw: abs(cx(hw) - cx(w)))["t"]
        vals[h] = w["t"]
    HR.append([lab, vals])
if len(HR) > len(tdata): die("헤지펀드 표 행이 틀보다 많음")
for r in tdata:
    for x in row_cells(r, hc0, hc1): x[2] = ""
for r in tdata[len(HR):]:                                 # 남는 틀 행(예: 비용·비용차감후)은 지운다
    for x in row_cells(r, hc0, hc1): CELLS.remove(x)
mv = {}                                                   # 세로 병합 칸(투자금액·펀드개수) 값은 병합 첫 행에
for i, (lab, vals) in enumerate(HR):
    r = tdata[i]; put(r, hc0, lab)
    for h, v in vals.items():
        x = at(r, hcol[h]); x[2] = v
        if x[5] > 1: mv[(x[0], h)] = v
hb = (tview(lambda b: b.get("t") == "table" and b.get("id") == "hf") or [None])[0]
if hb:
    keyof = {c["l"]: c["k"] for c in hb["cols"]}
    tl = [c["l"] for c in hb["cols"]]
    unk = [c for c in hb["cols"] if c["l"] not in pnames]
    rk = dict(zip([c["k"] for c in unk[::-1]], un_p[::-1]))
    cols = []
    for c in hb["cols"]:
        if c["l"] in pnames: cols.append(c)
        elif c["k"] in rk: cols.append(dict(c, l=rk[c["k"]]))
    keyof = {c["l"]: c["k"] for c in cols}
    def hrec(i):
        lab, vals = HR[i]; c = {cols[0]["k"]: lab}
        for h, v in vals.items():
            if at(tdata[i], hcol[h])[5] > 1: continue
            c[keyof[h]] = num(v)
        for (r0, h), v in mv.items():
            if r0 == tdata[i]: c[keyof[h]] = num(v)
        return {"c": c}
    recs = [hrec(i) for i in range(len(HR))]
    note = txt([w for w in W if abs(w["y"] - star["y"]) < 3 and w["x0"] < mx0])
    hb = dict(hb, title=hti, sub=hsub or hb.get("sub"), cols=cols, rows=[r for r, (lab, _) in zip(recs, HR) if not SUMLAB.search(lab)],
              foot=[r for r, (lab, _) in zip(recs, HR) if SUMLAB.search(lab)], notes=[note])
sx = next((x for x in CELLS if x[2].startswith("*") and x[1] == hc0), None)
if sx: sx[2] = txt([w for w in W if abs(w["y"] - star["y"]) < 3 and w["x0"] < mx0])

# ── 주요 마케팅 펀드 리스트 ──────────────────────────────────────────────────
fh = first(r"^Fund$", [w for w in W if w["x0"] >= mx0], after=mk["y"])
MH = sorted([w for w in W if abs(w["y"] - fh["y"]) < 3 and w["x0"] >= mx0], key=lambda w: w["x0"])
foot1 = first(r"^※$", [w for w in W if w["x0"] >= mx0], after=fh["y"])
mrow = next(x[0] for x in CELLS if x[2] == "Fund Name")
th = {x[2]: x for x in row_cells(mrow)}
pc = {}
i = 0
while i < len(MH):
    w = MH[i]
    if w["t"] == "Fund" and i + 1 < len(MH) and MH[i + 1]["t"] == "Name": pc["Fund Name"] = (MH[i]["x0"], MH[i + 1]["x1"]); i += 2; continue
    pc[w["t"]] = (w["x0"], w["x1"]); i += 1
for h in pc:
    if h not in th: die(f"마케팅 리스트 머리글 '{h}' 이 틀에 없음(틀의 달 칸이 모자람)")
for h in th:
    if h not in pc and h not in ("로드쇼",): die(f"마케팅 리스트: 틀의 머리글 '{h}' 이 PDF 에 없음")
order = sorted(pc, key=lambda h: pc[h][0])
numh = order[order.index("자산군"):]
cen = {h: (pc[h][0] + pc[h][1]) / 2 for h in numh}
bnd = [(cen[a] + cen[b]) / 2 for a, b in zip(numh, numh[1:])]
def colof(x):
    if x < pc["Fund Name"][0] - 3: return "GP"
    if x < pc["자산군"][0] - 4: return "Fund Name"
    for h, b in zip(numh, bnd):
        if x < b: return h
    return numh[-1]
cyc = numh[1]                                             # 통화
body = [w for w in W if w["x0"] >= mx0 and fh["y"] + 4 < w["y"] < foot1["y"] - 2]
anch = []
for y, l in lines([w for w in body if w["s"] >= MED * 0.8]):
    cy = [w for w in l if colof(cx(w)) == cyc and re.fullmatch(r"[A-Z]{3}", w["t"])]
    g = [w for w in l if colof(w["x0"]) == "GP"]
    if cy: anch.append(("f", y))
    elif g and re.match(r"^(주요|기타|합계)", g[0]["t"]): anch.append(("s", y))
ys = [y for _, y in anch]
bands = [((ys[i - 1] + y) / 2 if i else fh["y"] + 4, (y + ys[i + 1]) / 2 if i + 1 < len(ys) else foot1["y"] - 2) for i, y in enumerate(ys)]
tf = [r for r in range(mrow + 1, 99) if at(r, th["GP"][1]) and at(r, th["GP"][1])[0] == r and at(r, th["GP"][1])[2]
      and not re.match(r"^(주요|기타|합계|※)", at(r, th["GP"][1])[2])]
ts = [r for r in range(mrow + 1, 99) if at(r, th["GP"][1]) and at(r, th["GP"][1])[0] == r and re.match(r"^(주요|기타|합계)", at(r, th["GP"][1])[2] or "")]
nf = sum(1 for k, _ in anch if k == "f")
if nf != len(tf): die(f"마케팅 리스트 펀드 수가 틀({len(tf)})과 PDF({nf})가 다름 — 틀 행을 맞춰야 함")
if sum(1 for k, _ in anch if k == "s") != len(ts): die("마케팅 리스트 소계·합계 줄 수가 틀과 다름")
RSBG = {1: "#FFE8A3", 2: "#DCD7CE", 3: "#CFDDF7"}
for r in tf + ts:
    for x in row_cells(r, th["GP"][1]): x[2] = ""
fi = si = 0
for (kind, y), (b0, b1) in zip(anch, bands):
    ws = [w for w in body if b0 <= w["y"] < b1]
    sup = [w for w in ws if w["s"] < MED * 0.8 and y - w["y"] > 3]
    val = [w for w in ws if w not in sup]
    cells = {}
    for w in val:
        h = colof(w["x0"]) if colof(w["x0"]) in ("GP", "Fund Name") else colof(cx(w))
        cells.setdefault(h, []).append(w)
    rs = {}
    for w in sup:
        h = colof(w["x1"] - 1); rs[h] = int(w["t"]) if w["t"].isdigit() else 1
    if kind == "f":
        r = tf[fi]; fi += 1
        closed = bool(cells.get("GP")) and all(w["g"] for w in cells["GP"])
        was = (S[at(r, th["GP"][1])[3]][0] or "").upper() == "#EDEDED"
        if closed != was: die(f"마케팅 리스트 {txt(cells.get('GP', []))}: 클로징(흐린 행) 여부가 틀과 다름")
        for h, x in th.items():
            if h == "로드쇼": continue
            t = txt(cells.get(h, []))
            cell = at(r, x[1]); cell[2] = t
            if h.endswith("월") and not closed:
                s0 = S[cell[3]]
                cell[3] = sty(RSBG.get(min(rs.get(h, 0), 3), ""), "#2E3440" if t else "", s0[2], s0[3], s0[4], s0[5])
    else:
        r = ts[si]; si += 1
        put(r, th["GP"][1], txt(cells.get("GP", []) + cells.get("Fund Name", [])))
        for h, x in th.items():
            if h in ("GP", "Fund Name", "로드쇼"): continue
            if at(r, x[1]) and at(r, x[1])[1] == x[1]: put(r, x[1], txt(cells.get(h, [])))
# 아래 ※ 줄
fl = [txt(l) for _, l in lines([w for w in W if w["x0"] >= mx0 and w["y"] >= foot1["y"] - 1])]
fx_ = [x for x in sorted(CELLS, key=lambda x: x[0]) if x[2].startswith("※")]
if len(fl) != len(fx_): die(f"※ 줄 수가 틀({len(fx_)})과 PDF({len(fl)})가 다름")
for x, t in zip(fx_, fl): x[2] = t

# ── 정리 화면 ────────────────────────────────────────────────────────────────
C = json.load(open(A.charts, encoding="utf-8"))
def chart(id_, sub):
    b = (tview(lambda b: b.get("t") == "col" and b.get("id") == id_) or [None])[0]
    if not b: return None
    c = C[id_]
    return dict(b, cats=c["cats"], series=[{"n": n, "v": c[n]} for n in ("Cash", "발생")], sub=sub(c["cats"]))
kb = dict(tk, items=kitems)
mo = chart("mo", lambda c: f"억원 · Cash vs 발생 · {c[0]}~{c[-1]}")
yr = chart("yr", lambda c: "억원 · Cash vs 발생")
v = [kb, {"t": "row", "blocks": [b for b in (mo, yr) if b]}]
ass = next((b for b in views if b and b["t"] == "col"), None)
v.append({"t": "row", "blocks": [b for b in (ass, hb) if b]})
tb = [b for b in views if b and b["t"] == "table"]
if tb: v.append({"t": "row", "blocks": tb})
br = [b for b in views if b and b["t"] == "bars"]
if br: v.append({"t": "row", "blocks": br})
v.append({"t": "notes", "items": fl})

sheet = {k: tsh[k] for k in ("name", "short", "group") if k in tsh}
sheet.update(view=v, a3=a3)
src = A.source or os.path.basename(A.pdf)
mm = int(asof[5:7])
out = {"kind": "dashboard", "v": T.get("v", 2), "generatedAt": A.gen or asof, "source": src, "asof": asof,
       "fx": {"usd": num(fxs["usd"]), "eur": num(fxs["eur"])},
       "summary": {"cards": [{"label": i["l"], "value": i["v"], "unit": i["u"], "sub": i["s"], "pct": i.get("pct"), "note": i["note"]} for i in kitems],
                   "check": {"ok": 0, "n": 0, "fails": []}},
       "styles": S, "sheets": [sheet], "curated": 1,
       "partial": f"{mm}월 말은 그때 보고한 대시보드 A3(PDF)를 옮긴 요약만 있습니다 — 다른 시트는 최신에서 보세요."}
json.dump(out, open(A.out, "w", encoding="utf-8"), ensure_ascii=False)
print(f"{A.out} — {title} · 기준일 {asof} · 카드 {len(kitems)} · 위쪽 표 {len(views)} · 헤지 행 {len(HR)} · 마케팅 펀드 {nf} · ※ {len(fl)}")
