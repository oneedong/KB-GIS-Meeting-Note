/*
 * GP 캘린더 탭 — 해외 GP 공식행사(투자자총회 AGM·Investor Day·세미나)와 업계 행사 일정 (사용자 요청 2026-12-22)
 *   규칙: 2027년부터, 로드쇼 제외, GP 공식행사는 다. 날짜가 공지되지 않은 것은 '예상'으로만(날짜를 지어내지 않음).
 * 데이터: gpcal.enc.json (미팅노트 DB와 같은 비밀번호·salt. scripts/gpcal.mjs 로 합치고 점검 → scripts/vault.mjs) — 매일 예약 작업이 갱신, docs/GPCAL.md
 *   items[] = { id, host, name, k:"gp"|"ind", st:"확정"|"예상", s, e?, m?+ap?(날짜 모름), ty, city, cc, place?, url?, src, note?, org?, at, chg? }
 *   rel[] = 부서 관련 업계 주최(PEI·PERE·AIMA, 사용자 요청 2026-12-22) — '부서 관련' 거르기 = GP 행사 + 이 주최의 업계 행사
 *   watch[] = 작년에 있었지만 2027년 날짜를 아직 못 찾은 행사 { host, name, last, city, note? }
 * 화면: 달 고르기 줄 → 달력(정해진 날짜만 막대로, 날짜 미정은 달력 위 점선 칸) + 목록(달별). 지난 행사는 접어 둔다.
 */
