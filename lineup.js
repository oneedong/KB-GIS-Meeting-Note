/*
 * 라인업 탭 — 해외대체 펀드 라인업(고객 제공용 엑셀 'Fund Line-up')을 휴대폰·PC에서 찾아보는 읽기 전용 화면.
 * 데이터: lineup.enc.json (미팅노트 DB와 같은 비밀번호·salt 로 잠근 사본. scripts/lineup_build.py → scripts/vault.mjs)
 *   { asof, title, source, acs[], notice[], funds[]: { no, fund, note?, gp, ac, type, strategy, target, geo, structure,
 *     size, ret, status, timeline, overview, details, track, lastmod('YY.MM.DD), lm(YYYY-MM-DD) } }
 * 셀 글자는 엑셀 그대로, 모든 칸을 누르지 않고 바로 보여준다(고치지 않음). 내용을 바꾸려면 엑셀을 고친 뒤 Claude에 라인업 업데이트를 요청한다.
 * 펀드를 누르면 '펀드 연동 정보' 서랍(사용자 요청 2026-12-14: 계약일·약정 기관·기관별 수수료 등 관련 정보를 모두 연동) —
 *   대시보드·수수료 원장·미팅노트에서 이름·약칭으로 맞춘 행(lineup-link.js)을 표로. 표는 Dash.blocks(대시보드와 같은 표: 펼침·합계·휴대폰 카드).
 * 판매·라인업 펀드 기사(사용자 요청 2026-12-20: 마켓 앱 기사가 당사 판매 펀드와 연관이 있으면 이 앱에도) — fundnews.enc.json
 *   (scripts/fundnews.mjs 가 고르고 검토한 기사만, docs/FUNDNEWS.md). 탭 위 목록 + 펀드 서랍 '관련 기사'.
 */
