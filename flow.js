/*
 * 계약 → 약정 → 청구 → 입금 흐름(사용자 요청 2026-12-16: 'PA 계약 체결하고, LP 들이 약정하고, 인보이스를 청구하고,
 * 실제로 Cash 가 들어온 거 순으로 흐름을 파악할 수 있도록' · '계약 현황을 클릭하면 fee 지급 조건·기관별 fee 등 주요 정보도 함께').
 *   ① 계약 = 대시보드 계약 표(ct 올해 · cth 이력의 판매·PA 계약)   ② 약정 = 약정내역 cm(2022~)·hi(2010~21)
 *   ③ 청구 = 연도별 CF cf(청구 예정·수취 일정)                       ④ 입금 = 수수료 원장 led · 현금 수익 cash · 수익 이력 hist
 *   계약 조건(청구 시작·One-off/Annual·청구 기한·요율·기관별 Fee) = 수수료 원장 앱메모의 terms(fees.enc.json src.notes.terms — 기관명·금액이 있어 공개 코드에 두지 않음)
 * 펀드 이름은 lineup-link.js(LuLink)로 맞춘다(계약 '관련 펀드' 조각마다). 계약 행이 없는 약정 펀드도 '계약 기록 없음'으로 넣어 놓치지 않게.
 * Flow.attach(D) — 대시보드를 열 때 한 번: '계약 → 입금 흐름' 쪽을 ① 묶음 맨 앞에, 계약 표(ct·cth) 행에 청구 조건 칸 + 서랍 연결(c._fl)
 * Flow.open(id)  — 서랍(한 계약의 ①~④)
 */