const GpCal = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const h = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LS = { get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const DAY = 864e5, WD = ["일", "월", "화", "수", "목", "금", "토"], NEW = 7;
  let D = null, state = "idle", err = "", loadP = null;
  let kind = LS.get("kbnote-gck", "all"), asia = LS.get("kbnote-gca", "") === "1", dep = LS.get("kbnote-gcd", "") === "1", sure = false;
  let mon = "", view = "", sel = "";   // mon = 고른 달("" 전체), view = 달력에 보이는 달, sel = 강조할 행사

  function ensure() {
    if (D) return Promise.resolve(D);
    if (loadP) return loadP;
    state = "loading"; paint();
    loadP = Vault.openExtra("gpcal.enc.json").then((r) => {
      if (r.data && Array.isArray(r.data.items)) { D = r.data; state = "ready"; }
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
  function render() { if (!D && state !== "loading" && state !== "error") ensure(); paint(); }
  // 통합 검색에서 고른 행사: 거르기를 풀고 그 달로
  function open(id) { sel = id; kind = "all"; asia = dep = sure = false; mon = ""; const x = D && D.items.find((y) => y.id === id); if (x) view = monOf(x); }

  const now = () => (typeof today === "function" ? today() : new Date().toISOString().slice(0, 10));
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const monOf = (x) => (x.s || x.m).slice(0, 7);
  const endOf = (x) => { if (x.s) return x.e || x.s; const [y, m] = x.m.split("-").map(Number); return iso(Date.UTC(y, m, 0)); };
  // 날짜를 모르는 것의 자리: 초 5일·중순 15일·말 25일·적힌 날·그 밖엔 달 끝 (scripts/gpcal.mjs ordOf 와 같은 규칙)
  const ord = (x) => { if (x.s) return x.s; const a = x.ap || "", d = /(\d{1,2})\/(\d{1,2})/.exec(a); return `${x.m}-${d ? d[2].padStart(2, "0") : /초/.test(a) ? "05" : /중순/.test(a) ? "15" : /말/.test(a) ? "25" : "31"}`; };
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  const wd = (d) => WD[new Date(d + "T00:00:00Z").getUTCDay()];
  const when = (x) => !x.s ? x.ap : md(x.s) + (x.e && x.e !== x.s ? `~${x.e.slice(0, 7) === x.s.slice(0, 7) ? +x.e.slice(8, 10) : md(x.e)}` : "");
  const week = (x) => !x.s ? "" : wd(x.s) + (x.e && x.e !== x.s ? `~${wd(x.e)}` : "");
  const place = (x) => [x.city, x.place].filter(Boolean).join(" · ");
  const ASIA = new Set(["KR", "JP", "SG", "HK", "CN", "TW", "AU", "NZ", "IN", "TH", "MY", "ID", "VN", "PH"]);
  const inAsia = (x) => ASIA.has(x.cc);
  const hasRel = () => !!(D.rel && D.rel.length);
  const inDep = (x) => x.k === "gp" || !hasRel() || D.rel.includes(x.host);
  const chips = (x) => (!dep || inDep(x)) && (!asia || inAsia(x)) && (!sure || x.st === "확정");
  const pick = (x) => (kind === "all" || x.k === kind) && chips(x);
  const shift = (m, n) => { const [y, k] = m.split("-").map(Number); return iso(Date.UTC(y, k - 1 + n, 1)).slice(0, 7); };
  const minMon = () => { const f = D.items.map(monOf).sort()[0] || "2027-01"; return f.slice(0, 4) + "-01"; };
  const maxMon = () => { const l = D.items.map((x) => endOf(x).slice(0, 7)).sort().pop() || "2027-12"; return l.slice(0, 4) + "-12"; };
  const clamp = (m) => (m < minMon() ? minMon() : m > maxMon() ? maxMon() : m);

  // D-day: 정해진 날짜만. 진행 중이면 '진행 중'
  function dday(x) { if (!x.s) return ""; const t = now(); if (endOf(x) < t) return ""; if (x.s <= t) return "진행 중"; return `D-${Math.round((Date.parse(x.s) - Date.parse(t)) / DAY)}`; }
  const fresh = (d) => !!d && d !== D.base && (Date.parse(now()) - Date.parse(d)) / DAY <= NEW;

  function monthHtml(L) {
    const [y, m] = view.split("-").map(Number), first = Date.UTC(y, m - 1, 1), last = Date.UTC(y, m, 0), t = now();
    let d0 = first - new Date(first).getUTCDay() * DAY, rows = "";
    const fixed = L.filter((x) => x.s), tbd = L.filter((x) => !x.s && x.m === view);
    for (; d0 <= last; d0 += 7 * DAY) {
      const ds = Array.from({ length: 7 }, (_, i) => iso(d0 + i * DAY)), lanes = [];
      const evs = fixed.filter((x) => x.s <= ds[6] && endOf(x) >= ds[0]).sort((a, b) => a.s.localeCompare(b.s) || endOf(b).localeCompare(endOf(a)) || (a.k === "gp" ? 0 : 1) - (b.k === "gp" ? 0 : 1));
      const bars = evs.map((x) => {
        const a = Math.max(0, ds.indexOf(x.s)), e = endOf(x), b = e > ds[6] ? 6 : ds.indexOf(e);
        let l = lanes.findIndex((z) => z < a); if (l < 0) { l = lanes.length; lanes.push(-1); } lanes[l] = b;
        return `<button type="button" class="gc-b gc-${x.k}${x.st === "예상" ? " est" : ""}${x.s < ds[0] ? " cl" : ""}${e > ds[6] ? " cr" : ""}${sel === x.id ? " on" : ""}" style="grid-column:${a + 1}/${b + 2};grid-row:${l + 2}" data-gc="${h(x.id)}" title="${h([when(x), x.name, place(x)].filter(Boolean).join(" · "))}"><span class="gc-bn">${h(x.name)}</span><span class="gc-bh">${h(x.host)}</span></button>`;
      }).join("");
      const n = Math.max(2, lanes.length);
      rows += `<div class="gc-w" style="grid-template-rows:auto repeat(${n},auto) minmax(4px,1fr)">${ds.map((d, i) => `<div class="gc-c${d.slice(0, 7) !== view ? " out" : ""}${i === 0 ? " sun" : ""}" style="grid-column:${i + 1};grid-row:1/-1"></div><span class="gc-n${d.slice(0, 7) !== view ? " out" : ""}${i === 0 ? " sun" : ""}${d === t ? " td" : ""}" style="grid-column:${i + 1};grid-row:1"${d === t ? ' aria-label="오늘"' : ""}><i>${+d.slice(8)}</i></span>`).join("")}${bars}</div>`;
    }
    return `<div class="gc-mt"><button type="button" class="gc-nv" data-mv="-1" aria-label="이전 달"${view <= minMon() ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><h3>${y}년 ${m}월</h3><button type="button" class="gc-nv" data-mv="1" aria-label="다음 달"${view >= maxMon() ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></div>
      ${tbd.length ? `<div class="gc-tbd"><b>날짜 미정</b>${tbd.sort((a, b) => ord(a).localeCompare(ord(b))).map((x) => `<button type="button" class="gc-${x.k}${sel === x.id ? " on" : ""}" data-gc="${h(x.id)}" title="${h(x.name)}">${h(x.ap)} <b>${h(x.host)}</b></button>`).join("")}</div>` : ""}
      <div class="gc-g" role="group" aria-label="${y}년 ${m}월 달력"><div class="gc-wd">${WD.map((w, i) => `<span${i === 0 ? ' class="sun"' : ""}>${w}</span>`).join("")}</div>${rows}</div>`;
  }

  // 바깥 링크 표시(↗)가 혼자 다음 줄로 떨어지지 않게 마지막 낱말과 묶는다
  function linkName(n) { const i = n.lastIndexOf(" ") + 1; return `${h(n.slice(0, i))}<span class="gc-nw">${h(n.slice(i))}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16 17 7M9.5 7H17v7.5"/></svg></span>`; }
  function rowHtml(x) {
    const o = x.k === "gp" && typeof orgOf === "function" ? orgOf(x.org || x.host) : null, dd = dday(x);
    const tag = fresh(x.at) ? `<span class="gc-new">새로</span>` : x.chg && fresh(x.chg.d) ? `<span class="gc-new">바뀜</span>${x.chg.was ? `<small class="gc-was">전 ${h(x.chg.was)}</small>` : ""}` : "";
    return `<li class="gc-i gc-${x.k}${x.st === "예상" ? " est" : ""}${sel === x.id ? " on" : ""}" data-id="${h(x.id)}">
      <button type="button" class="gc-d" data-go="${h(x.id)}" title="달력에서 보기"><b>${h(when(x))}</b>${week(x) ? `<small>${week(x)}</small>` : ""}</button>
      <div class="gc-x"><div class="gc-t">${x.url ? `<a href="${h(x.url)}" target="_blank" rel="noopener noreferrer">${linkName(x.name)}</a>` : `<b>${h(x.name)}</b>`}${tag}</div>
        <div class="gc-m">${[o ? `<button type="button" class="link" data-org="${h(o.id)}">${h(x.host)}</button>` : x.name.includes(x.host) ? "" : h(x.host), h(x.ty), h(place(x) || "장소 미정")].filter(Boolean).join(" · ")}</div>
        ${x.note ? `<div class="gc-nt">${h(x.note)}</div>` : ""}</div>
      <div class="gc-r"><span class="gc-st ${x.st === "확정" ? "ok" : "est"}" title="${h(`${x.st === "확정" ? "날짜가 정해진 행사" : "날짜가 아직 공지되지 않음"} — ${x.src}`)}">${h(x.st)}</span>${dd ? `<small>${dd}</small>` : ""}</div></li>`;
  }
  function listHtml(L) {
    const t = now(), S = L.filter((x) => !mon || monOf(x) === mon).sort((a, b) => ord(a).localeCompare(ord(b)) || (a.k === "gp" ? 0 : 1) - (b.k === "gp" ? 0 : 1));
    const past = mon ? [] : S.filter((x) => endOf(x) < t), next = mon ? S : S.filter((x) => endOf(x) >= t);
    const groups = (A) => { const ms = [...new Set(A.map(monOf))]; return ms.map((k) => { const X = A.filter((x) => monOf(x) === k); return `<section class="gc-ms" data-m="${k}"><h4>${+k.slice(0, 4)}년 ${+k.slice(5)}월<small>${X.length}건</small></h4><ul>${X.map(rowHtml).join("")}</ul></section>`; }).join(""); };
    return (past.length ? `<details class="gc-past"><summary>지난 행사 ${past.length}건</summary>${groups(past)}</details>` : "") + (next.length ? groups(next) : `<div class="empty">${mon ? `${+mon.slice(5)}월에 해당하는 행사가 없습니다.` : "조건에 맞는 행사가 없습니다."}</div>`);
  }
  function watchHtml() {
    const W = (D.watch || []).filter((w) => kind !== "ind");
    if (!W.length || mon) return "";
    const lw = (w) => { const p = w.last.split("-").map(Number); return `${p[0]}년${p[1] ? ` ${p[2] ? `${p[1]}/${p[2]}` : `${p[1]}월`}` : ""}`; };
    return `<details class="gc-wt"><summary>${h([minMon(), now()].sort().pop().slice(0, 4))}년 날짜를 아직 못 찾은 행사 <b>${W.length}</b></summary><ul>${W.map((w) => `<li><b>${h(w.name)}</b><span>${h([`지난 개최 ${lw(w)}`, w.city, w.note].filter(Boolean).join(" · "))}</span></li>`).join("")}</ul></details>`;
  }

  function paint() {
    const sec = $("#p-gpcal"), el = $("#gcMain"); if (!sec || !el) return;
    if (sec.hidden) { if (typeof tabStale === "function") tabStale("gpcal"); return; }
    if (!D) {
      el.innerHTML = `<div class="empty">${state === "error" ? (err === "missing" ? "GP 캘린더 자료가 아직 없습니다." : err === "mismatch" ? "GP 캘린더 자료의 비밀번호가 미팅노트와 다릅니다. 다시 잠가야 합니다." : "GP 캘린더 자료를 열지 못했습니다. 연결을 확인하고 다시 열어 주세요.") : "GP 캘린더를 여는 중…"}</div>`; return;
    }
    const L = D.items.filter(pick), t = now();
    if (!view) { const n = L.filter((x) => endOf(x) >= t).sort((a, b) => ord(a).localeCompare(ord(b)))[0]; view = clamp(n ? monOf(n) : t.slice(0, 7)); }
    const yr = view.slice(0, 4), ys = [...new Set(D.items.map((x) => monOf(x).slice(0, 4)))].sort();
    const nk = (k) => D.items.filter((x) => (k === "all" || x.k === k) && chips(x)).length;
    const ms = Array.from({ length: 12 }, (_, i) => `${yr}-${String(i + 1).padStart(2, "0")}`);
    el.innerHTML = `<header class="k-hd gc-head"><div><h2>GP 캘린더</h2><p class="k-lead">${h(minMon().slice(0, 4))}년부터 열리는 해외 GP 공식행사와 업계 행사 <b>${D.items.length}건</b> · 마지막 확인 ${h(md(D.generatedAt) + " " + D.generatedAt.slice(11, 16))}</p></div></header>
      <div class="gc-bar"><div class="seg" role="group" aria-label="구분">${[["all", "전체"], ["gp", "GP 행사"], ["ind", "업계 행사"]].map(([k, n]) => `<button type="button" data-k="${k}" aria-pressed="${kind === k}">${n} <small>${nk(k)}</small></button>`).join("")}</div>
        ${hasRel() ? `<button type="button" class="qbtn" data-dep aria-pressed="${dep}" title="${h(`GP 행사와 ${D.rel.join("·")} 행사`)}">부서 관련</button>` : ""}<button type="button" class="qbtn" data-asia aria-pressed="${asia}">한국·아시아</button><button type="button" class="qbtn" data-sure aria-pressed="${sure}">확정만</button></div>
      <div class="gc-yr">${ys.length > 1 ? `<div class="seg sm" role="group" aria-label="연도">${ys.map((y) => `<button type="button" data-y="${y}" aria-pressed="${y === yr}">${y}</button>`).join("")}</div>` : ""}<div class="gc-mo" role="group" aria-label="달"><button type="button" class="all" data-m="" aria-pressed="${!mon}">전체<small>${L.length}</small></button>${ms.map((k) => { const n = L.filter((x) => monOf(x) === k).length; return `<button type="button" data-m="${k}" aria-pressed="${mon === k}"${n ? "" : ' class="z"'}>${+k.slice(5)}월<small>${n || ""}</small></button>`; }).join("")}</div></div>
      <div class="gc-wrap"><div class="gc-cal">${monthHtml(L)}</div><div class="gc-list">${listHtml(L)}${watchHtml()}</div></div>`;
    wire(el);
  }
  const smooth_ = () => (typeof smooth === "function" ? smooth() : "auto");
  function wire(el) {
    const on = (q, f) => el.querySelectorAll(q).forEach((b) => { b.onclick = () => f(b); });
    on("[data-k]", (b) => { kind = b.dataset.k; LS.set("kbnote-gck", kind); paint(); });
    on("[data-dep]", () => { dep = !dep; LS.set("kbnote-gcd", dep ? "1" : ""); paint(); });
    on("[data-asia]", () => { asia = !asia; LS.set("kbnote-gca", asia ? "1" : ""); paint(); });
    on("[data-sure]", () => { sure = !sure; paint(); });
    on("[data-y]", (b) => { view = clamp(b.dataset.y + view.slice(4)); if (mon) mon = view; paint(); });
    on(".gc-mo [data-m]", (b) => { mon = b.dataset.m; if (mon) view = mon; sel = ""; paint(); });
    on("[data-mv]", (b) => { view = clamp(shift(view, +b.dataset.mv)); if (mon) mon = view; paint(); const n = $(`#gcMain [data-mv="${b.dataset.mv}"]`); if (n) n.focus({ preventScroll: true }); });
    // 달력 막대 → 목록의 그 행사
    on("[data-gc]", (b) => { sel = b.dataset.gc; if (mon && !L_has(sel)) mon = ""; paint(); const li = $(`#gcMain li[data-id="${CSS.escape(sel)}"]`); if (li) { const d = li.closest("details"); if (d) d.open = true; li.scrollIntoView({ block: "center", behavior: smooth_() }); } });
    // 목록 날짜 → 달력의 그 달
    on("[data-go]", (b) => { sel = b.dataset.go; const x = D.items.find((y) => y.id === sel); if (!x) return; view = monOf(x); paint(); const c = $("#gcMain .gc-cal"), r = c.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.6) c.scrollIntoView({ block: "start", behavior: smooth_() }); });
    on("[data-org]", (b) => { if (typeof goOrg === "function") goOrg(b.dataset.org); });
  }
  const L_has = (id) => { const x = D.items.find((y) => y.id === id); return !!x && monOf(x) === mon; };
  return { render, data, open, when, place, ord, endOf, _st: () => ({ kind, asia, dep, sure, mon, view, sel }) };
})();