const Lineup = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LS = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  let D = null, state = "idle", err = "", loadP = null;
  let ac = LS.get("kbnote-lac", ""), st = "", q = "", recent = false;
  let focus = 0;   // 통합 검색에서 고른 펀드(그 줄로 이동해 잠깐 표시)
  const STATUS = ["모집 중", "상시 모집", "모집 예정", "모집 완료"];
  const TONE = { "모집 중": "s-go", "상시 모집": "s-done", "모집 예정": "s-watch", "모집 완료": "s-no" };
  const SHORT = { "Private Equity": "PE", "Private Credit": "Private Credit", "Real Estate": "Real Estate", "Infrastructure": "Infra", "Aviation": "Aviation", "Multi-Asset": "Multi-Asset" };
  const FIELDS = ["fund", "note", "gp", "ac", "type", "strategy", "target", "geo", "structure", "size", "ret", "status", "timeline", "overview", "details", "track"];

  function ensure() {
    if (D) return Promise.resolve(D);
    if (loadP) return loadP;
    state = "loading"; paint();
    loadP = Vault.openExtra("lineup.enc.json").then((r) => {
      if (r.data && Array.isArray(r.data.funds) && r.data.funds.length) { D = r.data; state = "ready"; news(); }
      else { state = "error"; err = r.error || "broken"; }
      loadP = null; paint(); return D;
    });
    return loadP;
  }
  function data() {
    if (D) return Promise.resolve(D);
    if (state === "error" && (err === "missing" || err === "mismatch")) return Promise.resolve(null);
    return ensure().catch(() => null);
  }
  // 다른 화면(통합 검색 등)에서 펀드 하나로 바로 가게 한다
  function open(no) { ac = ""; st = ""; q = ""; recent = false; focus = Number(no); }
  function render() { if (!D && state !== "loading" && state !== "error") ensure(); paint(); }

  const dot = (iso) => (iso ? iso.replace(/-/g, ".") : "");
  // 최근 수정 = 가장 최근 수정일과 같은 주(6일 안)에 고친 펀드 — 이번 업데이트에서 바뀐 펀드(주 1회 갱신이면 지난번 것은 빠진다)
  function recentSet() {
    const last = D.funds.map((f) => f.lm).filter(Boolean).sort().pop();
    if (!last) return new Set();
    const t = new Date(last + "T00:00:00").getTime() - 6 * 864e5;
    return new Set(D.funds.filter((f) => f.lm && new Date(f.lm + "T00:00:00").getTime() >= t).map((f) => f.no));
  }
  const words = () => q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (f) => FIELDS.map((k) => f[k] || "").join("\n").toLowerCase();
  function mark(s) {   // 검색어 표시(글자는 그대로, 이스케이프 뒤에 감싼다)
    let out = h(s);
    words().forEach((w) => { const e = h(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); if (e) out = out.replace(new RegExp(e, "gi"), (m) => `<mark>${m}</mark>`); });
    return out;
  }
  const val = (s) => (s && s !== "-" ? mark(s) : `<span class="lu-na">-</span>`);

  function filtered(base) {
    const ws = words(), rs = recent ? recentSet() : null;
    return D.funds.filter((f) => (!base || !ac || f.ac === ac) && (!st || f.status === st) && (!rs || rs.has(f.no)) && ws.every((w) => hay(f).includes(w)));
  }

  function paint() {
    const el = $("#luMain"), sec = $("#p-lineup"); if (!el || (sec && sec.hidden)) { if (sec && typeof tabStale === "function") tabStale("lineup"); return; }   // 라인업 탭이 보일 때만(못 그린 것은 app.js 에 알림)
    if (!D) {
      const msg = state === "error"
        ? ({ missing: "아직 올라온 라인업이 없습니다.", mismatch: "라인업이 다른 비밀번호로 잠겨 있습니다. Claude에 라인업 업데이트를 다시 요청해 주세요.",
             network: "라인업을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.", locked: "먼저 비밀번호로 앱을 열어 주세요." }[err] || "라인업을 열지 못했습니다.")
        : "라인업을 여는 중…";
      el.innerHTML = `<div class="empty">${h(msg)}</div>`;
      if (state === "error") { const b = document.createElement("button"); b.className = "btn sm"; b.textContent = "다시 시도"; b.onclick = () => { state = "idle"; ensure(); }; el.firstChild.append(document.createElement("br"), b); }
      return;
    }
    const n = (s) => D.funds.filter((f) => f.status === s).length;
    const sts = STATUS.filter((s) => n(s)).concat(D.funds.some((f) => !STATUS.includes(f.status)) ? ["-"] : []);
    const rc = recentSet().size;
    el.innerHTML = `
      <div class="lu-head"><div class="t"><div class="eyebrow">펀드 라인업 · 기준일 ${h(dot(D.asof))}</div>
        <h2>해외대체 펀드 라인업 <small>${D.funds.length}개 펀드 · ${D.acs.length}개 자산군</small></h2></div></div>
      <div id="luKpi"></div>
      <div id="luNews"></div>
      <div class="lu-tools">
        <input id="luq" type="search" placeholder="펀드명·운용사·전략·지역·일정 검색" value="${h(q)}" aria-label="라인업 검색">
        <select id="luSt" aria-label="모집 상태"><option value="">상태 전체</option>${sts.map((s) => `<option${s === st ? " selected" : ""}>${h(s)}</option>`).join("")}</select>
        <button class="qbtn" id="luNew" type="button" aria-pressed="${recent}" title="이번 업데이트(가장 최근 수정일에서 6일 안)에 고친 펀드만">최근 수정 <span>${rc}</span></button>
      </div>
      <div class="utabs lu-seg" role="group" aria-label="자산군"></div>
      <div class="lu-cnt" id="luCnt"></div>
      <div id="luBody"></div>
      <p class="basis">${D.notice.map(h).join("<br>")}<br>원본: ${h(D.source || "")} · ${h(D.generatedAt || "")} 정리 · 엑셀 셀 글자를 그대로 보여주는 읽기 전용 화면입니다.</p>`;
    Dash.blocks([{ t: "kpis", id: "k", items: [
      { l: "전체 펀드", v: D.funds.length, f: "n0", u: "개", s: D.acs.map((a) => `${SHORT[a] || a} ${D.funds.filter((f) => f.ac === a).length}`).join(" · ") },
      { l: "모집 중", v: n("모집 중"), f: "n0", u: "개", s: "Closed-end 펀드레이징 진행" },
      { l: "상시 모집", v: n("상시 모집"), f: "n0", u: "개", s: "Evergreen·BDC 등" },
      { l: "모집 완료", v: n("모집 완료"), f: "n0", u: "개", s: "Final close 완료" },
    ] }], $("#luKpi"), "lu");
    paintNews();
    $("#luq").oninput = (e) => { q = e.target.value; paintBody(); };
    $("#luSt").onchange = (e) => { st = e.target.value; paintBody(); };
    $("#luNew").onclick = (e) => { recent = !recent; e.currentTarget.setAttribute("aria-pressed", String(recent)); paintBody(); };
    paintBody();
  }

  function paintBody() {
    const seg = $(".lu-seg"), body = $("#luBody"); if (!seg || !body) return;
    const pool = filtered(false);
    seg.innerHTML = [""].concat(D.acs).map((a) => `<button type="button" data-ac="${h(a)}" aria-pressed="${a === ac}">${h(a ? SHORT[a] || a : "전체")} <span>${a ? pool.filter((f) => f.ac === a).length : pool.length}</span></button>`).join("");
    $$("button", seg).forEach((b) => b.onclick = () => { ac = b.dataset.ac; LS.set("kbnote-lac", ac); paintBody(); });
    const list = filtered(true);
    $("#luCnt").textContent = `${list.length}개 펀드${q || st || recent || ac ? ` (전체 ${D.funds.length}개 중)` : ""}`;
    if (!list.length) { body.innerHTML = `<div class="empty">조건에 맞는 펀드가 없습니다.</div>`; return; }
    const head = `<div class="lu-hd" aria-hidden="true"><span>No</span>${COLS.map(([, l]) => `<span>${l}</span>`).join("")}</div>`;
    body.innerHTML = D.acs.filter((a) => list.some((f) => f.ac === a)).map((a) => {
      const fs = list.filter((f) => f.ac === a);
      return `<section class="lu-sec"><h3>${h(a)} <small>${fs.length}개</small></h3>${head}${fs.map(card).join("")}</section>`;
    }).join("");
    const hit = focus && $(`.lu-f[data-no="${focus}"]`, body);
    focus = 0;
    if (hit) { hit.classList.add("lu-hit"); hit.scrollIntoView({ block: "center" }); setTimeout(() => hit.classList.remove("lu-hit"), 2600); }
    // 펀드(카드·줄)를 누르면 연동 정보 — 글자를 끌어서 고르는 중이면 열지 않는다(단추는 늘 연다)
    body.onclick = (e) => {
      const a = e.target.closest(".lu-f"); if (!a || e.target.closest("a,input,select,textarea")) return;
      const sel = window.getSelection && getSelection(); if (sel && String(sel).trim() && !e.target.closest(".lu-lk")) return;
      openLink(+a.dataset.no);
    };
    if (!LK && !lkP && !lkErr) links();
  }

  // ── 판매·라인업 펀드 기사(fundnews.enc.json) ──────────────────────
  // { asof, items[]: { id, title, tko?, source, date('MM.DD'), ts(ISO), url, lang, funds[]: { key, kind:'cm'|'lu', gp, ab, fn, no?, ac, why } } }
  // 파일이 없거나(아직 기사 없음) 못 열면 목록을 숨긴다 — 라인업 화면은 그대로.
  let FN = null, fnP = null, fnAll = false;
  function news() {
    if (FN) return Promise.resolve(FN);
    if (fnP) return fnP;
    fnP = Vault.openExtra("fundnews.enc.json").then((r) => {
      FN = r.data && Array.isArray(r.data.items) ? r.data : { items: [] }; fnP = null;
      paintNews(); if (LK) $$(".lu-lk[data-lk]").forEach((b) => { b.innerHTML = lkLabel(+b.dataset.lk); });
      return FN;
    }, () => { FN = { items: [] }; fnP = null; return FN; });
    return fnP;
  }
  const kst = (x) => { const t = Date.parse(x.ts || ""); return isNaN(t) ? "" : new Date(t + 9 * 36e5).toISOString().slice(0, 10); };
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "")) ? String(u) : "");
  function newsLi(x, only) {
    const u = safeUrl(x.url), t = x.tko && x.lang !== "ko" ? x.tko : x.title;
    const fs = (x.funds || []).filter((f) => !only || only.has(f.key));
    const w0 = (fs[0] && fs[0].why) || "", norm = (v) => String(v || "").replace(/\s+/g, "");
    const why = w0 && !norm(t).includes(norm(w0).slice(0, 40)) && !norm(x.title).includes(norm(w0).slice(0, 40)) ? w0 : "";   // 제목을 되풀이하는 근거(유료 기사 — 본문 없음)는 숨김
    const tag = (f) => f.kind === "lu"
      ? `<button type="button" class="lu-oc lu-nf" data-lno="${h(f.no)}" title="라인업 펀드 연동 정보로">라인업 · ${h(f.ab || f.fn)}</button>`
      : `<span class="lu-oc lu-nf" title="${h(f.fn)}">판매 · ${h(f.gp)} ${h(f.ab || f.fn)}</span>`;
    const head = `<span class="d">${h(dot(kst(x)))}</span><span class="o"><b>${h(t)}</b><em class="lu-mk">${h(x.source || "")}</em></span>`
      + (why ? `<span class="s">${h(why.length > 180 ? why.slice(0, 178) + "…" : why)}</span>` : "");
    return `<li>${u ? `<a class="lu-mi" href="${h(u)}" target="_blank" rel="noopener noreferrer">${head}</a>` : `<div class="lu-mi">${head}</div>`}`
      + `${only ? "" : `<div class="lu-orgs lu-nfs">${fs.map(tag).join("")}</div>`}</li>`;
  }
  function paintNews() {
    const el = $("#luNews"); if (!el) return;
    const it = (FN && FN.items) || [];
    if (!it.length) { el.innerHTML = ""; return; }
    const N = 4, show = fnAll ? it : it.slice(0, N);
    el.innerHTML = `<section class="blk pnl lu-mts lu-news"><div class="bh"><h3>판매·라인업 펀드 기사 <small>${it.length}건</small></h3>
      <small class="bu">마켓 앱 기사 중 당사 판매 펀드(약정내역)·라인업 펀드와 운용사·펀드명(호수·약칭)이 맞는 기사 · 누르면 기사 원문${FN.asof ? ` · ${h(dot(FN.asof))} 기준` : ""}</small></div>
      <ul class="lu-ml">${show.map((x) => newsLi(x)).join("")}</ul>
      ${it.length > N ? `<button type="button" class="btn sm lu-mmore" id="luNMore">${fnAll ? "접기" : `${it.length - N}건 더 보기`}</button>` : ""}</section>`;
    const mb = $("#luNMore", el); if (mb) mb.onclick = () => { fnAll = !fnAll; paintNews(); };
    $$("[data-lno]", el).forEach((b) => b.onclick = () => openLink(+b.dataset.lno));
  }

  // 모든 칸을 바로 보여준다(사용자 요청 2026-11-17: 펀드를 눌러 펼치지 않고 다 보이게).
  // 한 펀드 = 칸 하나씩(라벨 + 값). 넓은 PC(본문 1600px 이상)는 엑셀처럼 한 줄 표, 그 밖에는 카드(라벨 위·값 아래).
  const COLS = [["nm", "펀드 · 운용사"], ["ts", "투자유형 · 전략"], ["target", "투자대상"], ["geo", "투자지역"], ["structure", "펀드구조"],
    ["size", "목표규모"], ["ret", "목표수익률"], ["status", "상태"], ["timeline", "모집 일정·현황"], ["overview", "개요"], ["details", "비고"],
    ["track", "주요 실적"], ["lastmod", "최종 수정일"]];
  const pill = (f) => (f.status && f.status !== "-" ? `<em class="lu-pill ${TONE[f.status] || ""}">${h(f.status)}</em>` : `<span class="lu-na">-</span>`);
  function card(f) {
    const v = { ts: [f.type, f.strategy].filter((x) => x && x !== "-").join(" · ") || "-" };
    const cell = ([k, l]) => {
      if (k === "nm") return `<div class="lu-c lu-nm"><div class="lu-nt"><b>${mark(f.fund)}</b>${f.note ? `<em>${mark(f.note)}</em>` : ""}<small>${mark(f.gp)}</small>`
        + `<button type="button" class="lu-lk" data-lk="${f.no}" aria-haspopup="dialog">${lkLabel(f.no)}</button></div>`
        + `<div class="lu-side">${pill(f)}<span class="lu-lm2">수정 ${h(f.lastmod)}</span></div></div>`;   // 카드 머리: 상태·수정일을 이름 옆에
      if (k === "status") return `<div class="lu-c lu-st">${pill(f)}</div>`;
      if (k === "lastmod") return `<div class="lu-c lu-lm">${h(f.lastmod)}</div>`;
      return `<div class="lu-c lu-${k}"><i>${l}</i><span>${val(k in v ? v[k] : f[k])}</span></div>`;
    };
    return `<article class="lu-f" data-no="${f.no}"><div class="lu-c lu-no">${f.no}</div>${COLS.map(cell).join("")}</article>`;
  }


  // ── 펀드 연동 정보(사용자 요청 2026-12-14) ─────────────────────────
  // 대시보드(약정·계약·마케팅·수익·RFP·시딩·로드쇼)·수수료 원장·미팅노트에서 이 펀드 행을 모아 서랍(#luDd)에. 맞추는 규칙은 lineup-link.js
  let LK = null, lkP = null, lkErr = false, cur = 0, after = null, OIX = null;
  const NUM = (v, d) => Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const kn = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  function links() {
    if (LK) return Promise.resolve(LK);
    if (lkP) return lkP;
    if (!D) return Promise.resolve(null);
    lkP = Dash.data().then((dz) => {
      try { LK = LuLink.build(D, dz, typeof M !== "undefined" && Array.isArray(M) ? M : []); LK.dz = dz; }
      catch (e) { console.error(e); lkErr = true; LK = null; }
      lkP = null;
      $$(".lu-lk[data-lk]").forEach((b) => { b.innerHTML = lkLabel(+b.dataset.lk); });
      return LK;
    }, () => { lkErr = true; lkP = null; return null; });
    return lkP;
  }
  // 기관 이름 → 앱 기관(GP 제외). 약정내역 표기는 부서·계정 꼬리를 떼고도(app.js lpKeys)
  function orgFor(...ls) {
    if (!OIX) {
      OIX = new Map();
      if (typeof O !== "undefined" && typeof orgKeys === "function") O.filter((o) => o.type !== "GP").forEach((o) => orgKeys(o).forEach((k) => { if (!OIX.has(k)) OIX.set(k, o); }));
    }
    for (const l of ls) { if (!l) continue; for (const k of (typeof lpKeys === "function" ? lpKeys(l) : [kn(l)])) if (OIX.has(k)) return OIX.get(k); }
    return null;
  }
  const lkKey = (t, c) => kn([t, c.gp || "", String(c.ab || "").replace(/\n/g, " "), c.lp || ""].join("|"));   // dash.js linkLedger 와 같은 꼴
  const feeOnly = (lp) => !String(lp || "").trim() || lp === "(기관 미기재)" || /\bfee\b|수수료/i.test(lp);   // 'Reporting fee'·'Annual Fee'·기관 없는 줄(기관 수에 안 셈)
  const T_ = (k, l, f, x) => Object.assign({ k, l, f: f || "text" }, x || {});
  const FYC = [T_("y", "연도"), T_("u", "USD 환산", "usd"), T_("f", "수수료(USD)", "usd2"), T_("r", "수수료율", "pct2")];

  // 한 펀드의 연결 행 → 화면용 목록(서랍·카드 건수가 같은 값을 쓰게 한 번만)
  function model(no) {
    const o = (LK && LK.get(no)) || {};
    if (o._m) return o._m;
    const T = (LK && LK.T) || {}, YS = [];
    if (T.cm) T.cm.b.cols.forEach((c) => { const m = /^f(\d{4})$/.exec(c.k); if (m) YS.push(m[1]); });
    YS.sort().reverse();
    const og = new Map(); (o.og || []).forEach((it) => (it.r.lk || []).forEach((k) => og.set(kn(k), { it, n: it.r.lk.length })));
    const used = new Set(), gLabel = (g) => (g ? String(g.it.h || "").replace(/^\d+\.\s*/, "") : "");
    // 약정 통화가 USD 가 아니면(EUR 등, 사용자 요청 2026-12-14: USD 환산은 기본, 약정 통화로도 같이) 수수료를 약정 통화로 되돌린다:
    //   그 해 수수료(USD) × 총약정금액 ÷ 그 해 USD 환산(엑셀이 쓴 환산 비율 그대로). 비율이 없으면 기준일 환율(dz.fx)
    const fxK = (cy) => { const f = LK && LK.dz && LK.dz.fx, v = f && f[String(cy || "").toLowerCase()]; return f && f.usd && v ? f.usd / v : null; };
    const kOf = (am, u, cy) => (typeof am === "number" && am && typeof u === "number" && u ? am / u : fxK(cy));
    const inCy = (usd, k) => (typeof usd === "number" && k != null ? usd * k : null);
    const com = [], fyc = [];
    (o.cm || []).forEach((it) => {
      const c = it.r.c, g = og.get(lkKey("cm", c)), gl = gLabel(g), X = c.cy || "USD", nu = X !== "USD"; if (g) used.add(g.it);
      const us = YS.map((y) => c["u" + y]).find((v) => typeof v === "number" && v) || (g && g.n === 1 ? g.it.r.c.us : null);
      const fy = YS.filter((y) => c["f" + y] || c["u" + y]).map((y) => ({ y, u: c["u" + y], f: c["f" + y], r: c["r" + y], cy: X, fc: nu ? inCy(c["f" + y], kOf(c.am, c["u" + y], X)) : c["f" + y] }));
      const fc = !nu ? c.ft : fy.some((z) => z.fc != null) ? fy.reduce((a, z) => a + (z.fc || 0), 0) : inCy(c.ft, kOf(c.am, us, X));
      fyc.push({ X, fy });
      com.push({ gl, c: { lp: c.lp || "(기관 미기재)", ym: c.ym || "", cy: c.cy, am: c.am, us, ft: c.ft, fc, rt: c.rt, st: c.st, rc: c.rc, ab: c.ab, fn: c.fn, nm: gl && gl !== c.lp ? gl : "", sh: "약정내역(2022~현재)", vi: c.vi },
        x: (fy.length ? [{ h: "연도별 수수료(약정내역)", cols: nu ? FYC.slice(0, 3).concat(T_("fc", `수수료(${X})`, "amt2"), FYC[3]) : FYC, rows: fy }] : []).concat((it.r.x || []).filter((v) => v.ledger)) });
    });
    (o.hi || []).forEach((it) => {
      const c = it.r.c, g = og.get(lkKey("hi", c)), gl = gLabel(g), gc = g && g.n === 1 ? g.it.r.c : {}, X = c.cy || "USD"; if (g) used.add(g.it);
      com.push({ gl, c: { lp: c.lp || "(기관 미기재)", ym: c.ym || String(c.yr || ""), cy: c.cy, am: c.am, us: gc.us, ft: gc.fe, fc: X === "USD" ? gc.fe : inCy(gc.fe, kOf(c.am, gc.us, X)), rt: gc.rt, st: gc.fs, rc: c.rc, ab: c.ab, fn: c.fn,
        nm: gl && gl !== c.lp ? gl : "", sh: "약정내역(2010~2021)", fe2: c.fe, fr: c.fr, ps: c.st, vi: c.vi }, x: (it.r.x || []).filter((v) => v.ledger) });
    });
    // 약정내역 행과 이어지지 않은 기관별 약정 행(연결 키 없음 — 드묾). 같은 펀드·같은 기관 약정내역 행이 이미 있으면 빼고
    const keysOf = (l) => (typeof lpKeys === "function" ? lpKeys(l) : [kn(l)]);
    const same = (lp, gl) => { const a = orgFor(lp), b = orgFor(gl); if (a && b) return a === b; const K = keysOf(lp); return keysOf(gl).some((k) => K.includes(k)); };
    (o.og || []).filter((it) => !used.has(it)).forEach((it) => {
      const c = it.r.c, gl = String(it.h || "").replace(/^\d+\.\s*/, "");
      if (com.some((x) => kn(x.c.ab) === kn(c.ab) && same(x.c.lp, gl))) return;
      const X = c.cy || "USD";
      com.push({ gl, c: { lp: gl || c.nm || "(기관 미기재)", ym: String(c.yr || ""), cy: c.cy, am: c.am, us: c.us, ft: c.fe, fc: X === "USD" ? c.fe : inCy(c.fe, kOf(c.am, c.us, X)), rt: c.rt, st: c.fs, rc: c.rc, ab: c.ab, fn: c.fn, sh: "기관별 약정", ps: c.st }, x: [] });
    });
    const chips = new Map();
    com.forEach((x) => {
      if (feeOnly(x.c.lp)) return;
      const org = orgFor(x.c.lp, x.gl), key = org ? "o:" + org.id : "l:" + kn(x.gl || x.c.lp);
      const ch = chips.get(key) || { org, l: org ? org.name : x.gl || x.c.lp, us: 0, n: 0 };
      ch.us += +x.c.us || 0; ch.n++; chips.set(key, ch);
    });
    const fy = YS.map((y) => {
      const z = { y, u: 0, f: 0 };
      fyc.forEach(({ X, fy: rs }) => rs.filter((q) => q.y === y).forEach((q) => { z.u += +q.u || 0; z.f += +q.f || 0; if (X !== "USD" && q.fc != null) z["c_" + X] = (z["c_" + X] || 0) + q.fc; }));
      z.r = z.u ? z.f / z.u : null; return z;
    }).filter((z) => z.u || z.f);
    // 펀드 단위 환산 비율(약정 통화 ÷ USD) — 월별 발생·마케팅 리스트의 USD 금액을 약정 통화로
    const kf = (X, y) => { let a = 0, u = 0; (o.cm || []).forEach((it) => { const c = it.r.c; if ((c.cy || "USD") === X && typeof c.am === "number" && +c["u" + y]) { a += c.am; u += +c["u" + y]; } }); return u ? a / u : fxK(X); };
    const seen = new Set(), cons = [];
    [["ct", "PA 계약 현황(2026)"], ["cth", "PA 계약 현황(2023~25)"]].forEach(([s, nm]) => (o[s] || []).forEach((it) => {
      const c = it.r.c, k = [c.dt || "", kn(c.cp), kn(c.ty)].join("|"); if (seen.has(k)) return; seen.add(k);
      cons.push({ c: { dt: c.dt || "", cp: c.cp, ty: c.ty, st: c.st || c.g || "", fe: c.fe, fd: it.p || c.fd, mm: c.mm, sh: nm } });
    }));
    const rev = (o.cash || []).map((it) => { const c = it.r.c; return { c: { d: c.b || c.a || "", ty: c.ty, st: c.st, k: c.k, i: "", fd: c.fd, sh: "2026 현금기준", n: c.n } }; })
      .concat((o.hist || []).map((it) => { const c = it.r.c; return { c: { d: c.d || "", ty: c.ty, st: c.sd || c.st, k: c.k, i: c.i, fd: c.fd, sh: "수익 이력", n: c.n } }; }));
    const si = o.si || [];
    const sd = (o.sd || []).map((it) => { const c = it.r.c, x = (si.find((y) => y.r.c.no === c.no || y.r.c.fd === c.fd) || { r: { c: {} } }).r.c;
      return { c: Object.assign({}, c, { dp: x.dp, cd: x.cd, sdd: x.sd, md: x.md, sl: x.sl, co: x.co }) }; });
    const byD = (a, b) => String(b.m.date || "").localeCompare(String(a.m.date || ""));
    o._m = {
      com, chips: [...chips.values()].sort((a, b) => b.us - a.us || b.n - a.n), fy, kf, cons, rev,
      led: (o.led || []).map((it) => ({ c: it.r.c })),
      mk: (o.mk || []).map((it) => ({ c: it.r.c })), mon: (o.mon || []).map((it) => ({ c: Object.assign({ m: it.h }, it.r.c) })),
      cf: (o.cf || []).map((it) => ({ c: Object.assign({ m: it.h }, it.r.c) })), rf: (o.rf || []).map((it) => ({ c: Object.assign({ p: it.p }, it.r.c) })),
      sd, rs: (o.rs || []).map((it) => ({ c: it.r.c })), mt: (o.mt || []).slice().sort(byD), mg: (o.mg || []).slice().sort(byD),
    };
    return o._m;
  }
  // 이 라인업 펀드의 기사: 라인업 번호로 맞은 것 + 연동된 약정내역 행(운용사|약칭)으로 맞은 판매 펀드 기사
  function newsKeys(no) {
    const o = (LK && LK.get(no)) || {};
    return new Set([`lu|${no}`].concat((o.cm || []).concat(o.hi || []).map((it) => `${it.r.c.gp}|${it.r.c.ab || it.r.c.fn}`)));
  }
  function newsOf(no) {
    if (!FN || !FN.items.length) return [];
    const K = newsKeys(no);
    return FN.items.filter((x) => (x.funds || []).some((f) => K.has(f.key)));
  }
  function lkLabel(no) {
    if (!LK) return lkErr ? "연동 정보" : "연동 정보 <i>…</i>";
    const m = model(no);
    const f = D && D.funds.find((x) => x.no === no), fc = f && f.status !== "모집 완료" ? cands(f).list.length : 0;
    const ps = [["계약", m.cons.length, "건"], ["약정", m.chips.length, "곳"], ["입금", m.led.length, "건"], ["RFP", m.rf.length, "건"], ["미팅", m.mt.length + m.mg.length, "건"], ["기사", newsOf(no).length, "건"], ["후보", fc, "곳"]]
      .filter((x) => x[1]).map(([l, n, u]) => `<span>${l} <b>${n}</b>${u}</span>`);
    return ps.length ? `연동 ${ps.join("")}` : "연동 정보";
  }

  function openLink(no) {
    const f = D && D.funds.find((x) => x.no === no); if (!f) return;
    cur = no;
    let el = $("#luDd");
    if (!el) { el = document.createElement("div"); el.id = "luDd"; el.className = "dd-wrap"; document.body.appendChild(el); }
    el.innerHTML = `<div class="dd-back" data-x="1"></div><aside class="dd lu-dd" role="dialog" aria-modal="true" aria-labelledby="luDdT">
      <header class="dd-h"><div><div class="eyebrow">펀드 연동 정보 · ${h(f.ac)}${f.status && f.status !== "-" ? " · " + h(f.status) : ""}</div><h3 id="luDdT">${h(f.fund)}</h3><div class="lu-dgp">${h(f.gp)}</div></div>
        <button type="button" class="btn sm" data-x="1">닫기</button></header>
      <div id="luDdB"><div class="dd-none">연동 정보를 모으는 중…</div></div></aside>`;
    el.hidden = false; document.body.classList.add("dd-on-body");
    if (!(history.state && history.state.lu)) { try { history.pushState({ lu: no }, "", location.hash); } catch (e) {} }
    $$("[data-x]", el).forEach((b) => b.onclick = () => closeLink());
    $(".dd-h .btn", el).focus();
    Promise.all([links(), news()]).then(() => { if (cur === no && !el.hidden) paintLink(f); });
  }
  function closeLink(fromPop) {
    const el = $("#luDd"); if (!el || el.hidden) return false;
    el.hidden = true; el.innerHTML = ""; cur = 0; document.body.classList.remove("dd-on-body");
    if (!fromPop && history.state && history.state.lu) { try { history.back(); return true; } catch (e) {} }
    return false;
  }
  // 서랍에서 다른 화면(기관·미팅·대시보드)으로: 서랍 기록을 먼저 지운 뒤 이동(휴대폰 뒤로가기 순서)
  function go(fn) { if (closeLink()) after = fn; else fn(); }
  addEventListener("popstate", () => { const el = $("#luDd"); if (el && !el.hidden) closeLink(true); if (after) { const fn = after; after = null; setTimeout(fn, 0); } });
  addEventListener("keydown", (e) => { if (e.key !== "Escape") return; const el = $("#luDd"); if (el && !el.hidden) closeLink(); });

  function paintLink(f) {
    const B = $("#luDdB"); if (!B) return;
    if (!LK) { B.innerHTML = `<div class="dd-none">연동 정보를 만들지 못했습니다. 대시보드 탭이 열리는지 확인해 주세요.</div>`; return; }
    const m = model(f.no), dz = LK.dz, T = LK.T || {}, Y = dz ? String(dz.asof || "").slice(0, 4) : "";
    const sum = (a, k) => a.reduce((s, x) => s + (+x.c[k] || 0), 0);
    const amtTxt = (rows) => {
      const by = new Map(); rows.forEach((x) => { if (typeof x.c.am === "number") by.set(x.c.cy || "", (by.get(x.c.cy || "") || 0) + x.c.am); });
      return [...by].map(([cy, v]) => (cy === "KRW" ? `${NUM(v / 1e8, 2)}억원` : `${cy} ${NUM(v / 1e6, 2).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}M`)).join(" · ");
    };
    const inst = m.com.filter((x) => !feeOnly(x.c.lp));
    // 약정 통화: USD 가 아닌 약정이 있으면 약정 통화 금액 칸을 더한다(USD 환산 칸은 그대로)
    const curs = [...new Set(m.com.filter((x) => typeof x.c.am === "number").map((x) => x.c.cy || "USD"))], nonU = curs.filter((c) => c !== "USD");
    const one = curs.length === 1 && nonU.length === 1 ? nonU[0] : "";
    const byCy = (rows, k) => { const by = new Map(); rows.forEach((x) => { const cy = x.c.cy || "USD", v = x.c[k]; if (cy !== "USD" && typeof v === "number" && v) by.set(cy, (by.get(cy) || 0) + v); }); return [...by].map(([cy, v]) => `${cy} ${NUM(v, 2)}`).join(" · "); };
    const cyLab = (rows) => { const s = [...new Set(rows.map((x) => x.c.cy || "USD").filter((c) => c !== "USD"))]; return s.length === 1 ? s[0] : "약정 통화"; };
    const toCy = (rows, pairs) => rows.map((x) => { const X = x.c.cy || "USD"; if (X === "USD") return x; const k = m.kf(X, Y), c = Object.assign({}, x.c);
      pairs.forEach(([from, to]) => { if (typeof c[from] === "number" && k != null) c[to] = c[from] * k; }); return Object.assign({}, x, { c }); });
    const last = m.cons.map((x) => x.c).filter((c) => c.dt).sort((a, b) => b.dt.localeCompare(a.dt))[0];
    const ledLast = m.led.map((x) => x.c.d).filter(Boolean).sort().pop();
    const K = [];
    if (m.cons.length) K.push({ l: "계약", v: m.cons.length, f: "n0", u: "건", s: last ? `최근 ${last.dt}${last.ty ? " · " + last.ty : ""}` : "계약일 미기재" });
    if (m.chips.length) K.push({ l: "약정 기관", v: m.chips.length, f: "n0", u: "곳", s: [amtTxt(inst), nonU.length && sum(inst, "us") ? `USD ${NUM(sum(inst, "us") / 1e6, 2).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}M 환산` : ""].filter(Boolean).join(" · ") });
    if (sum(m.com, "ft")) { const fcT = byCy(m.com, "fc");
      K.push({ l: "약정내역 수수료 (USD, 2022~)", v: sum(m.com, "ft"), f: "usd2", cu: 1, s: fcT ? `${fcT}${one ? "" : " (약정 통화분)"} · 기관별 합계` : "기관별 수수료 합계" }); }
    if (m.led.length) K.push({ l: "수수료 입금", v: sum(m.led, "k"), f: "wk", u: "억", s: `${m.led.length}건${ledLast ? " · 최근 입금결의일 " + ledLast : ""}` });
    if (m.rev.length) K.push({ l: "수익 인식 (2018~)", v: sum(m.rev, "k"), f: "wk", u: "억", s: `${m.rev.length}건` });
    if (m.mt.length + m.mg.length) K.push({ l: "관련 미팅", v: m.mt.length + m.mg.length, f: "n0", u: "건", s: `펀드 언급 ${m.mt.length} · 운용사 ${m.mg.length}` });
    const S = [];   // [{ id, l, n, blocks | html }]
    const tbl = (id, title, sub, cols, rows, x) => Object.assign({ t: "table", id, title, sub, cols, rows: rows.map((r, i) => Object.assign({ _i: i }, r)) }, x || {});
    if (m.com.length) {
      const chips = m.chips.map((c) => c.org ? `<button type="button" class="lu-oc" data-oid="${h(c.org.id)}" title="기관 상세로">${h(c.l)}</button>` : `<span class="lu-oc">${h(c.l)}</span>`).join("");
      S.push({ id: "lc", l: "약정 기관", n: m.chips.length, html: m.chips.length ? `<div class="lu-orgs"><span class="lu-l">약정 기관 ${m.chips.length}곳</span>${chips}</div>` : "",
        blocks: [tbl("lc", "약정 기관·수수료", `대시보드 약정내역(2022~현재·2010~2021) · 행을 누르면 연도별 수수료·입금 건${nonU.length ? ` · ${one || "약정 통화"} 수수료 = USD 수수료 × 총약정금액 ÷ USD 환산` : ""}`, [
          T_("lp", "기관"), T_("ym", "약정", "text", { nw: 1 }), T_("am", "총약정금액", "amt"), T_("us", "USD 환산", "usd", { cu: 1 }),
          T_("ft", "수수료 합계(USD, 2022~)", "usd2", { cu: 1 }), ...(nonU.length ? [T_("fc", `수수료 합계(${one || "약정 통화"}, 2022~)`, "amt2")] : []), T_("rt", "수수료율", "pct2"), T_("st", "수수료 상태", "tag"), T_("rc", "입금결의일", "text", { nw: 1 }),
          T_("nm", "기관(기관별 약정 표기)", "text", { d: 1 }), T_("ab", "펀드(약칭)", "text", { d: 1 }), T_("fn", "펀드명(전체)", "text", { d: 1 }), T_("fe2", "보수 조건", "text", { d: 1 }),
          T_("fr", "잔여 보수·보고 리소스", "text", { d: 1 }), T_("ps", "펀드 상태", "text", { d: 1 }), T_("vi", "국내재간접 운용사", "text", { d: 1 }), T_("sh", "약정 시트", "text", { d: 1 })],
          m.com.map((x) => ({ c: x.c, x: x.x })), { sort: { k: "ym", d: -1 }, card: { title: "lp", sub: ["ym"], amt: "am", meta: ["us", "ft"].concat(nonU.length ? ["fc"] : [], ["rt", "rc"]), chips: ["st"] } })] });
      const fyCols = FYC.slice(0, 3).concat(nonU.map((X) => T_("c_" + X, `수수료(${X}${curs.length > 1 ? " 약정분" : ""})`, "m2")), FYC[3]);
      if (m.fy.length > 1) S.push({ id: "ly", blocks: [tbl("ly", "연도별 수수료", "약정내역(2022~) 기관 합계 · 수수료율 = 수수료 ÷ USD 환산", fyCols, m.fy.map((z) => ({ c: z })), { compact: 1 })] });
    }
    if (f.status !== "모집 완료") { const fh = fitHtml(f, m), fc = fh ? cands(f).list.length : 0; if (fh) S.push({ id: "lp", l: "제안 후보", n: fc, html: fh }); }
    if (m.cons.length) S.push({ id: "lt", l: "계약", n: m.cons.length, blocks: [tbl("lt", "계약", "PA 계약 현황(2023~)", [
      T_("dt", "계약일", "date"), T_("cp", "계약 상대방"), T_("ty", "계약 종류"), T_("st", "체결현황·구분", "tag"), T_("fe", "Fee"), T_("fd", "관련 펀드 표기"),
      T_("mm", "메모", "text", { d: 1 }), T_("sh", "시트", "text", { d: 1 })], m.cons, { sort: { k: "dt", d: -1 }, card: { title: "cp", sub: ["dt", "ty"], meta: ["fe"], chips: ["st"] } })] });
    if (m.led.length) S.push({ id: "ll", l: "입금", n: m.led.length, blocks: [tbl("ll", "수수료 입금", "외화 수수료 입금 내역 · 행을 누르면 인보이스·산정근거", [
      T_("d", "입금결의일", "date"), T_("ty", "보수 유형", "tag"), T_("fx", "외화", "amt2"), T_("k", "원화(결의금액)", "won"), T_("lp", "관련 LP"), T_("fd", "펀드·내용"),
      T_("pr", "신고기간", "text", { d: 1 }), T_("inv", "인보이스", "text", { d: 1 }), T_("bs", "산정근거·LP", "text", { d: 1 }), T_("cam", "약정금액", "text", { d: 1 }),
      T_("crt", "수수료율", "text", { d: 1 }), T_("cfd", "약정 펀드(약칭)", "text", { d: 1 }), T_("cfe", "약정내역 수수료", "text", { d: 1 }), T_("nt", "비고", "text", { d: 1 }), T_("no", "NO", "int", { d: 1, nosum: 1 })],
      m.led, { sort: { k: "d", d: -1 }, card: { title: "d", sub: ["lp"], amt: "k", meta: ["fx"], chips: ["ty"] } })] });
    if (m.rev.length) S.push({ id: "lr", l: "수익 인식", n: m.rev.length, blocks: [tbl("lr", "수익 인식", "2026 현금기준 수익·수익 이력(2018~2025)", [
      T_("d", "일자", "date"), T_("ty", "보수 유형", "tag"), T_("st", "구분", "tag"), T_("k", "금액(원)", "won"), T_("i", "기관"), T_("fd", "펀드 표기"),
      T_("n", "비고", "text", { d: 1 }), T_("sh", "시트", "text", { d: 1 })], m.rev, { sort: { k: "d", d: -1 } })] });
    const mkB = [];
    const mkNU = m.mk.some((x) => (x.c.cy || "USD") !== "USD"), monNU = m.mon.some((x) => (x.c.cy || "USD") !== "USD");
    if (m.mk.length) { const src = T.mk && T.mk.b; mkB.push(tbl("lm", `${Y} 주요 마케팅 펀드 리스트`, "월별 로드쇼(●)·약정", [
      T_("fd", "Fund Name"), T_("ac", "자산군", "tag"), T_("mo", "월별 로드쇼·약정", "months"), T_("fe", "Fee(bp)", "m2"), T_("sm", "판매(mil)", "m2"), T_("fu", `${Y} 발생(USD)`, "usd2", { cu: 1 }),
      ...(mkNU ? [T_("fux", `${Y} 발생(${cyLab(m.mk)})`, "amt2")] : []), T_("fk", "발생(억)", "eok"), T_("rc", `${Y} 인식(억)`, "wk"), T_("ur", "미인식(억)", "eok"), T_("st", "상태", "tag"), T_("nrs", "로드쇼 횟수", "n0", { d: 1 })], mkNU ? toCy(m.mk, [["fu", "fux"]]) : m.mk, { mlabels: src && src.mlabels, compact: 1 })); }
    if (m.mon.length) mkB.push(tbl("lmo", `${Y} 월별 발생`, `월별 실적 시트${monNU ? ` · ${cyLab(m.mon)} = USD × 약정내역 ${Y} 환산 비율` : ""}`, [T_("m", "월"), T_("lp", "기관"), T_("us", "약정(USD 환산)", "usd", { cu: 1 }),
      ...(monNU ? [T_("ucx", `약정(${cyLab(m.mon)})`, "amt")] : []), T_("fu", "발생 수수료(USD)", "usd2", { cu: 1 }), ...(monNU ? [T_("fcx", `발생 수수료(${cyLab(m.mon)})`, "amt2")] : []),
      T_("fk", "발생(억원)", "wk"), T_("ca", "Cash 수취(억원)", "wk"), T_("rt", "수수료율", "pct2"), T_("nt", "비고", "tag")], monNU ? toCy(m.mon, [["us", "ucx"], ["fu", "fcx"]]) : m.mon));
    if (m.cf.length) mkB.push(tbl("lcf", "연도별 CF", "(총정리) 연도별 CF", [T_("m", "시기"), T_("sec", "구분", "tag"), T_("ty", "보수 유형", "tag"), T_("am", "금액", "amt2"), T_("st", "상태", "tag"), T_("nt", "메모")], m.cf));
    if (mkB.length) S.push({ id: "lm", l: "마케팅·발생", n: m.mk.length + m.mon.length + m.cf.length, blocks: mkB });
    if (m.rf.length) S.push({ id: "lf", l: "RFP", n: m.rf.length, blocks: [tbl("lf", "RFP·RFI 제출", `${Y} RFP·RFI 시트의 제출기관 줄`, [
      T_("dl", "제출 기한", "date"), T_("lp1", "실시 LP 기관"), T_("dp", "LP 담당부서"), T_("kd", "구분", "tag"), T_("sr", "세부전략"), T_("p", "제출 펀드 표기"), T_("sel", "선정", "long"),
      T_("rq", "모집 요건", "text", { d: 1 }), T_("et", "기타", "text", { d: 1 })], m.rf, { sort: { k: "dl", d: -1 } })] });
    if (m.sd.length) S.push({ id: "ls", l: "시딩", n: m.sd.length, blocks: [tbl("ls", "해외대체 시딩", "당사 펀드가 이 펀드에 투자(투자대상 기준) · 약정 = 심사 승인금액", [
      T_("fd", "당사 펀드"), T_("ck", "약정(억원)", "wk"), T_("dr", "누적 인출(억원)", "wk"), T_("nav", "NAV(억원)", "wk"), T_("irr", "XIRR", "pct"), T_("moic", "MOIC", "x2"), T_("dpi", "DPI", "x2"),
      T_("dp", "심사부", "text", { d: 1 }), T_("cd", "약정일", "text", { d: 1 }), T_("sdd", "최초 설정일", "date", { d: 1 }), T_("md", "만기일", "date", { d: 1 }), T_("sl", "판매사", "text", { d: 1 }),
      T_("co", "공동투자자", "text", { d: 1 }), T_("tg1", "투자대상", "text", { d: 1 }), T_("last", "최근 거래일", "date", { d: 1 })], m.sd)] });
    if (m.mt.length + m.mg.length) {
      const one = (x, k) => {
        const ln = LuLink.lineOf(x.m, x.p, x.p ? null : x.k).replace(/^[-*•·\s]+/, "");
        const kind = k === "mt" ? "펀드 언급" : x.gp ? "운용사 미팅" : x.p ? "시리즈 언급" : "운용사 언급";
        return `<li><button type="button" class="lu-mi" data-mid="${h(x.m.id)}"><span class="d">${h(dot(x.m.date))}</span><span class="o"><b>${h(x.m.org)}</b><em class="lu-mk${k === "mt" ? " on" : ""}">${kind}</em></span>${ln ? `<span class="s">${h(ln.length > 160 ? ln.slice(0, 158) + "…" : ln)}</span>` : ""}</button></li>`;
      };
      const mg = m.mg, top = mg.slice(0, 6), rest = mg.slice(6);
      S.push({ id: "lmt", l: "미팅", n: m.mt.length + m.mg.length, html: `<section class="blk pnl lu-mts"><div class="bh"><h3>관련 미팅</h3><small class="bu">펀드 이름·약칭이 나온 미팅 ${m.mt.length}건 · 운용사 미팅·언급 ${mg.length}건 · 누르면 그 미팅</small></div>
        <ul class="lu-ml">${m.mt.map((x) => one(x, "mt")).join("")}${top.map((x) => one(x, "mg")).join("")}</ul>
        ${rest.length ? `<ul class="lu-ml" hidden>${rest.map((x) => one(x, "mg")).join("")}</ul><button type="button" class="btn sm lu-mmore">운용사 미팅·언급 ${rest.length}건 더 보기</button>` : ""}</section>` });
    }
    const nw = newsOf(f.no);
    if (nw.length) { const K2 = newsKeys(f.no);
      S.push({ id: "lnw", l: "기사", n: nw.length, html: `<section class="blk pnl lu-mts"><div class="bh"><h3>관련 기사</h3><small class="bu">마켓 앱 기사 중 이 펀드(라인업·약정내역 표기)와 운용사·펀드명이 맞는 ${nw.length}건 · 누르면 기사 원문</small></div>
        <ul class="lu-ml">${nw.map((x) => newsLi(x, K2)).join("")}</ul></section>` }); }
    if (m.rs.length) S.push({ id: "lrs", blocks: [tbl("lrs", `${Y} 운용사 로드쇼·세미나`, "운용사 기준(이 펀드만이 아닐 수 있음)", [T_("pd", "기간"), T_("gp", "GP"), T_("kd", "행사", "tag")], m.rs, { compact: 1 })] });
    // 대시보드에서 원본 시트 열기(찾기 칸에 이 펀드 표기)
    const q1 = (rows, k) => (rows.find((x) => x.c[k]) || { c: {} }).c[k] || "";
    const GO = [["cm", "약정내역", q1(m.com, "ab")], ["og", "기관별 약정", q1(m.com, "ab")], ["ct", "계약서", (m.cons.find((x) => x.c.sh.startsWith("2026")) || { c: {} }).c.fd],
      ["led", "수수료 입금 내역", q1(m.led, "cfd") || ""], ["mk", "마케팅 리스트", q1(m.mk, "fd")], ["rf", "RFP·RFI", m.rf.length ? q1(m.rf, "p") : ""]]
      .filter(([id, , q]) => T[id] && q).map(([id, l, q]) => `<button type="button" class="lu-oc" data-sh="${h(T[id].s)}" data-q="${h(String(q).split("\n")[0])}">${h(l)}</button>`);
    const nav = S.filter((s) => s.l && s.n);
    const fx = dz && dz.fx && dz.fx.usd;
    B.innerHTML = `${K.length ? `<div id="luDdK"></div>` : `<div class="dd-none">이 펀드와 이름이 맞는 대시보드·입금·미팅 자료가 없습니다.${nw.length ? " 관련 기사는 아래에 있습니다." : ""}</div>`}
      ${nav.length > 2 ? `<nav class="lu-dj" aria-label="바로가기">${nav.map((s) => `<button type="button" data-j="${s.id}">${h(s.l)} <small>${s.n}</small></button>`).join("")}</nav>` : ""}
      ${S.map((s) => `<div class="lu-dsec" id="luS-${s.id}">${s.html || ""}${s.blocks ? `<div class="lu-db"></div>` : ""}</div>`).join("")}
      ${GO.length ? `<div class="lu-orgs lu-go"><span class="lu-l">대시보드에서 보기</span>${GO.join("")}</div>` : ""}
      <p class="dd-note">연동 = 라인업의 펀드 이름·약칭·운용사로 대시보드(약정내역·기관별 약정·계약·마케팅 리스트·월별 발생·수익·RFP·시딩·로드쇼)·수수료 입금 내역·미팅노트를 맞춘 결과입니다.
        표기가 많이 다르면 빠질 수 있고, 같은 운용사의 다른 빈티지는 번호(로마 숫자·N호)로 가릅니다. 금액·글자는 원본 그대로${fx ? ` · 억원 = 달러 × 기준일(${h(dz.asof)}) USDKRW ${NUM(fx, 2)}` : ""}.
        ${nonU.length ? `${h(one || "약정 통화")} 금액은 USD 환산을 약정 통화로 되돌린 값(대시보드가 쓴 연도별 USD 환산 ÷ 총약정금액 비율, 없으면 기준일 환율)입니다.` : ""}
        ${dz ? "" : "대시보드를 열지 못해 미팅만 보여 줍니다."}</p>`;
    if (K.length) Dash.blocks([{ t: "kpis", id: "k", items: K }], $("#luDdK", B), `lu${f.no}`);
    S.forEach((s) => { if (s.blocks) Dash.blocks(s.blocks, $(`#luS-${s.id} .lu-db`, B), `lu${f.no}`); });
    $$("[data-oid]", B).forEach((b) => b.onclick = () => go(() => goOrg(b.dataset.oid)));
    $$("[data-mid]", B).forEach((b) => b.onclick = () => go(() => gotoMeeting(b.dataset.mid)));
    $$("[data-sh]", B).forEach((b) => b.onclick = () => go(() => { Dash.open(b.dataset.sh, b.dataset.q); setTab("dash"); }));
    $$("[data-j]", B).forEach((b) => b.onclick = () => { const t = $(`#luS-${b.dataset.j}`, B); if (t) t.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
    const mm = $(".lu-mmore", B); if (mm) mm.onclick = () => { const u = mm.previousElementSibling; u.hidden = false; mm.remove(); };
    const fm = $(".lu-fmore", B); if (fm) fm.onclick = () => { const u = fm.previousElementSibling; u.hidden = false; fm.remove(); };
  }

  // ── 라인업 펀드 ↔ 수요 기관(사용자 요청 2026-12-21 '2단계' — 개선 점검 7번) ─────────────
  // 펀드의 자산군·투자유형·전략·구조 → 수요판 전략(app.js STRATS). 공개 코드라 업계 일반어로만 맞춘다.
  // 오픈엔드·BDC 는 운용 구조라 그 신호만으로는 후보가 되지 않고, 후보 기관 옆에 '오픈엔드 관심·불가'로 붙인다.
  const OE = "Open-end/BDC", ACT = ["진행", "관심", "약정"], OPEN = ["모집 중", "상시 모집", "모집 예정"];
  function strats(f) {
    const sv = String(f.strategy || ""), s = [sv, f.target, f.type].join(" "), td = `${f.type || ""} ${sv}`, out = new Set();
    if (f.ac === "Private Equity") {
      if (/secondar/i.test(s)) out.add("PE Secondary");
      if (/co-?invest/i.test(s)) out.add("Co-invest");
      if (/growth|venture|\bVC\b/i.test(s)) out.add("Growth/VC");
      if (/buyout/i.test(sv) || !out.size) out.add("PE Buyout");
    } else if (f.ac === "Private Credit") {
      if (/\bGP[ -]?(financ|solution|-?LP)|NAV (financ|lend)/i.test(s)) out.add("GP Financing");
      if (/\bCLO\b|structured credit|asset[- ]backed|\bABF\b|구조화/i.test(s)) out.add("ABF/CLO/구조화");
      if (/secondar/i.test(sv)) out.add("Credit Secondary");
      if (/opportunistic|special sit|distress|capital solution|credit solution|hybrid|structured equity|rescue/i.test(s)) out.add("Opp Credit/SS");
      if (/direct lending|private lending|unitranche|senior|diversified private credit|private credit\b|multi-asset credit|syndicated/i.test(sv) || !out.size) out.add("PD/DL");
    } else if (f.ac === "Real Estate") out.add(/debt/i.test(td) ? "부동산 Debt" : "부동산 Equity");
    else if (f.ac === "Infrastructure") out.add(/secondar/i.test(sv) ? "인프라 Secondary" : /debt/i.test(td) ? "인프라 Debt" : "인프라 Equity");
    else if (f.ac === "Aviation") out.add("항공기");
    else { if (/secondar/i.test(s)) out.add("PE Secondary"); if (/co-?invest/i.test(s)) out.add("Co-invest"); }
    if (/\bBDC\b|evergreen|open-?end|perpetual/i.test(`${f.structure || ""} ${sv}`)) out.add(OE);
    return [...out];
  }
  const isOld = (v) => (typeof sigOld === "function" ? sigOld(v) : false);
  const shortK = (k) => (typeof stratShort === "function" ? stratShort(k) : k);   // app.js 수요판 짧은 이름(이 파일의 SHORT 는 자산군 짧은 이름)
  const rankHit = (a, b) => ACT.indexOf(a[1].s) - ACT.indexOf(b[1].s) || isOld(a[1]) - isOld(b[1]) || String(b[1].date || "").localeCompare(String(a[1].date || ""));
  const lpOk = (o) => o && !/^(GP|내부|개인)$/.test(o.type || "");
  // 한 기관의 신호 중 이 펀드 전략에 맞는 진행·관심·약정(좋은 것 먼저) + 오픈엔드 신호
  function hitOf(o, ks) {
    const sg = o.signals || {}, hit = ks.filter((k) => k !== OE).map((k) => [k, sg[k]]).filter(([, v]) => v && ACT.includes(v.s)).sort(rankHit);
    return hit.length ? { hit, ov: ks.includes(OE) ? sg[OE] || null : null } : null;
  }
  const doneIds = (no) => new Set(LK ? model(no).chips.filter((c) => c.org).map((c) => c.org.id) : []);
  // 이 펀드의 제안 후보 기관 — 이미 약정한 기관(약정내역에 같은 펀드)은 뺀다
  function cands(f) {
    const ks = strats(f), done = doneIds(f.no), out = [];
    let skip = 0;
    (typeof O !== "undefined" ? O : []).forEach((o) => {
      if (!lpOk(o)) return;
      const r = hitOf(o, ks); if (!r) return;
      if (done.has(o.id)) { skip++; return; }
      out.push(Object.assign({ o }, r));
    });
    out.sort((a, b) => rankHit(a.hit[0], b.hit[0]) || a.o.name.localeCompare(b.o.name, "ko"));
    return { ks, list: out, skip };
  }
  // 기관 상세 '제안할 펀드': 모집 중·상시 모집·모집 예정 펀드 중 이 기관 신호(진행·관심·약정)와 전략이 맞고 아직 약정하지 않은 펀드
  function fitFor(o) {
    if (!lpOk(o) || !Object.values(o.signals || {}).some((v) => v && ACT.includes(v.s))) return Promise.resolve([]);
    return data().then((d) => (d ? links().then(() => d.funds.filter((f) => OPEN.includes(f.status)).map((f) => {
      const r = hitOf(o, strats(f)); return r && !doneIds(f.no).has(o.id) ? Object.assign({ f }, r) : null;
    }).filter(Boolean).sort((a, b) => rankHit(a.hit[0], b.hit[0]) || OPEN.indexOf(a.f.status) - OPEN.indexOf(b.f.status) || a.f.no - b.f.no)) : []));
  }
  // 기관 상세(운용사) '라인업 펀드'(그 밖에 ①, 2026-12-21): 기관 이름·약칭이 펀드 운용사 열쇠와 맞는 펀드 — lineup-link.js keyHit(미팅의 '그 운용사 미팅'과 같은 규칙).
  //   모집 중·상시 모집·모집 예정 먼저, 그다음 번호 순
  let PREP = null;
  function byGp(o) {
    const names = [o.name].concat(o.aliases || []).filter(Boolean), ord = (f) => { const i = OPEN.indexOf(f.status); return i < 0 ? 9 : i; };
    return data().then((d) => {
      if (!d) return [];
      if (!PREP || PREP.d !== d) PREP = { d, F: d.funds.map(LuLink.prep) };
      return PREP.F.filter((F) => names.some((n) => LuLink.keyHit(F.main, n))).map((F) => F.f).sort((a, b) => ord(a) - ord(b) || a.no - b.no);
    });
  }
  // 기관 상세 약정 행 → 라인업 펀드: 대시보드 기관별 약정(og)·약정내역(cm) 행(c) → 펀드 번호들(펀드 연동 links() 를 거꾸로 — 같은 대시보드 객체라 행 c 로 찾는다)
  function rowFunds() {
    return data().then((d) => (d ? links() : null)).then((L) => {
      if (!L) return null;
      if (!L._rev) {
        const R = new Map();
        L.forEach((x, no) => ["og", "cm"].forEach((k) => (x[k] || []).forEach((it) => { const a = R.get(it.r.c) || []; if (!a.includes(no)) a.push(no); R.set(it.r.c, a); })));
        L._rev = R;
      }
      return L._rev;
    });
  }
  const sgTag = (k, v) => `<span class="sg s-${h(v.s)}${isOld(v) ? " old" : ""}" title="${h(`${k}: ${v.s}${v.note ? " — " + v.note : ""}${v.date ? ` (${v.date})` : ""}`)}">${h(v.s)} <i>${h(shortK(k))}</i></span>`;
  const oeTag = (v) => (v && v.s ? `<em class="lu-oe${/보류|불가/.test(v.s) ? " no" : ""}" title="${h(`${OE}: ${v.s}${v.note ? " — " + v.note : ""}`)}">오픈엔드 ${h(v.s)}</em>` : "");
  // 서랍 '제안 후보 기관' 칸
  function fitHtml(f, m) {
    const c = cands(f); if (!c.list.length) return "";
    const fundMt = new Set((m.mt || []).map((x) => x.m.id));
    const row = (x) => {
      const ms = typeof meetingsOf === "function" ? meetingsOf(x.o).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))) : [];
      const fm = ms.find((y) => fundMt.has(y.id)), v = x.hit[0][1];
      return `<li><button type="button" class="lu-fo" data-oid="${h(x.o.id)}"><span class="o"><b>${h(x.o.name)}</b><small>${h(x.o.type || "")}</small></span>
        <span class="k">${x.hit.map(([k, vv]) => sgTag(k, vv)).join("")}${oeTag(x.ov)}${fm ? `<em class="lu-mk on">이 펀드 언급 미팅 ${h(dot(fm.date).slice(5))}</em>` : ""}</span>
        ${v.note ? `<span class="s">${h(v.note)}</span>` : ""}<span class="d">${v.date ? `신호 ${h(dot(v.date))}` : "신호 날짜 없음"}${isOld(v) ? " · 6개월 넘음" : ""} · ${ms[0] ? `최근 미팅 ${h(dot(ms[0].date))}` : "미팅 기록 없음"}</span></button></li>`;
    };
    const now = c.list.filter((x) => !isOld(x.hit[0][1])), old = c.list.filter((x) => isOld(x.hit[0][1]));
    const ksTxt = c.ks.filter((k) => k !== OE).map(shortK).join("·");
    return `<section class="blk pnl lu-fit"><div class="bh"><h3>제안 후보 기관</h3><small class="bu">이 펀드 전략(${h(ksTxt)}${c.ks.includes(OE) ? " · 오픈엔드" : ""})에 진행·관심·약정 신호가 있는 기관 ${c.list.length}곳 · 최근 6개월 ${now.length}곳${c.skip ? ` · 이미 약정한 ${c.skip}곳 뺌` : ""} · 누르면 기관 상세</small></div>
      ${now.length ? `<ul class="lu-ml">${now.map(row).join("")}</ul>` : `<p class="dd-none">최근 6개월 안의 신호는 없습니다.</p>`}
      ${old.length ? `<ul class="lu-ml lu-old" hidden>${old.map(row).join("")}</ul><button type="button" class="btn sm lu-fmore">6개월 넘은 신호 ${old.length}곳 더 보기</button>` : ""}</section>`;
  }

  return { render, data, open, openLink, strats, cands, fitFor, sgTag, oeTag, byGp, rowFunds, pill };
})();