const Flow = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nk = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const NUM = (v, d) => Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const NOPA = /termination|투자계약|양수도|\bnda\b|비밀유지|변경계약/i;
  const NAME = "계약 → 입금 흐름";
  let D = null, T = {}, ITEMS = [], BY = new Map(), YS = [], after = null;

  const tables = (dz) => { const o = {}; (dz.sheets || []).forEach((s) => Dash.walk(s.view || [], (b) => { if (b.t !== "table" || !b.id) return; if (!o[b.id]) o[b.id] = { b, s: s.name, all: [b] }; else if (b.y) o[b.id].all.push(b); })); return o; };      // all = 해마다 나뉜 표(연도 단추)
  const rowsOf = (id) => { const t = T[id]; if (!t) return []; return t.all.flatMap((b) => (b.secs || [{ h: "", rows: b.rows || [] }]).flatMap((x) => x.rows.map((r) => ({ r, h: x.h || "" })))); };
  // 낱말 경계로 찾기('isq' 가 다른 낱말 안에 든 경우는 아님)
  const has = (tx, k) => { k = nk(k); if (!k) return false; const i = tx.indexOf(k); if (i < 0) return false; const a = tx[i - 1], b = tx[i + k.length]; const w = (c) => c && /[a-z0-9가-힣]/.test(c); return !w(a) && !w(b); };
  function termsOf(it) {
    const tx = nk(`${it.cp} ${it.fd} ${it.ab || ""}`);
    return (D.terms || []).filter((t) => (t.gp || []).some((g) => has(tx, g)) && (!(t.fd || []).length || t.fd.some((f) => has(tx, f)))
      && (!t.from || (it.dt && it.dt >= t.from)) && (!t.dts || !it.dt || t.dts.includes(it.dt)));
  }
  const feeOnly = (lp) => !String(lp || "").trim() || /\bfee\b|수수료|^기타$/i.test(lp);
  const usOf = (c) => { for (const y of YS) { const v = c["u" + y]; if (typeof v === "number" && v) return v; } return (c.cy || "USD") === "USD" && typeof c.am === "number" ? c.am : null; };
  const ymOf = (h) => { const m = /^(20\d\d)년\s*(\d{1,2})월/.exec(h || ""); return m ? `${m[1]}-${m[2].padStart(2, "0")}` : ""; };

  // ── 맞추기 ─────────────────────────────────────────────
  // 맞추기에 쓰는 표만(계약·마케팅·RFP 등은 빼서 빠르게)
  // 원장(led)은 '약정 연결' 키로 약정내역 행에서 바로 찾고(dash.js linkLedger 와 같은 꼴), 수익 이력(hist)은 무거워 뺀다(입금은 원장 기준)
  const LIGHT = ["cm", "hi", "cf", "cash"];
  let LZ = null;
  // 계약 상대방 이름과 낱말이 겹치는 대시보드 운용사 표기를 괄호 별칭으로(계약서의 법인명 ↔ 대시보드의 짧은 운용사 표기)
  const GSTOP = new Set("capital partners partner management group investment investments advisors advisor asset global infrastructure fund funds real estate the limited llc lp ltd inc co sa ag sarl uk us hk gp b v s r l a de holdings services".split(" "));
  let GPS = null;
  function gpAlias(cp) {
    if (!GPS) { GPS = new Set(); LIGHT.forEach((id) => rowsOf(id).forEach((x) => { if (x.r.c.gp) GPS.add(String(x.r.c.gp).trim()); })); }
    const W = new Set(LuLink.words(cp).filter((w) => w.length >= 3 && !GSTOP.has(w)));
    const al = [...GPS].filter((g) => LuLink.words(g).some((w) => W.has(w)) && nk(g) !== nk(cp));
    return al.length ? `${cp} (${al.slice(0, 3).join(") (")})` : cp;
  }
  function link(items, fundOf) {
    const pseudo = [];
    items.forEach((it) => fundOf(it).forEach((f, j) => pseudo.push(Object.assign({ no: `${it.id}#${j}` }, f))));
    if (!LZ) LZ = { sheets: [{ name: "flow", view: LIGHT.filter((id) => T[id]).flatMap((id) => T[id].all) }] };
    const L = LuLink.build({ funds: pseudo }, LZ, []);
    const by = new Map(items.map((it) => [it.id, {}]));
    pseudo.forEach((p) => {
      const o = L.get(p.no) || {}, id = p.no.split("#")[0], acc = by.get(id);
      Object.keys(o).forEach((k) => { if (k[0] === "_") return; acc[k] = acc[k] || new Set(); o[k].forEach((x) => acc[k].add(x.r)); });
    });
    return by;
  }
  function summarize(it, o) {
    const R = (k) => [...(o[k] || [])];
    const cm = R("cm"), hi = R("hi"), cf = R("cf"), led = R("led"), cash = R("cash"), hist = R("hist");
    const inst = cm.concat(hi).filter((r) => !feeOnly(r.c.lp));
    const lps = new Set(inst.map((r) => nk(r.c.lp)));
    const us = inst.reduce((a, r) => a + (+usOf(r.c) || 0), 0), ft = cm.reduce((a, r) => a + (+r.c.ft || 0), 0);
    const asof = String(D.asof || "").slice(0, 7);
    const cfh = (r) => { for (const s of [T.cf]) { if (!s) continue; for (const sec of s.b.secs || []) if (sec.rows.includes(r)) return sec.h; } return ""; };
    const cfx = cf.map((r) => ({ r, ym: ymOf(cfh(r)) })).filter((x) => x.ym);
    const fut = cfx.filter((x) => x.ym >= asof && typeof x.r.c.am === "number" && x.r.c.am && !/수취|완료/.test(x.r.c.st || "")).sort((a, b) => a.ym.localeCompare(b.ym));
    const ldw = led.reduce((a, r) => a + (+r.c.k || 0), 0), last = led.map((r) => r.c.d || "").filter(Boolean).sort().pop() || "";
    const sty = (t) => String(t || "").split(/\s[—=·(]|\(/)[0].trim().slice(0, 24);
    const memo = cfx.some((x) => typeof x.r.c.am !== "number" || !x.r.c.am);
    const tm = termsOf(it);
    const t0 = tm[0];
    let stg = it.st === "협의중" ? "협의중" : it.noct ? "② 약정" : "① 계약";
    if (!it.noct && inst.length) stg = "② 약정";
    if (fut.length || (inst.length && !led.length && (t0 || memo))) stg = "③ 청구 대기";
    if (led.length) stg = fut.length ? "④ 입금 · 청구 남음" : "④ 입금";
    const nx = fut[0] ? `${fut[0].ym} ${sty(fut[0].r.c.ty)} ${fut[0].r.c.cy || ""} ${NUM(fut[0].r.c.am, 2)}`.replace(/\s+/g, " ").trim()
      : (t0 && inst.length && !led.length ? t0.when || "" : memo && inst.length && !led.length ? "시점 미정(청구 일정 메모)" : "");
    return { cm, hi, cf: cfx, led, cash, hist, tm, nl: lps.size, us, ft, fut, ldw, last, stg, nx };
  }

  // ── 붙이기(대시보드를 열 때 한 번) ─────────────────────
  function attach(dz) {
    D = dz; T = tables(dz); YS = [];
    if (!T.ct && !T.cth) return;
    if (T.cm) T.cm.b.cols.forEach((c) => { const m = /^f(\d{4})$/.exec(c.k); if (m) YS.push(m[1]); });
    YS.sort().reverse();
    const items = [];
    rowsOf("ct").forEach((x, i) => { const c = x.r.c; if (NOPA.test(c.ty || "") || (!c.cp && !c.fd)) return;
      items.push({ id: "ct" + i, src: "ct", row: x.r, dt: String(c.dt || ""), cp: c.cp || "", fd: c.fd || "", ty: c.ty || "", st: c.st || "", fe: c.fe || "", mm: c.mm || "", sh: T.ct.s }); });
    rowsOf("cth").forEach((x, i) => { const c = x.r.c; if (c.g !== "판매·PA 계약") return;
      items.push({ id: "cth" + i, src: "cth", row: x.r, dt: String(c.dt || ""), cp: c.cp || "", fd: c.fd || "", ty: c.ty || "", st: "체결", fe: c.fe || "", mm: c.mm || "", sh: T.cth.s }); });
    const L1 = link(items, (it) => LuLink.parts(it.fd || it.cp).map((p) => ({ fund: p, gp: gpAlias(it.cp) })));
    // 계약과 이어지지 않은 약정 펀드(약칭+운용사 묶음)
    const got = new Set(); L1.forEach((o) => (o.cm ? [...o.cm] : []).forEach((r) => got.add(r)));
    const extra = [];
    (T.cm ? T.cm.b.secs || [] : []).forEach((sec, i) => {
      if (!sec.rows.length || sec.rows.some((r) => got.has(r))) return;
      const c = sec.rows[0].c; if (/장외주식|기타/.test(c.ac || "")) return;
      const ab = c.ab || "", fn = c.fn || ab;
      extra.push({ id: "f" + i, src: "cm", noct: 1, dt: "", cp: c.gp || "", fd: fn, ab, ty: "", st: "계약 기록 없음", fe: "", mm: "", sh: T.cm.s,
        fund: ab && nk(ab) !== nk(fn) && /[a-z]/i.test(ab) && ab.split(/\s+/).length <= 3 ? `${fn} (${ab})` : fn });
    });
    const L2 = extra.length ? link(extra, (it) => [{ fund: it.fund, gp: it.cp }]) : new Map();
    ITEMS = items.concat(extra); BY = new Map();
    const O = new Map(ITEMS.map((it) => [it.id, L1.get(it.id) || L2.get(it.id) || {}]));
    // 원장 입금 = 맞춘 약정내역 행의 '약정 연결' 키(표 id|운용사|약칭|기관)
    const src = (D.feesSrc && Array.isArray(D.feesSrc.rows)) ? D.feesSrc.rows : [], byK = new Map(), byNo = new Map(rowsOf("led").map((x) => [String(x.r.c.no), x.r]));
    src.forEach((r) => String(r["약정 연결"] || "").split(" ; ").map((k) => nk(k)).filter(Boolean).forEach((k) => { if (!byK.has(k)) byK.set(k, []); byK.get(k).push(String(r["NO"])); }));
    const lkey = (t, c) => nk([t, c.gp || "", String(c.ab || "").replace(/\n/g, " "), c.lp || ""].join("|"));
    O.forEach((o) => ["cm", "hi"].forEach((t) => (o[t] ? [...o[t]] : []).forEach((r) => (byK.get(lkey(t, r.c)) || []).forEach((no) => { const lr = byNo.get(no); if (lr) { o.led = o.led || new Set(); o.led.add(lr); } }))));
    const FSTOP = new Set("fund funds infrastructure scsp sicav raif lp l p the feeder offshore levered unlevered co investors international".split(" "));
    const key = (s) => LuLink.words(s).filter((w) => !FSTOP.has(w)).join(" ");
    ["cf", "led"].forEach((src) => {
      const used = new Set(); O.forEach((o) => (o[src] ? [...o[src]] : []).forEach((r) => used.add(r)));
      rowsOf(src).forEach((x) => {
        const c = x.r.c; if (used.has(x.r)) return;
        const k = key(src === "led" ? (c.cfd || c.fd) : c.fd); if (!k) return;
        ITEMS.forEach((it) => {
          const o = O.get(it.id), cms = o.cm ? [...o.cm] : [];
          const gps = new Set([nk(it.cp)].concat(cms.map((r) => nk(r.c.gp))));
          if (!gps.has(nk(c.gp))) return;
          const ks = new Set([key(it.fd), key(it.ab || "")].concat(cms.map((r) => key(r.c.ab || "")), cms.map((r) => key(r.c.fn || ""))).filter(Boolean));
          if (ks.has(k)) { o[src] = o[src] || new Set(); o[src].add(x.r); }
        });
      });
    });
    ITEMS.forEach((it) => { it.s = summarize(it, O.get(it.id)); BY.set(it.id, it); });
    // 계약 표에 청구 조건 칸 + 서랍 연결
    ["ct", "cth"].forEach((id) => {
      const t = T[id]; if (!t) return;
      let any = false;
      ITEMS.filter((it) => it.src === id).forEach((it) => {
        const c = it.row.c; c._fl = it.id;
        const t0 = it.s.tm[0]; if (t0) { c.tk = t0.kind; c.ts = t0.when; c.tu = t0.till; any = true; }
        c.stg = it.s.stg;
      });
      t.all.forEach((b) => {
        const at = Math.max(0, b.cols.findIndex((x) => x.k === "fe")) + 1;
        if (!b.cols.some((x) => x.k === "stg")) b.cols.splice(at, 0, { k: "stg", l: "흐름 단계", f: "tag", tone: TONE });
        if (any && !b.cols.some((x) => x.k === "tk")) b.cols.splice(at, 0, { k: "tk", l: "청구 방식", f: "tag" }, { k: "ts", l: "청구 시작", f: "text" }, { k: "tu", l: "청구 기한", f: "text" });
        if (b.card) {   // 휴대폰·좁은 화면 카드에도
          const ch = b.card.chips || [], me = b.card.meta || [];
          b.card.chips = ch.concat(["stg", "tk"].filter((k) => !ch.includes(k)));
          b.card.meta = me.concat(["ts", "tu"].filter((k) => !me.includes(k)));
        }
        b.notes = (b.notes || []).filter((x) => !x.startsWith("행을 누르면")).concat("행을 누르면 계약 조건(청구 시작·One-off/Annual·청구 기한·요율·기관별 Fee) → LP 약정 → 청구 일정 → 입금을 한 번에. 청구 방식·시작·기한은 계약서를 정리한 것만(없으면 빈칸).");
      });
    });
    // 흐름 쪽(① 묶음 맨 앞)
    const sh = sheet();
    const i0 = dz.sheets.findIndex((s) => /^①/.test(s.group || ""));
    dz.sheets = dz.sheets.filter((s) => s.name !== NAME);
    const at = i0 < 0 ? 1 : dz.sheets.findIndex((s) => /^①/.test(s.group || ""));
    dz.sheets.splice(at < 0 ? 1 : at, 0, sh);
  }
  const TONE = { "④ 입금": "ok", "④ 입금 · 청구 남음": "ok", "③ 청구 대기": "warn", "② 약정": "info", "① 계약": "muted", "협의중": "muted" };
  function sheet() {
    const row = (it) => { const s = it.s, t0 = s.tm[0];
      return { c: Object.assign({ _fl: it.id, dt: it.dt || "", cp: it.cp, fd: it.fd, stg: s.stg, kd: t0 ? t0.kind : "", ts: t0 ? t0.when : "", tu: t0 ? t0.till : "",
        nl: s.nl || null, us: s.us || null, ft: s.ft || null, nx: s.nx || "", ld: s.ldw || null, ll: s.last || "", fe: it.fe || "", ty: it.ty || "", src: it.noct ? "약정내역" : it.sh },
        it.noct ? { dt: "" } : {}) }; };
    const secs = [], byY = new Map();
    ITEMS.forEach((it) => {
      const k = it.noct ? "계약 기록 없음 — 약정만 있는 펀드" : it.st === "협의중" ? "협의중 (계약 전)" : (it.dt ? it.dt.slice(0, 4) + "년 계약" : "계약일 미기재");
      if (!byY.has(k)) byY.set(k, []); byY.get(k).push(it);
    });
    const order = [...byY.keys()].sort((a, b) => (/^\d/.test(b) - /^\d/.test(a)) || (/^\d/.test(a) ? b.localeCompare(a) : (a.startsWith("협의") ? -1 : 1)));
    order.forEach((k) => { const L = byY.get(k).slice().sort((a, b) => (b.dt || "").localeCompare(a.dt || "") || (b.s.us || 0) - (a.s.us || 0));
      secs.push({ h: k, s: `${L.length}건`, rows: L.map(row) }); });
    const N = (f) => ITEMS.filter(f).length;
    const ct = ITEMS.filter((it) => !it.noct);
    return { name: NAME, group: "① PA 계약", short: "계약 → 입금 흐름", app: 1, nofreeze: 1, view: [
      { t: "kpis", id: "k", items: [
        { l: "판매·PA 계약", v: ct.filter((it) => it.st !== "협의중").length, f: "n0", u: "건", s: `협의중 ${N((it) => it.st === "협의중")}건 · 계약 현황 + 이력(2023~)` },
        { l: "② 약정 연결", v: N((it) => !it.noct && it.s.nl), f: "n0", u: "건", s: "약정내역에 기관 약정이 있는 계약" },
        { l: "③ 청구 대기", v: N((it) => /③|청구 남음/.test(it.s.stg)), f: "n0", u: "건", s: "청구 예정(연도별 CF)이 남았거나 약정 후 입금 전" },
        { l: "④ 입금", v: N((it) => it.s.led.length), f: "n0", u: "건", s: "수수료 입금이 이어진 계약·펀드" },
        { l: "계약 조건 정리", v: N((it) => it.s.tm.length), f: "n0", u: "건", s: "청구 시작·방식·기한을 계약서로 정리한 것" },
        { l: "계약 기록 없음", v: N((it) => it.noct), f: "n0", u: "펀드", s: "약정은 있는데 앱 계약 표에 없음", tone: "warn" },
      ] },
      { t: "table", id: "flow", title: "계약별 흐름 — ① 계약 → ② 약정 → ③ 청구 → ④ 입금", sub: "행을 누르면 계약 조건·기관별 Fee·청구 일정·입금까지", secs,
        cols: [{ k: "dt", l: "계약일", f: "date" }, { k: "cp", l: "계약 상대방", f: "text" }, { k: "fd", l: "펀드", f: "text" }, { k: "stg", l: "단계", f: "tag", tone: TONE },
          { k: "kd", l: "청구 방식", f: "tag" }, { k: "ts", l: "청구 시작", f: "text" }, { k: "tu", l: "청구 기한", f: "text", d: 1 },
          { k: "nl", l: "약정 기관", f: "n0" }, { k: "us", l: "약정(USD 환산)", f: "usd", cu: "1" }, { k: "ft", l: "발생 수수료(USD, 2022~)", f: "usd2", cu: "1" },
          { k: "nx", l: "다음 청구", f: "text" }, { k: "ld", l: "입금(원)", f: "won" }, { k: "ll", l: "최근 입금결의일", f: "date" },
          { k: "fe", l: "Fee(계약서 시트)", f: "text", d: 1 }, { k: "ty", l: "계약 종류", f: "text", d: 1 }, { k: "src", l: "출처", f: "text", d: 1 }],
        card: { title: "fd", sub: ["cp", "dt"], amt: "ft", meta: ["nl", "nx", "ll"], chips: ["stg", "kd"] }, filters: ["stg", "kd"], nosum: 1 },
      { t: "notes", id: "nt", items: [
        "단계 = 이 계약에서 어디까지 왔는지: ① 계약만 → ② 약정내역에 기관 약정 → ③ 청구 대기(연도별 CF에 청구 예정이 남았거나, 약정 뒤 아직 입금 없음) → ④ 수수료 입금.",
        "약정·청구·입금은 계약 '관련 펀드' 이름·운용사로 대시보드 약정내역·연도별 CF·수수료 입금 내역을 맞춘 결과입니다(라인업 연동과 같은 규칙). 표기가 많이 다르면 빠질 수 있습니다.",
        "청구 방식·시작·기한은 계약서를 정리한 것(계약 조건 메모)만 보입니다. 계약 기록 없음 = 약정은 있는데 PA 계약 현황(2023~)에서 계약을 못 찾은 펀드(그 전 계약이거나 시트에 없음)."] },
    ] };
  }

  // ── 서랍 ───────────────────────────────────────────────
  const T_ = (k, l, f, x) => Object.assign({ k, l, f: f || "text" }, x || {});
  function open(id) {
    const it = BY.get(id); if (!it) return;
    let el = $("#flDd");
    if (!el) { el = document.createElement("div"); el.id = "flDd"; el.className = "dd-wrap"; document.body.appendChild(el); }
    const s = it.s, t0 = s.tm[0];
    const step = (n, l, on, sub) => `<li class="${on ? "on" : ""}"><b>${n}</b><span>${h(l)}</span><small>${h(sub)}</small></li>`;
    const amt = s.us ? `USD ${NUM(s.us / 1e6, 2).replace(/\.00$/, "")}M` : "";
    el.innerHTML = `<div class="dd-back" data-x="1"></div><aside class="dd fl-dd" role="dialog" aria-modal="true" aria-labelledby="flDdT">
      <header class="dd-h"><div><h3 id="flDdT">${h(it.fd || it.cp)}</h3>
        <div class="lu-dgp">${h([it.cp, it.dt, it.ty, it.noct ? "계약 기록 없음" : ""].filter(Boolean).join(" · "))}</div></div><button type="button" class="btn sm" data-x="1">닫기</button></header>
      <ol class="fl-steps">
        ${step("①", "PA 계약", !it.noct && it.st !== "협의중", it.noct ? "계약 표에 없음" : it.st === "협의중" ? "협의중" : it.dt || "체결")}
        ${step("②", "LP 약정", s.nl, s.nl ? `${s.nl}곳${amt ? " · " + amt : ""}` : "약정 없음")}
        ${step("③", "인보이스 청구", s.fut.length || s.cf.length || t0, s.fut[0] ? `다음 ${s.fut[0].ym}` : t0 ? t0.when || t0.kind : s.cf.length ? `일정 ${s.cf.length}건` : "일정 없음")}
        ${step("④", "Cash 입금", s.led.length, s.led.length ? `${s.led.length}건 · ${NUM(s.ldw / 1e8, 2)}억 · 최근 ${s.last}` : "입금 없음")}
      </ol>
      <div id="flDdB"></div></aside>`;
    el.hidden = false; document.body.classList.add("dd-on-body");
    if (!(history.state && history.state.fl)) { try { history.pushState({ fl: id }, "", location.hash); } catch (e) {} }
    $$("[data-x]", el).forEach((b) => b.onclick = () => close());
    $(".dd-h .btn", el).focus();
    paint(it, $("#flDdB", el));
  }
  function termsHtml(t) {
    const kv = [["청구 방식", t.kind], ["청구 시작", t.start], ["청구 기한", t.until], ["지급", t.pay], ["해지·종료", t.end], ["준거법", t.law]].filter((x) => x[1]);
    return `<section class="fl-sec fl-terms"><div class="bh"><h3>계약 조건 — ${h(t.name)}</h3><small class="bu">${h([t.dt, t.src].filter(Boolean).join(" · "))}</small></div>
      <dl class="fl-kv">${kv.map(([k, v]) => `<div${k === "청구 방식" ? ' class="k"' : ""}><dt>${h(k)}</dt><dd>${h(v)}</dd></div>`).join("")}</dl>
      ${(t.rates || []).length ? `<table class="dt mini fl-t"><thead><tr><th>대상·구분</th><th>요율·금액</th></tr></thead><tbody>${t.rates.map((r) => `<tr><td class="tx">${h(r[0])}</td><td class="tx">${h(r[1])}</td></tr>`).join("")}</tbody></table>` : ""}
      ${(t.lps || []).length ? `<h4 class="fl-h4">기관별 Fee</h4><table class="dt mini fl-t"><thead><tr><th>기관</th><th>약정</th><th>요율·구분</th><th>Fee</th></tr></thead><tbody>${t.lps.map((r) => `<tr><td>${h(r[0])}</td><td class="n">${h(r[1])}</td><td class="tx">${h(r[2])}</td><td class="n"><b>${h(r[3])}</b></td></tr>`).join("")}</tbody></table>` : ""}
      ${(t.warn || []).length ? `<ul class="fl-warn">${t.warn.map((w) => `<li>${h(w)}</li>`).join("")}</ul>` : ""}</section>`;
  }
  function paint(it, B) {
    const s = it.s, blocks1 = [], blocks2 = [], blocks3 = [], blocks4 = [];
    const ct = { c: { dt: it.dt, ty: it.ty, st: it.st, fe: it.fe, mm: it.mm, sh: it.sh } };
    const head = (n, l, sub) => `<div class="fl-step"><b>${n}</b><span>${h(l)}</span>${sub ? `<small>${h(sub)}</small>` : ""}</div>`;
    // ① 계약
    let html1 = head("①", "PA 계약", it.noct ? "대시보드 PA 계약 현황(2023~)에서 이 펀드 계약을 못 찾음" : it.sh);
    if (!it.noct) html1 += `<dl class="fl-kv">${[["계약일", it.dt], ["계약 종류", it.ty], ["체결현황", it.st], ["Fee (계약서 시트)", it.fe], ["메모", it.mm]].filter((x) => x[1])
      .map(([k, v]) => `<div${String(v).length > 60 ? ' class="w"' : ""}><dt>${h(k)}</dt><dd>${h(v)}</dd></div>`).join("")}</dl>`;
    html1 += s.tm.length ? s.tm.map(termsHtml).join("") : `<p class="dd-note">계약 조건(청구 시작·방식·기한)을 아직 정리하지 않은 계약입니다 — 계약서를 주시면 정리해 넣습니다.</p>`;
    // ② 약정
    const com = s.cm.map((r) => ({ c: { lp: r.c.lp, ym: r.c.ym || "", cy: r.c.cy, am: r.c.am, us: usOf(r.c), ft: r.c.ft, rt: r.c.rt, st: r.c.st, rc: r.c.rc, ab: r.c.ab, sh: "약정내역(2022~)" }, x: (r.x || []).filter((v) => v.ledger) }))
      .concat(s.hi.map((r) => ({ c: { lp: r.c.lp, ym: r.c.ym || String(r.c.yr || ""), cy: r.c.cy, am: r.c.am, us: usOf(r.c), fe2: r.c.fe, st: r.c.st, rc: r.c.rc, ab: r.c.ab, sh: "약정내역(2010~21)" }, x: (r.x || []).filter((v) => v.ledger) })));
    if (com.length) blocks2.push({ t: "table", id: "flc", title: "LP 약정", sub: "대시보드 약정내역", cols: [T_("lp", "기관"), T_("ym", "약정", "text", { nw: 1 }), T_("am", "총약정금액", "amt"),
      T_("us", "USD 환산", "usd", { cu: "1" }), T_("ft", "수수료 합계(USD, 2022~)", "usd2", { cu: "1" }), T_("rt", "수수료율", "pct2"), T_("st", "수수료 상태", "tag"), T_("rc", "입금결의일", "text", { nw: 1 }),
      T_("fe2", "보수 조건", "text", { d: 1 }), T_("ab", "펀드(약칭)", "text", { d: 1 }), T_("sh", "시트", "text", { d: 1 })], rows: com.map((r, i) => Object.assign({ _i: i }, r)),
      sort: { k: "ym", d: -1 }, card: { title: "lp", sub: ["ym"], amt: "am", meta: ["us", "ft", "rt", "rc"], chips: ["st"] } });
    // ③ 청구
    const cfr = s.cf.slice().sort((a, b) => b.ym.localeCompare(a.ym)).map((x) => { const c = x.r.c, memo = typeof c.am !== "number" || !c.am;
      return { c: { m: memo ? "미정 (메모)" : x.ym, ty: memo ? "" : c.ty, cy: c.cy, am: memo ? null : c.am, st: c.st, nt: memo ? [c.ty, c.nt].filter(Boolean).join(" · ") : c.nt, fd: c.fd } }; });
    if (cfr.length) blocks3.push({ t: "table", id: "flf", title: "PA Fee 청구 일정", sub: "(총정리) 연도별 CF · 펀드 통화", cols: [T_("m", "시기", "text", { nw: 1 }), T_("ty", "보수 유형", "tag"), T_("am", "금액", "amt2"), T_("st", "상태", "tag"), T_("fd", "펀드 표기"), T_("nt", "메모")],
      rows: cfr.map((r, i) => Object.assign({ _i: i }, r)) });
    // ④ 입금
    if (s.led.length) blocks4.push({ t: "table", id: "fll", title: "수수료 입금", sub: "외화 수수료 입금 내역", cols: [T_("d", "입금결의일", "date"), T_("ty", "보수 유형", "tag"), T_("fx", "외화", "amt2"), T_("k", "원화(결의금액)", "won"),
      T_("lp", "관련 LP"), T_("fd", "펀드·내용"), T_("inv", "인보이스", "text", { d: 1 }), T_("bs", "산정근거·LP", "text", { d: 1 }), T_("nt", "비고", "text", { d: 1 })],
      rows: s.led.map((r, i) => ({ _i: i, c: r.c })), sort: { k: "d", d: -1 } });
    const cyr = new Map(); (T.cash ? T.cash.all : []).forEach((b) => (b.secs || []).forEach((x) => x.rows.forEach((r) => cyr.set(r, b.y || String(D.asof || "").slice(0, 4)))));
    const rev = s.cash.map((r) => ({ c: { d: r.c.b || r.c.a || "", ty: r.c.ty, st: r.c.st, k: r.c.k, fd: r.c.fd, sh: `${cyr.get(r)} 현금기준` } }))
      .concat(s.hist.map((r) => ({ c: { d: r.c.d || "", ty: r.c.ty, st: r.c.sd || r.c.st, k: r.c.k, fd: r.c.fd, sh: "수익 이력" } })));
    if (rev.length) blocks4.push({ t: "table", id: "flr", title: "수익 인식", sub: "현금기준 수익(2026~) · 수익 이력(2018~2025)", cols: [T_("d", "일자", "date"), T_("ty", "보수 유형", "tag"), T_("st", "구분", "tag"), T_("k", "금액(원)", "won"), T_("fd", "펀드 표기"), T_("sh", "시트", "text", { d: 1 })],
      rows: rev.map((r, i) => Object.assign({ _i: i }, r)), sort: { k: "d", d: -1 } });
    const t0 = s.tm[0];
    const GO = [["cm", "약정내역"], ["cf", "청구 일정"], ["led", "수수료 입금 내역"], [it.src === "cth" ? "cth" : "ct", "계약 표"]].filter(([k]) => T[k] || (k === "led" && s.led.length))
      .map(([k, l]) => { const t = T[k]; if (!t) return ""; const q = k === "cm" ? (s.cm[0] && s.cm[0].c.ab) || it.ab || "" : k === "led" ? (s.led[0] && (s.led[0].c.cfd || s.led[0].c.fd)) || "" : k === "cf" ? (s.cf[0] && s.cf[0].r.c.fd) || "" : (it.fd || it.cp).split("\n")[0];
        return q ? `<button type="button" class="lu-oc" data-sh="${h(t.s)}" data-q="${h(String(q).split("\n")[0])}">${h(l)}</button>` : ""; }).join("");
    B.innerHTML = `<div class="fl-sec">${html1}</div>
      <div class="fl-sec">${head("②", "LP 약정", s.nl ? `${s.nl}곳 · 약정 USD ${NUM(s.us, 0)} 환산 · 수수료(2022~) USD ${NUM(s.ft, 2)}` : "")}${com.length ? `<div class="fl-db" id="flB2"></div>` : `<p class="dd-none">이 계약과 이어진 약정내역이 없습니다.</p>`}</div>
      <div class="fl-sec">${head("③", "인보이스 청구", t0 ? `계약 조건: ${t0.start}` : "")}${cfr.length ? `<div class="fl-db" id="flB3"></div>` : `<p class="dd-none">연도별 CF(청구 일정)에 이 펀드 일정이 없습니다${t0 ? " — 위 계약 조건의 청구 시점을 보세요" : ""}.</p>`}</div>
      <div class="fl-sec">${head("④", "Cash 입금", s.led.length ? `입금 ${s.led.length}건 · ${NUM(s.ldw, 0)}원` : "")}${blocks4.length ? `<div class="fl-db" id="flB4"></div>` : `<p class="dd-none">수수료 입금 내역·수익 시트에 이어진 입금이 없습니다.</p>`}</div>
      ${GO ? `<div class="lu-orgs lu-go"><span class="lu-l">대시보드에서 보기</span>${GO}</div>` : ""}
      <p class="dd-note">약정·청구·입금은 계약의 펀드 이름·운용사로 대시보드·수수료 입금 내역을 맞춘 결과입니다. 표기가 많이 다르면 빠질 수 있습니다. 계약 조건은 계약서를 정리한 것 — 원문이 우선입니다.</p>`;
    if (blocks2.length) Dash.blocks(blocks2, $("#flB2", B), `fl${it.id}`);
    if (blocks3.length) Dash.blocks(blocks3, $("#flB3", B), `fl${it.id}`);
    if (blocks4.length) Dash.blocks(blocks4, $("#flB4", B), `fl${it.id}`);
    $$("[data-sh]", B).forEach((b) => b.onclick = () => go(() => { Dash.open(b.dataset.sh, b.dataset.q); if (typeof setTab === "function") setTab("dash"); }));
  }
  function close(fromPop) {
    const el = $("#flDd"); if (!el || el.hidden) return false;
    el.hidden = true; el.innerHTML = ""; document.body.classList.remove("dd-on-body");
    if (!fromPop && history.state && history.state.fl) { try { history.back(); return true; } catch (e) {} }
    return false;
  }
  function go(fn) { if (close()) after = fn; else fn(); }
  addEventListener("popstate", () => { const el = $("#flDd"); if (el && !el.hidden) close(true); if (after) { const fn = after; after = null; setTimeout(fn, 0); } });
  addEventListener("keydown", (e) => { if (e.key !== "Escape") return; const el = $("#flDd"); if (el && !el.hidden) close(); });

  return { attach, open, items: () => ITEMS };
})();
if (typeof module !== "undefined") module.exports = Flow;
