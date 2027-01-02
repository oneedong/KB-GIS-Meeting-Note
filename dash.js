/*
 * 대시보드 탭 — GIS 대시보드 엑셀(xlsm)의 모든 시트를 읽기 좋은 화면으로.
 * 데이터: dash.enc.json (미팅노트 DB와 같은 비밀번호·salt 로 잠근 사본, scripts/dash_extract.py → scripts/vault.mjs)
 * 시트마다 '정리 화면'(scripts/dash_views.py 가 만든 블록: 지표 카드·차트·표/카드 목록)과 '엑셀 원본'(서식 그대로의 격자)을 오간다.
 *   표: PC·태블릿은 표(머리글 고정·정렬·펼침), 휴대폰은 카드 목록. 찾기·필터·연도 선택·합계는 둘 다.
 */
const Dash = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
               set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const mob = () => matchMedia("(max-width:760px)").matches;
  const SUM = "__sum", DEMO = "대시보드(Demo)";
  let D = null, state = "idle", err = "", sel = LS.get("kbnote-dzsel", SUM);
  // 월말 대시보드(사용자 요청 2026-11-23): LIVE = 최신(+수수료 원장), D = 지금 보는 것(최신 또는 지난 달 보관본 dash-hist/YYYY-MM.enc.json).
  // HIST = dash-hist/index.json 의 지난 달들(최신과 같은 달은 빼고), cur = 보는 달('' = 최신). 다른 탭(기관 상세·통합 검색)은 늘 LIVE.
  let LIVE = null, HIST = [], cur = "", hErr = "";
  const SNAP = {};
  // 시트별 보기 '한눈에'(a, 요약만) / '정리 화면'(v) / '엑셀 원본'(g). 단추로 고른 보기는 이 기기에 기억(kbnote-dzmode, 2026-12-21 1단계) —
  // 처음 열 때 요약은 PC = 한눈에, 휴대폰(760px 이하) = 정리 화면(A3 한 장을 폰 폭에 맞추면 글자가 너무 작음)
  const MODE_SAVED = LS.get("kbnote-dzmode", {}) || {};
  const mode = { ...MODE_SAVED };
  const T = {};             // 표 상태(찾기·필터·연도·정렬·펼침) — 앱을 닫을 때까지 유지
  let pendingQ = "", lastMob = null, gridView = null;

  // ── 데이터 열기 ─────────────────────────────────────────
  let loadP = null;
  function ensure() {
    if (LIVE) return Promise.resolve(LIVE);
    if (loadP) return loadP;
    state = "loading"; paint();
    // fees.enc.json = 외화 수수료 원장(scripts/fees_build.py) — 엑셀과 따로 갱신되는 쪽 묶음. 없거나 못 열면 대시보드만
    const hx = fetch("dash-hist/index.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    loadP = Promise.all([Vault.openExtra("dash.enc.json"), Vault.openExtra("fees.enc.json").catch(() => ({})), hx]).then(([r, f, hi]) => {
      if (r.data) {
        D = LIVE = r.data; addExtra(f && f.data);
        if (typeof Flow !== "undefined") { try { Flow.attach(D); } catch (e) { console.error(e); } }   // 계약 → 약정 → 청구 → 입금 흐름 쪽(flow.js)
        state = "ready"; buildStyles(); index(D);
        const lm = String(D.asof || "").slice(0, 7);
        HIST = (hi && Array.isArray(hi.months) ? hi.months : []).filter((x) => /^\d{4}-\d{2}$/.test(x.m) && /^\d{4}-\d{2}-\d{2}$/.test(x.asof) && x.m < lm)
          .sort((a, b) => (a.m < b.m ? 1 : -1));
      }
      else { state = "error"; err = r.error; }
      loadP = null; paint(); return D;
    });
    return loadP;
  }
  // 따로 만든 쪽 묶음(수수료 원장)을 '실적·KPI' 묶음 바로 뒤에 끼운다(없으면 맨 뒤). 같은 이름이 있으면 바꾼다
  function addExtra(x) {
    if (!x || !Array.isArray(x.sheets) || !x.sheets.length) return;
    const names = new Set(x.sheets.map((s) => s.name));
    const base = D.sheets.filter((s) => !names.has(s.name));
    // 흐름 순서(사용자 요청 2026-12-16: 계약 → 약정 → 청구 → 입금): 수수료 원장은 '④ Cash 입금' 바로 뒤(예전 보관본은 '실적·KPI' 뒤)
    let at = -1; base.forEach((s, i) => { if (/^④/.test(s.group || "")) at = i; });
    if (at < 0) base.forEach((s, i) => { if (s.group === "실적·KPI") at = i; });
    if (at < 0) at = base.length - 1;
    D.terms = (x.src && x.src.notes && Array.isArray(x.src.notes.terms)) ? x.src.notes.terms : [];
    D.feesSrc = x.src || null;   // 원장 원본 행('약정 연결' 키) — flow.js 가 약정 → 입금을 잇는 데 쓴다
    D.sheets = base.slice(0, at + 1).concat(x.sheets, base.slice(at + 1));
    linkLedger(x);
  }
  // 약정 행에 원장 입금(사용자 요청 2026-11-19: 기관별 약정에서도 fee 를 받았는지). 원장 행의 '약정 연결'(표 id|운용사|약칭|기관 — ' ; ' 여러 개)과
  // 약정내역 행(cm·hi)은 같은 꼴로 맞추고, 기관별 약정(og) 행은 scripts/dash_curate.py 가 붙여 둔 r.lk 로 찾는다.
  // '입금결의일' 칸 = 최근 입금결의일(여럿이면 ' 외 n건', 원장 기간 안에 약정했는데 입금이 없으면 '없음'), 펼치면 입금 건 표.
  // 화면 글자에 '원장'·'공동'은 쓰지 않는다(사용자 요청 2026-12-16: '원장 이런 단어는 다 빼주고 입금결의일을 써줘')
  function linkLedger(x) {
    const src = x.src && Array.isArray(x.src.rows) ? x.src.rows : null; if (!src) return;
    const nk = (v) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const by = new Map();
    const key = (t, c) => nk([t, c.gp || "", String(c.ab || "").replace(/\n/g, " "), c.lp || ""].join("|"));
    // 같은 키(운용사|약칭|기관)의 약정내역(2022~) 행이 여럿이면(같은 기관이 비히클·연도를 나눠 약정, 2026-12-17) 입금은 수수료 연도로 나눈다:
    // 입금일 연도 이하에서 가장 최근 수수료 연도의 행(없으면 가장 이른 연도). scripts/fees_build.py pick_row 와 같은 규칙
    const fys = (c) => Object.keys(c).filter((k) => /^f\d{4}$/.test(k) && +c[k]).map((k) => +k.slice(1)).sort();
    const multi = new Map();
    D.sheets.forEach((s) => walk(s.view || [], (b) => {
      if (b.t !== "table" || b.id !== "cm") return;
      (b.secs || [{ rows: b.rows || [] }]).forEach((sec) => sec.rows.forEach((r) => { const k = key("cm", r.c); if (!multi.has(k)) multi.set(k, []); multi.get(k).push(fys(r.c)); }));
    }));
    const tyOf = (kk, d) => {
      const ls = multi.get(kk); if (!ls || ls.length < 2) return 0;
      const y = +String(d).slice(0, 4) || 9999, all = ls.flat();
      const le = all.filter((v) => v <= y);
      return le.length ? Math.max(...le) : (all.length ? Math.min(...all) : 0);
    };
    src.forEach((r) => {
      const keys = String(r["약정 연결"] || "").split(" ; ").map((k) => k.trim()).filter(Boolean);
      const dep = { no: r["NO"], d: r["입금(결의)일"] || "", k: r["구분"] || "", cy: r["통화"] || "", a: +r["외화금액(결의·신고)"] || 0, w: +r["원화금액(결의금액)"] || 0, m: r["약정 연결 방식"] || "", n: keys.length };
      keys.forEach((k) => { const kk = nk(k); if (!by.has(kk)) by.set(kk, []); const ty = tyOf(kk, dep.d); by.get(kk).push(ty ? { ...dep, ty } : dep); });
    });
    if (!by.size) return;
    const y0 = +String((x.range || [])[0] || "").slice(0, 4) || 0, yEnd = String((x.range || [])[1] || "").replace(/[./]/g, "-");
    const xcols = [{ k: "d", l: "입금결의일", f: "text" }, { k: "k", l: "구분", f: "text" }, { k: "fx", l: "외화", f: "text" }, { k: "w", l: "원화", f: "won" }, { k: "m", l: "연결", f: "text" }];
    const put = (b, r, keys, after) => {
      const seen = new Set(), deps = [];
      const yrs = b.id === "cm" ? fys(r.c) : b.id === "og" ? r.lky || null : null;
      keys.forEach((k) => (by.get(nk(k)) || []).forEach((dp) => {
        if (dp.ty && yrs && yrs.length && !yrs.includes(dp.ty)) return;
        if (!seen.has(dp.no)) { seen.add(dp.no); deps.push(dp); }
      }));
      deps.sort((p, q) => q.d.localeCompare(p.d));
      const yr = +String(r.c.yr || r.c.ym || "").slice(0, 4) || 0;
      if (deps.length) {
        r.c.rc = deps[0].d + (deps.length > 1 ? ` 외 ${deps.length - 1}건` : "");
        r.x = (r.x || []).filter((v) => !v.ledger).concat([{ ledger: 1, h: `수수료 입금 ${deps.length}건`, cols: xcols,
          rows: deps.map((dp) => ({ d: dp.d, k: dp.k, fx: `${dp.cy} ${num(dp.a, 2)}`, w: dp.w, m: dp.n > 1 ? `${dp.m} · ${dp.n}곳 함께` : dp.m })) }]);
      } else if (keys.length && (!y0 || !yr || yr >= y0)) {
        // 입금 내역은 분기가 끝난 뒤 영세율 증빙 자료로 채운다(사용자 확인 2026-12-22) — 마지막 자료일 뒤 약정은 '없음'이 아니라 '분기 증빙 전'
        const ym = String(r.c.ym || "").slice(0, 7), endM = yEnd.slice(0, 7);
        r.c.rc = endM && ((/^\d{4}-\d{2}$/.test(ym) && ym > endM) || (!ym && yr > +endM.slice(0, 4))) ? "분기 증빙 전" : "없음";
      }
    };
    D.sheets.forEach((s) => walk(s.view || [], (b) => {
      if (b.t !== "table" || !["og", "cm", "hi"].includes(b.id)) return;
      let any = false;
      (b.secs || [{ rows: b.rows || [] }]).forEach((sec) => sec.rows.forEach((r) => {
        const keys = b.id === "og" ? r.lk || [] : [key(b.id, r.c)];
        put(b, r, keys); if (r.c.rc) any = true;
      }));
      if (!any || b.cols.some((c) => c.k === "rc")) return;
      const after = b.id === "og" ? "fs" : b.id === "cm" ? "st" : "st";
      const i = b.cols.findIndex((c) => c.k === after);
      b.cols.splice(i < 0 ? b.cols.length : i + 1, 0, { k: "rc", l: "입금결의일", f: "text", nw: 1 });
      if (b.card) { const m = b.card.meta || []; if (!m.includes("rc")) b.card.meta = m.concat("rc"); }
      b.notes = (b.notes || []).filter((t) => !/^(원장 입금|입금결의일) =/.test(t)).concat(`입금결의일 = 외화 수수료 입금 내역(${(x.range || []).join("~")})에서 이 약정에 연결된 최근 입금결의일(여럿이면 ' 외 n건'). `
        + "펀드 전체·약정 합계로 받은 입금은 그 펀드 기관 모두에 보임. '없음' = 이 기간에 약정했는데 연결된 입금이 아직 없음. "
        + `'분기 증빙 전' = 입금 내역 마지막 날(${(x.range || [])[1] || ""}) 뒤 약정 — 입금 내역은 분기가 끝난 뒤 영세율 증빙 자료로 채움. 행을 펼치면 입금 건.`);
    }));
  }
  // 다른 탭(기관 상세의 약정·수수료, 통합 검색)이 대시보드 데이터를 읽을 때. 없거나 못 열면 null
  function data() {
    if (LIVE) return Promise.resolve(LIVE);
    if (state === "error" && (err === "missing" || err === "mismatch")) return Promise.resolve(null);
    return ensure().catch(() => null);
  }
  // 다른 탭에서 시트를 골라 연다(앱이 대시보드 탭으로 옮긴 뒤 그린다). q = 그 시트 첫 표의 찾기 칸에 넣을 말
  function open(name, q) { toLive(); sel = name; LS.set("kbnote-dzsel", name); pendingQ = q || ""; if (q) mode[name] = "v"; }
  function render() { OIX = null; OIXa = null; LMC = null; if (!D) { if (state !== "loading" && state !== "error") ensure(); paint(); return; } paint(); }

  function index(d) {
    // 표 행마다 고정 번호(펼침 상태용)·찾기용 글자
    const Y = String(d.asof || "").slice(0, 4);
    d.sheets.forEach((s) => walk(s.view || [], (b, y) => {
      if (b.t === "kpis") b.y = b.y || y || Y;   // 지표 카드의 해(연도 단추 안이면 그 해) — 전월 말 대비를 같은 해끼리만 견주려고
      if (b.t !== "table") return;
      let n = 0;
      (b.secs || [{ rows: b.rows || [] }]).forEach((sec) => sec.rows.forEach((r) => { r._i = n++; }));
    }));
  }
  function walk(blocks, fn, y) { blocks.forEach((b) => { if (b.t === "row") walk(b.blocks, fn, y); else if (b.t === "tabs") b.items.forEach((x) => walk(x.blocks, fn, b.id === "ytab" ? x.k : y)); else fn(b, y); }); }
  const sheetBy = (n) => D.sheets.find((s) => s.name === n);
  const hasView = (s) => s && Array.isArray(s.view) && s.view.length;

  function paint() {
    const nav = $("#dzNav"), main = $("#dzMain"), sec = $("#p-dash");
    if (!nav || (sec && sec.hidden)) { if (sec && typeof tabStale === "function") tabStale("dash"); return; }     // 대시보드 탭이 보일 때만 그린다(다른 탭이 데이터만 읽을 때 — 못 그린 것은 app.js 에 알림: 메뉴로 와도 다시 그림)
    if (!D) {
      nav.innerHTML = "";
      const msg = state === "error"
        ? ({ missing: "아직 올라온 대시보드 데이터가 없습니다.", mismatch: "대시보드 데이터가 다른 비밀번호로 잠겨 있습니다. Claude에 대시보드 업데이트를 다시 요청해 주세요.",
             network: "대시보드 데이터를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.", locked: "먼저 비밀번호로 앱을 열어 주세요." }[err] || "대시보드 데이터를 열지 못했습니다.")
        : "대시보드 데이터를 여는 중…";
      main.innerHTML = `<div class="empty">${h(msg)}</div>`;
      if (state === "error") { const b = document.createElement("button"); b.className = "btn sm"; b.textContent = "다시 시도"; b.onclick = () => { state = "idle"; ensure(); }; main.firstChild.append(document.createElement("br"), b); }
      return;
    }
    if (sel !== SUM && !sheetBy(sel)) sel = SUM;
    lastMob = mob();
    paintNav();
    paintPage();
  }

  // ── 시트 목록 ───────────────────────────────────────────
  // 넓은 PC(1200px~, 왼쪽 메뉴가 있을 때)는 왼쪽 메뉴의 '대시보드' 바로 아래에 이어 붙이고(사용자 요청 2026-12-24), 좁으면 내용 위로 되돌린다
  const WIDE = matchMedia("(min-width:1200px)");
  const opened = new Set();   // 왼쪽 메뉴에서 펼쳐 둔 묶음(지금 보는 시트의 묶음은 늘 펼침)
  const gname = (g) => String(g || "").replace(/^[①-⑳]\s*/, "");   // 묶음 이름 앞 동그라미 번호는 화면에서 뺀다
  function placeNav() {
    const nav = $("#dzNav"), tab = $('.tab[data-tab="dash"]'), dz = $("#p-dash .dz");
    if (!nav || !tab || !dz) return;
    const inside = WIDE.matches; nav.classList.toggle("in", inside);
    if (inside) { if (nav.previousElementSibling !== tab) tab.after(nav); } else if (nav.parentElement !== dz) dz.prepend(nav);
  }
  WIDE.addEventListener("change", () => { placeNav(); if (D) paintNav(); });
  function paintNav() {
    const nav = $("#dzNav"); placeNav();
    let out = `<button type="button" class="dz-item sum" data-s="${SUM}" aria-current="${sel === SUM}">요약</button>`;
    // 휴대폰: 시트가 많아 가로 줄 대신 묶음별 목록(선택 상자)
    let pick = `<option value="${SUM}"${sel === SUM ? " selected" : ""}>요약</option>`;
    const gs = [];
    D.sheets.filter((s) => !(s.name === DEMO && hasView(s))).forEach((s) => {   // 요약이 곧 대시보드 시트
      if (!gs.length || gs[gs.length - 1].g !== s.group) gs.push({ g: s.group, L: [] });
      gs[gs.length - 1].L.push(s);
    });
    const inside = nav.classList.contains("in");
    gs.forEach((x, i) => {
      const has = x.L.some((s) => s.name === sel), op = !inside || has || opened.has(x.g);
      out += (inside ? `<button type="button" class="dz-grp" data-g="${h(x.g)}" aria-expanded="${op}" aria-controls="dzg${i}">${h(gname(x.g))}</button>` : `<span class="dz-grp">${h(gname(x.g))}</span>`)
        + `<div class="dz-sub" id="dzg${i}" role="group" aria-label="${h(gname(x.g))}"${op ? "" : " hidden"}>${x.L.map((s) => `<button type="button" class="dz-item" data-s="${h(s.name)}" title="${h(s.name)}" aria-current="${sel === s.name}">${h(s.short)}</button>`).join("")}</div>`;
      pick += `<optgroup label="${h(gname(x.g))}">${x.L.map((s) => `<option value="${h(s.name)}"${sel === s.name ? " selected" : ""}>${h(s.short)}</option>`).join("")}</optgroup>`;
    });
    nav.innerHTML = out + `<label class="dz-pick"><span>시트</span><select aria-label="대시보드 시트 고르기">${pick}</select></label>`;
    $$("[data-s]", nav).forEach((b) => b.onclick = () => go(b.dataset.s));
    $$("[data-g]", nav).forEach((b) => b.onclick = () => {
      const s = document.getElementById(b.getAttribute("aria-controls")), op = s.hidden;
      s.hidden = !op; b.setAttribute("aria-expanded", String(op)); opened[op ? "add" : "delete"](b.dataset.g);
    });
    $(".dz-pick select", nav).onchange = (e) => go(e.target.value);
    const on = nav.querySelector('[aria-current="true"]');
    if (on && !mob()) on.scrollIntoView({ block: "nearest", inline: "center" });
  }
  function go(name, q) {
    sel = name; LS.set("kbnote-dzsel", name);
    if (q) { pendingQ = q; mode[name] = "v"; }
    paint(); window.scrollTo({ top: 0 });
  }

  // ── 월말 대시보드 ────────────────────────────────────────
  const md = (d) => { const m = String(d || "").match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[1]}/${+m[2]}` : String(d || ""); };
  // '2026년 10월말 · 10/30' — 기준일 뒤로 그 달에 영업일(월~금)이 없으면 월말. 남았으면 '2026년 11월 · 11/20 기준'
  function mLabel(x) {
    const [y, m] = x.m.split("-").map(Number), d = +String(x.asof).slice(8, 10), last = new Date(y, m, 0).getDate();
    let end = true;
    for (let k = d + 1; k <= last; k++) { const w = new Date(y, m - 1, k).getDay(); if (w !== 0 && w !== 6) { end = false; break; } }
    return `${y}년 ${m}월${end ? "말" : ""} · ${m}/${d}${end ? "" : " 기준"}`;
  }
  function toLive() { if (!cur) return; cur = ""; D = LIVE; buildStyles(); }
  const snapP = {};
  function loadSnap(m) {   // 지난 달 보관본 열기(한 번만) → 데이터 또는 null
    if (SNAP[m]) return Promise.resolve(SNAP[m]);
    if (!snapP[m]) snapP[m] = Vault.openExtra(`dash-hist/${m}.enc.json`).then((r) => {
      delete snapP[m]; if (r.data) { index(r.data); SNAP[m] = r.data; return r.data; } prevBad[m] = r.error || "x"; return null;
    }).catch(() => { delete snapP[m]; prevBad[m] = "network"; return null; });
    return snapP[m];
  }
  async function setAsof(m) {
    hErr = "";
    const body0 = $("#dzBody"), mo = motionSnap(body0);   // 바꾸기 전 화면(차트 막대·숫자) → 바뀐 뒤 그 자리에서 새 값으로 움직임
    const pv = HIST.find((x) => x.m < (m || String(LIVE.asof || "").slice(0, 7)));
    if (m && !SNAP[m]) {
      if (body0) body0.innerHTML = `<div class="empty">${h(mLabel(HIST.find((x) => x.m === m) || { m, asof: m + "-01" }))} 대시보드를 여는 중…</div>`;
      const d = await loadSnap(m);
      if (!d) { hErr = prevBad[m] === "network" ? "그 달 대시보드를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요." : "그 달 대시보드를 열지 못했습니다."; delete prevBad[m]; toLive(); paint(); return; }
    }
    if (pv && !SNAP[pv.m] && !prevBad[pv.m]) await loadSnap(pv.m);   // 전월 말 대비도 한 번에(나중에 다시 그리며 움직임이 끊기지 않게)
    if (!m) toLive(); else { cur = m; D = SNAP[m]; buildStyles(); }
    paint(); motionPlay($("#dzBody"), mo);
  }
  // '11월 말'·'11/20'(그 달 기준일 뒤로 영업일이 남았으면) — 최신과 다른 해면 앞에 연도
  function monTag(x) {
    const [y, m] = x.m.split("-").map(Number), end = mLabel(x).includes("말 ·");
    return (String(y) !== String(LIVE.asof || "").slice(0, 4) ? `${y}년 ` : "") + (end ? `${m}월 말` : md(x.asof));
  }
  // 전월 말 대비(사용자 요청 2026-12-16: '대시보드 동적으로 — 11월 말·10월 말도') — 지금 보는 것(최신·지난 달)의 바로 앞 월말 보관본.
  // 아직 안 열었으면 열고 나서 다시 그린다(못 열면 대비 없이).
  const prevOf = () => { const lm = cur || String(LIVE.asof || "").slice(0, 7); return HIST.find((x) => x.m < lm) || null; };
  const prevBad = {};
  function prevData() {
    const p = prevOf(); if (!p) return null;
    if (SNAP[p.m]) return { x: p, d: SNAP[p.m] };
    if (!snapP[p.m] && !prevBad[p.m]) loadSnap(p.m).then((d) => { if (d) paint(); });
    return null;
  }

  // ── 움직임(사용자 요청 2026-12-16: '동적 차트 — 바뀔 때마다 차트가 맞춰서 움직이게') ──────────
  // 바꾸기 전 화면을 재 두고(motionSnap) 새로 그린 뒤(motionPlay) 그 자리에서 새 값으로: 막대는 0 선을 축으로 늘고 줄고,
  // 순위 막대·달성 막대는 폭이, 지표 숫자는 이전 값에서 굴러가고, 한눈에의 바뀐 칸은 잠깐 노랗게. 움직임 줄이기 설정이면 없음.
  const RM = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const EASE = "cubic-bezier(.2,.75,.25,1)", DUR = 650;
  function motionSnap(root) {
    if (!root || RM()) return null;
    const S = { ch: new Map(), hb: [], kc: new Map(), a3: new Map(), ab: [] };
    $$("svg.ch[data-ck]", root).forEach((sv) => {
      const k = sv.dataset.ck; if (!k || S.ch.has(k)) return;
      const o = new Map(); $$("[data-k]", sv).forEach((p) => o.set(p.dataset.k, +p.dataset.f || 0)); S.ch.set(k, o);
    });
    $$(".hb", root).forEach((hb) => { const o = new Map(); $$(".hb-r", hb).forEach((r) => { const y = $(".hb-y", r), i = $(".hb-t i", r); if (y && i) o.set(y.title || y.textContent, parseFloat(i.style.width) || 0); }); S.hb.push(o); });
    $$(".kc", root).forEach((c) => {
      const l = $(".kc-l", c), v = $(".kc-v", c), b = $(".kc-bar i", c);
      if (l && v) S.kc.set(l.textContent, { t: v.firstChild && v.firstChild.nodeType === 3 ? v.firstChild.nodeValue : "", w: b ? parseFloat(b.style.width) : null });
    });
    $$(".a3 .a3c[data-r]", root).forEach((d) => { const sp = d.querySelector(":scope > span"); S.a3.set(d.dataset.r + ":" + d.dataset.c, sp ? sp.textContent : ""); });
    $$(".a3 .a3bar i", root).forEach((i) => S.ab.push(parseFloat(i.style.width) || 0));
    return S;
  }
  const NPART = /^(\D*?)(-?[\d,]*\.?\d+)(\D*)$/;
  function tween(node, from, to) {   // 글자 노드의 숫자를 from → to 로(소수 자리·쉼표는 새 글자 그대로)
    const a = NPART.exec(from.trim()), b = NPART.exec(to.trim());
    if (!a || !b || a[1] !== b[1] || a[3] !== b[3]) return false;
    const x0 = parseFloat(a[2].replace(/,/g, "")), x1 = parseFloat(b[2].replace(/,/g, "")); if (!isFinite(x0) || !isFinite(x1) || x0 === x1) return false;
    const dg = (b[2].split(".")[1] || "").length, cm = b[2].includes(","), t0 = performance.now(), keep = node.nodeValue;
    const out = (v) => b[1] + (cm ? num(v, dg) : v.toFixed(dg)) + b[3];
    const lead = keep.match(/^\s*/)[0], tail = keep.match(/\s*$/)[0];
    const step = (t) => {
      if (!node.isConnected) return;
      const k = Math.min(1, (t - t0) / DUR), e = 1 - Math.pow(1 - k, 3);
      node.nodeValue = k >= 1 ? keep : lead + out(x0 + (x1 - x0) * e) + tail;
      if (k < 1) requestAnimationFrame(step);
    };
    node.nodeValue = lead + out(x0) + tail; requestAnimationFrame(step); return true;
  }
  function motionPlay(root, S) {
    if (!S || !root || RM()) return;
    const go = [];   // [요소, 속성, 최종 값]
    $$("svg.ch[data-ck]", root).forEach((sv) => {
      const o = S.ch.get(sv.dataset.ck); if (!o) return;
      let moved = false;
      $$("[data-k]", sv).forEach((p) => {
        const f = +p.dataset.f || 0; if (f <= 0) return;
        const s0 = Math.max(0, Math.min(4, (o.get(p.dataset.k) || 0) / f)); if (Math.abs(s0 - 1) < 0.004) return;
        p.style.transition = "none"; p.style.transform = `scaleY(${s0.toFixed(4)})`; go.push([p, "transform", ""]); moved = true;
      });
      if (moved) $$("text.vl", sv).forEach((t) => { t.style.transition = "none"; t.style.opacity = "0"; go.push([t, "opacity", ""]); });
    });
    $$(".hb", root).forEach((hb, n) => {
      const o = S.hb[n]; if (!o) return;
      $$(".hb-r", hb).forEach((r) => {
        const y = $(".hb-y", r), i = $(".hb-t i", r); if (!y || !i) return;
        const w = i.style.width, w0 = o.get(y.title || y.textContent) || 0; if (Math.abs(w0 - parseFloat(w)) < 0.05) return;
        i.style.transition = "none"; i.style.width = w0 + "%"; go.push([i, "width", w]);
      });
    });
    $$(".kc", root).forEach((c) => {
      const l = $(".kc-l", c), v = $(".kc-v", c), b = $(".kc-bar i", c), o = l && S.kc.get(l.textContent); if (!o) return;
      if (v && v.firstChild && v.firstChild.nodeType === 3 && o.t) tween(v.firstChild, o.t, v.firstChild.nodeValue);
      if (b && o.w != null && Math.abs(o.w - parseFloat(b.style.width)) >= 0.05) { const w = b.style.width; b.style.transition = "none"; b.style.width = o.w + "%"; go.push([b, "width", w]); }
    });
    if (S.a3.size) {
      $$(".a3 .a3c[data-r]", root).forEach((d) => {
        const k = d.dataset.r + ":" + d.dataset.c; if (!S.a3.has(k)) return;
        const sp = d.querySelector(":scope > span"), t = sp ? sp.textContent : "", t0 = S.a3.get(k);
        if (!t || !t0 || t === t0) return;
        if (!d.classList.contains("band")) d.classList.add("chg"); setTimeout(() => d.classList.remove("chg"), 1500);
        if (d.classList.contains("kv") && sp.firstChild && sp.firstChild.nodeType === 3) tween(sp.firstChild, t0, sp.firstChild.nodeValue);
      });
      $$(".a3 .a3bar i", root).forEach((i, n) => { const w0 = S.ab[n]; if (w0 == null) return; const w = i.style.width; if (Math.abs(w0 - parseFloat(w)) < 0.05) return; i.style.transition = "none"; i.style.width = w0 + "%"; go.push([i, "width", w]); });
    }
    if (!go.length) return;
    void root.offsetHeight;   // 시작 모양을 먼저 그리게
    requestAnimationFrame(() => go.forEach(([el, p, v]) => {
      el.style.transition = p === "opacity" ? `opacity .35s ease ${DUR * 0.55}ms` : `${p} ${DUR}ms ${EASE}`;
      el.style[p] = v;
    }));
  }
  // 같은 시트·같은 블록 id 의 지표 카드를 이름으로 맞춘다(한 번만 나오는 이름만 — 연도별 탭처럼 같은 이름이 여럿이면 비교하지 않음)
  const ANNUAL = new Set([DEMO, "2026년 계약서", "2026년 월별 실적", "2026 현금기준 수익", "2026년 주요 마케팅 펀드 리스트", "2026 RFP·RFI", "2026 로드쇼·세미나"]);   // 카드가 그 해 누계인 시트
  function kpiCtx(sheetName) {
    const P = prevData(); if (!P) return null;
    // 해가 바뀌면 누계가 0에서 다시 시작하므로 같은 해의 카드끼리만(새해 1월의 '-79억' 같은 대비가 나오지 않게, 2027-01-02). 시딩손익은 해마다 끊지 않는 값이라 그대로
    const cache = {}, one = (d, id) => {
      const s = d.sheets.find((x) => x.name === sheetName), m = new Map(), dup = new Set();
      if (s) walk(s.view || [], (b) => { if (b.t !== "kpis" || (b.id || "") !== id) return; b.items.forEach((k) => { const l = key(b.y, k.l); if (m.has(l)) dup.add(l); m.set(l, k); }); });
      dup.forEach((l) => m.delete(l)); return m;
    }, key = (y, l) => (ANNUAL.has(sheetName) && !/시딩/.test(l) ? y + "\u0001" : "") + l;
    return { tag: monTag(P.x), get(b, l) { const id = b.id || ""; l = key(b.y, l); if (!cache[id]) cache[id] = [one(P.d, id), one(D, id)]; return cache[id][1].has(l) ? cache[id][0].get(l) : null; } };
  }
  function kDelta(k, p) {   // → { t: '+0.20억원', s: 1 | -1 | 0 } — 단위·형식이 같은 숫자만, 비율은 빼고
    if (!p || typeof k.v !== "number" || typeof p.v !== "number" || (k.u || "") !== (p.u || "") || (k.f || "n0") !== (p.f || "n0") || /^(pct|bar|pct0|pct2|bool|int)$/.test(k.f || "")) return null;
    const dv = k.v - p.v, a = fmt(Math.abs(dv), k.f || "n0");
    if (a === "-" || !/[1-9]/.test(a)) return { t: "변동 없음", s: 0 };
    return { t: `${dv > 0 ? "+" : "−"}${a}${k.u || ""}`, s: dv > 0 ? 1 : -1 };
  }
  let KCTX = null;

  // ── 지난 월말 이후 바뀐 것(그 밖에 ④, 2026-12-21) ─────────────
  // 지금 보는 달(D)과 바로 앞 월말 보관본(prevData)에서 같은 시트·같은 id 의 표를 행 키로 맞춰 새로 생긴 행·값이 바뀐 행·빠진 행을 센다.
  // 표마다 k = 행 키('@h' = 묶음 머리 — 월별 표의 달), v = 비교 칸. 환율로만 바뀌는 칸(억원·USD 환산)과 해마다 쌓이는 수수료 합계는 비교하지 않는다.
  // 같은 키가 여럿이면 나온 차례로 맞춘다. 키 칸이 없거나 맞는 행이 30%도 안 되면(표 짜임이 바뀜) 그 표는 건너뛴다.
  // 해마다 나뉜 표(연도 단추, 2027-01-02)는 해를 모아 한 목록으로 견준다 — 표에 해(y)가 없으면 그 자료의 기준연도.
  // 요약 정리 화면 = 지표 카드 아래 '지난 월말 이후 바뀐 것'(표별 칩 → 누르면 목록·표에서 보기), 표·카드 = '새로'·'바뀜' 꼬리표와 바뀐 칸의 '전 …'.
  const CHG = {
    ct: { k: ["cp", "fd"], v: ["ty", "st", "dt", "fe"] },
    cm: { k: ["gp", "ab", "lp", "ym"], v: ["am", "st"] },
    mon: { k: ["@h", "gp", "fd", "lp"], v: ["fu", "ca"] },
    cf: { k: ["@h", "gp", "fd", "ty", "sec"], v: ["am", "st"] },
    cash: { k: ["b", "gp", "fd", "ty"], v: ["a", "k", "h", "st"] },
    rf: { k: ["kd", "lp1", "sr", "dl"], v: ["sel", "sb"] },
  };
  const nv = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : String(v ?? "").replace(/\s+/g, " ").trim());
  let CHX = null, pendingChg = "";
  function chx() {
    const P = prevData(); if (!P) return null;
    if (CHX && CHX.d === D && CHX.p === P.d) return CHX;
    const map = new WeakMap(), tabs = [];
    const find = (d) => { const m = new Map(); d.sheets.forEach((s, si) => { if (s.app) return; walk(s.view || [], (b) => {
      if (b.t !== "table" || !CHG[b.id]) return;
      const e = m.get(b.id); if (!e) m.set(b.id, { b, s, si, all: [b] }); else if (e.s === s && b.y) e.all.push(b);
    }); }); return m; };
    const rowsOf = (e, d, yr) => e.all.flatMap((b) => { const y = b.y || String(d.asof || "").slice(0, 4);
      return (b.secs || [{ rows: b.rows || [] }]).flatMap((s) => s.rows.map((r) => ({ r, y, b, k: s.h && yr ? `${y} ${s.h}` : s.h || "", h: s.h && y !== YR() ? `${y}년 ${s.h}` : s.h || "" }))); });
    const ta = find(P.d), tb = find(D);
    Object.keys(CHG).forEach((id) => {
      const a = ta.get(id), c = tb.get(id); if (!a || !c || a.s.name !== c.s.name) return;
      const sp = CHG[id], has = (b, k) => (k === "@h" ? !!b.secs || !!b.y : (b.cols || []).some((x) => x.k === k));
      if (!sp.k.every((k) => has(c.b, k) && has(a.b, k))) return;
      const vk = sp.v.filter((k) => has(c.b, k) && has(a.b, k));
      const key = (x) => sp.k.map((k) => nv(k === "@h" ? x.k : x.r.c[k])).join("\u0001");
      const yr = [...a.all, ...c.all].some((b) => b.y);   // 묶음 머리에 해를 붙이는 것은 연도 단추로 나뉜 표만(청구 일정처럼 나뉘지 않은 표는 머리 그대로)
      const ra = rowsOf(a, P.d, yr), rb = rowsOf(c, D, yr), pm = new Map();
      ra.forEach((x) => { const k = key(x); if (!pm.has(k)) pm.set(k, []); pm.get(k).push(x); });
      const seen = new Map(), nw = [], ch = []; let same = 0;
      rb.forEach((x) => {
        const k = key(x), n = seen.get(k) || 0; seen.set(k, n + 1);
        const p = (pm.get(k) || [])[n];
        if (!p) { nw.push(x); return; }
        const ks = vk.filter((v) => nv(p.r.c[v]) !== nv(x.r.c[v]));
        if (ks.length) ch.push({ x, p, ks }); else same++;
      });
      if (ra.length >= 5 && rb.length && same + ch.length < Math.min(ra.length, rb.length) * 0.3) return;
      const gone = []; pm.forEach((arr, k) => arr.slice(seen.get(k) || 0).forEach((x) => gone.push(x)));
      nw.forEach((x) => map.set(x.r, { n: 1 })); ch.forEach((y) => map.set(y.x.r, { p: y.p.r.c, ks: y.ks }));
      tabs.push({ id, b: c.b, s: c.s, si: c.si, nw, ch, gone });
    });
    tabs.sort((x, y) => x.si - y.si);
    CHX = { d: D, p: P.d, x: P.x, map, tabs };
    return CHX;
  }
  const chgRow = (r) => (CHX && CHX.d === D && CHX.map.get(r)) || null;
  // 바뀐 칸 값(글자) — 금액은 통화를 붙여서
  const vtx = (c, k, r) => { const v = r[k]; if (v == null || v === "") return "(빈칸)"; return typeof v === "number" && c ? fmt(v, c.f, r, true) : String(v); };
  const chgTag = (b, cx, r) => (cx.n ? `<span class="chg-tg n" title="${h(monTag(CHX.x))} 대시보드에 없던 행">새로</span>`
    : `<span class="chg-tg c" title="${h(cx.ks.map((k) => { const c = b.cols.find((x) => x.k === k); return `${c ? c.l : k}: ${vtx(c, k, cx.p)} → ${vtx(c, k, r.c)}`; }).join(" · "))}">바뀜</span>`);
  function chgHtml(id) {
    const cx = CHX; if (!cx || !cx.tabs.length) return "";
    const tot = (t) => t.nw.length + t.ch.length + t.gone.length;
    const chips = cx.tabs.map((t, i) => {
      const n = tot(t), nm = h(t.s.short || t.s.name);
      const txt = n ? [t.nw.length && `새로 ${t.nw.length}`, t.ch.length && `바뀜 ${t.ch.length}`, t.gone.length && `빠짐 ${t.gone.length}`].filter(Boolean).join(" · ") : "변동 없음";
      return n ? `<button type="button" class="chg-c" data-i="${i}" aria-expanded="false"><b>${nm}</b><span>${txt}</span></button>` : `<span class="chg-c none"><b>${nm}</b><span>${txt}</span></span>`;
    }).join("");
    return `<section class="blk pnl chg" id="${id}"><div class="bh"><h3>지난 월말 이후 바뀐 것</h3><small class="bu">${h(monTag(cx.x))} 대시보드 대비 · 행 단위${cx.tabs.some(tot) ? "" : ""}</small></div>
      <div class="chg-g">${chips}</div><div class="chg-l" hidden></div></section>`;
  }
  function chgLine(b, x) {   // 목록 한 줄: 카드 제목 칸(굵게) + 달(묶음 머리)·부제 칸
    const cd = b.card || {}, ok = (k) => k && k[0] !== "@" && b.cols.some((c) => c.k === k);
    const tk = ok(cd.title) ? cd.title : b.cols[0].k, t = x.r.c[tk];
    const s = (x.h && !String(t ?? "").includes(x.h) ? [x.h] : []).concat((cd.sub || []).filter(ok).map((k) => x.r.c[k])).filter((v) => v != null && v !== "").map(String).join(" · ");
    return `<b>${h(t ?? "-")}</b>${s ? `<small>${h(s)}</small>` : ""}`;
  }
  function chgList(t) {
    const b = t.b, col = (k) => b.cols.find((c) => c.k === k), li = [];
    t.nw.forEach((x) => li.push(`<li><span class="chg-tg n">새로</span>${chgLine(b, x)}</li>`));
    t.ch.forEach((y) => li.push(`<li><span class="chg-tg c">바뀜</span>${chgLine(b, y.x)}<span class="chg-v">${y.ks.map((k) => { const c = col(k);
      return `${h(c ? c.l : k)} <s>${h(vtx(c, k, y.p.r.c))}</s> → <b>${h(vtx(c, k, y.x.r.c))}</b>`; }).join(" · ")}</span></li>`));
    t.gone.forEach((x) => li.push(`<li class="gone"><span class="chg-tg g">빠짐</span>${chgLine(b, x)}</li>`));
    const CAP = 30, more = li.length - CAP;
    return `<ul>${li.slice(0, CAP).join("")}</ul><div class="chg-f">${more > 0 ? `<span>외 ${more}건</span>` : ""}<button type="button" class="dz-link chg-go">${h(t.s.short || t.s.name)}에서 보기</button></div>`;
  }
  function mountChg(id) {
    const el = document.getElementById(id), cx = CHX; if (!el || !cx) return;
    const L = $(".chg-l", el), bs = $$(".chg-c[data-i]", el);
    bs.forEach((b) => b.onclick = () => {
      const on = b.getAttribute("aria-expanded") === "true";
      bs.forEach((x) => x.setAttribute("aria-expanded", "false"));
      if (on) { L.hidden = true; L.innerHTML = ""; return; }
      b.setAttribute("aria-expanded", "true");
      const t = cx.tabs[+b.dataset.i];
      L.innerHTML = chgList(t); L.hidden = false;
      $(".chg-go", L).onclick = () => { const f = t.nw[0] || (t.ch[0] || {}).x; if (f) pendingChg = t.s.name + "\u0001" + t.id + "\u0001" + (f.b.y || ""); go(t.s.name); };   // 표에서 '새로·바뀜'만 거른 채로
    });
  }

  // ── 작년 같은 날까지 Cash(그 밖에 ④, 2026-12-21) ─────────────
  // 수익 이력 표(id hist)의 작년 행 — 글로벌상품영업부 몫(ko)이 있는 해는 몫(엑셀 '연도별 수익' Cash 와 같은 값), 없는 해(2021년 이전)는 금액(k).
  // 해는 '연도' 칸(y), 날짜는 '일자'(d). 작년 같은 날 = 기준일의 월·일을 작년으로(그날까지 일자인 행). 달별 값은 일자의 달 —
  // 그 해 몫인데 일자가 전년(12월 등)이면 1월, 다음 해면 12월로. 요약 지표 카드(Cash·억원)에 한 줄, 월별 수익 차트에 작년 Cash 선.
  let LYC = null;
  function lyCash() {
    const Y = +String(D.asof || "").slice(0, 4), mmdd = String(D.asof || "").slice(5, 10);
    if (!Y || !/^\d\d-\d\d$/.test(mmdd)) return null;
    const ly = String(Y - 1), cut = `${ly}-${mmdd}`;
    let rows = trows("hist").filter((c) => (c.y != null && c.y !== "" ? String(c.y).slice(0, 4) === ly : String(c.d || "").startsWith(ly)));
    if (!rows.length) {      // 이력에 아직 없는 해(현금기준 수익 시트의 지난해 묶음, 2027년부터): 그 해 입금·수익 내역. 날짜가 없으면 그 달 말일로
      const b = tblY("cash", ly);
      rows = b && b.y ? (b.secs || []).flatMap((s) => { const m = /^(\d{1,2})월/.exec(s.h || "");
        return s.rows.map((r) => ({ k: r.c.k, d: /^\d{4}-\d\d/.test(r.c.b || r.c.a || "") ? r.c.b || r.c.a : m ? `${ly}-${m[1].padStart(2, "0")}-31` : "" })); }) : [];
    }
    if (!rows.length) return null;
    const useKo = rows.some((c) => typeof c.ko === "number" && c.ko);
    let upto = 0; const mon = Array(12).fill(0);
    rows.forEach((c) => {
      const x = useKo ? c.ko : c.k, v = typeof x === "number" ? x : 0, d = String(c.d || ""), m = /^(\d{4})-(\d{2})/.exec(d);
      if (!m) return;
      if (d <= cut) upto += v;
      mon[m[1] < ly ? 0 : m[1] > ly ? 11 : +m[2] - 1] += v;
    });
    return { y: ly, md: md(D.asof), upto: upto / 1e8, mon: mon.map((v) => v / 1e8) };
  }
  // 요약 월별 수익 차트(달 항목·Cash 계열·억 단위)에 작년 Cash 선
  const lyLine = (b) => (b.t === "col" && LYC && b.cats.length && b.cats.every((c) => /^\d{1,2}월$/.test(c)) && b.series.some((x) => /cash/i.test(x.n || "")) && (/^eok/.test(b.f || "") || /억/.test(b.sub || ""))
    ? Object.assign({}, b, { ln: { n: `${LYC.y} Cash`, v: b.cats.map((c) => LYC.mon[parseInt(c, 10) - 1] ?? null) } }) : b);
  const mapBlocks = (bs, fn) => bs.map((b) => (b.t === "row" ? Object.assign({}, b, { blocks: mapBlocks(b.blocks, fn) })
    : b.t === "tabs" ? Object.assign({}, b, { items: b.items.map((x) => Object.assign({}, x, { blocks: mapBlocks(x.blocks, fn) })) }) : fn(b)));

  // ── 쪽(요약 / 시트) ─────────────────────────────────────
  function paintPage() {
    const isSum = sel === SUM, s = isSum ? sheetBy(DEMO) : sheetBy(sel);
    const ck = (D.summary && D.summary.check) || { ok: 0, n: 0, fails: [] }, fx = D.fx || {};
    const canView = hasView(s), canGrid = s && s.rows && s.rows.length, canA3 = isSum && !!(s && s.a3);
    let m = !canView ? "g" : (mode[sel] || (canA3 && !mob() ? "a" : "v"));
    if (m === "a" && !canA3) m = "v";
    if (m === "g" && !canGrid) m = canA3 ? "a" : "v";   // 엑셀 원본이 없는 달(그때 보고한 A3 PDF 에서 옮긴 요약만 — D.partial)
    gridView = null; a3View = null;
    const title = isSum ? "대시보드 요약" : s.short;
    // 요약 머리(사용자 요청 2026-12-16): 환율은 기준일을 붙여 오른쪽 끝 — 위 줄 왼쪽 = 업데이트 시각, 오른쪽 = 기준일 · USDKRW · EURKRW(기준일 매매기준율)
    const lead = isSum ? `${h(D.generatedAt)} 업데이트` : `${h(gname(s.group))} · ${s.asofl ? h(s.asofl) : `기준일 ${h(D.asof)}`}`;
    const meta = isSum ? `<div class="dz-meta" title="기준일 매매기준율"><span class="fxd">기준일 <b>${h(D.asof)}</b></span><span>USDKRW <b>${num(fx.usd, 2)}</b></span><span>EURKRW <b>${num(fx.eur, 2)}</b></span>
        ${ck.ok !== ck.n ? `<button type="button" class="ck ng" data-s="검증" title="${h((ck.fails || []).join(" / "))}">검증 ${ck.ok}/${ck.n} 확인 필요</button>` : ""}</div>` : "";   // 엑셀 정합성 검증은 어긋날 때만 보인다
    const segs = [canA3 && ["a", "한눈에"], canView && ["v", "정리 화면"], canGrid && ["g", "엑셀 원본"]].filter(Boolean);
    const seg = segs.length > 1 ? `<div class="seg dz-seg" role="group" aria-label="보기 방식">${segs.map(([k, l]) => `<button type="button" data-m="${k}" aria-pressed="${m === k}">${l}</button>`).join("")}</div>` : "";
    const gs = isSum && m === "v" ? `<div class="gfind"><input type="search" id="gq" placeholder="대시보드 전체에서 찾기 (운용사·펀드·기관…)" aria-label="대시보드 전체에서 찾기" autocomplete="off"></div>` : "";
    const hx = HIST.find((x) => x.m === cur);
    // 기준 달(사용자 요청 2026-12-16: 드롭다운으로 '2026-09' 꼴 — 맨 위 = 이번 달 최신, 아래로 지난 월말)
    const asof = HIST.length ? `<label class="dz-asof${cur ? " past" : ""}"><span>기준</span><select id="dzAsof" aria-label="대시보드 기준 달 (지난 달은 월말)"><option value="">${h(String(LIVE.asof || "").slice(0, 7))} (최신 ${h(md(LIVE.asof))})</option>${HIST.map((x) => `<option value="${h(x.m)}"${cur === x.m ? " selected" : ""}>${h(x.m)}</option>`).join("")}</select></label>` : "";
    const past = hx ? `<div class="dz-past" role="status"><span><b>${h(mLabel(hx))}</b> 대시보드를 보는 중 · 기준일 ${h(D.asof)} <small>${D.partial ? h(D.partial) : "(수수료 입금 내역 쪽은 최신에만)"}</small></span><button type="button" class="dz-link" id="dzLive">최신으로</button></div>`
      : hErr ? `<div class="dz-past err" role="alert"><span>${h(hErr)}</span></div>` : "";
    $("#dzMain").innerHTML = `${past}
      <header class="dz-head"><div class="dz-top"><div class="dz-t"><h2>${h(title)}</h2>${asof}</div>${meta}</div>
        <p class="dz-lead">${lead}${!isSum && s.short !== s.name ? ` · ${h(s.name)}` : ""}</p>
        ${seg ? `<div class="dz-bar">${seg}<div class="dz-tools" id="dzTools"></div></div>` : ""}</header>
      ${gs}<div id="dzBody" class="dz-body"></div>`;
    const asel = $("#dzAsof"); if (asel) asel.onchange = () => setAsof(asel.value);
    const lv = $("#dzLive"); if (lv) lv.onclick = () => setAsof("");
    $$("#dzMain .dz-seg button").forEach((b) => b.onclick = () => { mode[sel] = MODE_SAVED[sel] = b.dataset.m; LS.set("kbnote-dzmode", MODE_SAVED); paintPage(); });
    const ckb = $("#dzMain .ck[data-s]"); if (ckb && sheetBy("검증")) ckb.onclick = () => go("검증");
    const body = $("#dzBody");
    if (m === "g") { paintGrid(s, body); return; }
    if (m === "a") { paintA3(s, body); return; }
    let blocks = s.view.slice();
    chx();   // 지난 월말 대비(표의 '새로'·'바뀜') — 앞 달 보관본을 아직 안 열었으면 열고 다시 그린다
    LYC = isSum && !D.partial ? lyCash() : null;
    if (isSum) {
      if (CHX && CHX.d === D && CHX.tabs.length) { const i = blocks.findIndex((b) => b.t === "kpis"); blocks.splice(i + 1, 0, { t: "chg" }); }
      if (LYC) blocks = mapBlocks(blocks, lyLine);
      blocks.push({ t: "links" }, { t: "basis" });
    }
    KCTX = kpiCtx(isSum ? DEMO : s.name); DRILL = isSum && !D.partial;   // 요약 정리 화면의 숫자 → 근거 서랍(2단계 11번)
    try { renderBlocks(blocks, body, sel); } finally { KCTX = null; DRILL = false; LYC = null; }
    if (pendingQ) {   // 전체 찾기·통합 검색·기관 상세에서 넘어왔으면 찾은 것이 있는 첫 표로(머리줄에 가리지 않게)
      pendingQ = "";
      const n = $$("#dzBody .tb-n").find((x) => !/^0건/.test(x.textContent.trim())), blk = n && n.closest(".blk");
      if (blk) setTimeout(() => { const band = document.querySelector(".band"); window.scrollTo({ top: blk.getBoundingClientRect().top + window.scrollY - (band ? band.offsetHeight : 0) - 8 }); }, 30);
    }
    if (isSum) mountGlobalFind();
  }

  // ── 블록 ───────────────────────────────────────────────
  let bid = 0, idp = "b", packW = 0;
  function renderBlocks(blocks, el, key) {
    bid = 0; charts = [];
    const mounts = [];
    let krwOn = false;
    walk(blocks, (b) => { if (b.cu || (b.items || []).some((k) => k.cu) || (b.cols || []).some((c) => c.cu)) krwOn = true; });
    const note = krwOn && D.fx && D.fx.usd ? `<p class="basis krwnote">억원 = 달러 금액 × 기준일(${h(D.asof)}) 매매기준율 USDKRW ${num(D.fx.usd, 2)} — 약정·발생 당시 환율과 다를 수 있습니다.</p>` : "";
    packW = el.clientWidth;
    el.innerHTML = note + packed(blocks, key, el.clientWidth, mounts);
    mounts.forEach((fn) => fn());
    kfit(el);
    fillRows(el);
  }

  // ── 배치(사용자 요청 2026-12-11: 'A3처럼 빈 부분 없게') ─────────────
  // PC 는 작은 블록(차트·순위 막대·열이 적은 표)을 한 줄에 채워 넣는다 — 폭은 블록마다 필요한 폭(needW) 비율로 나눠 줄 끝까지.
  //   한 줄 전체 블록(지표 카드·설명·연도 묶음·도구줄 있는 표·넓은 표)은 혼자. 혼자 남은 작은 블록은 바로 뒤의 넓은 표를 건너
  //   다음 작은 블록을 당겨 오고(표 순서는 그대로), 그래도 혼자인 차트는 오른쪽에 값 표를 붙인다. 같은 줄 패널은 높이가 같고
  //   짧은 쪽은 fillRows 가 차트를 키우거나 줄 간격을 벌려 채운다. 엑셀에서 짝지은 줄(row)은 함께 둔다. 휴대폰은 예전처럼 한 줄에 하나.
  const PACK_MIN = 900, GAP = 44;   // GAP = dash.css .prow 의 칸 사이
  const cw = (s) => { let w = 0; for (const ch of String(s)) w += ch.charCodeAt(0) > 0x2e80 ? 12.5 : 7.3; return w; };
  const allRows = (b) => (b.secs || [{ rows: b.rows || [] }]).flatMap((s) => s.rows);
  const hasTools = (b) => !b.compact && (allRows(b).length > 12 || b.pick || (b.filters || []).length);
  function needW(b) {   // 이 블록이 보기 좋게 들어가는 폭(px). 0 = 한 줄 전체
    if (b.t === "col") { const n = b.cats.length, S = b.series.length; return Math.max(340, 64 + n * (b.stack || S === 1 ? 38 : 16 * S + 14)); }
    if (b.t === "bars") { const k = b.sets ? Object.keys(b.sets).length : 0; return Math.max(320, k ? k * 50 + 70 : 0); }
    if (b.t !== "table" || b.fold || hasTools(b)) return 0;
    const rows = allRows(b).slice(0, 60).map((r) => r.c).concat((b.foot || []).map((f) => f.c));
    const w = visCols(b, { pick: b.pick ? b.pick.def : null }).reduce((a, c) => {
      let m = Math.min(cw(c.l || ""), 100);                        // 머리글은 줄바꿈되니 100px 까지만
      if (c.f === "months") m = 390;
      else rows.forEach((r) => { const v = r && r[c.k]; if (v == null || v === "" || typeof v === "object") return;
        m = Math.max(m, Math.min(cw(typeof v === "number" ? fmt(v, c.f, r) : v), /^(text|long)$/.test(c.f || "text") ? 240 : 360));
        if (c.cu && typeof v === "number") m = Math.max(m, cw(krw(v, c.cu, c.ry)) * 0.9); });   // 억원 환산 줄
      return a + Math.max(m + 22, b.compact ? 50 : 76);          // 칸 최소 폭(작은 표는 머리글 최소 폭 없이 — dash.css .prow .compact)
    }, 0);
    return Math.max(260, Math.round(w + 28));
  }
  function estH(b) {   // 대략 높이(같은 줄에서 짧은 칸 아래에 작은 블록을 쌓을지 고르기용)
    if (b.t === "col") return 285;
    if (b.t === "bars") return 46 + (b.sets ? 34 : 0) + (b.sets ? Math.max(...Object.values(b.sets).map((x) => x.length)) : b.items.length) * (b.cu ? 36 : 22) + (b.rank ? 28 : 0);
    if (b.t === "table") return 50 + (allRows(b).length + (b.foot || []).length + 1) * 25 + (b.notes || []).length * 20;
    return 200;
  }
  function packed(blocks, key, BW, mounts) {
    if (mob() || BW < PACK_MIN) return blocks.map((b, i) => blockHtml(b, `${key}:${b.id || i}`, mounts)).join("");
    // 단위: 블록 하나 또는 엑셀에서 짝지은 줄(row)의 블록들
    const units = blocks.map((b, i) => {
      const k = `${key}:${b.id || i}`;
      if (b.t !== "row") { const w = needW(b); return { full: !w || w > BW * 0.64, cells: [{ b, k, w }] }; }
      const cells = b.blocks.map((x, j) => ({ b: x, k: `${k}.${x.id || j}`, w: needW(x) || BW / 2 }));
      return { grp: 1, full: false, cells };
    });
    const uw = (u) => u.cells.reduce((a, c) => a + c.w, 0) + GAP * (u.cells.length - 1);
    const used = new Set(), out = [];
    units.forEach((u, i) => {
      if (used.has(i)) return; used.add(i);
      if (u.full) { out.push(blockHtml(u.cells[0].b, u.cells[0].k, mounts)); return; }
      const row = u.cells.slice(); let sum = uw(u);
      for (let j = i + 1, skip = 0; j < units.length; j++) {          // 뒤 블록을 차례로 채우고, 넓은 표는 건너뛰어(최대 2개) 작은 블록을 당겨 온다
        if (used.has(j)) continue;
        const v = units[j], vb = v.cells[0].b;
        if (v.full) { if (vb.t === "table" && !vb.fold && ++skip <= 2 && sum < BW * 0.75) continue; break; }
        if (skip && v.grp) break;
        if (sum + GAP + uw(v) > BW) break;
        const rh = Math.max(...row.map((c) => estH(c.b))), vh = Math.max(...v.cells.map((c) => estH(c.b)));
        if (Math.min(rh, vh) / Math.max(rh, vh) < 0.5) break;          // 높이가 너무 다르면 같은 줄에 두지 않는다(짧은 쪽 아래가 비어 보임)
        row.push(...v.cells); sum += GAP + uw(v); used.add(j);
        if (skip) break;
      }
      if (row.length === 1) {   // 혼자 남은 블록: 차트는 오른쪽에 값 표, 나머지는 줄 전체
        const c = row[0];
        if (c.b.t === "table" && !mob() && c.w * 1.9 < BW) { out.push(`<div style="max-width:${Math.max(620, Math.round(c.w * 1.7))}px">${blockHtml(c.b, c.k, mounts)}</div>`); return; }   // 칸이 몇 안 되는 표는 화면 끝까지 늘리지 않는다
        out.push(c.b.t === "col" && c.b.cats.length <= 24 ? blockHtml(c.b, c.k, mounts, "v") : blockHtml(c.b, c.k, mounts));
        return;
      }
      const hs = row.map((c) => estH(c.b)), tall = Math.max(...hs), allCh = row.every((c) => c.b.t === "col");
      // 같은 줄에서 한 칸이 한참 짧으면 뒤의 작은 블록 하나를 그 칸 아래에 쌓는다(넓은 표는 건너뛰어 찾음)
      const mi = hs.indexOf(Math.min(...hs)), gapH = tall - hs[mi], tw = row.reduce((a, c) => a + c.w, 0);
      if (gapH >= 110) for (let j = i + 1, skip = 0; j < units.length; j++) {
        if (used.has(j)) continue;
        const v = units[j], vc = v.cells[0];
        if (v.full) { if (vc.b.t === "table" && !vc.b.fold && ++skip <= 2) continue; break; }
        if (!v.grp && estH(vc.b) <= gapH * 1.3 + 20 && vc.w <= row[mi].w / tw * BW * 1.1) { row[mi].under = vc; used.add(j); }
        break;
      }
      const sc = Math.min(1, (BW - GAP * (row.length - 1)) / tw);   // 엑셀에서 짝지은 줄이 넘치면 최소 폭을 같은 비율로 줄임
      const one = (c) => blockHtml(c.b, c.k, mounts, c.b.t === "col" && valsH(c.b) && (allCh || tall > 330) && !c.under ? "h" : "");
      out.push(`<div class="prow" style="grid-template-columns:${row.map((c) => `minmax(${Math.floor(c.w * sc)}px,${Math.round(c.w)}fr)`).join(" ")}">${row.map((c) =>
        c.under ? `<div class="pstack">${one(c)}${one(c.under)}</div>` : one(c)).join("")}</div>`);
    });
    return out.join("");
  }
  const valsH = (b) => b.cats.length <= 13 && b.series.length <= 3;   // 차트 아래 값 표(A3처럼): 항목 13개·계열 3개까지
  // 같은 줄 패널 높이 맞추기: 짧은 패널의 남는 높이를 차트 키우기·막대 간격·표 줄 높이로 채운다(남는 곳만, 아래로 몰아서 빈 곳이 덜 보이게)
  function fillRows(root) {
    if (mob()) return;
    requestAnimationFrame(() => $$(".prow", root).forEach(fillRow));
  }
  function fillRow(row) {
    if (!row.isConnected) return;
    const all = [...row.querySelectorAll(":scope>.blk,:scope>.pstack>.blk")];
    const ps = [...row.children].map((x) => x.classList.contains("pstack") ? x.lastElementChild : x).filter(Boolean);   // 쌓은 칸은 맨 아래 블록이 남는 높이를 채움
    all.forEach((p) => {   // 먼저 예전에 늘린 것을 되돌린다(표를 찾기로 줄였을 때 등)
      const t = $(".tb-body table.dt", p); if (t) t.style.height = "";
      const hb = $(".hb", p); if (hb) hb.style.removeProperty("--hbx");
      const c = charts.find((x) => x.id === p.id); if (c && c.fill) mountChart(p.id, c.b);
    });
    ps.forEach((p) => {
      const last = p.lastElementChild; if (!last) return;
      const cs = getComputedStyle(p);
      const slack = p.getBoundingClientRect().bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.borderBottomWidth) - last.getBoundingClientRect().bottom;
      if (slack < 6) return;
      const c = charts.find((x) => x.id === p.id);
      if (c) { const svg = $(".chslot svg", p); if (svg) mountChart(p.id, c.b, Math.min(svg.getBoundingClientRect().height + slack, 460), 1); return; }
      const hb = $(".hb", p);
      if (hb) { const n = hb.children.length; if (n) hb.style.setProperty("--hbx", Math.min(slack / n, 18).toFixed(1) + "px"); return; }
      const t = $(".tb-body table.dt", p);
      if (t) { const n = t.rows.length; if (n) t.style.height = (t.offsetHeight + Math.min(slack, n * 16)) + "px"; }
    });
  }
  function blockHtml(b, key, mounts, vt) {
    const id = idp + (++bid);
    if (b.t === "row") {
      const cls = b.ratio === "2:1" ? " r21" : "";
      return `<div class="brow${cls}" style="--n:${b.blocks.length}">${b.blocks.map((x, i) => blockHtml(x, `${key}.${x.id || i}`, mounts)).join("")}</div>`;
    }
    if (b.t === "tabs") {
      mounts.push(() => mountTabs(id, b, key));
      const btns = (b.all ? [{ k: "전체", l: "전체" }] : []).concat(b.items).map((x) => `<button type="button" data-k="${h(x.k)}" aria-pressed="false">${h(x.l)}</button>`).join("");
      return `<section class="blk ytabs" id="${id}">${head(b)}<div class="seg yseg" role="group" aria-label="${h(b.title || b.l || "선택")}">${btns}</div><div class="ypanel"></div></section>`;
    }
    if (b.t === "kpis") { if (DRILL) mounts.push(() => wireKpis(id, b)); return kpisHtml(b, id); }
    if (b.t === "notes") return `<section class="blk notes">${b.title ? `<h3>${h(b.title)}</h3>` : ""}<ul>${b.items.map((x) => `<li>${h(x)}</li>`).join("")}</ul></section>`;
    if (b.t === "links") return linksHtml();
    if (b.t === "chg") { mounts.push(() => mountChg(id)); return chgHtml(id); }
    if (b.t === "basis") return `<p class="basis">원본: ${h(D.source)} · 엑셀에 저장된 값을 그대로 보여주는 읽기 전용 화면입니다. 숫자를 고치려면 엑셀을 고친 뒤 Claude에 대시보드 업데이트를 요청하세요.</p>`;
    if (b.t === "col") {
      if (vt === undefined && mob() && b.cats.length <= 6 && valsH(b)) vt = "h";   // 휴대폰: 항목이 적으면 값 표를 아래에
      mounts.push(() => mountChart(id, b));
      return `<section class="blk pnl ch-blk${vt ? " vt-" + vt : ""}" id="${id}"${vt ? ` data-vt="${vt}"` : ""}${DRILL && chartRule(b) ? ' data-dr="1"' : ""}>${head(b)}<div class="chbox"><div class="chslot"></div>${vt ? `<div class="chv">${valsHtml(b, vt)}</div>` : ""}</div></section>`;
    }
    if (b.t === "bars") { mounts.push(() => mountBars(id, b, key)); return `<section class="blk pnl" id="${id}"${DRILL && barRule(b) ? ' data-dr="1"' : ""}></section>`; }
    if (b.t === "table") { mounts.push(() => mountTable(id, b, key)); return b.fold ? `<details class="blk fold" id="${id}"><summary>${h(b.title || "")}${b.sub ? ` <small>${h(b.sub)}</small>` : ""}</summary><div class="fold-in"></div></details>` : `<section class="blk pnl tbl${b.compact ? " compact" : ""}" id="${id}"${DRILL && tblRule(b) ? ' data-dr="1"' : ""}></section>`; }
    return "";
  }
  // 연도 등으로 나눈 묶음(tabs): 단추로 하나씩 보여준다. 고른 것은 앱을 닫을 때까지 유지
  const tabSel = {};
  function mountTabs(id, b, key) {
    const el = document.getElementById(id); if (!el || !b.items.length) return;
    const paintTab = (k) => {
      const all = b.all && k === "전체";                                     // '전체' = 모든 연도를 차례로(맨 앞·기본값)
      const it = all ? null : (b.items.find((x) => x.k === k) || b.items[0]);
      tabSel[key] = all ? "전체" : it.k;
      $$(".yseg button", el).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.k === tabSel[key])));
      const ms = [];
      const yp = $(".ypanel", el), BW = yp.clientWidth || packW;
      yp.innerHTML = all
        ? b.items.map((t) => `<h4 class="ysub">${h(t.l)}</h4>` + packed(t.blocks, `${key}.${t.k}`, BW, ms)).join("")
        : packed(it.blocks, `${key}.${it.k}`, BW, ms);
      ms.forEach((fn) => fn());
      kfit(yp);
      fillRows(yp);
    };
    $$(".yseg button", el).forEach((x) => x.onclick = () => paintTab(x.dataset.k));
    const pc = pendingChg.split("\u0001"), jy = pc[0] === sel && pc[2];       // '지난 월말 이후 바뀐 것'에서 왔으면 그 행이 있는 해
    paintTab((jy && b.items.some((x) => x.k === jy) ? jy : tabSel[key]) || b.sel || b.items[0].k);
  }
  // 패널 머리: 제목 + 아래 선, 단위·설명은 오른쪽 흐린 글자
  const head = (b, extra = "") => (b.title || extra) ? `<div class="bh"><h3>${h(b.title || "")}</h3>${b.sub ? `<small class="bu">${h(b.sub)}</small>` : ""}${extra}</div>` : "";
  // 차트 값 표(A3처럼): h = 차트 아래(행 = 계열, 열 = 항목), v = 차트 오른쪽(행 = 항목). 올해 칸·합계는 노랑
  function valsHtml(b, vt) {
    const col = colorsFor(b), f = b.f || "n1", S = b.series, Y = String(D.asof || "").slice(0, 4);
    const isY = (c) => c === Y || c === Y + "년", isMo = b.cats.every((c) => /^(\d{1,2}월|기타)/.test(c));
    const canSum = MONEYF.test(f) || /^n[0-2]$/.test(f);
    const sumOK = canSum && !TNOSUM.test(b.title || "") && !S.some((x) => TNOSUM.test(x.n || ""));
    const totOK = b.stack && S.length > 1;
    const tv = (i) => b.tot ? b.tot[i] : S.reduce((a, x) => a + (x.v[i] || 0), 0);
    const cv = (v) => v == null ? "" : (typeof v === "number" && v < 0 ? `<span class="neg">${fmt(v, f)}</span>` : (v === 0 && !MONEYF.test(f) ? "-" : fmt(v, f)));
    const sw = (j) => `<i class="sw" style="background:${col[j]}"></i>`;
    const sumv = (arr) => arr.reduce((a, v) => a + (v || 0), 0);
    if (vt === "h") {
      const mt = isMo && sumOK;
      const th = `<tr><th></th>${b.cats.map((c) => `<th class="n${isY(c) ? " cy" : ""}">${h(c)}</th>`).join("")}${mt ? `<th class="n cy">합계</th>` : ""}</tr>`;
      const tr = S.map((x, j) => `<tr><th>${sw(j)}${h(x.n)}</th>${b.cats.map((c, i) => `<td class="n${isY(c) ? " cy" : ""}">${cv(x.v[i])}</td>`).join("")}${mt ? `<td class="n cy">${cv(sumv(x.v))}</td>` : ""}</tr>`).join("")
        + (totOK ? `<tr class="vt-t"><th>합계</th>${b.cats.map((c, i) => `<td class="n${isY(c) ? " cy" : ""}">${cv(tv(i))}</td>`).join("")}${mt ? `<td class="n cy">${cv(b.cats.reduce((a, c, i) => a + tv(i), 0))}</td>` : ""}</tr>` : "")
        + (b.ln ? `<tr class="vt-ln"><th><i class="sw ln"></i>${h(b.ln.n)}</th>${b.cats.map((c, i) => `<td class="n">${cv(b.ln.v[i])}</td>`).join("")}${mt ? `<td class="n">${cv(sumv(b.ln.v))}</td>` : ""}</tr>` : "");
      return `<div class="dtw"><table class="dt vt"><thead>${th}</thead><tbody>${tr}</tbody></table></div>`;
    }
    const L = b.ln;   // 작년 Cash 선 — 맨 오른쪽 열
    const th = `<tr><th></th>${S.map((x, j) => `<th class="n">${S.length > 1 || L ? sw(j) : ""}${h(x.n || b.title || "")}</th>`).join("")}${totOK ? `<th class="n">합계</th>` : ""}${L ? `<th class="n vt-ln"><i class="sw ln"></i>${h(L.n)}</th>` : ""}</tr>`;
    const tr = b.cats.map((c, i) => `<tr${isY(c) ? ' class="cyr"' : ""}><th>${h(c)}</th>${S.map((x) => `<td class="n">${cv(x.v[i])}</td>`).join("")}${totOK ? `<td class="n"><b>${cv(tv(i))}</b></td>` : ""}${L ? `<td class="n vt-ln">${cv(L.v[i])}</td>` : ""}</tr>`).join("");
    const ft = sumOK && isMo && b.cats.length > 1 ? `<tfoot><tr><td>합계</td>${S.map((x) => `<td class="n">${cv(sumv(x.v))}</td>`).join("")}${totOK ? `<td class="n">${cv(b.cats.reduce((a, c, i) => a + tv(i), 0))}</td>` : ""}${L ? `<td class="n vt-ln">${cv(sumv(L.v))}</td>` : ""}</tr></tfoot>` : "";
    return `<div class="dtw"><table class="dt vt"><thead>${th}</thead><tbody>${tr}</tbody>${ft}</table></div>`;
  }

  function kpisHtml(b, id) {
    return `<div class="blk kcards${b.big ? " big" : ""}"${id ? ` id="${h(id)}"` : ""} style="--per:${b.items.length}">${b.items.map((k) => {
      const p = k.pct == null ? null : Math.max(0, Math.min(1, k.pct));
      const v = typeof k.v === "number" ? (k.v === 0 && k.u ? "0" : fmt(k.v, k.f || "n0")) : h(k.v ?? "-");   // 0 은 '- 억원' 대신 '0 억원'
      const dl = KCTX ? kDelta(k, KCTX.get(b, k.l)) : null;
      const ly = LYC && typeof k.v === "number" && /cash/i.test(k.l || "") && /억원/.test(k.u || "") ? k.v - LYC.upto : null;   // 작년 같은 날까지 Cash 대비
      return `<div class="kc${k.tone ? " t-" + k.tone : ""}"><div class="kc-l">${h(k.l)}</div>
        <div class="kc-v">${v}${k.u ? `<span>${h(k.u)}</span>` : ""}</div>${k.cu && typeof k.v === "number" && k.v ? `<div class="kc-k">≈ ${krw(k.v, k.cu, k.ry)}원</div>` : ""}
        ${dl ? `<div class="kc-d${dl.s > 0 ? " up" : dl.s < 0 ? " dn" : ""}"><b>${h(dl.t)}</b> ${h(KCTX.tag)} 대비</div>` : ""}
        ${ly == null ? "" : `<div class="kc-d kc-ly${ly > 0.004 ? " up" : ly < -0.004 ? " dn" : ""}"><b>${Math.abs(ly) < 0.005 ? "같음" : `${ly > 0 ? "+" : "−"}${num(Math.abs(ly), 2)}억원`}</b> 작년 같은 날(${h(LYC.md)})까지 ${num(LYC.upto, 2)}억원 대비</div>`}
        ${k.s ? `<div class="kc-s">${h(k.s)}</div>` : ""}
        ${p == null ? "" : `<div class="kc-bar" role="img" aria-label="${h(k.s || "")}"><i style="width:${(p * 100).toFixed(1)}%"></i></div>`}
        ${k.note ? `<div class="kc-n">${h(k.note)}</div>` : ""}</div>`;
    }).join("")}</div>`;
  }
  // 지표 카드 줄 나누기: 한 줄에 들어가는 만큼(카드 최소 160px, 휴대폰 140px) — 넘치면 줄 수를 정하고 줄마다 고르게(7개 → 4 + 3)
  function kfitOne(el) {
    const n = el.children.length, W = el.clientWidth; if (!n || !W) return;
    const k = Math.max(1, Math.floor(W / (W < 700 ? 140 : 160))), per = String(n <= k ? n : Math.ceil(n / Math.ceil(n / k)));
    if (el.style.getPropertyValue("--per") !== per) el.style.setProperty("--per", per);
  }
  const kro = typeof ResizeObserver === "function" ? new ResizeObserver((es) => es.forEach((e) => kfitOne(e.target))) : null;   // 숨은 탭에서 그린 뒤 보일 때·폭이 바뀔 때도
  function kfit(root) { $$(".kcards", root).forEach((el) => { kfitOne(el); if (kro && !el._ro) { el._ro = 1; kro.observe(el); } }); }
  function linksHtml() {
    const items = D.sheets.filter((s) => !(s.name === DEMO && hasView(s)) && !s.app).map((s) => {   // 앱에서 만든 쪽(flow.js)은 엑셀 시트가 아님
      const k = (s.view || []).find((b) => b.t === "kpis"), yr = String(D.asof || "").slice(0, 4);
      const it = k && (k.items.find((x) => yr && String(x.l).includes(yr)) || k.items[0]);
      const line = it ? `${it.l} ${typeof it.v === "number" ? fmt(it.v, it.f || "n0") : ""}${it.u || ""}` : `${s.group}`;
      return `<button type="button" class="qk" data-s="${h(s.name)}"><b>${h(s.short)}</b><span>${h(line)}</span></button>`;
    }).join("");
    setTimeout(() => $$("#dzBody .qk[data-s]").forEach((b) => b.onclick = () => go(b.dataset.s)));
    return `<section class="blk pnl"><div class="bh"><h3>시트 바로가기 <small>엑셀의 모든 시트</small></h3></div><div class="quickg">${items}</div></section>`;
  }

  // ── 숫자 형식 ──────────────────────────────────────────
  const NFS = [0, 1, 2, 3].map((d) => new Intl.NumberFormat("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const num = (v, d = 0) => (v == null || typeof v !== "number" || isNaN(v)) ? "-" : NFS[Math.max(0, Math.min(3, d))].format(v);
  // 억원 함께 표기(사용자 요청): cu = 값의 단위 M(USD 백만)·K(USD 천)·1(USD) → 기준일 USDKRW 로 억원(scripts/dash_curate.py 가 표시)
  const CU = { M: 1e6, K: 1e3, 1: 1 };
  // ry = 지난해(2027-01-02): 그 해 환율로(엑셀 '연도별 설정' — 지난해는 연말 환율 고정, D.fxy)
  const krw = (v, cu, ry) => {
    const r = D && ((ry && D.fxy && D.fxy[ry]) || D.fx || {}).usd;
    if (!r || typeof v !== "number" || !v || !CU[cu]) return "";     // 0('-')에는 억원을 붙이지 않는다
    return num(v * CU[cu] * r / 1e8, 2) + "억";        // 금액은 소수점 둘째 자리까지
  };
  function fmt(v, f, row, unit) {
    if (v == null || v === "") return "";
    if (f === "bool") return v === true ? "✔ 일치" : v === false ? "✖ 불일치" : h(v);
    if (typeof v !== "number") return h(v);
    const u = (s) => unit ? s : "";
    if (v === 0 && /^(won|wk|eok|eok1|usd|usd2|usdk|usdk2|amt|amt2|m2)$/.test(f)) return "-";   // 금액이 0 이면 '-'
    switch (f) {
      case "won": return num(v, 0) + u("원");
      case "wk": return num(v / 1e8, 2) + u("억");
      case "eok": return num(v, 2) + u("억");
      case "eok1": return num(v, 1) + u("억");
      case "usd": return u("USD ") + num(v, Math.abs(v) < 100 && v % 1 ? 2 : 0);
      case "usd2": return u("USD ") + num(v, 2);
      case "usdk": return u("USD ") + num(v / 1000, 0) + u("천");
      case "usdk2": return u("USD ") + num(v / 1000, 2) + u("천");
      case "int": return String(v);
      case "n0": return num(v, 0); case "n1": return num(v, 1); case "n2": return num(v, 2); case "n3": return num(v, 3);
      case "m2": return num(v, 2);                       // 금액(소수점 둘째 자리, 0 이면 위에서 '-')
      case "pct": case "bar": return num(v * 100, 1) + "%";
      case "pct0": return num(v * 100, 0) + "%";
      case "pct2": return num(v * 100, 2) + "%";
      case "x2": return num(v, 2) + "x";
      case "amt": return `${h((row && row.cy) || "")} ${num(v, Math.abs(v) < 1000 && v % 1 ? 2 : 0)}`.trim();
      case "amt2": return `${h((row && row.cy) || "")} ${num(v, 2)}`.trim();          // 금액은 소수점 둘째 자리까지(사용자 요청)
      default: return num(v, v % 1 ? 2 : 0);
    }
  }
  // 통화가 행마다 붙는 금액(amt·amt2): 표에서는 통화를 따로 '통화' 열로, 금액 칸은 숫자만(사용자 요청 2026-12-14)
  //   표에 통화 열(cy)이 이미 있으면 그 열을 쓰고, 없으면 첫 금액 열 앞에 넣는다. 카드·펼침 목록은 그대로 'USD 1,234.00'.
  const AMTF = /^amt2?$/;
  function cyCols(cols, rows) {
    if (!cols.some((c) => AMTF.test(c.f))) return cols;
    let put = cols.some((c) => c.k === "cy");
    if (!put && !rows.some((r) => r && r.cy)) return cols;
    const out = [];
    cols.forEach((c) => { if (AMTF.test(c.f)) { if (!put) { out.push({ k: "cy", l: "통화", f: "text", nw: 1 }); put = true; } out.push(Object.assign({}, c, { nocy: 1 })); } else out.push(c); });
    return out;
  }
  const isNum = (c) => /^(won|wk|eok|eok1|usd|usd2|usdk|usdk2|n\d|m2|pct\d?|bar|x2|amt|amt2|int)$/.test(c.f);
  const TONE = { ok: "ok", warn: "warn", info: "info", bad: "bad", muted: "muted" };
  // ── 대시보드 기관 이름 → 기관 상세(사용자 요청 2026-12-21 '2단계' 9번) ─────────────
  // 표의 기관 열(약정내역·월별 발생·기관별 약정·국내 LP별·KPI·RFP 등)과 LP 순위 막대 이름이 앱 기관(이름·약칭·부서 꼬리 뗀 표기 — app.js lpKeys·orgKeys)과 맞으면
  // 누르면 기관 상세(app.js goOrg). 마지막 미팅 뒤 날수는 이름에 붙이지 않고 따로 '무미팅' 열(표 = 기관 열 바로 뒤, 묶음 머리 = 오른쪽 끝, 카드 = 이름표 칸 — 사용자 요청 2026-12-24),
  // 180일 넘으면 주황. 순위 막대에는 끝에 최근 미팅 칸. 서랍(.dd) 안 표에서는 글자만.
  let OIX = null, OIXa = null, OIXn = -1, LMC = null, LMa = null, LMn = -1;
  const QUIET_D = 180;
  const orgCol = (c) => c.f === "text" && (/^(lp|lp1)$/.test(c.k) || /^(기관|기관명|기관\(표기\)|실시 LP 기관)$/.test(String(c.l || "").trim()));
  function orgByLabel(l, gp) {
    if (typeof O === "undefined" || typeof orgKeys !== "function" || !l) return null;
    if (OIXa !== O || OIXn !== O.length) { OIX = { lp: new Map(), gp: new Map() }; OIXa = O; O.forEach((o) => { if (/^(내부|개인)$/.test(o.type || "")) return; const m = o.type === "GP" ? OIX.gp : OIX.lp; orgKeys(o).forEach((k) => { if (!m.has(k)) m.set(k, o); }); }); OIXn = O.length; }
    const m = gp ? OIX.gp : OIX.lp, keys = typeof lpKeys === "function" ? lpKeys(l) : [String(l).toLowerCase().replace(/\s+/g, "")];
    for (const k of keys) if (m.has(k)) return m.get(k);
    return null;
  }
  function lastMeetOf(o) {
    if (typeof lastMeet !== "function" || typeof M === "undefined") return "";
    if (!LMC || LMa !== M || LMn !== M.length) { LMC = new Map(); LMa = M; LMn = M.length; }
    if (!LMC.has(o.id)) LMC.set(o.id, lastMeet(o));
    return LMC.get(o.id);
  }
  const sinceD = (d) => (d ? Math.floor((Date.parse(typeof today === "function" ? today() : new Date().toISOString().slice(0, 10)) - Date.parse(d)) / 864e5) : Infinity);
  const lmTip = (o, lm) => `${o.name} — 누르면 기관 상세 · ${lm ? `최근 미팅 ${lm} (${sinceD(lm)}일 전)` : "기록된 미팅 없음"}`;
  function orgCell(v, o) {
    o = o || orgByLabel(v); if (!o) return h(v);
    return `<button type="button" class="dz-org" data-oid="${h(o.id)}" title="${h(lmTip(o, lastMeetOf(o)))}">${h(v)}</button>`;
  }
  // '무미팅' 열: 마지막 미팅 뒤 날수(기록이 없으면 '미팅 없음')
  const lmCell = (o) => { if (!o) return ""; const lm = lastMeetOf(o), d = sinceD(lm);
    return `<span class="dz-lm${d > QUIET_D ? " old" : ""}" title="${h(lm ? `최근 미팅 ${lm}` : "기록된 미팅 없음")}">${lm ? `${d}일` : "미팅 없음"}</span>`; };
  // 한 칸에 여러 기관('가 · 나 외 2')이면 어느 기관의 날수인지 알 수 없어 비워 둔다
  const lmOrg = (v) => typeof v === "string" && !/ · | 외 \d/.test(v) ? orgByLabel(v) : null;
  function lmCols(cols, rows) {
    const i = cols.findIndex(orgCol), k = i < 0 ? "" : cols[i].k;
    if (i < 0 || !rows.some((r) => r && lmOrg(r[k]))) return cols;
    return [...cols.slice(0, i + 1), { k: "_lm", l: "무미팅", f: "lm", src: k }, ...cols.slice(i + 1)];
  }
  const lmDays = (v) => { const o = lmOrg(v); return o ? Math.min(sinceD(lastMeetOf(o)), 1e6) : ""; };   // 정렬용
  // 기관으로 묶은 표의 묶음 머리('1. NPS' 처럼 번호 + 기관) — 기관 열이 있거나 제목에 기관·LP 가 있는 표만
  const secOrg = (b, t) => t && (/기관|LP/.test(b.title || "") || (b.cols || []).some(orgCol)) ? orgByLabel(String(t).replace(/^\s*\d+[.)]\s*/, "")) : null;
  const secHead = (b, t) => { const o = secOrg(b, t); return o ? orgCell(String(t), o) : h(t); };
  const secLm = (b, t) => { const o = secOrg(b, t); return o ? `<span class="sec-n sec-lm">${lastMeetOf(o) ? "무미팅 " : ""}${lmCell(o)}</span>` : ""; };
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest(".dz-org[data-oid]"); if (!b || b.closest(".dd")) return;
    e.preventDefault(); e.stopPropagation(); if (typeof goOrg === "function") goOrg(b.dataset.oid);
  });

  function cell(c, r, unit) {
    const v = r[c.k];
    if (c.f === "lm") return lmCell(lmOrg(r[c.src]));
    if (v == null || v === "") return "";
    if (orgCol(c) && typeof v === "string") return orgCell(v);
    if (c.f === "tag") return `<span class="tg${c.tone && c.tone[v] ? " t-" + TONE[c.tone[v]] : ""}">${h(v)}</span>`;
    if (c.f === "bool") return `<span class="tg ${v === true ? "t-ok" : v === false ? "t-bad" : ""}">${fmt(v, "bool")}</span>`;
    if (c.f === "bar" && typeof v === "number") return `<span class="pbar"><i style="width:${Math.max(0, Math.min(100, v * 100)).toFixed(1)}%"></i></span><span class="pv">${fmt(v, "pct")}</span>`;
    if (c.f === "months") return months(v);
    if (c.f === "long") return `<span class="long">${h(v)}</span>`;
    const s = fmt(v, c.f, c.nocy ? null : r, unit), k = c.cu && typeof v === "number" ? krw(v, c.cu, c.ry) : "";
    return (typeof v === "number" && v < 0 ? `<span class="neg">${s}</span>` : s) + (k ? `<span class="krw">${k}</span>` : "");
  }
  let curLabels = null;
  function months(v) {
    const L = curLabels || Array.from({ length: 12 }, (_, i) => String(i + 1));
    const rs = (v && v.rs) || [], cm = (v && v.cm) || [];
    return `<span class="mstrip">${L.map((l, i) => {
      const a = rs[i] || 0, c = cm[i] || 0;
      return `<span class="${a || c ? "on" : ""}" title="${l}월${a ? ` · 로드쇼 ${a}회` : ""}${c ? ` · 약정 ${num(c, c % 1 ? 1 : 0)}` : ""}"><i>${l}</i><em>${a ? "●".repeat(Math.min(a, 3)) : ""}</em><b>${c ? num(c, c % 1 && c < 100 ? 1 : 0) : ""}</b></span>`;
    }).join("")}</span>`;
  }

  // ── 세로 막대 ─────────────────────────────────────────
  const ASSET = { "PE": 1, "PC": 2, "RE": 3, "Infra": 4, "기타(혼합자산)": 5, "기타": 5, "장외주식 중개": 6 };
  function colorsFor(b) {
    if (b.series.length === 1) return ["var(--kb-yellow)"];
    if (b.series.every((s) => ASSET[s.n])) return b.series.map((s) => `var(--c${ASSET[s.n]})`);
    if (b.series.length === 2) return ["var(--kb-yellow)", "var(--ch2)"];
    return b.series.map((_, i) => `var(--c${[4, 1, 2, 3, 5, 6, 7, 8][i % 8]})`);   // 첫 계열(가장 큰 것)이 노랑
  }
  function ticks(lo, hi, n = 4) {
    const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
    const out = []; for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.001; v += step) out.push(+v.toFixed(6));
    return out;
  }
  function barPath(x, w, y0, y1, r) {   // y0 = 기준선, y1 = 끝(둥근 쪽)
    const hgt = Math.abs(y1 - y0); r = Math.min(r, w / 2, hgt);
    if (hgt < 0.5) return "";
    if (y1 < y0) return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
    return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
  }
  function colChart(b, W, Hfix, noLg) {
    const n = b.cats.length, S = b.series, col = colorsFor(b), stack = !!b.stack;
    W = Math.max(Hfix ? 120 : 260, Math.round(W || 520));
    const H = Hfix ? Math.round(Hfix) : mob() ? Math.round(Math.max(190, Math.min(260, W * 0.55))) : Math.round(Math.max(170, Math.min(230, W * 0.3))), L = 40, R = 6, T = 22, B = 26;   // PC 는 낮게(2026-11-23 압축)
    let lo = 0, hi = 0;
    for (let i = 0; i < n; i++) {
      if (stack) { let p = 0, q = 0; S.forEach((s) => { const v = s.v[i] || 0; if (v >= 0) p += v; else q += v; }); hi = Math.max(hi, p); lo = Math.min(lo, q); }
      else S.forEach((s) => { hi = Math.max(hi, s.v[i] || 0); lo = Math.min(lo, s.v[i] || 0); });
    }
    const ln = b.ln && Array.isArray(b.ln.v) && b.ln.v.some((v) => typeof v === "number") ? b.ln : null;   // 작년 Cash 선(요약 월별 수익)
    if (ln) ln.v.forEach((v) => { if (typeof v === "number") { hi = Math.max(hi, v); lo = Math.min(lo, v); } });
    const tk = ticks(lo, hi * 1.08); lo = Math.min(lo, tk[0]); hi = Math.max(hi, tk[tk.length - 1]);
    const y = (v) => T + (hi - v) / (hi - lo || 1) * (H - T - B), z = y(0);
    const bw = (W - L - R) / n, gw = bw * (stack || S.length === 1 ? 0.56 : 0.74), sw = stack ? gw : gw / S.length;
    const d = b.f === "n0" ? 0 : 1, d2 = /^(n2|m2|eok|wk|usd2)$/.test(b.f);   // 금액 차트는 막대 위 값도 소수점 둘째 자리
    const thin = bw < 20;   // 칸이 좁으면(연도 17개를 휴대폰에서 등) 막대 위 값은 빼고(눌러서 보기) 가로축 글자는 하나 걸러
    let g = tk.map((t) => `<line class="gl${t === 0 ? " z" : ""}" x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text class="yl" x="${L - 6}" y="${(y(t) + 3.5).toFixed(1)}">${num(t, Math.abs(t) < 10 && t % 1 ? 1 : 0)}</text>`).join("");
    for (let i = 0; i < n; i++) {
      const x0 = L + bw * i + (bw - gw) / 2;
      let pos = 0, neg = 0, segs = "";
      S.forEach((s, j) => {
        const v = s.v[i] || 0; if (!v) return;
        let a, e, x;
        if (stack) { x = x0; if (v >= 0) { a = pos; pos += v; e = pos; } else { a = neg; neg += v; e = neg; } }
        else { x = x0 + sw * j; a = 0; e = v; }
        const last = stack ? S.slice(j + 1).every((t) => !(t.v[i]) || Math.sign(t.v[i]) !== Math.sign(v)) : true;
        const p = last ? barPath(x + 0.5, sw - 1, y(a), y(e), 3) : `M${x + 0.5},${y(a)}V${y(e)}H${x + sw - 0.5}V${y(a)}Z`;
        // 움직임(사용자 요청 2026-12-16: 기준 달을 바꾸면 막대가 새 값으로 움직이게) — 막대 키·높이 비율, 0 선을 축으로 늘이고 줄인다
        const mk = `data-k="${j}|${h(b.cats[i])}" data-f="${(Math.abs(y(e) - z) / (H - T - B)).toFixed(4)}"`;
        segs += `<path d="${p}" style="fill:${col[j]};transform-origin:0 ${z.toFixed(1)}px" class="${stack ? "sg" : ""}" ${mk}/>`;
        if (!thin && !stack && S.length === 1) segs += `<text class="vl" x="${(x + sw / 2).toFixed(1)}" y="${(v < 0 ? y(e) + 12 : y(e) - 5).toFixed(1)}">${num(v, d2 ? 2 : Math.abs(v) >= 10 ? 1 : (d ? 2 : 0))}</text>`;
      });
      if (stack && (b.tot || S.length > 1)) {
        const t = b.tot ? b.tot[i] : pos + neg;
        if (t && !thin) segs += `<text class="vl" x="${(x0 + gw / 2).toFixed(1)}" y="${(y(pos) - 5).toFixed(1)}">${num(t, d2 ? 2 : d)}</text>`;
      }
      g += `<g class="cg" data-i="${i}">${segs}<rect class="hit" x="${L + bw * i}" y="${T}" width="${bw}" height="${H - T - B}"/>${!thin || i % 2 === 0 ? `<text class="xl" x="${(L + bw * i + bw / 2).toFixed(1)}" y="${H - 8}">${h(b.cats[i])}</text>` : ""}</g>`;
    }
    if (ln) {   // 점선 + 점(막대를 가리지 않게 누르기·말풍선은 막대 칸이 받음)
      const pts = b.cats.map((c, i) => (typeof ln.v[i] === "number" ? [L + bw * i + bw / 2, y(ln.v[i])] : null));
      let d = "", pen = false;
      pts.forEach((p) => { if (!p) { pen = false; return; } d += `${pen ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`; pen = true; });
      g += `<path class="ln" d="${d}"/>${pts.map((p) => (p ? `<circle class="lnd" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6"/>` : "")).join("")}`;
    }
    const lg = (S.length > 1 || ln) && !noLg ? `<div class="lg">${S.map((s, j) => `<span><i style="background:${col[j]}"></i>${h(s.n)}</span>`).join("")}${ln ? `<span class="ln"><i></i>${h(ln.n)}</span>` : ""}</div>` : "";
    return `${lg}<div class="chw"><svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(b.title || "")}" data-ck="${h(b.id || b.title || "")}">${g}</svg><div class="tip" hidden></div></div>`;
  }
  let charts = [];
  document.addEventListener("pointerdown", (e) => { $$(".chw .tip.act:not([hidden])").forEach((t) => { if (!t.parentElement.contains(e.target)) t.hidden = true; }); }, true);
  function mountChart(id, b, hf, fill) {
    const el = document.getElementById(id); if (!el) return;
    const slot = $(".chslot", el), vt = el.dataset.vt || "";
    if (!hf && vt === "v") { const t = $(".chv", el); if (t && t.offsetHeight) hf = Math.max(210, Math.min(420, t.offsetHeight - 6)); }   // 오른쪽 값 표와 같은 높이
    slot.innerHTML = colChart(b, slot.clientWidth, hf, !!vt);
    charts = charts.filter((c) => c.id !== id);
    charts.push({ id, b, w: slot.clientWidth, fill: !!fill });
    const tip = $(".tip", el), wrap = $(".chw", el), col = colorsFor(b);
    const dr = el.dataset.dr === "1";   // 요약 차트 막대 → 근거 서랍(마우스 = 누르면 바로, 손가락 = 말풍선의 '근거 ›')
    let pt = "mouse", tipI = -1;
    const show = (e) => {
      if (e.target.closest(".tip")) return;   // 말풍선 위(손가락으로 '근거 ›')에서는 그대로
      const g = e.target.closest(".cg"); if (!g) { tip.hidden = true; return; }
      const i = +g.dataset.i, f = b.f || "n1", touch = dr && pt === "touch"; tipI = i;
      const kw = (v) => b.cu ? ` <small>${krw(v, b.cu)}</small>` : "";
      const rows = b.series.map((s, j) => `<div><i style="background:${col[j]}"></i>${h(s.n)}<b>${fmt(s.v[i] || 0, f)}${kw(s.v[i] || 0)}</b>${touch && chartCan(b, i, j) ? `<button type="button" class="tip-go" data-j="${j}" aria-label="${h(s.n)} ${h(b.cats[i])} 근거 보기">근거</button>` : ""}</div>`).join("");
      const tv = b.tot ? b.tot[i] : b.series.reduce((a, s) => a + (s.v[i] || 0), 0);
      const tot = b.stack && b.series.length > 1 ? `<div class="tt"><span>합계</span><b>${fmt(tv, f)}${kw(tv)}</b></div>` : "";
      const lnv = b.ln && typeof b.ln.v[i] === "number" ? `<div class="ly"><i class="lnsw"></i>${h(b.ln.n)}<b>${fmt(b.ln.v[i], f)}</b></div>` : "";
      const can = dr && b.series.some((s, j) => chartCan(b, i, j));
      tip.innerHTML = `<div class="th">${h(b.cats[i])}${b.sub ? ` <small>${h(b.sub.split("·")[0])}</small>` : ""}</div>${rows}${tot}${lnv}${can && !touch ? `<div class="tip-h">누르면 근거(원본 행)</div>` : ""}`;
      tip.classList.toggle("act", touch && can);
      tip.hidden = false;
      const wr = wrap.getBoundingClientRect(), gr = g.getBoundingClientRect();
      let x = gr.left - wr.left + gr.width / 2 - tip.offsetWidth / 2;
      x = Math.max(0, Math.min(wr.width - tip.offsetWidth, x));
      tip.style.left = x + "px"; tip.style.top = "4px";
      $$(".cg", el).forEach((x) => x.classList.toggle("on", x === g));
    };
    wrap.addEventListener("pointermove", show); wrap.addEventListener("click", show);
    // 손가락은 떼는 순간 pointerleave 가 와서(누른 뒤 click 전) 말풍선의 '근거 ›'를 누를 수 없었음 — 손가락은 다른 곳을 누를 때 닫힘(아래 문서 pointerdown)
    wrap.addEventListener("pointerleave", (e) => { if (dr && e.pointerType === "touch") return; tip.hidden = true; $$(".cg", el).forEach((x) => x.classList.remove("on")); });
    if (dr) {
      wrap.addEventListener("pointerdown", (e) => { pt = e.pointerType || "mouse"; }, true);
      wrap.addEventListener("click", (e) => {   // 마우스: 누른 막대(계열)의 근거 — 빈 곳이면 그 칸에서 근거가 있는 첫 계열
        if (pt === "touch" || e.target.closest(".tip")) return;
        const g = e.target.closest(".cg"); if (!g) return;
        const i = +g.dataset.i, ps = $$("path[data-k]", g);   // 막대 위에 칸 전체 rect.hit 가 덮여 있어 — 누른 x 가 들어가는 막대(계열)
        const pk = e.target.closest("path[data-k]") || ps.find((p) => { const r = p.getBoundingClientRect(); return e.clientX >= r.left - 1 && e.clientX <= r.right + 1; });
        const j0 = pk ? +String(pk.dataset.k).split("|")[0] : -1;
        const j = j0 >= 0 && chartCan(b, i, j0) ? j0 : b.series.findIndex((s, k) => chartCan(b, i, k));
        if (j >= 0) chartOpen(b, i, j);
      });
      tip.addEventListener("click", (e) => { const t = e.target.closest(".tip-go"); if (!t) return; e.stopPropagation(); tip.hidden = true; if (tipI >= 0) chartOpen(b, tipI, +t.dataset.j); });
    }
  }

  // ── 가로 막대(순위) ────────────────────────────────────
  // 합병·사명 변경 전 이름(app.js succOf)을 지금 회사 이름으로 바꿔 합치고 다시 큰 순서로. 바뀐 것이 없으면 그대로
  function succMerge(list) {
    if (typeof succOf !== "function" || !list.some((x) => succOf(x.l))) return list;
    const at = new Map(), out = [];
    list.forEach((x) => {
      const s = succOf(x.l), l = s ? s.to : x.l, k = String(l).toLowerCase().replace(/\s+/g, "");
      let y = at.get(k);
      if (!y) { y = { l, v: 0 }; at.set(k, y); out.push(y); }
      if (!s && y.l !== x.l) y.l = x.l;   // 지금 회사 줄이 따로 있으면 그 표기
      y.v += typeof x.v === "number" ? x.v : 0;
      if (s) (y.was || (y.was = [])).push(x.l);
      if (x.hi) y.hi = x.hi;
    });
    return out.sort((a, c) => c.v - a.v);
  }
  function mountBars(id, b, key) {
    const el = document.getElementById(id); if (!el) return;
    const st = T[key] || (T[key] = { pick: b.def });
    const draw = () => {
      const lpb = b.rank && !/GP|운용사|자산군|펀드|전략/.test(`${b.title || ""} ${b.sub || ""}`);
      // LP 순위: 합병·사명 변경 전 이름은 지금 회사로 합산(사용자 요청 2026-12-22 — 목록은 암호화된 DB ref.succ, app.js succOf).
      // 잘린 순위는 전체 목록(b.all — dash_views.with_all)으로 합친 뒤 같은 개수로 자른다. 전체 목록이 없는 예전 파일은 보이는 것만 합친다
      const shown = b.sets ? (b.sets[st.pick] || []) : b.items;
      const items = lpb ? succMerge(b.all && b.all[st.pick] ? b.all[st.pick] : shown).slice(0, Math.max(shown.length, 1)) : shown;
      const mx = Math.max(1e-9, ...items.map((x) => Math.abs(x.v)));
      const keys = b.sets ? Object.keys(b.sets).sort((a, c) => (c === "전체") - (a === "전체")) : [];   // '전체'는 늘 맨 앞(숫자 키는 JS가 먼저 돌려서)
      const chips = b.sets ? `<div class="seg sm" role="group" aria-label="연도">${keys.map((k) => `<button type="button" data-p="${h(k)}" aria-pressed="${k === st.pick}">${h(k)}</button>`).join("")}</div>` : "";
      // 순위 막대 합계 줄(A3 'Top 5 합계'): 금액·건수 순위만
      const tsum = b.rank && items.length > 2 && (MONEYF.test(b.f || "") || /^n[0-2]$/.test(b.f || "")) && !TNOSUM.test(`${b.title || ""} ${b.sub || ""}`)
        ? items.reduce((a, x) => a + (typeof x.v === "number" ? x.v : 0), 0) : null;
      const tl = /top\s*\d/i.test(b.title || "") ? `Top ${items.length} 합계` : /상위/.test(`${b.title || ""} ${b.sub || ""}`) ? `상위 ${items.length} 합계` : "합계";
      // 동점은 같은 순위(1·2·3·3·5 — 사용자 요청 2026-12-16)
      const rk = items.map((x) => 1 + items.filter((y) => Math.round((y.v || 0) * 100) > Math.round((x.v || 0) * 100)).length);
      // LP 순위(제목·단위에 LP·기관): 이름 → 기관 상세 + 끝에 최근 미팅 칸(사용자 요청 2026-12-21 '2단계' 9번)
      // 순위 막대 중 이름의 40% 이상(2곳 이상)이 앱 LP 기관과 맞는 것만(GP·자산군·펀드 순위는 빼고)
      let og = lpb ? items.map((x) => orgByLabel(x.l)) : [];
      if (og.filter(Boolean).length < Math.max(2, Math.ceil(items.length * 0.4))) og = [];
      const orgOn = og.some(Boolean);
      const lmCell = (o) => { if (!o) return `<span class="hb-m"></span>`; const lm = lastMeetOf(o), d = sinceD(lm);
        return `<span class="hb-m${d > QUIET_D ? " old" : ""}" title="${h(lmTip(o, lm))}">${lm ? (d > QUIET_D ? `${d}일` : md(lm)) : "없음"}</span>`; };
      const was = (x) => x.was ? ` · 합산: ${x.was.join(", ")}(합병·사명 변경 전 이름)` : "";
      const yl = (x, i) => og[i] ? `<button type="button" class="hb-y dz-org" data-oid="${h(og[i].id)}" title="${h(lmTip(og[i], lastMeetOf(og[i])) + was(x))}">${h(x.l)}${x.was ? "*" : ""}</button>` : `<span class="hb-y" title="${h(x.l + was(x))}">${h(x.l)}${x.was ? "*" : ""}</span>`;
      const wsub = items.some((x) => x.was) ? "* = 합병·사명 변경 전 이름 합산" : "";
      const hb = orgOn || wsub ? Object.assign({}, b, { sub: [b.sub, wsub, orgOn ? `끝 칸 = 최근 미팅(주황 = ${QUIET_D}일 넘음)` : ""].filter(Boolean).join(" · ") }) : b;
      el.innerHTML = `${head(hb, chips)}<div class="hb${b.rank ? " rank" : ""}${b.cu ? " kr" : ""}${orgOn ? " org" : ""}">${items.length ? items.map((x, i) => `<div class="hb-r${x.hi ? " on" : ""}${b.rank && i === 0 ? " on" : ""}">${b.rank ? `<span class="hb-n">${rk[i]}</span>` : ""}${yl(x, i)}<span class="hb-t"><i style="width:${Math.max(0, x.v / mx * 100).toFixed(1)}%"></i></span><span class="hb-v">${fmt(x.v, b.f)}${b.cu ? `<small class="krw">${krw(x.v, b.cu)}</small>` : ""}</span>${orgOn ? lmCell(og[i]) : ""}</div>`).join("")
        + (tsum != null ? `<div class="hb-r hb-f"><span class="hb-n"></span><span class="hb-y">${tl}</span><span class="hb-v">${fmt(tsum, b.f)}${b.cu ? `<small class="krw">${krw(tsum, b.cu)}</small>` : ""}</span>${orgOn ? `<span class="hb-m"></span>` : ""}</div>` : "") : `<div class="empty">값 없음</div>`}</div>`;
      if (el.dataset.dr === "1") wireDrillBars(el, b, items, tsum);
      $$("[data-p]", el).forEach((x) => x.onclick = () => { const mo = motionSnap(el); st.pick = x.dataset.p; draw(); motionPlay(el, mo); const r = el.closest(".prow"); if (r) requestAnimationFrame(() => fillRow(r)); });
    };
    draw();
  }

  // ── 표 / 카드 목록 ─────────────────────────────────────
  const resolve = (k, b, st) => {
    if (!k || k[0] !== "@") return k;
    const pc = b.pick && b.pick.cols ? (b.pick.cols[st.pick] || []) : [];
    if (k === "@last") return pc[pc.length - 1];
    if (k === "@prev") return pc[pc.length - 2];
    const hit = pc.find((x) => x.startsWith(k.slice(1)));
    return hit || (k === "@u" ? "am" : null);
  };
  function visCols(b, st) {
    if (!b.pick || !b.pick.cols) return b.cols.filter((c) => !c.d);
    const all = new Set(Object.values(b.pick.cols).flat()), on = new Set(b.pick.cols[st.pick] || []);
    return b.cols.filter((c) => !c.d && (!all.has(c.k) || on.has(c.k)));
  }
  function detCols(b, st) {
    if (!b.pick || !b.pick.cols) return b.cols.filter((c) => c.d);
    const all = new Set(Object.values(b.pick.cols).flat()), on = new Set(b.pick.cols[st.pick] || []);
    return b.cols.filter((c) => c.d && (!all.has(c.k) || on.has(c.k)));
  }
  const hay = (r) => r._h || (r._h = (Object.values(r.c).map((v) => typeof v === "object" ? "" : String(v)).join(" ") + " " +
    (r.x || []).map((x) => (x.rows || []).map((y) => Object.values(y).join(" ")).join(" ") + " " + (x.text || "")).join(" ")).toLowerCase());
  function baseRows(b, st) {
    let secs = b.secs || [{ rows: b.rows || [] }];
    if (b.pick && !b.pick.cols && st.pick !== "전체") secs = secs.filter((s) => s.p == null || s.p === st.pick);
    const need = b.pick && b.pick.need && st.pick !== "전체" ? b.pick.need.split("|") : null;
    return secs.map((s) => ({ ...s, rows: need ? s.rows.filter((r) => need.some((p) => r.c[p + st.pick] != null)) : s.rows }));
  }
  function applyRows(b, st, secs) {
    const ws = (st.q || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const fk = Object.keys(st.f || {}).filter((k) => st.f[k] != null);
    const sk = st.sort && st.sort.k, sd = st.sort ? st.sort.d : 1;
    const only = st.chg && CHX && CHX.d === D ? CHX.map : null;   // 지난 월말 이후 새로·바뀐 행만
    return secs.map((s) => {
      const sh = String(s.h || "").toLowerCase();   // 묶음 머리(기관별 약정의 '1. NPS' 등)도 찾기에 넣는다
      let rows = s.rows.filter((r) => (!only || only.has(r)) && fk.every((k) => String(r.c[k] ?? "(없음)") === st.f[k]) && ws.every((w) => sh.includes(w) || hay(r).includes(w)));
      const oc = sk === "_lm" && b.cols.find(orgCol), val = oc ? (r) => lmDays(r.c[oc.k]) : (r) => r.c[sk];
      if (sk) rows = rows.slice().sort((a, b2) => {
        const x = val(a), y = val(b2), ex = x == null || x === "", ey = y == null || y === "";
        if (ex || ey) return ex === ey ? 0 : (ex ? 1 : -1);   // 빈 값은 방향과 상관없이 맨 뒤
        return cmp(x, y) * sd;
      });
      return { ...s, rows };
    });
  }
  const cmp = (a, b) => {
    if (a == null || a === "") return (b == null || b === "") ? 0 : 1;
    if (b == null || b === "") return -1;
    if (typeof a === "number" && typeof b === "number") return a - b;
    return String(a).localeCompare(String(b), "ko", { numeric: true });
  };
  // 가로로 더 있는 표: 오른쪽 끝을 흐리게 해서 옆으로 넘길 수 있음을 알린다(끝까지 넘기면 사라짐)
  function hintX(root) {
    $$(".dtw", root || document).forEach((w) => {
      const upd = () => w.classList.toggle("more", w.scrollWidth - w.clientWidth - w.scrollLeft > 4);
      if (w.clientWidth) w.style.setProperty("--xw", w.clientWidth + "px");   // 펼친 줄(.xin)이 표 틀의 보이는 폭을 쓰게
      upd();
      if (!w._hx) { w._hx = 1; w.addEventListener("scroll", upd, { passive: true }); }
    });
  }
  function mountTable(id, b, key) {
    const host = document.getElementById(id); if (!host) return;
    if (b.fold) host.addEventListener("toggle", () => hintX(host));      // 접힌 표는 펼칠 때 폭이 생긴다
    const st = T[key] || (T[key] = { q: "", f: {}, pick: b.pick ? b.pick.def : null, sort: null, open: new Set() });
    if (!st.sort && b.sort) st.sort = { k: b.sort.k, d: b.sort.d };
    if (pendingQ && !st.q) st.q = pendingQ;
    const el = b.fold ? $(".fold-in", host) : host;
    const total = (b.secs || [{ rows: b.rows || [] }]).reduce((a, s) => a + s.rows.length, 0);
    const tools = !b.compact && (total > 12 || b.pick || (b.filters || []).length);
    if (pendingChg && pendingChg === sel + "\u0001" + b.id + "\u0001" + (b.y || "")) { pendingChg = ""; st.chg = true; st.q = ""; st.f = {}; if (b.pick) st.pick = b.pick.opts.includes("전체") ? "전체" : st.pick; }   // 요약 '지난 월말 이후 바뀐 것' → 표에서 보기
    if (b.fold && (st.q || st.chg)) host.open = true;
    el.innerHTML = `${b.fold ? "" : head(b)}${tools ? `<div class="tb"></div>` : ""}<div class="tb-body"></div>${(b.notes || []).length ? `<ul class="bnotes">${b.notes.map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : ""}`;
    const tb = $(".tb", el), body = $(".tb-body", el);
    const draw = () => {
      chx();
      if (st.chg && !(CHX && CHX.d === D)) st.chg = false;
      if (st.sort && st.sort.k && st.sort.k[0] === "@") st.sort.k = resolve(st.sort.k, b, st);
      const base = baseRows(b, st), secs0 = applyRows(b, st, base);
      // 이번 달부터(그 밖에 ④): 지난 달 묶음을 한 줄로 접음 — 찾기·'새로·바뀜만'일 때는 다 보임
      const can = canFrom(b, base), fd = can && st.from !== false && !st.q && !st.chg ? foldPast(b, secs0) : null;
      const secs = fd ? fd.secs : secs0;
      const shown = secs.reduce((a, s) => a + s.rows.length, 0);
      if (tb) drawTools(tb, b, st, base, shown, draw, { can, secs });
      curLabels = b.mlabels || null;
      body.innerHTML = shown || !total ? (useCards(b, st, body) ? cardsHtml(b, st, secs) : tableHtml(b, st, secs)) : `<div class="empty">조건에 맞는 항목이 없습니다.</div>`;
      if (!total && b.empty) body.innerHTML = `<div class="empty">${h(b.empty)}</div>`;      // 새해 표 — 아직 적은 것이 없음
      hintX(body);
      curLabels = null;
      wire(body, b, st, draw);
      if (host.dataset.dr === "1") wireDrillTable(body, b);
      const pr = host.closest(".prow"); if (pr && drawn) requestAnimationFrame(() => fillRow(pr));
      drawn = 1;
    };
    let drawn = 0;
    draw();
  }
  // 휴대폰이거나, 표가 화면보다 한참 넓으면(태블릿의 열 많은 표) 카드 목록으로
  const COLW = { text: 140, long: 200, tag: 90, months: 380, date: 96, bool: 80 };
  function useCards(b, st, el) {
    if (b.compact) return false;
    if (mob()) return true;
    const w = visCols(b, st).reduce((a, c) => a + (COLW[c.f] || 100), 0);
    return w > (el.clientWidth || 1000) * 1.25;
  }
  function drawTools(tb, b, st, base, shown, draw, fx) {
    const all = base.flatMap((s) => s.rows);
    const nC = CHX && CHX.d === D ? all.filter((r) => CHX.map.has(r)).length : 0;   // 지난 월말 이후 새로·바뀐 행
    const chg = nC ? `<div class="tb-chips" role="group" aria-label="지난 월말 대비"><button type="button" class="fchip tb-chg" aria-pressed="${!!st.chg}">${h(monTag(CHX.x))} 이후 새로·바뀜 <small>${nC}</small></button></div>` : "";
    const from = fx && fx.can ? `<div class="seg sm tb-from" role="group" aria-label="기간"><button type="button" data-from="1" aria-pressed="${st.from !== false}">이번 달부터</button><button type="button" data-from="0" aria-pressed="${st.from === false}">전체 기간</button></div>` : "";
    const jump = fx && fx.can && st.from !== false && !st.q && !st.chg ? jumpHtml(fx.secs, !filtered(st)) : "";
    const filt = (b.filters || []).map((k) => {
      const c = b.cols.find((x) => x.k === k); if (!c) return "";
      const cnt = new Map(); all.forEach((r) => { const v = r.c[k]; if (v == null || v === "") return; cnt.set(String(v), (cnt.get(String(v)) || 0) + 1); });
      if (cnt.size < 2 && !st.f[k]) return "";
      const vals = [...cnt.entries()].sort((a, b2) => b2[1] - a[1] || a[0].localeCompare(b2[0], "ko"));
      if (vals.every(([v]) => /^20\d\d$/.test(v))) vals.sort((a, b2) => b2[0].localeCompare(a[0]));   // 연도는 최근 연도부터
      else if (vals.every(([v]) => /^20\d\d \dQ$/.test(v))) vals.sort((a, b2) => b2[0].localeCompare(a[0]));   // '2026 4Q' — 최근 분기부터
      else if (vals.every(([v]) => /^\dQ/.test(v))) vals.sort((a, b2) => a[0].localeCompare(b2[0]));   // '1Q (1~3월)' — 1분기부터
      if (vals.length > 9) return `<label class="tb-sel"><span>${h(c.l)}</span><select data-f="${h(k)}"><option value="">전체</option>${vals.map(([v, n]) => `<option value="${h(v)}"${st.f[k] === v ? " selected" : ""}>${h(v)} (${n})</option>`).join("")}</select></label>`;
      return `<div class="tb-chips" role="group" aria-label="${h(c.l)}"><span class="tb-l">${h(c.l)}</span><button type="button" class="fchip" data-f="${h(k)}" data-v="" aria-pressed="${!st.f[k]}">전체</button>${vals.map(([v, n]) => `<button type="button" class="fchip" data-f="${h(k)}" data-v="${h(v)}" aria-pressed="${st.f[k] === v}">${h(v)} <small>${n}</small></button>`).join("")}</div>`;
    }).join("");
    const pick = b.pick ? `<div class="seg sm tb-pick" role="group" aria-label="${h(b.pick.l)}">${b.pick.opts.map((o) => `<button type="button" data-p="${h(o)}" aria-pressed="${o === st.pick}">${h(o)}</button>`).join("")}</div>` : "";
    const sortable = visCols(b, st).filter((c) => c.f !== "months" && c.f !== "long");
    const sortSel = !b.compact && useCards(b, st, tb) ? `<label class="tb-sel"><span>정렬</span><select data-sort>${[`<option value="">엑셀 순서</option>`].concat(sortable.map((c) => [1, -1].map((d) => `<option value="${h(c.k)}|${d}"${st.sort && st.sort.k === c.k && st.sort.d === d ? " selected" : ""}>${h(c.l)} ${isNum(c) ? (d < 0 ? "큰 순" : "작은 순") : (d < 0 ? "역순" : "순")}</option>`).join(""))).join("")}</select></label>` : "";
    const active = st.q || st.chg || Object.values(st.f).some((v) => v);
    const keepFocus = document.activeElement && document.activeElement.classList.contains("tb-q") && tb.contains(document.activeElement);
    tb.innerHTML = `<div class="tb-1"><input type="search" class="tb-q" placeholder="이 표에서 찾기" aria-label="이 표에서 찾기" value="${h(st.q)}">${pick}${from}<span class="tb-n">${shown}건${active ? ` <button type="button" class="tb-x">조건 지우기</button>` : ""}</span></div>${chg || filt || sortSel ? `<div class="tb-2">${chg}${filt}${sortSel}</div>` : ""}${jump}`;
    const q = $(".tb-q", tb);
    if (keepFocus) { q.focus(); const n = q.value.length; q.setSelectionRange(n, n); }
    let t = 0; q.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value; draw(); }, 180); };
    $$("[data-p]", tb).forEach((x) => x.onclick = () => { st.pick = x.dataset.p; if (st.sort && b.sort && b.sort.k[0] === "@") st.sort = { k: b.sort.k, d: b.sort.d }; draw(); });
    $$(".fchip", tb).forEach((x) => x.onclick = () => { st.f[x.dataset.f] = x.dataset.v || null; draw(); });
    $$("select[data-f]", tb).forEach((x) => x.onchange = () => { st.f[x.dataset.f] = x.value || null; draw(); });
    const ss = $("select[data-sort]", tb); if (ss) ss.onchange = () => { const [k, d] = ss.value.split("|"); st.sort = k ? { k, d: +d } : null; draw(); };
    const xb = $(".tb-x", tb); if (xb) xb.onclick = () => { st.q = ""; st.f = {}; st.chg = false; draw(); };
    const cb = $(".tb-chg", tb); if (cb) cb.onclick = () => { st.chg = !st.chg; draw(); };
    $$("[data-from]", tb).forEach((x) => x.onclick = () => { st.from = x.dataset.from === "1"; draw(); });
    $$("[data-jump]", tb).forEach((x) => x.onclick = () => jumpTo(tb.parentElement, x.dataset.jump));
  }
  // ── 이번 달부터(그 밖에 ④, 2026-12-21) ───────────────────
  // 묶음이 모두 'YYYY년 M월'이고 기준일 달 뒤 묶음이 있는 표(연도별 CF 의 월별 수취 일정): 처음엔 기준일 달부터 — 지난 달 묶음은 한 줄로 접고(누르면 펼침),
  // 지난 달 행 중 상태가 있는데 '완료'가 아닌 것(미수금·진행중·예상)은 접지 않고 맨 위에 '기준월 전 · … 아님'으로 남긴다.
  // 도구줄 '이번 달부터 | 전체 기간' + 이번 달·다음 달 바로 가기(4개까지). 고른 범위(연도)에 지난 달과 이번 달 뒤가 함께 있을 때만.
  const SECYM = /^(\d{4})년\s*(\d{1,2})월/;
  const secYm = (t) => { const m = SECYM.exec(String(t || "")); return m ? `${m[1]}-${m[2].padStart(2, "0")}` : ""; };
  const asofYm = () => String(D.asof || "").slice(0, 7);
  function canFrom(b, base) {
    if (b._mt === undefined) { const ss = b.secs || []; b._mt = ss.length > 1 && ss.every((x) => secYm(x.h)); }
    if (!b._mt) return false;
    const am = asofYm();
    return base.some((x) => x.rows.length && secYm(x.h) < am) && base.some((x) => x.rows.length && secYm(x.h) >= am);
  }
  function foldPast(b, secs) {
    const am = asofYm(), sk = b.cols.some((c) => c.k === "st") ? "st" : null, stv = (r) => (sk ? String(r.c[sk] ?? "").trim() : "");
    const past = secs.filter((x) => secYm(x.h) < am), rest = secs.filter((x) => secYm(x.h) >= am);
    if (!rest.some((x) => x.rows.length)) return null;   // 지난 달만 남으면(찾기·필터) 접지 않음
    const late = (r) => !!stv(r) && !/완료/.test(stv(r));
    const by = new Map(), hs = [], keep = []; let n = 0;
    past.forEach((x) => {
      const fr = x.rows.filter((r) => !late(r)), lr = x.rows.filter(late);
      if (fr.length) { n += fr.length; hs.push(x.h); fr.forEach((r) => { const v = stv(r) || "상태 없음"; by.set(v, (by.get(v) || 0) + 1); }); }
      if (lr.length) keep.push(Object.assign({}, x, { rows: lr, late: lr.length, s: "" }));
    });
    if (!n) return null;
    const done = [...by.keys()].filter((v) => /완료/.test(v)).sort((p, q) => by.get(q) - by.get(p))[0] || "완료";
    const fold = { fold: 1, n, from: hs[0], to: hs[hs.length - 1], st: [...by].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([v, k]) => `${v} ${k}`).join(" · "), rows: [] };
    keep.forEach((x) => { x.lateL = `기준월 전 · ${done} 아님 ${x.late}건`; });
    return { secs: [fold].concat(keep, rest) };
  }
  const foldBtn = (x) => `<button type="button" class="unfold" data-unfold="1"><span>지난 달 <b>${x.n}건</b> 접음 · ${h(x.from)}${x.to !== x.from ? ` ~ ${h(x.to)}` : ""}${x.st ? ` · ${h(x.st)}` : ""}</span><em>펼치기 ▾</em></button>`;
  function jumpHtml(secs, amt) {
    const am = asofYm(), Y = am.slice(0, 4);
    const ss = secs.filter((x) => !x.fold && !x.late && x.rows.length && secYm(x.h) >= am).slice(0, 4);
    if (!ss.length) return "";
    return `<div class="tb-3 tb-jump" role="group" aria-label="이번 달·다음 달로 가기"><span class="tb-l">이번 달·다음 달</span>${ss.map((x) => {
      const ym = secYm(x.h), [y, m] = ym.split("-"), won = amt ? /원화\s*(-?[\d.,]+)\s*억/.exec(x.s || "") : null;
      return `<button type="button" class="fchip" data-jump="${ym}">${y === Y ? "" : `${y.slice(2)}년 `}${+m}월 <small>${x.rows.length}건${won ? ` · ${h(won[1])}억` : ""}</small></button>`;
    }).join("")}</div>`;
  }
  function jumpTo(root, ym) {   // 그 달 묶음 머리로 — 긴 표는 표 틀 안에서 넘기고, 틀이 화면 밖이면 화면도
    const el = root && root.querySelector(`.tb-body [data-sh="${ym}"]`); if (!el) return;
    const band = document.querySelector(".band"), bh = band ? band.offsetHeight : 0, w = el.closest(".dtw");
    if (w && w.scrollHeight > w.clientHeight + 2) {
      const th = $("thead", w);
      w.scrollTop += el.getBoundingClientRect().top - w.getBoundingClientRect().top - (th ? th.offsetHeight : 0);
      const r = el.getBoundingClientRect();
      if (r.top < bh || r.bottom > innerHeight - 8) window.scrollTo({ top: w.getBoundingClientRect().top + scrollY - bh - 8 });
    } else window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - bh - 8 });
    el.classList.add("hit"); setTimeout(() => el.classList.remove("hit"), 1400);
  }
  function sums(b, st, secs, cols, label) {
    const rows = secs.flatMap((s) => s.rows), txt = {};
    const c = {}; cols.filter((x) => x.sum).forEach((x) => { c[x.k] = rows.reduce((a, r) => a + (typeof r.c[x.k] === "number" ? r.c[x.k] : 0), 0); });
    // sumc: 통화가 행마다 다른 금액(총약정금액) — 통화별로 더해 한 통화면 그대로, 여럿이면 'USD … · EUR …'
    cols.filter((x) => x.sumc).forEach((x) => {
      const ck = x.ck || "cy", by = new Map(); rows.forEach((r) => { const v = r.c[x.k]; if (typeof v === "number") by.set(r.c[ck] || "", (by.get(r.c[ck] || "") || 0) + v); });
      if (by.size === 1) { const [[cy, v]] = [...by]; c[x.k] = v; c[ck] = cy; }
      else if (by.size > 1) txt[x.k] = [...by].map(([cy, v]) => `${cy} ${num(v, 2)}`).join(" · ");
    });
    return { l: label || `선택한 ${rows.length}건 합계`, c, txt, calc: 1 };
  }
  // 합계 줄이 따로 없는 표: 금액·건수 열을 더해 맨 아래 합계(사용자 요청 2026-11-23: '이런 거 있으면 항상 합계')
  //   비율·환율·단가·연도·순위 같은 열은 더하지 않는다. 통화가 행마다 다른 금액(amt)은 통화별로.
  const NOSUM = /율|률|rate|%|bp|환율|기준가|단가|연도|^no\.?$|^#|순위|비중|irr|moic|dpi|tvpi|배수|multiple|평균|가중|만기|기간|일수|차수|회차|빈티지|vintage|nav|목표/i;
  const MONEYF = /^(won|wk|eok|eok1|usd|usd2|usdk|usdk2|m2|amt|amt2)$/;
  const TNOSUM = /목표|율|률|rate|비중|평균|가중|배수|multiple|irr|moic|dpi|tvpi|nav|환율|단가/i;   // 차트·순위 제목·계열: 더하면 안 되는 값
  const CNTL = /건|수$|개|금액|합계|원\)?$|억|usd|eur|krw|약정|수수료|수익|잔액|외화|원화|입금|fee/i;
  const autoCols = (cols) => cols.filter((c) => !c.nosum && !NOSUM.test(c.l || "") && (MONEYF.test(c.f) || (/^n[0-2]$/.test(c.f) && CNTL.test(c.l || ""))));
  // 글자로 된 금액('USD 100M', 'USD 2,214.8M · EUR 45.937M')도 열 전체가 이 꼴이면 통화·단위별로 더한다
  const AMT_TX = /^(USD|EUR|KRW|JPY|GBP|AUD|CAD|CHF|HKD|SGD)\s*\$?(-?[\d,]+(?:\.\d+)?)\s*(M|K|B|천|억|백만)?$/;
  const parseAmt = (v) => { if (typeof v !== "string" || !v.trim()) return null; const out = []; for (const p of v.split(/\s*·\s*/)) { const m = p.trim().match(AMT_TX); if (!m) return null; out.push([m[1], m[3] || "", parseFloat(m[2].replace(/,/g, ""))]); } return out; };
  const txtCols = (cols) => cols.filter((c) => c.f === "text" && !c.nosum && !NOSUM.test(c.l || "") && /금액|합계|외화|입금|약정/.test(c.l || "") && !/연도별|조건|연월/.test(c.l || ""));
  function autoFoot(cols, rows, label) {
    if (rows.length < 2) return null;
    const ac = autoCols(cols); if (!ac.length) return null;
    const c = {}, txt = {}; let hit = false;
    const val = (r, k) => (r.c ? r.c[k] : r[k]);
    ac.forEach((x) => {
      if (/^amt2?$/.test(x.f)) {
        const by = new Map(); rows.forEach((r) => { const v = val(r, x.k); if (typeof v === "number") { const cy = (r.c || r).cy || ""; by.set(cy, (by.get(cy) || 0) + v); } });
        if (by.size > 1 && by.has("") && !by.get("")) by.delete("");   // 통화 없는 0 은 빼고(' 0.00' 조각)
        if (by.size === 1) { const [[cy, v]] = [...by]; c[x.k] = v; c.cy = cy; hit = true; }
        else if (by.size > 1) { txt[x.k] = [...by].map(([cy, v]) => `${cy} ${num(v, 2)}`).join(" · "); hit = true; }
        return;
      }
      let any = false, sm = 0; rows.forEach((r) => { const v = val(r, x.k); if (typeof v === "number") { sm += v; any = true; } });
      if (any) { c[x.k] = sm; hit = true; }
    });
    txtCols(cols).forEach((x) => {
      const by = new Map(); let n = 0, bad = false;
      rows.forEach((r) => { const v = val(r, x.k); if (v == null || v === "") return; const ps = parseAmt(v); if (!ps) { bad = true; return; } n++; ps.forEach(([cy, u, a]) => by.set(cy + "|" + u, (by.get(cy + "|" + u) || 0) + a)); });
      if (bad || n < 2 || !by.size) return;
      txt[x.k] = [...by].map(([k, a]) => { const [cy, u] = k.split("|"); return `${cy} ${num(a, Math.abs(a % 1) > 1e-9 ? (u ? 3 : 2) : 0).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}${u}`; }).join(" · ");
      hit = true;
    });
    return hit ? { l: label || `합계 (${rows.length}건)`, c, txt, calc: 1 } : null;
  }
  const fcell = (c, f, unit) => f.txt && f.txt[c.k] ? h(f.txt[c.k]) : cell(c, f.c, unit);   // 합계 줄 칸(여러 통화 글자 포함)
  const filtered = (st) => !!(st.q || st.chg || Object.values(st.f || {}).some((v) => v));
  const expandable = (b, st, r) => !r.c._fl && ((r.x && r.x.length) || detCols(b, st).some((c) => r.c[c.k] != null && r.c[c.k] !== ""));
  const flAttr = (r) => (r.c._fl ? ` data-fl="${h(r.c._fl)}" tabindex="0" role="button" title="계약 → 약정 → 청구 → 입금 보기"` : "");

  // 연도 열이 둘 이상인 표: 기준일 연도 열을 노랑으로(A3 '2026' 열)
  const YCOL = /^(20\d\d)\s*년?(\s*\(.*\))?$/;
  function curYearCol(cols) {
    const Y = String(D.asof || "").slice(0, 4), ys = cols.filter((c) => YCOL.test(String(c.l || "").trim()));
    const hit = ys.length >= 2 && ys.find((c) => String(c.l).trim().startsWith(Y));
    return hit ? hit.k : null;
  }
  function tableHtml(b, st, secs) {
    const R = secs.flatMap((s) => s.rows.map((r) => r.c)), cols = lmCols(cyCols(visCols(b, st), R), R), dc = detCols(b, st), nc = cols.length;
    const sk = st.sort && st.sort.k, cyk = curYearCol(cols);
    const ccls = (c) => (isNum(c) || c.f === "lm" ? "n" : "") + (c.k === cyk ? " cy" : "");
    const th = cols.map((c, i) => `<th class="${ccls(c)}${c.f === "months" ? " mo" : ""}" data-k="${h(c.k)}"${c.f !== "months" && c.f !== "long" ? ` data-sort="1" aria-sort="${sk === c.k ? (st.sort.d > 0 ? "ascending" : "descending") : "none"}"` : ""}>${c.f === "months" ? monthHead(b) : h(c.l)}${sk === c.k ? `<i class="so">${st.sort.d > 0 ? "▲" : "▼"}</i>` : ""}</th>`).join("");
    const row = (r) => {
      const ex = expandable(b, st, r), open = st.open.has(r._i), cx = chgRow(r);   // cx = 지난 월말 대비 새로({n})·바뀜({p, ks})
      const was = (c) => (cx && cx.ks && cx.ks.includes(c.k) ? `<small class="was">전 ${h(vtx(c, c.k, cx.p))}</small>` : "");
      const tds = cols.map((c, i) => `<td class="${ccls(c)}${c.f === "long" ? " lg" : c.f === "text" && !c.nw ? " tx" : ""}${c.nw ? " nw" : ""}">${i === 0 && ex ? `<span class="chev" aria-hidden="true">${open ? "▾" : "▸"}</span>` : ""}${i === 0 && cx ? chgTag(b, cx, r) : ""}${cell(c, r.c)}${was(c)}</td>`).join("");
      let out = `<tr class="r${ex ? " ex" : ""}${r.c._fl ? " fl" : ""}${r.st ? " st-" + r.st : ""}${open ? " open" : ""}${cx ? (cx.n ? " cx-n" : " cx-c") : ""}" data-i="${r._i}"${ex ? ` tabindex="0" aria-expanded="${open}"` : ""}${flAttr(r)}>${tds}</tr>`;
      if (ex && open) out += `<tr class="xrow"><td colspan="${nc}"><div class="xin">${detailHtml(b, st, r, dc)}</div></td></tr>`;   // .xin = 표 틀의 보이는 폭(--xw)에 맞춰 옆으로 넘겨도 제자리
      return out;
    };
    const footRow = (f, cls) => `<tr class="${cls}">${cols.map((c, i) => `<td class="${ccls(c)}">${i === 0 ? (f.l != null ? h(f.l) : cell(c, f.c)) : ((f.c[c.k] != null && f.c[c.k] !== "" || f.txt && f.txt[c.k]) && (c.f !== "tag" || c.k === "cy") ? fcell(c, f) : (c.f === "months" && f.c.mo ? months(f.c.mo) : ""))}</td>`).join("")}</tr>`;
    const fl = filtered(st), fo = secs.some((s) => s.fold), N = secs.reduce((a, s) => a + s.rows.length, 0);   // fo = 지난 달을 접음(보이는 행만 합계)
    let body = "";
    secs.forEach((s) => {
      if (s.fold) { body += `<tr class="sec fold-r"><th colspan="${nc}">${foldBtn(s)}</th></tr>`; return; }
      if (!s.rows.length && (fl || fo || !s.h || b.secsum)) return;
      const ym = secYm(s.h);
      if (s.h) body += `<tr class="sec${s.late ? " late" : ""}"${ym ? ` data-sh="${ym}"` : ""}><th colspan="${nc}"><b>${secHead(b, s.h)}</b>${s.late ? `<em class="tg t-warn late-b">${h(s.lateL)}</em>` : ""}${s.s ? `<span>${h(s.s)}</span>` : ""}${b.secsum ? `<span class="sec-n">${s.rows.length}건</span>` : ""}${secLm(b, s.h)}</th></tr>`;
      body += s.rows.map(row).join("");
      if (b.secsum && s.rows.length > 1) body += footRow(sums(b, st, [s], cols, `${s.h} 합계`), "sf ss");   // 펀드별 합계(보이는 행)
      else if (!fl && !fo && !sk) (s.foot || []).forEach((f) => { body += footRow(f, "sf"); });
    });
    let tf = b.secsum ? [sums(b, st, secs, cols, `${fo ? "보이는" : fl ? "선택한" : "전체"} ${N}건 합계`)]
      : fl || fo ? (cols.some((c) => c.sum) ? [sums(b, st, secs, cols, fo ? `보이는 ${N}건 합계` : undefined)] : []) : (b.foot || []);
    if (!tf.length && !b.nosum) { const all = secs.flatMap((x) => x.rows), af = autoFoot(cols, all, fo ? `보이는 ${all.length}건 합계` : `${fl ? "선택한 " : ""}합계 (${all.length}건)`); if (af) tf = [af]; }
    const tall = secs.reduce((a, s) => a + s.rows.length, 0) > 24;
    return `<div class="dtw${tall ? " tall" : ""}"><table class="dt"><thead><tr>${th}</tr></thead><tbody>${body}</tbody>${tf.length ? `<tfoot>${tf.map((f) => footRow(f, "tf")).join("")}</tfoot>` : ""}</table></div>`;
  }
  const monthHead = (b) => `<span class="mstrip hd">${(b.mlabels || []).map((l) => `<span><i>${h(l)}</i></span>`).join("")}</span>`;
  function miniFoot(x, cols) {   // 펼침 안 작은 표(입금 건 등)도 합계
    if (x.nosum) return "";
    cols = cols || x.cols;
    const f = autoFoot(cols, x.rows || [], `합계 (${(x.rows || []).length}건)`); if (!f) return "";
    let lab = false;
    return `<tfoot><tr class="tf">${cols.map((c, i) => {
      const has = (f.c[c.k] != null || f.txt[c.k]) && (c.f !== "tag" || c.k === "cy");
      if (!has && !lab && i < cols.length - 1 && !autoCols([c]).length) { lab = true; return `<td>${h(f.l)}</td>`; }
      return `<td class="${isNum(c) ? "n" : ""}">${has ? fcell(c, f) : ""}</td>`;
    }).join("")}</tr></tfoot>`;
  }
  function detailHtml(b, st, r, dc, skip) {
    const fields = dc.concat(skip ? b.cols.filter((c) => !c.d && !skip.has(c.k)) : []).filter((c) => r.c[c.k] != null && r.c[c.k] !== "" && (!b.pick || !b.pick.cols || detCols(b, st).includes(c) || visCols(b, st).includes(c)));
    const wideF = (c) => c.f === "long" || c.f === "months" || String(r.c[c.k] ?? "").length > 80;   // 긴 값은 한 줄 전체(좁은 칸에 길게 늘어지지 않게)
    const dl = fields.length ? `<dl class="kv">${fields.map((c) => `<div${wideF(c) ? ' class="w"' : ""}><dt>${h(c.l)}</dt><dd class="${isNum(c) ? "n" : ""}">${c.f === "wk" ? `${fmt(r.c[c.k], "wk", r.c, true)} <small>${fmt(r.c[c.k], "won", r.c, true)}</small>` : cell(c, r.c, true)}</dd></div>`).join("")}</dl>` : "";
    const xs = (r.x || []).map((x) => {
      if (x.text) return `<div class="xd"><h4>${h(x.h)}</h4><p class="xt">${h(x.text)}</p></div>`;
      // 긴 글자 열(펀드·내용·관련 LP 등)만 줄바꿈 — 날짜·금액 글자·짧은 구분은 한 줄 그대로
      const wide = new Set(x.cols.filter((c) => !isNum(c) && (x.rows || []).some((y) => String(y[c.k] ?? "").length > 24)).map((c) => c.k));
      const cls = (c) => isNum(c) ? "n" : wide.has(c.k) ? "tx" : "";
      const xc = cyCols(x.cols, x.rows || []);
      return `<div class="xd"><h4>${h(x.h)}</h4><div class="dtw"><table class="dt mini"><thead><tr>${xc.map((c) => `<th class="${isNum(c) ? "n" : ""}">${h(c.l)}</th>`).join("")}</tr></thead><tbody>${x.rows.map((y) => `<tr>${xc.map((c) => `<td class="${cls(c)}">${cell(c, y)}</td>`).join("")}</tr>`).join("")}</tbody>${miniFoot(x, xc)}</table></div></div>`;
    }).join("");
    return dl + xs;
  }
  function autoCard(b, st) {   // 카드 배치가 없는 표: 첫 열 = 제목, 숫자 열 = 작은 지표, 글자 열 = 부제
    const vc = visCols(b, st), rest = vc.slice(1);
    return { title: vc[0] && vc[0].k, sub: rest.filter((c) => c.f === "text").slice(0, 2).map((c) => c.k),
             chips: rest.filter((c) => c.f === "tag").slice(0, 2).map((c) => c.k), stats: rest.filter(isNum).slice(0, 9).map((c) => c.k) };
  }
  function cardsHtml(b, st, secs) {
    const cd = b.card || autoCard(b, st), cols = b.cols, byK = Object.fromEntries(cols.map((c) => [c.k, c]));
    const K = (k) => resolve(k, b, st);
    const tk = K(cd.title) || cols[0].k, ak = K(cd.amt), bk = cd.bar, wk = cd.wide;
    const subs = (cd.sub || []).map(K).filter(Boolean), metas = (cd.meta || []).map(K).filter(Boolean), chips = (cd.chips || []).map(K).filter(Boolean), stats = (cd.stats || []).map(K).filter(Boolean);
    const used = new Set([tk, ak, bk, wk, ...subs, ...metas, ...chips, ...stats].filter(Boolean));
    const vc = new Set(visCols(b, st).map((c) => c.k));
    const skip = new Set([...used].concat(cols.filter((c) => !c.d && !vc.has(c.k)).map((c) => c.k)));
    const fv = (k, r, unit = true) => byK[k] ? cell(byK[k], r.c, unit) : h(r.c[k]);
    const card = (r) => {
      const leftover = cols.filter((c) => !skip.has(c.k) && !c.d && r.c[c.k] != null && r.c[c.k] !== "");
      const ex = !r.c._fl && ((r.x && r.x.length) || leftover.length || detCols(b, st).some((c) => r.c[c.k] != null && r.c[c.k] !== ""));
      const open = st.open.has(r._i), cx = chgRow(r);
      const sub = subs.filter((k) => r.c[k] != null && r.c[k] !== "").map((k) => { const c = byK[k], v = r.c[k];
        return c && orgCol(c) && typeof v === "string" ? orgCell(v) : c && c.f !== "text" && c.f !== "tag" ? fv(k, r) : h(v); }).join(" · ");
      const amt = ak && r.c[ak] != null ? fv(ak, r) : "";
      const oc = subs.concat(tk).map((k) => byK[k]).find((c) => c && orgCol(c)), old = oc && lmDays(r.c[oc.k]) > QUIET_D;
      const meta = metas.filter((k) => r.c[k] != null && r.c[k] !== "").map((k) => `<span><small>${h(byK[k] ? byK[k].l : k)}</small> ${fv(k, r)}</span>`).join("")
        + (old ? `<span>${lastMeetOf(orgByLabel(r.c[oc.k])) ? "<small>무미팅</small> " : ""}${lmCell(orgByLabel(r.c[oc.k]))}</span>` : "");
      const ch = chips.map((k) => r.c[k] != null && r.c[k] !== "" ? cell(byK[k] && byK[k].f === "tag" ? byK[k] : { k, f: "tag" }, r.c) : "").join("");
      const bar = bk && typeof r.c[bk] === "number" ? `<div class="cd-bar"><span class="pbar"><i style="width:${Math.max(0, Math.min(100, r.c[bk] * 100)).toFixed(1)}%"></i></span><span>${h(byK[bk].l)} ${fmt(r.c[bk], "pct")}</span></div>` : "";
      const sg = stats.length ? `<dl class="cd-st">${stats.filter((k) => r.c[k] != null).map((k) => `<div><dt>${h(byK[k].l.replace(/\((억원|원|USD)\)/, "").trim())}</dt><dd>${fv(k, r)}</dd></div>`).join("")}</dl>` : "";
      const wide = wk && r.c[wk] ? `<div class="cd-w">${cell(byK[wk], r.c)}</div>` : "";
      const was = cx && cx.ks ? `<div class="cd-was">${cx.ks.map((k) => `${h(byK[k] ? byK[k].l : k)} <span>전 ${h(vtx(byK[k], k, cx.p))}</span>`).join(" · ")}</div>` : "";
      return `<article class="cd${ex ? " ex" : ""}${r.c._fl ? " fl" : ""}${open ? " open" : ""}${r.st ? " st-" + r.st : ""}${cx ? (cx.n ? " cx-n" : " cx-c") : ""}" data-i="${r._i}"${ex ? ` tabindex="0" role="button" aria-expanded="${open}"` : ""}${flAttr(r)}>
        <div class="cd-1"><b class="cd-t">${cx ? chgTag(b, cx, r) : ""}${fv(tk, r, false) || "-"}</b>${amt ? `<span class="cd-a">${amt}</span>` : ""}</div>
        ${sub ? `<div class="cd-2">${sub}</div>` : ""}${ch || meta ? `<div class="cd-3">${ch}${meta ? `<span class="cd-m">${meta}</span>` : ""}</div>` : ""}${was}${bar}${sg}${wide}
        ${ex && open ? `<div class="cd-x">${detailHtml(b, st, r, detCols(b, st), skip)}</div>` : ""}${ex ? `<span class="cd-more">${open ? "접기" : "자세히"}</span>` : ""}</article>`;
    };
    const footCard = (f, cls) => {
      const vs = cols.filter((c) => ((f.c[c.k] != null && f.c[c.k] !== "") || (f.txt && f.txt[c.k])) && c.f !== "tag" && (c.f !== "text" || (f.txt && f.txt[c.k])) && c.k !== tk && (!f.calc || vc.has(c.k))).map((c) => `<div${c.f === "months" ? ' class="w"' : ""}><dt>${h(c.l)}</dt><dd class="n">${fcell(c, f, true)}</dd></div>`).join("");
      return `<div class="cd-ft ${cls}"><b>${f.l != null ? h(f.l) : h(f.c[tk] ?? "합계")}</b>${vs ? `<dl>${vs}</dl>` : ""}</div>`;
    };
    const fl = filtered(st), sk = st.sort && st.sort.k, fo = secs.some((s) => s.fold), N = secs.reduce((a, s) => a + s.rows.length, 0);
    let out = "";
    const sc = b.cols.filter((c) => vc.has(c.k));
    secs.forEach((s) => {
      if (s.fold) { out += `<div class="sec-h fold-r">${foldBtn(s)}</div>`; return; }
      if (!s.rows.length && (fl || fo || !s.h || b.secsum)) return;
      const ym = secYm(s.h);
      if (s.h) out += `<div class="sec-h${s.late ? " late" : ""}"${ym ? ` data-sh="${ym}"` : ""}><b>${secHead(b, s.h)}</b>${s.late ? `<em class="tg t-warn late-b">${h(s.lateL)}</em>` : ""}${s.s ? `<span>${h(s.s)}</span>` : ""}${b.secsum ? `<span class="sec-n">${s.rows.length}건</span>` : ""}${secLm(b, s.h)}</div>`;
      out += s.rows.map(card).join("");
      if (b.secsum && s.rows.length > 1) out += footCard(sums(b, st, [s], sc, `${s.h} 합계`), "sf ss");   // 펀드별 합계(보이는 행)
      else if (!fl && !fo && !sk) (s.foot || []).forEach((f) => { out += footCard(f, "sf"); });
    });
    let tf = b.secsum ? [sums(b, st, secs, sc, `${fo ? "보이는" : fl ? "선택한" : "전체"} ${N}건 합계`)]
      : fl || fo ? (cols.some((c) => c.sum) ? [sums(b, st, secs, visCols(b, st), fo ? `보이는 ${N}건 합계` : undefined)] : []) : (b.foot || []);
    if (!tf.length && !b.nosum) { const all = secs.flatMap((x) => x.rows), af = autoFoot(visCols(b, st), all, fo ? `보이는 ${all.length}건 합계` : `${fl ? "선택한 " : ""}합계 (${all.length}건)`); if (af) tf = [af]; }
    out += tf.map((f) => footCard(f, "tf")).join("");
    return `<div class="cards">${out}</div>`;
  }
  function wire(body, b, st, draw) {
    const th = $(".dt thead", body), w = $(".dtw", body);
    if (th && w) w.style.setProperty("--hh", th.offsetHeight + "px");
    const toggle = (el) => { const i = +el.dataset.i; if (st.open.has(i)) st.open.delete(i); else st.open.add(i); draw(); };
    $$("tr.r.ex, article.cd.ex", body).forEach((el) => {
      el.onclick = (e) => { if (e.target.closest("a,button,select,input")) return; toggle(el); };
      el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(el); } };
    });
    $$("[data-fl]", body).forEach((el) => {
      const go = () => { if (typeof Flow !== "undefined") Flow.open(el.dataset.fl); };
      el.onclick = (e) => { if (e.target.closest("a,button,select,input")) return; go(); };
      el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
    });
    $$("[data-unfold]", body).forEach((x) => x.onclick = (e) => { e.stopPropagation(); st.from = false; draw(); });   // 접은 지난 달 펼치기
    $$("th[data-sort]", body).forEach((th) => th.onclick = () => {
      const k = th.dataset.k, c = b.cols.find((x) => x.k === k) || {}, first = isNum(c) || c.f === "date" || k === "_lm" ? -1 : 1;
      if (!st.sort || st.sort.k !== k) st.sort = { k, d: first };
      else if (st.sort.d === first) st.sort = { k, d: -first };
      else st.sort = null;
      draw();
    });
  }

  // ── 전체 찾기(요약 화면) ───────────────────────────────
  function mountGlobalFind() {
    const q = $("#gq"); if (!q) return;
    const body = $("#dzBody"), keep = body.innerHTML;
    let t = 0, showing = false;
    q.oninput = () => { clearTimeout(t); t = setTimeout(run, 200); };
    q.onkeydown = (e) => { if (e.key === "Escape") { q.value = ""; run(); } };
    function run() {
      const w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!w.length) { if (showing) { paintPage(); } return; }
      showing = true;
      const res = [];
      D.sheets.forEach((s) => {
        if (!hasView(s) || s.name === DEMO) return;
        const hits = [];
        walk(s.view, (b) => {
          if (b.t !== "table") return;
          const cd = b.card || {}, tk = (cd.title && cd.title[0] !== "@" ? cd.title : null) || b.cols[0].k;
          const subs = (cd.sub || []).filter((k) => k[0] !== "@");
          (b.secs || [{ rows: b.rows || [] }]).forEach((sec) => sec.rows.forEach((r) => {
            if (w.every((x) => hay(r).includes(x))) hits.push({ t: r.c[tk], s: [sec.h, ...subs.map((k) => r.c[k])].filter((v) => v != null && v !== "").join(" · "), bt: b.title });
          }));
        });
        if (hits.length) res.push({ s, hits });
      });
      body.innerHTML = res.length ? `<div class="gres">${res.map(({ s, hits }) => `<section class="pnl"><div class="bh"><h3>${h(s.short)} <small>${hits.length}건</small></h3><button type="button" class="btn sm" data-go="${h(s.name)}">시트에서 보기</button></div>
        <ul>${hits.slice(0, 6).map((x) => `<li><b>${h(x.t ?? "-")}</b>${x.s ? `<span>${h(x.s)}</span>` : ""}</li>`).join("")}${hits.length > 6 ? `<li class="more">외 ${hits.length - 6}건</li>` : ""}</ul></section>`).join("")}</div>`
        : `<div class="empty">'${h(q.value.trim())}' — 찾은 항목이 없습니다.</div>`;
      $$("[data-go]", body).forEach((x) => x.onclick = () => go(x.dataset.go, q.value.trim()));
    }
  }

  // ── 한눈에(A3) — 대시보드(Demo) 시트 인쇄 영역을 엑셀 배치 그대로 화면에 맞춰(사용자 요청 2026-11-23) ──
  //    칸 = 절대 위치(열 폭·행 높이 그대로), 차트 = 엑셀 차트 자리에 정리 화면과 같은 데이터로, KPI 달성 막대 = 4행 아래 막대.
  // ── 근거 보기(사용자 요청 2026-12-11: 한눈에 칸을 누르면 어떻게 산정됐는지 — 근거 표·동적 차트·일자별 드롭다운) ─────────────
  // 한눈에(A3)의 묶음 제목 칸(병합 폭 = 묶음 폭)으로 구역을 잡고, 누른 칸의 행 이름(묶음 첫 열)·열 이름(머리글 행)으로
  // 같은 대시보드 데이터 안의 원본 표(입금 내역·월별 발생·계약서·RFP·약정내역·시딩·GP/LP별·마케팅 리스트)를 골라 보여준다.
  // 엑셀 칸 값과 근거 합계를 나란히 보여 주고(일치/차이), 날짜가 있으면 일자·주·월·분기별 막대(누르면 그 기간만 표에), 누적 선.
  const nb = (s) => String(s ?? "").replace(/\(.*?\)/g, "").replace(/\s+/g, "").toLowerCase();
  const ALL = /^(합계|전체건수|종합|주요소계|기타소계)/;
  function tbl(id) { let out = null; (D.sheets || []).some((s) => { walk(s.view || [], (b) => { if (!out && b.t === "table" && b.id === id) out = b; }); return out; }); return out; }
  // 해마다 나뉜 표(연도 단추): 그 해 표 / 모든 해의 행. 표에 해(y)가 없으면 기준연도 것
  function tblY(id, y) { let out = null; (D.sheets || []).forEach((s) => walk(s.view || [], (b) => { if (!out && b.t === "table" && b.id === id && (b.y || YR()) === String(y)) out = b; })); return out; }
  const rowsIn = (b) => (b ? (b.rows || (b.secs || []).flatMap((x) => x.rows)).map((r) => r.c) : []);
  const trowsAll = (id) => { const out = []; (D.sheets || []).forEach((s) => walk(s.view || [], (b) => { if (b.t === "table" && b.id === id) out.push(...rowsIn(b)); })); return out; };
  const yrsTo = () => { const n = +YR() || 2026, a = []; for (let y = 2023; y <= n; y++) a.push(String(y)); return a; };
  const trows = (id) => { const b = tbl(id); return b ? (b.rows || (b.secs || []).flatMap((x) => x.rows)).map((r) => r.c) : []; };
  const YR = () => String(D.asof || "").slice(0, 4);
  const sameAc = (a, b) => !!nb(a) && nb(a) === nb(b);
  const pnum = (t) => { const m = String(t || "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/); return m ? +m[0] : null; };
  const pdig = (t) => { const m = String(t || "").replace(/,/g, "").match(/-?\d+(?:\.(\d+))?/); return m && m[1] ? m[1].length : 0; };
  // 월별 발생: 섹션(1월~12월·기타) → 달
  function monRows(y = YR()) {
    const b = tblY("mon", y), out = [];
    ((b && b.secs) || []).forEach((s) => { const m = /^(\d{1,2})월/.exec(s.h || ""); s.rows.forEach((r) => out.push(Object.assign({ _m: m ? `${y}-${String(m[1]).padStart(2, "0")}` : "", _s: s.h || "" }, r.c))); });
    return out;
  }
  // 펀드 → 자산군(월별 발생에는 자산군이 없어 마케팅 리스트·약정내역·시딩·입금 내역의 같은 펀드로 찾는다)
  function fundAc() {
    const L = [];
    trowsAll("mk").forEach((c) => L.push([c.fd, c.ac])); trows("cm").forEach((c) => { L.push([c.fn, c.ac]); L.push([c.ab, c.ac]); });
    trows("sd").forEach((c) => L.push([c.fd, c.ac])); trowsAll("cash").forEach((c) => L.push([c.fd, c.sr]));
    const K = L.filter(([f, a]) => f && a).map(([f, a]) => [nb(f).replace(/[^0-9a-z가-힣]/g, ""), a]);
    return (fd, gp) => {
      const k = nb(fd).replace(/[^0-9a-z가-힣]/g, ""); if (!k) return "";
      const hit = K.find(([f]) => f && (f === k || (f.length > 6 && (k.includes(f) || f.includes(k)))));
      if (hit) return hit[1];
      const g = trows("cm").filter((c) => nb(c.gp) === nb(gp)).map((c) => c.ac);
      return g.length && g.every((a) => a === g[0]) ? g[0] : "";
    };
  }
  const C = (k, l, f) => ({ k, l, f: f || "text" });
  // 마케팅 리스트 펀드 ↔ 약정내역·월별 발생·입금 행: 운용사가 같으면 우선(같은 운용사 펀드가 여럿이면 펀드명 낱말이 더 맞는 쪽),
  // 운용사가 달라도 리스트에서 한 펀드에만 있는 4자 이상 낱말이 맞으면 그 펀드(월별 발생은 운용사·펀드 칸이 바뀐 행이 있음). 약정내역 약칭도 그 펀드 낱말에 더함.
  const GEN = new Set("fund lp scsp the offshore eur usd partners ltd inc co and of series ii iii iv vi vii viii ix xi xii etc".split(" "));
  const tok = (v) => String(v || "").toLowerCase().split(/[^0-9a-z가-힣]+/).filter((t) => t.length >= 2 && !GEN.has(t));
  const gpK = (v) => nb(v).replace(/[^0-9a-z가-힣]/g, "");
  const gpEq = (a, b) => { a = gpK(a); b = gpK(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)))); };
  let mkO = null;
  function mkOwner() {
    if (mkO && mkO.d === D) return mkO.f;
    const y = YR(), X = trows("mk").map((f) => ({ f, t: new Set([...tok(f.fd), ...tok(f.gp)]), g: new Set(tok(f.gp)) }));
    let cnt;
    const count = () => { cnt = new Map(); X.forEach((x) => x.t.forEach((t) => cnt.set(t, (cnt.get(t) || 0) + 1))); };
    const own = (c, strict) => {
      const ts = new Set([...tok(c.fn), ...tok(c.ab), ...tok(c.fd), ...tok(c.gp)]);
      let best = null, bs = 0, tie = false;
      X.forEach((x) => {
        const g = gpEq(x.f.gp, c.gp), o = [...ts].filter((t) => x.t.has(t));
        if (!g && (strict || !o.some((t) => cnt.get(t) === 1 && t.length >= 4))) return;
        const sc = (g ? 10 : 0) + o.length + (o.some((t) => x.g.has(t)) ? 2 : 0);
        if (sc > bs) { best = x; bs = sc; tie = false; } else if (sc === bs) tie = true;
      });
      return best && !tie ? best.f : null;
    };
    count();
    trows("cm").filter((c) => c["u" + y]).forEach((c) => { const f = own(c, 1), x = f && X.find((q) => q.f === f); if (x) [...tok(c.ab), ...tok(c.fn)].forEach((t) => x.t.add(t)); });
    count();
    mkO = { d: D, f: own };
    return own;
  }
  // 근거 규칙 — 각 함수는 { src, how, unit, dg, rows:[{d, v, c}], cols, cats?, note? }
  const SP = {
    cash(f) {
      const Y = f.y || YR(), R = rowsIn(tblY("cash", Y)).filter((c) => (!f.ac || sameAc(c.sr, f.ac)) && (!f.gp || nb(c.gp) === nb(f.gp)));
      return { src: `${Y} 현금기준 수익 · 입금·수익 내역`, how: `수익(원)을 더해 억원으로${f.ac ? ` · 전략 = ${f.ac}` : ""}${f.gp ? ` · 운용사 = ${f.gp}` : ""}`,
        unit: "억", dg: 2, rows: R.map((c) => ({ d: c.b || c.a || "", v: (c.k || 0) / 1e8, c })),
        cols: [C("b", "수익인식일"), C("a", "입금결의일"), C("gp", "운용사"), C("fd", "펀드"), C("ty", "보수 유형"), C("sr", "전략", "tag"), C("st", "구분", "tag"), C("k", "수익(원)", "won")] };
    },
    mon(f) {
      const ac = f.ac ? fundAc() : null;
      const Y = f.y || YR(), R = monRows(Y).map((c) => Object.assign({ _ac: ac ? ac(c.fd, c.gp) : "" }, c))
        .filter((c) => (!f.ac || sameAc(c._ac, f.ac)) && (!f.gp || nb(c.gp) === nb(f.gp)) && (!f.lp || String(c.lp || "").split(/\s*·\s*/).some((x) => nb(x) === nb(f.lp) || nb(x).includes(nb(f.lp)))));
      return { src: `${Y}년 월별 실적 · 월별 발생 실적`, how: f.usd ? `발생 수수료(USD)를 더해 USD 천으로${f.gp ? ` · 운용사 = ${f.gp}` : ""}` : `발생(억원)을 더함${f.ac ? ` · 펀드의 자산군 = ${f.ac}(마케팅 리스트·약정내역·시딩의 같은 펀드로 분류)` : ""}`,
        unit: f.usd ? "USD천" : "억", dg: f.usd ? 0 : 2, mOnly: 1,
        rows: R.map((c) => ({ d: c._m, v: f.usd ? (c.fu || 0) / 1e3 : (c.fk || 0) / 1e8, c: Object.assign({}, c, { _ac: c._ac || (f.ac ? "분류 미확인" : "") }) })),
        cols: [C("_s", "달"), C("gp", "운용사"), C("fd", "펀드"), C("lp", "기관"), ...(f.ac ? [C("_ac", "자산군(추정)", "tag")] : []), C("us", "약정(USD 환산)", "usd2"), C("fu", "발생(USD)", "usd2"), C("fk", "발생(원)", "won"), C("rt", "수수료율", "pct2")],
        note: f.lp ? "행 금액은 펀드 전체(여러 기관 합)입니다. 기관별 금액은 '(발생기준) 국내 LP별' 표 기준이라 합계가 다를 수 있습니다." : f.ac ? "월별 발생 표에는 자산군 칸이 없어 같은 펀드의 자산군으로 나눴습니다. 엑셀 분류와 다르면 차이로 보입니다." : "" };
    },
    cm(f) {
      const y = YR(), R = trows("cm").filter((c) => c["u" + y] && (!f.ac || sameAc(c.ac, f.ac)) && (!f.fd || nb(c.fn) === nb(f.fd) || nb(c.ab) === nb(f.fd) || (nb(f.fd).length > 8 && nb(c.fn).includes(nb(f.fd)))));
      return { src: "약정내역(2022~현재)", how: `${y}년 USD 환산 약정을 더해 USD 백만으로${f.ac ? ` · 자산군 = ${f.ac}` : ""}${f.fd ? ` · 펀드 = ${f.fd}` : ""}`, unit: "USD M", dg: f.card ? 0 : 1, mOnly: 1,
        rows: R.map((c) => ({ d: c.ym || "", v: (c["u" + y] || 0) / 1e6, c })),
        cols: [C("ym", "약정연월"), C("ab", "펀드"), C("lp", "기관"), C("gp", "운용사"), C("ac", "자산군", "tag"), C("am", "약정금액", "amt2"), C("u" + y, `${y} USD 환산`, "usd2"), C("r" + y, "수수료율", "pct2"), C("st", "수수료 상태", "tag")],
        note: f.card && D.fx && D.fx.usd ? `카드의 조원 = USD 합계 × 기준일 매매기준율 ${num(D.fx.usd, 2)}원` : "" };
    },
    ct(f) {
      const ST = { 체결: /^체결완료\(KPI 관련O\)/, 진행: /^진행/, 협의: /^협의/ };
      const R = trows("ct").filter((c) => (!f.ac || sameAc(c.sr, f.ac)) && (!f.st || ST[f.st].test(c.st || "")) && (f.st || f.card ? true : true));
      const K = f.card ? R.filter((c) => ST.체결.test(c.st || "")) : R;
      return { src: `${YR()}년 계약서 · 계약 목록`, how: `계약 건수${f.st ? ` · 체결현황 = ${f.st === "체결" ? "체결완료(KPI 관련O)" : f.st + "중"}` : f.card ? " · 체결완료(KPI 관련O)만 KPI" : ""}${f.ac ? ` · 전략 = ${f.ac}` : ""}`,
        unit: "건", dg: 0, rows: K.map((c) => ({ d: c.dt || "", v: 1, c })), all: f.card ? R : null,
        cols: [C("dt", "계약일"), C("cp", "계약 상대방"), C("st", "체결현황", "tag"), C("sr", "전략", "tag"), C("fd", "관련 펀드"), C("ty", "계약 종류"), C("fe", "Fee")] };
    },
    rf(f) {
      const R = trows("rf").filter((c) => (!f.ac || sameAc(c.ac, f.ac)) && (!f.kd || c.kd === f.kd) && !(/^\d{4}-\d\d-\d\d/.test(c.dl || "") && c.dl > D.asof));   // 엑셀처럼 기준일까지
      return { src: `${YR()} RFP·RFI · RFP·RFI 목록`, how: `건수${f.kd ? ` · 구분 = ${f.kd}` : ""}${f.ac ? ` · 자산군 = ${f.ac}` : ""}`, unit: "건", dg: 0,
        rows: R.map((c) => ({ d: c.dl || "", v: 1, c })), cols: [C("dl", "제출 기한"), C("kd", "구분", "tag"), C("lp1", "실시 LP 기관"), C("dp", "LP 담당부서"), C("ac", "자산군", "tag"), C("sr", "세부전략"), C("sb", "제출기관"), C("sel", "선정")] };
    },
    sd(f) {
      const si = trows("si"), cd = (fd) => { const x = si.find((c) => nb(c.fd) === nb(fd)); return x ? x.cd || x.sd || "" : ""; };
      const R = trows("sd").filter((c) => !f.ac || sameAc(c.ac, f.ac));
      return { src: "해외대체 시딩 관리판 · 펀드별 현황", how: f.cnt ? `펀드 수${f.ac ? ` · 자산군 = ${f.ac}` : ""}` : `약정(원)을 더해 억원으로${f.ac ? ` · 자산군 = ${f.ac}` : ""}`, unit: f.cnt ? "개" : "억", dg: f.cnt ? 0 : 2,
        rows: R.map((c) => ({ d: cd(c.fd), v: f.cnt ? 1 : (c.ck || 0) / 1e8, c: Object.assign({ _cd: cd(c.fd) }, c) })),
        cols: [C("_cd", "약정일"), C("fd", "펀드명"), C("ac", "자산군", "tag"), C("sr", "세부전략"), C("ck", "약정(원)", "won"), C("dr", "누적 인출(원)", "won"), C("nav", "NAV(원)", "won"), C("irr", "XIRR", "pct2")],
        soft: !f.cnt, note: f.cnt ? "" : "앱의 시딩 약정은 심사 승인금액 기준(사용자 확인 2026-11-10)이라, 엑셀 칸(약정금액 열)과 다를 수 있습니다." };
    },
    hf(f) {   // 행: 본부 행 그대로 · PBS+헤지 = PBS본부+헤지 · 종합 = 세 본부 · 비용차감후 = 종합 − 비용. 열: 누른 분기·월(없으면 종합)
      const b = tbl("hf"), D0 = trows("hf"), F0 = ((b && b.foot) || []).map((x) => x.c), cols = (b && b.cols) || [];
      const fr = (n) => F0.find((c) => nb(c.B) === nb(n));
      const rk = nb(f.row || "종합");
      let R;
      if (D0.some((c) => nb(c.B) === rk)) R = D0.filter((c) => nb(c.B) === rk).map((c) => [c, 1]);
      else if (rk === nb("PBS+헤지")) R = D0.filter((c) => /^(pbs본부|헤지)$/.test(nb(c.B))).map((c) => [c, 1]);
      else if (rk === "비용차감후") R = D0.map((c) => [c, 1]).concat(fr("비용") ? [[fr("비용"), -1]] : []);
      else if (rk === "비용") R = fr("비용") ? [[fr("비용"), 1]] : [];
      else R = D0.map((c) => [c, 1]);
      const Q = cols.filter((c) => /^(Q\d|\d{1,2}월)$/.test(c.l)).map((c) => [c.k, c.l]);
      const hit = cols.find((c) => f.col && nb(c.l) === nb(f.col)), k = hit && hit.k !== "B" ? hit.k : "N";
      const lab = hit && hit.k !== "B" ? hit.l : "종합", cnt = k === "E", amt = k === "D";
      return { src: "대시보드 시트 · 헤지펀드 등 시딩손익 요약", unit: cnt ? "개" : "억", dg: cnt || amt ? 0 : 1, hl: lab,
        how: `${lab}${cnt || amt ? "" : " 손익(억원)"} · ${f.row && rk !== "종합" ? f.row : "종합"}${rk === nb("PBS+헤지") ? " = PBS본부 + 헤지" : rk === "종합" ? " = PBS본부 + 헤지 + 국제영업본부" : rk === "비용차감후" ? " = 세 본부 합 − 비용" : ""}`,
        catT: "분기·월별", cats: Q.map(([q, l]) => ({ l, v: R.reduce((a, [c, sg]) => a + sg * (typeof c[q] === "number" ? c[q] : 0), 0) })),
        rows: R.map(([c, sg]) => ({ d: "", v: sg * (typeof c[k] === "number" ? c[k] : 0), c: Object.assign({}, c, { B: sg < 0 ? `(−) ${c.B}` : c.B }) })),
        cols: [C("B", "구분"), C("D", "투자금액", "n0"), C("E", "펀드개수", "n0"), ...Q.map(([q, l]) => C(q, l, "n1")), C("N", "종합", "n1")] };
    },
    yr(f) {   // 지난 연도 자산군별 Cash — 연도 표(건별 자산군 없음)
      const r = trows("c").find((c) => sameAc(c.nm, f.ac)), R = f.ac && !ALL.test(nb(f.ac)) ? (r ? [r] : []) : trows("c");
      const ys = yrsTo();
      return { src: "(현금기준, 발생기준, 계약건) 자산군별 · 자산군별 수익(Cash)", how: `연도별 Cash 수익(원) ÷ 1억${f.ac ? ` · 자산군 = ${f.ac}` : ""}`, unit: "억", dg: 1, pick: f.y,
        cats: ys.map((y) => ({ l: y, v: R.reduce((a, c) => a + ((c["y" + y] || 0) / 1e8), 0) })),
        rows: R.map((c) => ({ d: "", v: (c["y" + f.y] || 0) / 1e8, c })), cols: [C("nm", "구분"), ...ys.map((y) => C("y" + y, y + "년", "wk"))],
        note: f.y && f.y !== YR() ? `${f.y}년은 건별 입금 내역에 자산군 칸이 없어 연도 합계 표로 보여 줍니다. 건별 입금은 '수익 이력 (2018~)'에서 볼 수 있습니다.` : "" };
    },
    gp(f) {   // Top 5 GP — 연도별(운용사별 표) + 올해 건별
      const r = trows("gp").find((c) => nb(c.nm) === nb(f.gp)) || {};
      const ys = yrsTo();
      const base = f.cash ? SP.cash({ gp: f.gp }) : SP.mon({ gp: f.gp, usd: 1 });
      return Object.assign(base, { g0: "cat", cats: ys.map((y) => ({ l: y, v: f.cash ? (r["c" + y] || 0) / 1e8 : (r["a" + y] || 0) / 1e3 })), catT: "연도별(운용사별 표)",
        tot: f.cash ? (r["c" + YR()] || 0) / 1e8 : (r["a" + YR()] || 0) / 1e3, how: `${f.cash ? "Cash" : "발생"} · 운용사 = ${f.gp} — 위 막대는 운용사별 표의 연도별 값, 아래 표는 ${YR()}년 건별` });
    },
    lp(f) {
      const r = trows("lp").find((c) => nb(c.nm) === nb(f.lp)) || {};
      const ys = yrsTo();
      return Object.assign(SP.mon({ lp: f.lp, usd: 1 }), { g0: "cat", cats: ys.map((y) => ({ l: y, v: (r["y" + y] || 0) / 1e3 })), catT: "연도별(국내 LP별 표)",
        tot: (r["y" + YR()] || 0) / 1e3, how: `발생(USD 천) · 기관 = ${f.lp} — 위 막대는 국내 LP별 표, 아래 표는 그 기관이 들어간 ${YR()}년 펀드` });
    },
    mk(f) {   // f: { fd, grp: 주요|기타|합계, col }
      const y = YR(), b = tbl("mk"), secs = (b && b.secs) || [], L = trows("mk"), own = mkOwner();
      const one = f.fd ? L.filter((c) => nb(c.fd) === nb(f.fd)).concat(L.filter((c) => nb(c.fd) !== nb(f.fd) && (nb(c.fd).includes(nb(f.fd)) || nb(f.fd).includes(nb(c.fd)))))[0] : null;
      const main = new Set(((secs[0] || {}).rows || []).map((r) => r.c)), grp = one ? "" : f.grp || "합계";
      const inSet = (c) => { const o = own(c, c.u2026 != null || c["u" + y] != null); return one ? o === one : grp === "주요" ? main.has(o) : grp === "기타" ? !main.has(o) : true; };
      const ft = one || (((grp === "주요" ? secs[0] : grp === "기타" ? secs[1] : b) || {}).foot || [{}])[0].c || {};
      const mm = /^(\d{1,2})월$/.exec(f.col || ""), mi = mm ? +mm[1] : 0;
      const kd = mi ? "m" : /^발생/.test(f.col || "") ? "fk" : /^인식/.test(f.col || "") ? "rc" : /^미인식/.test(f.col || "") ? "ur" : /^Fee/.test(f.col || "") ? "fe" : "sm";
      const who = one ? `${one.gp} · ${one.fd}` : grp === "합계" ? "리스트 전체" : `${grp} 소계`;
      const M = Array.from({ length: 12 }, (_, i) => i), mo = ft.mo || {};
      const base = { src: `${y}년 주요 마케팅 펀드 리스트`, catT: "월별 약정·로드쇼(리스트)", catU: one && one.cy ? `${one.cy} mil` : "USD mil", hl: mi ? `${mi}월` : "", g0: "cat",
        cats: M.map((i) => ({ l: `${i + 1}월`, v: (mo.cm || [])[i] || 0, n: (mo.rs || [])[i] || 0 })),
        kv: one ? [["자산군", one.ac], ["통화", one.cy], ["Fee(bp)", one.fe], ["판매(mil)", one.sm], ["로드쇼", one.nrs ? one.nrs + "회" : "-"], ["발생(억)", one.fk != null ? num(one.fk, 2) : "-"], ["인식(억)", one.rc != null ? num(one.rc / 1e8, 2) : "-"], ["상태", one.st || "-"]] : null };
      const cmR = trows("cm").filter((c) => c["u" + y] && inSet(c) && (!mi || c.ym === `${y}-${String(mi).padStart(2, "0")}`));
      const cmCols = [C("ym", "약정연월"), C("ab", "펀드"), C("lp", "기관"), C("gp", "운용사"), C("cy", "통화", "tag"), C("am", "약정금액", "amt2"), C("u" + y, `${y} USD 환산`, "usd2"), C("r" + y, "수수료율", "pct2")];
      if (kd === "m" || kd === "sm") {
        const fc = one && one.cy ? one.cy : "USD";
        return Object.assign(base, { src: base.src + " + 약정내역(2022~현재)", unit: `${fc} mil`, dg: 0,
          how: `${who}${mi ? ` · ${mi}월` : ""} 약정 = 약정내역 ${y}년 행${one ? `(펀드 통화 ${fc} 그대로${cmR.some((c) => c.cy !== fc) ? ", 통화가 다른 행은 USD 환산" : ""})` : "의 USD 환산(EUR 펀드는 환산해 더함)"}을 백만 단위로`,
          rows: cmR.map((c) => ({ d: c.ym || "", v: (one && c.cy === fc ? c.am : c["u" + y]) / 1e6, c })), cols: cmCols });
      }
      if (kd === "fe") {
        const w = cmR.reduce((a, c) => a + c["u" + y], 0), r = w ? cmR.reduce((a, c) => a + c["u" + y] * (c["r" + y] || 0), 0) / w * 1e4 : null;
        return Object.assign(base, { unit: "bp", dg: 1, tot: r, how: `${who} 수수료율 = 약정내역 ${y}년 수수료율을 USD 환산 약정으로 가중평균(bp)`,
          rows: cmR.map((c) => ({ d: c.ym || "", v: 0, c })), cols: cmCols, sumOff: 1,
          note: one ? "" : "엑셀 소계·합계의 Fee(bp) = 발생 수수료 ÷ 판매(엑셀 수식)라 가중평균과 조금 다를 수 있습니다." });
      }
      const monR = kd === "rc" ? [] : monRows().filter(inSet), cashR = kd === "fk" ? [] : trows("cash").filter((c) => typeof c.m === "number" && inSet(c));
      const rows = monR.map((c) => ({ d: c._m, v: (c.fk || 0) / 1e8, c: { _d: c._s, _k: "발생", gp: c.gp, fd: c.fd, lp: c.lp, _v: (c.fk || 0) / 1e8 } }))
        .concat(cashR.map((c) => ({ d: c.b || c.a || "", v: (kd === "ur" ? -1 : 1) * c.m / 1e8, c: { _d: c.b || c.a, _k: "인식", gp: c.gp, fd: c.fd, lp: c.ty, _v: (kd === "ur" ? -1 : 1) * c.m / 1e8 } })));
      const off = one ? [] : [...new Set(rows.length ? L : [])].filter((x) => grp === "합계" || (grp === "주요") === main.has(x)).map((x) => {
        const m = monR.filter((c) => own(c) === x).reduce((a, c) => a + (c.fk || 0) / 1e8, 0), k = cashR.filter((c) => own(c) === x).reduce((a, c) => a + c.m / 1e8, 0);
        const lv = kd === "fk" ? x.fk || 0 : kd === "rc" ? (x.rc || 0) / 1e8 : x.ur || 0, cv = kd === "fk" ? m : kd === "rc" ? k : m - k;
        return Math.abs(lv - cv) >= 0.05 ? `${x.fd}(리스트 ${num(lv, 2)} · 내역 ${num(cv, 2)})` : "";
      }).filter(Boolean);
      return Object.assign(base, { unit: "억", dg: 1, g0: "m",
        how: `${who} ${kd === "fk" ? "발생 = 월별 발생 실적의 발생(원)" : kd === "rc" ? `인식 = 입금·수익 내역의 '${y}년 발생분 수익인식'` : "미인식 = 발생(월별 발생 실적) − 인식(입금·수익 내역)"} 합(억원)`,
        rows, cols: [C("_d", "날짜·달"), C("_k", "구분", "tag"), C("gp", "운용사"), C("fd", "펀드"), C("lp", kd === "fk" ? "기관" : "기관·보수"), C("_v", "억원", "n2")],
        note: (off.length ? `리스트 칸과 내역 합이 다른 펀드: ${off.join(", ")}. ` : "") + "월별 발생·입금 내역은 펀드 이름이 리스트와 달라 운용사·펀드명으로 맞췄습니다." });
    },
  };
  // A3 묶음 제목 → 규칙. hdr = 제목에서 머리글 행까지, key = 행 이름 열(묶음 첫 열에서 몇 칸)
  const DR = [
    { re: /^PA 수수료수익\s*\(Cash\)/, card: 1, go: () => SP.cash({}) },
    { re: /^PA 수수료수익\s*\(발생\)/, card: 1, go: () => SP.mon({}) },
    { re: /^PA 판매금액/, card: 1, go: () => SP.cm({ card: 1 }) },
    { re: /^신규 PA 계약/, card: 1, go: () => SP.ct({ card: 1 }) },
    { re: /^헤지펀드 등 시딩손익\s*\(종합\)/, card: 1, go: () => SP.hf({ row: "종합" }) },
    { re: /^연도별 자산군별 수익/, go: (r, c) => /^\d{4}$/.test(c || "") && c !== YR() && tblY("cash", c) ? SP.cash({ y: c, ac: ALL.test(nb(r)) ? "" : r }) : (!c || c === YR()) && r && !ALL.test(nb(r)) && !/^\d{4}$/.test(c || "x") ? SP.cash({ ac: r }) : (c === YR() ? SP.cash({ ac: ALL.test(nb(r)) ? "" : r }) : SP.yr({ ac: r, y: /^\d{4}$/.test(c || "") ? c : "" })) },
    { re: /^자산군별 종합/, go: (r, c) => { const ac = r && !ALL.test(nb(r)) ? r : ""; return c === "발생" ? SP.mon({ ac }) : /^(체결|진행|협의)$/.test(c || "") ? SP.ct({ ac, st: c }) : c === "약정" ? SP.cm({ ac }) : SP.cash({ ac }); } },
    { re: /^RFI\s*\/\s*RFP/, go: (r, c) => SP.rf({ ac: r && !ALL.test(nb(r)) ? r : "", kd: /^(RFI|RFP)$/.test(c || "") ? c : "" }) },
    { re: /^해외대체 시딩 현황/, go: (r, c) => SP.sd({ ac: r && !ALL.test(nb(r)) && !/누적수익/.test(r) ? r : "", cnt: c === "펀드" }) },
    { re: /^Top 5 GP\s+발생/, key: 1, go: (r) => r ? SP.gp({ gp: r }) : SP.mon({ usd: 1 }) },
    { re: /^Top 5 LP/, key: 1, go: (r) => r ? SP.lp({ lp: r }) : SP.mon({ usd: 1 }) },
    { re: /^Top 5 GP\s+Cash/, key: 1, go: (r) => r ? SP.gp({ gp: r, cash: 1 }) : SP.cash({}) },
    { re: /^연도별 수익/, card: 1, go: () => SP.yr({}) },
    { re: /^월별 수익/, card: 1, go: () => Object.assign(SP.cash({}), { g0: "m" }) },
    { re: /^헤지펀드 등 시딩손익 요약/, go: (r, c) => SP.hf({ row: r, col: c }) },
    { re: /^\d{4}년 주요 마케팅 펀드/, hdr: 2, key: 2, go: (r, c) => SP.mk({ fd: r && !ALL.test(nb(r)) ? r : "", grp: /^주요/.test(nb(r)) ? "주요" : /^기타/.test(nb(r)) ? "기타" : "합계", col: c }) },
  ];
  // 구역: 제목 칸의 병합 폭 = 묶음 폭, 아래로는 겹치는 다음 제목 전까지
  function a3Zones(A) {
    const cov = new Map(), Z = [];
    A.cells.forEach((x) => { const [r, c, t, , cs, rs] = x; for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) cov.set((r + i) + ":" + (c + j), x); });
    A.cells.forEach(([r, c, t, , cs]) => { const s = String(t || "").trim(); const rc = s && DR.find((x) => x.re.test(s)); if (rc && !Z.some((z) => z.rc === rc)) { const g = s.split(/\s{2,}/); Z.push({ r, c, c1: c + cs, rc, t: g[0] + (g[1] && g[1].length <= 12 ? " · " + g[1] : "") }); } });
    Z.forEach((z) => { const n = Z.filter((o) => o.r > z.r && o.c < z.c1 && o.c1 > z.c).sort((a, b) => a.r - b.r)[0]; z.r1 = n ? n.r : A.rh.length; });
    const txt = (r, c) => { const x = cov.get(r + ":" + c); return x ? String(x[2] || "").trim() : ""; };
    return { Z, txt, at: (r, c) => Z.find((z) => r >= z.r && r < z.r1 && c >= z.c && c < z.c1) };
  }
  let ddState = null, DRILL = false;
  function drillAt(r, c, A) {
    const Q = a3Zones(A), z = Q.at(r, c); if (!z) return;
    const hr = z.r + (z.rc.hdr || 1), kc = z.c + (z.rc.key || 0);
    const row = z.rc.card || r <= hr ? "" : Q.txt(r, kc), col = z.rc.card || r < hr ? "" : Q.txt(hr, c);
    let val = z.rc.card ? Q.txt(z.r + 1, z.c) : (r > z.r ? Q.txt(r, c) : ""), cl = col;
    if (z.rc.key === 1 && r > hr && (c <= kc || pnum(val) == null)) {   // Top 5: 순위·이름 칸 → 같은 행 맨 오른쪽 값
      for (let j = z.c1 - 1; j > c; j--) { const t = Q.txt(r, j); if (pnum(t) != null) { val = t; cl = Q.txt(hr, j); break; } }
    }
    if (z.rc.hdr === 2) val = val.replace(/\s*\(\d+\)\s*$/, "").replace(/^[·\-]$/, "");
    let sp; try { sp = z.rc.go(row, cl); } catch (e) { sp = null; }
    if (!sp) return;
    ddState = { z: z.t, row, col: cl === row || z.rc.key === 1 ? "" : cl, val: (val === row ? "" : val), sp, g: sp.g0 || (sp.mOnly ? "m" : "d"), p: "", cum: false, pick: "" };
    ddOpen();
  }
  // ── 정리 화면 숫자 → 근거 서랍(사용자 요청 2026-12-21 '2단계' 11번: 근거 서랍이 한눈에(A3) 칸에서만 열려 휴대폰에서는 못 쓰던 것) ──
  //   요약(대시보드(Demo)) 정리 화면에서 한눈에 묶음 제목 규칙(DR)과 이름이 같은 지표 카드·차트 막대·순위 막대·표 숫자 칸만. 엑셀 원본이 없는 달(D.partial)은 없음.
  const drNorm = (t) => String(t || "").replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  const drRule = (t) => { const x = String(t || "").trim(); return x ? DR.find((r) => r.re.test(x) || r.re.test(drNorm(x))) || null : null; };
  const drGo = (rc, r, c) => { try { return rc.go(r, c); } catch (e) { return null; } };
  const barRule = (b) => { const rc = b.rank && drRule(b.title); return rc && rc.key === 1 ? rc : null; };
  const tblRule = (b) => { const rc = drRule(b.title); return rc && !rc.card && !rc.key ? rc : null; };
  const chartRule = (b) => { const t = drNorm(b.title); if (/^월별 수익/.test(t)) return "mo"; if (/^연도별 수익/.test(t)) return "yr"; const rc = drRule(b.title); return rc && !rc.card && !rc.key ? rc : null; };
  const yOf = (c) => String(c || "").replace(/년$/, "");
  function chartCan(b, i, j) {   // 그 칸·계열에 근거가 있나(말풍선 단추용 — 계산 없이)
    const k = chartRule(b), sn = (b.series[j] || {}).n || "", v = (b.series[j] || { v: [] }).v[i];
    if (!k || !v) return false;
    if (k === "mo") return /^\d{1,2}월$/.test(String(b.cats[i]));
    if (k === "yr") return !/발생/.test(sn) || !!tblY("mon", yOf(b.cats[i]));
    return true;
  }
  function drillOpen(z, row, col, val, sp, pick, g) {   // pick 이 있으면 엑셀 값(val)은 그 기간의 값 — 그 기간 행 합과 견줌(pv)
    if (!sp) return false;
    ddState = { z, row: row || "", col: col || "", val: val || "", sp, g: g || sp.g0 || (sp.mOnly ? "m" : "d"), p: "", cum: false, pick: pick || "", pv: pick || "" };
    ddOpen(); return true;
  }
  function chartOpen(b, i, j) {
    const k = chartRule(b), cat = String(b.cats[i]), sn = (b.series[j] || {}).n || "", z = drNorm(b.title).replace(/\s+(Cash|발생)$/, "");
    if (!chartCan(b, i, j)) return false;
    const v = (b.series[j] || { v: [] }).v[i], val = typeof v === "number" ? fmt(v, b.f || "n1") + (/^억원/.test(b.sub || "") ? "억" : "") : "";
    if (k === "mo") { const m = /^(\d{1,2})월$/.exec(cat), mk = `${YR()}-${String(+m[1]).padStart(2, "0")}`;
      return drillOpen(z, sn, cat, val, /발생/.test(sn) ? SP.mon({}) : SP.cash({}), mk, "m"); }
    if (k === "yr") { const y = yOf(cat);
      if (/발생/.test(sn)) return drillOpen(z, sn, cat, val, SP.mon({ y }), "", "m");
      return tblY("cash", y) ? drillOpen(z, sn, cat, val, SP.cash({ y }), "", "m") : drillOpen(z, sn, cat, val, SP.yr({ y }), "", "cat"); }
    const yc = /^\d{4}(년)?$/.test(cat), r = yc ? sn : cat, c = yc ? yOf(cat) : sn;   // 가로축이 연도면 계열 = 행(자산군), 아니면 가로축 = 행
    return drillOpen(z, r, c, val, drGo(k, r, c));
  }
  function wireKpis(id, b) {
    const el = document.getElementById(id); if (!el) return;
    $$(".kc", el).forEach((c, i) => { const k = b.items[i], rc = k && drRule(k.l); if (!rc || !rc.card) return;
      const go = () => drillOpen(drNorm(k.l), "", "", typeof k.v === "number" ? (k.v === 0 && k.u ? "0" : fmt(k.v, k.f || "n0")) + (k.u || "") : String(k.v ?? ""), drGo(rc, "", ""));
      c.classList.add("dz-dk"); c.tabIndex = 0; c.setAttribute("role", "button"); c.title = "누르면 근거(원본 행)";
      const l = $(".kc-l", c); if (l && !$(".kc-go", l)) l.insertAdjacentHTML("beforeend", `<span class="kc-go" aria-hidden="true">근거</span>`);
      c.onclick = (e) => { if (e.target.closest("a,button,select,input")) return; go(); };
      c.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
    });
  }
  function wireDrillBars(el, b, items, tsum) {   // 순위 막대 줄(이름 단추 = 기관 상세는 그대로) → 그 운용사·기관의 근거, 합계 줄 → 전체
    const rc = barRule(b); if (!rc) return;
    const z = drNorm(b.title), u = /억원/.test(b.sub || "") ? "억" : "";
    const rows = $$(".hb-r", el), body = rows.filter((r) => !r.classList.contains("hb-f"));
    const wire = (r, row, v) => { r.classList.add("hb-dr"); r.tabIndex = 0; r.setAttribute("role", "button"); r.title = `${row || "합계"} — 누르면 근거(원본 행)`;
      const go = () => drillOpen(z, row, "", v == null ? "" : fmt(v, b.f) + u, drGo(rc, row, ""));
      r.onclick = (e) => { if (e.target.closest("a,button,select,input")) return; go(); };
      r.onkeydown = (e) => { if (e.target !== r) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; };
    body.forEach((r, i) => { const x = items[i]; if (x) wire(r, x.l, x.v); });
    const f = rows.find((r) => r.classList.contains("hb-f")); if (f) wire(f, "", tsum);
  }
  function wireDrillTable(body, b) {   // 요약 표(자산군별 종합·RFI/RFP·시딩 현황·헤지펀드 요약) 숫자 칸 → 행 이름 × 열 이름의 근거(한눈에 칸과 같은 규칙)
    const rc = tblRule(b), t = $("table.dt", body); if (!rc || !t) return;
    const ths = $$("thead th", t), byK = Object.fromEntries(b.cols.map((c) => [c.k, c])), byI = new Map(allRows(b).map((r) => [r._i, r])), k0 = b.cols[0].k;
    $$("tbody tr.r:not(.ex)", t).forEach((tr) => {
      const r = byI.get(+tr.dataset.i); if (!r) return;
      [...tr.cells].forEach((td, ci) => { const c = byK[(ths[ci] || {}).dataset ? ths[ci].dataset.k : ""], v = c && r.c[c.k];
        if (!c || ci === 0 || !isNum(c) || v == null || v === "") return;
        td.classList.add("dz-drill"); td.tabIndex = 0; td.title = `${r.c[k0]} · ${c.l} — 누르면 근거(원본 행)`;
        const go = () => drillOpen(drNorm(b.title), String(r.c[k0] ?? ""), c.l, typeof v === "number" ? fmt(v, c.f, r.c) : String(v), drGo(rc, String(r.c[k0] ?? ""), c.l));
        td.onclick = (e) => { e.stopPropagation(); go(); };
        td.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
      });
    });
  }
  function bucket(d, g) {
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(d || "")); if (!m) return "기타";
    const [, y, mo, da] = m;
    if (g === "m" || !da) return g === "q" ? `${y} Q${Math.ceil(+mo / 3)}` : `${y}-${mo}`;
    if (g === "q") return `${y} Q${Math.ceil(+mo / 3)}`;
    if (g === "w") { const t = new Date(`${y}-${mo}-${da}T00:00:00`); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")} 주`; }
    return `${y}-${mo}-${da}`;
  }
  function ddRows() {
    const S = ddState, sp = S.sp;
    return sp.rows.filter((x) => !S.p || String(x.d || "").startsWith(S.p)).filter((x) => !S.pick || bucket(x.d, S.g) === S.pick);
  }
  function ddChart() {
    const S = ddState, sp = S.sp, H = 210, pl = 46, pb = 34, pt = 12;
    const W = Math.max(300, Math.round(Math.min(window.innerWidth || 820, 820) - ((window.innerWidth || 820) <= 760 ? 38 : 52)));   // 서랍 폭 그대로(글자가 늘거나 눌리지 않게)
    let cats;
    if (sp.cats && (!sp.rows.some((x) => x.d) || S.g === "cat")) cats = sp.cats.map((x) => ({ k: x.l, v: x.v, n: x.n }));
    else {
      const m = new Map();
      sp.rows.filter((x) => !S.p || String(x.d || "").startsWith(S.p)).forEach((x) => { const k = bucket(x.d, S.g); m.set(k, (m.get(k) || 0) + (x.v || 0)); });
      cats = [...m.entries()].sort((a, b) => (a[0] === "기타") - (b[0] === "기타") || a[0].localeCompare(b[0])).map(([k, v]) => ({ k, v }));
    }
    if (!cats.length) return `<div class="dd-none">${sp.rows.length ? "차트로 볼 날짜·값이 없습니다." : "아직 내역이 없습니다."}</div>`;
    let run = 0; const cumv = cats.map((x) => (run += x.v));
    const vals = cats.map((x) => x.v).concat(S.cum ? cumv : []), mx = Math.max(0, ...vals), mn = Math.min(0, ...vals), span = mx - mn || 1;
    const y = (v) => pt + (H - pt - pb) * (mx - v) / span, bw = (W - pl - 8) / cats.length;
    const tick = [mx, (mx + mn) / 2, mn].map((v) => `<line class="gl" x1="${pl}" x2="${W - 4}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${pl - 4}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${h(num(v, Math.abs(span) < 10 ? 1 : 0))}</text>`).join("");
    const oneY = new Set(cats.map((x) => String(x.k).slice(0, 4))).size === 1;
    const xl = (k) => { const m = /^(\d{4})-(\d{2})$/.exec(k); return m ? (oneY ? `${+m[2]}월` : `${m[1].slice(2)}.${m[2]}`) : k.replace(/^\d{4}-/, "").replace(/ 주$/, ""); };
    const lw = Math.max(...cats.map((x) => [...xl(x.k)].reduce((a, c) => a + (c > "\u1100" ? 11 : 6.4), 0))) + 10, step = Math.max(Math.ceil(cats.length / 12), S.g === "cat" ? 1 : Math.ceil(lw / bw));   // 좁은 화면에서 날짜 글자가 겹치지 않게
    const bars = cats.map((x, i) => { const w = Math.max(1, Math.min(bw * 0.76, 64)), x0 = pl + i * bw + (bw - w) / 2, y0 = y(Math.max(0, x.v)), hh = Math.abs(y(x.v) - y(0));
      const lab = i % step === 0 ? `<text class="xl" x="${(x0 + w / 2).toFixed(1)}" y="${H - pb + 14}" text-anchor="middle">${h(xl(x.k))}</text>${x.n ? `<text class="xn" x="${(x0 + w / 2).toFixed(1)}" y="${H - pb + 27}" text-anchor="middle">${x.n}회</text>` : ""}` : "";
      return `<g class="dd-b${S.pick === x.k || (S.g === "cat" && sp.hl && sp.hl === x.k) ? " on" : ""}${x.v < 0 ? " neg" : ""}" data-k="${h(x.k)}"><rect x="${pl + i * bw}" y="${pt}" width="${bw}" height="${H - pt - pb}" class="hit"/><rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0.5, hh).toFixed(1)}" rx="2"/><title>${h(x.k)} · ${h(num(x.v, S.g === "cat" && sp.catU ? 1 : sp.dg))} ${h(S.g === "cat" && sp.catU || sp.unit)}${x.n ? ` · 로드쇼 ${x.n}회` : ""}${S.cum ? ` · 누적 ${h(num(cumv[i], sp.dg))}` : ""}</title>${lab}</g>`; }).join("");
    const line = S.cum ? `<polyline class="dd-cum" points="${cumv.map((v, i) => `${(pl + i * bw + bw / 2).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>` : "";
    return `<svg class="dd-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="근거 차트">${tick}<line class="ax" x1="${pl}" x2="${W - 4}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>${bars}${line}</svg>`;
  }
  // 근거 표 정렬(사용자 요청 2026-12-11): 기본 = 날짜 오름차순(1월이 위 → 12월이 아래). 머리글을 누르면 그 열로 정렬, 다시 누르면 반대로.
  //   날짜·글자 열은 처음 누르면 오름차순, 금액·건수 열은 큰 것부터. 빈 칸은 늘 맨 아래, 같으면 날짜순.
  const ddCmp = (a, b) => typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "ko", { numeric: true });
  const ddEmpty = (v) => v == null || v === "";
  function ddSorted(R0) {
    const S = ddState, sp = S.sp;
    const dk = (sp.cols.find((c) => R0.some((x) => x.d && String(x.c[c.k] ?? "") === String(x.d))) || {}).k || "";
    const so = S.sort || { k: dk, d: 1 }, val = (x) => (!so.k || so.k === dk ? x.d : x.c[so.k]);
    const R = R0.map((x, i) => [x, i]).sort(([a, i], [b, j]) => {
      const va = val(a), vb = val(b), ea = ddEmpty(va), eb = ddEmpty(vb);
      if (ea || eb) return ea - eb || i - j;
      return so.d * ddCmp(va, vb) || String(a.d || "").localeCompare(String(b.d || "")) || i - j;
    }).map(([x]) => x);
    return { R, so };
  }
  function ddTable() {
    const S = ddState, sp = S.sp, R0 = ddRows();
    const { R, so } = ddSorted(R0);
    if (!sp.cols || !sp.cols.length || !R.length) return !sp.rows.length && !sp.cats ? "" : `<div class="dd-none">${sp.rows.length ? "고른 기간에 해당하는 행이 없습니다." : "건별 근거 행이 없습니다(위 막대가 원본 표 값)."}</div>`;
    const tot = R.reduce((a, x) => a + (x.v || 0), 0), cols = cyCols(sp.cols, R.map((x) => x.c));
    const th = (c) => { const on = so.k === c.k;
      return `<th class="srt${isNum(c) ? " n" : ""}${on ? " on" : ""}" data-k="${h(c.k)}" tabindex="0" aria-sort="${on ? (so.d > 0 ? "ascending" : "descending") : "none"}" title="누르면 정렬">${h(c.l)}<i aria-hidden="true">${on ? (so.d > 0 ? "▲" : "▼") : "↕"}</i></th>`; };
    return `<div class="dd-tw"><table class="dd-t"><thead><tr>${cols.map(th).join("")}</tr></thead>
      <tbody>${R.map((x) => `<tr>${cols.map((c) => `<td${isNum(c) ? ' class="n"' : String(x.c[c.k] ?? "").length > 14 ? ' class="tx"' : ""}>${cell(c, x.c) || ""}</td>`).join("")}</tr>`).join("")}</tbody>
      <tfoot><tr><td colspan="${cols.length}">${R.length}건${S.pick ? ` · ${h(S.pick)}` : ""}${sp.sumOff ? "" : ` · 합계 <b>${h(num(tot, sp.dg))} ${h(sp.unit)}</b>`}</td></tr></tfoot></table></div>`;
  }
  function ddOpen() {
    let el = $("#dd");
    if (!el) { el = document.createElement("div"); el.id = "dd"; el.className = "dd-wrap"; document.body.appendChild(el); }
    const S = ddState, sp = S.sp, hasD = sp.rows.some((x) => /^\d{4}-\d{2}/.test(String(x.d || ""))), hasDay = sp.rows.some((x) => /^\d{4}-\d{2}-\d{2}/.test(String(x.d || "")));
    const pv = S.pv && S.pick === S.pv, vt = S.pv && !pv ? "" : S.val;   // 차트 막대에서 열면 엑셀 값 = 그 기간 값(그 기간을 풀면 견주지 않음)
    const sum = pv ? sp.rows.filter((x) => bucket(x.d, S.g) === S.pick).reduce((a, x) => a + (x.v || 0), 0) : sp.tot != null ? sp.tot : sp.rows.reduce((a, x) => a + (x.v || 0), 0), xv = pnum(vt), tol = 0.5 * Math.pow(10, -pdig(vt)) + 1e-9;
    const unitEq = !/조원|억|건|개|%/.test(vt) || /억|건|개/.test(vt);
    const ok = xv == null ? null : (Math.abs(sum - xv) <= tol || (/조원/.test(vt) && D.fx && Math.abs(sum * D.fx.usd / 1e6 - xv) <= tol));
    const months = [...new Set(sp.rows.map((x) => String(x.d || "").slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort();
    const G = [["d", "일자별", hasDay], ["w", "주별", hasDay], ["m", "월별", hasD], ["q", "분기별", hasD], ["cat", sp.catT || "원본 표", !!sp.cats]].filter((x) => x[2]);
    if (!G.some((x) => x[0] === S.g)) S.g = G.length ? G[0][0] : "cat";
    el.innerHTML = `<div class="dd-back" data-x="1"></div><aside class="dd" role="dialog" aria-modal="true" aria-labelledby="ddT">
      <header class="dd-h"><div><h3 id="ddT">${h([S.row, S.col].filter(Boolean).join(" · ") || "전체")}</h3><div class="lu-dgp">${h(S.z)} 근거</div></div><button type="button" class="btn sm" data-x="1">닫기</button></header>
      <div class="dd-sum">${vt ? `<div><small>엑셀 칸${pv ? ` · ${h(S.pick)}` : ""}</small><b>${h(vt)}</b></div>` : ""}<div><small>근거 합계${pv ? ` · ${h(S.pick)}` : ""}</small><b>${sum == null || isNaN(sum) ? "-" : `${h(num(sum, sp.dg))} ${h(sp.unit)}`}</b>${/조원/.test(vt) && D.fx ? `<small> ≈ ${h(num(sum * D.fx.usd / 1e6, 2))}조원</small>` : ""}</div>
        ${ok == null || !unitEq && !/조원/.test(vt) ? "" : `<span class="dd-ok ${ok ? "y" : sp.soft ? "s" : "n"}">${ok ? "엑셀 값과 일치" : `${sp.soft ? "기준 차이" : "차이"} ${h(num(sum - xv, Math.max(1, pdig(vt))))}`}</span>`}</div>
      <p class="dd-how"><b>근거</b> ${h(sp.src)} · ${h(sp.how)}</p>
      ${sp.kv ? `<dl class="dd-kv">${sp.kv.map(([k, v]) => `<div><dt>${h(k)}</dt><dd>${h(v == null || v === "" ? "-" : v)}</dd></div>`).join("")}</dl>` : ""}
      <div class="dd-ctl">${G.length > 1 ? `<label>보기 <select id="ddG">${G.map(([k, l]) => `<option value="${k}"${S.g === k ? " selected" : ""}>${h(l)}</option>`).join("")}</select></label>` : G.length ? `<span class="ro">${h(G[0][1])}</span>` : ""}
        ${months.length > 1 && S.g !== "cat" ? `<label>기간 <select id="ddP"><option value="">전체</option>${months.map((m) => `<option${S.p === m ? " selected" : ""}>${m}</option>`).join("")}</select></label>` : ""}
        ${S.g !== "cat" && G.length ? `<label class="dd-ck"><input type="checkbox" id="ddC"${S.cum ? " checked" : ""}> 누적</label>` : ""}
        ${S.pick ? `<button type="button" class="btn sm" id="ddU">${h(S.pick)} 선택 해제</button>` : `${S.g === "cat" ? ((sp.cats || []).some((x) => x.n) ? `<span class="ro dd-tip">막대 아래 = 로드쇼 횟수</span>` : "") : `<span class="ro dd-tip">막대를 누르면 그 기간만 표에</span>`}`}</div>
      <div class="dd-ch">${ddChart()}</div>
      ${ddTable()}
      ${sp.note ? `<p class="dd-note">${h(sp.note)}</p>` : ""}</aside>`;
    el.hidden = false; document.body.classList.add("dd-on-body");
    if (!(history.state && history.state.dd)) { try { history.pushState({ dd: 1 }, "", location.hash); } catch (e) {} }
    $$("[data-x]", el).forEach((b) => b.onclick = () => ddClose());
    const g = $("#ddG", el); if (g) g.onchange = () => { S.g = g.value; S.pick = ""; ddOpen(); };
    const p = $("#ddP", el); if (p) p.onchange = () => { S.p = p.value; S.pick = ""; ddOpen(); };
    const cc = $("#ddC", el); if (cc) cc.onchange = () => { S.cum = cc.checked; ddOpen(); };
    const u = $("#ddU", el); if (u) u.onclick = () => { S.pick = ""; ddOpen(); };
    const wireSort = () => $$(".dd-t th.srt", el).forEach((t) => {   // 표만 다시 그려 서랍 스크롤은 그대로
      const go = () => {
        const k = t.dataset.k, c = S.sp.cols.find((x) => x.k === k), cur = ddSorted(ddRows()).so;
        S.sort = { k, d: cur.k === k ? -cur.d : isNum(c) ? -1 : 1 };
        const tw = $(".dd-tw", el); if (!tw) return;
        tw.outerHTML = ddTable(); wireSort();
        const nt = $(`.dd-t th[data-k="${CSS.escape(k)}"]`, el); if (nt) nt.focus({ preventScroll: true });
      };
      t.onclick = go; t.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
    });
    wireSort();
    $$(".dd-b", el).forEach((b) => b.onclick = () => { if (S.g === "cat") return; S.pick = S.pick === b.dataset.k ? "" : b.dataset.k; ddOpen(); });
    const x = $(".dd-h .btn", el); if (x && !el.dataset.f) { el.dataset.f = 1; x.focus(); }
  }
  function ddClose(fromPop) {
    const el = $("#dd"); if (!el || el.hidden) return;
    el.hidden = true; el.innerHTML = ""; delete el.dataset.f; document.body.classList.remove("dd-on-body"); ddState = null;
    if (!fromPop && history.state && history.state.dd) { try { history.back(); } catch (e) {} }
  }
  addEventListener("popstate", () => { const el = $("#dd"); if (el && !el.hidden) ddClose(true); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") { const el = $("#dd"); if (el && !el.hidden) ddClose(); } });

  function paintA3(s, host) {
    const A = s.a3, X0 = [0], Y0 = [0];
    const edge = (c) => !A.cells.some((x) => x[1] <= c && x[1] + x[4] > c && (x[2] || x[4] > 1));   // 엑셀의 맨 왼쪽·오른쪽 빈 열은 빼서 쪽 머리줄과 왼쪽 끝을 맞춘다
    A.cols.forEach((w, c) => X0.push(X0[X0.length - 1] + ((c === 0 || c === A.cols.length - 1) && edge(c) ? 0 : w))); A.rh.forEach((v) => Y0.push(Y0[Y0.length - 1] + v));
    const W = X0[X0.length - 1]; let H = Y0[Y0.length - 1], cut = 0;
    const byId = {}; walk(s.view || [], (b) => { if (b.id && b.t === "col") byId[b.id] = b; });
    const nc = A.cols.length, full = new Set();
    A.cells.forEach(([r, c, t, , cs, rs]) => { if (t) for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) full.add((r + a) + ":" + (c + b)); });
    const zKey = "kbnote-a3z2", saved = LS.get(zKey, null), ZQ = a3Zones(A);
    // 제목 띠 = 맨 위부터 이어지는 노랑 채우기 칸들
    let BAND = null;
    A.cells.forEach(([r, c, , k, cs, rs]) => { if (!isBand(k)) return;
      if (!BAND) BAND = { r0: r, c0: c, r1: r + rs - 1, c1: c + cs - 1 };
      else { BAND.r0 = Math.min(BAND.r0, r); BAND.c0 = Math.min(BAND.c0, c); BAND.r1 = Math.max(BAND.r1, r + rs - 1); BAND.c1 = Math.max(BAND.c1, c + cs - 1); } });
    if (BAND && BAND.r0 > 1) BAND = null;
    // 맨 위 띠(로고·제목·기준일·환율)는 쪽 머리줄과 같은 말이라 전체 화면에서만 보인다(2026-12-24, 사용자: '중복되는것들은 다 없애줘')
    const Yall = Y0.slice(), Hall = H, isFull = () => document.fullscreenElement === wrap;
    const geo = () => {
      cut = 0; if (BAND && !isFull()) { cut = BAND.r1 + 1; while (cut < A.rh.length && !A.cells.some((x) => x[2] && x[0] === cut)) cut++; }
      Yall.forEach((v, i) => { Y0[i] = Math.max(0, v - Yall[cut]); }); H = Hall - Yall[cut];
    };
    const rowOn = new Set();   // 글자가 하나라도 있는 구역 줄 — 다 빈 줄에는 선을 긋지 않는다
    A.cells.forEach(([r, c, t]) => { const q = t && String(t).trim() && ZQ.at(r, c); if (q) rowOn.add(q.r + ":" + q.c + ":" + r); });
    // 깔끔하게(사용자 요청 2026-12-16: '연회색 모서리·사각형이 밤티'): 세로 테두리 대신 구역(묶음 제목 아래 칸들) 사이를 띄우고,
    // 지표 카드 구역은 테두리 없이. 지표 값 칸(kv)은 기준 달을 바꾸면 숫자가 굴러가고, 오른쪽에 전월 말 대비.
    const GB = ZQ.Z.filter((z) => z.c > 0).map((z) => ({ c: z.c, r0: z.r, r1: z.r1 }));
    const gut = (r0, r1, c0, c1) => { let a = 0, b = 0; GB.forEach((q) => { if (r0 < q.r1 && r1 > q.r0) { if (c0 === q.c) a = 1; if (c1 === q.c) b = 1; } }); return [a, b]; };
    const KV = new Map(), KC = kpiCtx(DEMO);
    let kb = null; walk(s.view || [], (b) => { if (!kb && b.t === "kpis") kb = b; });
    ZQ.Z.forEach((z) => {
      if (!z.rc.card) return;
      const cell = A.cells.find((x) => x[0] === z.r + 1 && x[1] >= z.c && x[1] < z.c1 && String(x[2] || "").trim()); if (!cell || !NUMRE.test(String(cell[2]).trim())) return;
      const k = kb && kb.items.find((it) => it.l === ZQ.txt(z.r, z.c)), dl = k && KC ? kDelta(k, KC.get(kb, k.l)) : null;
      KV.set(cell[0] + ":" + cell[1], { cell, dl });
    });
    const inCard = (r, c) => { const z = ZQ.at(r, c); return !!(z && z.rc.card); };
    host.innerHTML = `
      <div class="sh-tools a3tools"><div class="sh-zoom" role="group" aria-label="확대"><button type="button" class="btn sm" id="zOut" aria-label="축소">−</button><span id="zLab">100%</span><button type="button" class="btn sm" id="zIn" aria-label="확대">+</button><button type="button" class="btn sm" id="zFit">화면 맞춤</button>${document.fullscreenEnabled ? `<button type="button" class="btn sm" id="zFull" aria-label="전체 화면">전체 화면</button>` : ""}</div></div>
      <div class="a3wrap" id="a3wrap"><div class="a3" id="a3"></div></div>`;
    const wrap = $("#a3wrap"), cv = $("#a3"), slot = $("#dzTools"), tl = $(".a3tools", host);
    if (slot && tl) { slot.textContent = ""; slot.appendChild(tl); }   // 확대 단추는 보기 전환 줄 오른쪽에 — 표가 그만큼 위로
    // 화면 맞춤 = 가로·세로를 따로 늘려 화면을 꽉 채운다(사용자 요청 2026-11-23). 휴대폰은 폭 맞춤(두 손가락 확대)
    const fitS = () => {
      const fx = Math.max(0.15, (wrap.clientWidth - 2) / W);
      if (document.fullscreenElement === wrap) { const fy = (wrap.clientHeight - 2) / H; return mob() && fy < fx * 0.6 ? [fx, fx] : [fx, Math.max(fx * 0.45, Math.min(fx * 1.6, fy))]; }
      if (mob()) return [fx, fx];
      const top = Math.max(wrap.getBoundingClientRect().top, 0), fy = (window.innerHeight - top - 14) / H;
      return [fx, Math.max(0.45, Math.min(fx * 1.6, fy))];
    };
    let sx = 1, sy = 1;
    const draw = () => {
      const X = X0.map((v) => v * sx), Y = Y0.map((v) => v * sy), fz = Math.min(sx, sy * 1.1);
      const box = (r0, c0, r1, c1) => `left:${X[c0].toFixed(1)}px;top:${Y[r0].toFixed(1)}px;width:${(X[c1] - X[c0]).toFixed(1)}px;height:${(Y[r1] - Y[r0]).toFixed(1)}px`;
      const G = Math.max(2.5, 6 * sx);   // 구역 사이 반쪽 여백(px)
      const cbox = (r0, c0, r1, c1) => { const [a, b] = gut(r0, r1, c0, c1), l = X[c0] + a * G, w = X[c1] - b * G - l;
        return `left:${l.toFixed(1)}px;top:${Y[r0].toFixed(1)}px;width:${Math.max(0, w).toFixed(1)}px;height:${(Y[r1] - Y[r0]).toFixed(1)}px`; };
      let out = "";
      // 맨 위 제목 띠(엑셀 노랑 채우기) = 흰 바탕 + KB증권 로고 + 진한 밑줄(사용자 요청 2026-12-14: '대시보드 디자인 너무 투박해')
      if (BAND && !cut) out += `<div class="a3hd" style="${box(BAND.r0, BAND.c0, BAND.r1 + 1, BAND.c1 + 1)}"></div>`;
      A.cells.forEach(([r, c, t, k, cs, rs, sz, va, wr]) => {
        if (r < cut) return;
        const zq = t ? null : ZQ.at(r, c), mt = zq && rs === 1 && !rowOn.has(zq.r + ":" + zq.c + ":" + r);
        const st = D.styles[k] || [], al = st[4], nm = t && NUMRE.test(t.trim());
        const band = isBand(k), neg = nm && /^-\s*[\d.]/.test(t.trim());
        const ja = al === "center" ? "center" : (al === "right" || (nm && al !== "left")) ? "flex-end" : "flex-start";
        const ai = va === "t" ? "flex-start" : va === "b" ? "flex-end" : "center";
        const two = band && ja === "flex-end" && t && t.includes("|");   // 띠 오른쪽 '기준일 | 환율' = 두 줄, 자리는 제목 띠 전체 높이의 가운데
        const fs0 = Math.max(sz, MINPT) * 4 / 3 * fz, fs = Math.round((two ? Math.min(fs0, 9 * 4 / 3 * fz) : fs0) * 10) / 10;   // 엑셀에서 6~8pt 로 줄인 글자도 읽히게
        let spill = 0;
        if (t && !wr && rs === 1 && ja !== "center") {
          if (ja === "flex-start") { let e = c + cs; while (e < nc && !full.has(r + ":" + e)) e++; spill = X[e] - X[c + cs]; }
          else { let e = c - 1; while (e >= 0 && !full.has(r + ":" + e)) e--; spill = X[c] - X[e + 1]; }
        }
        const sp = spill > 2 ? ` style="max-width:${(X[c + cs] - X[c] + spill - 6).toFixed(1)}px"` : "";
        const logo = band && t && /^KB\s*증권$/.test(t.trim());
        const cls = `a3c s${k}${wr ? " w" : ""}${spill > 2 ? " sp" : ""}${isNoBg(k) ? " nb" : ""}${a3Title(k) && t ? " ttl" : ""}${t && !D.partial && ZQ.at(r, c) ? " dd-c" : ""}${band ? " band" + (ja === "flex-end" ? " meta" : "") : ""}${neg ? " neg" : ""}${mt ? " mt" : ""}${logo ? " logo" : ""}${inCard(r, c) ? " cz" : ""}${KV.has(r + ":" + c) ? " kv" : ""}`;
        // 띠 오른쪽 '기준일 … | 환율 …' 은 두 줄로(기준일 / 환율)
        const meta = band && ja === "flex-end" && t && t.includes("|");
        const inner = !t ? "" : logo ? `<svg class="a3logo" viewBox="0 0 2040 490" role="img" aria-label="KB증권"><use href="#kblogo"/></svg>`
          : meta ? `<span>${h(t.slice(0, t.indexOf("|")).trim())}<br>${h(t.slice(t.indexOf("|") + 1).trim())}</span>` : `<span${sp}>${(a3Title(k) ? h(t).replace(/^(.*?\S) {2,}(\S.*)$/, "$1<small>$2</small>") : h(t)).replace(/\n/g, "<br>")}</span>`;   // 묶음 제목 뒤 단위(빈칸 셋 뒤)는 옅은 작은 글자
        out += `<div class="${cls}" data-r="${r}" data-c="${c}" style="${meta ? cbox(BAND.r0, c, BAND.r1 + 1, c + cs) : cbox(r, c, r + rs, c + cs)};justify-content:${ja};align-items:${meta ? "center" : ai};font-size:${fs}px${al === "center" ? ";text-align:center" : ""}"${t ? ` title="${h(t)}"` : ""}>${inner}</div>`;
      });
      // 지표 값 오른쪽 = 전월 말 대비(전월 보관본이 있을 때)
      const dfs = Math.round(9.5 * 4 / 3 * fz * 10) / 10;   // 다른 칸처럼 화면 배율 그대로(휴대폰에서 겹치지 않게)
      KV.forEach(({ cell, dl }) => { if (!dl) return; const [r, c, , , cs, rs] = cell;
        out += `<div class="a3dl${dl.s < 0 ? " dn" : dl.s > 0 ? " up" : ""}" style="${cbox(r, c, r + rs, c + cs)};font-size:${dfs}px" title="${h(KC.tag)} 대비"><span><b>${h(dl.t)}</b><small>${h(KC.tag)} 대비</small></span></div>`; });
      (A.bars || []).forEach((b) => {
        const p = Math.max(0, Math.min(1, b.p || 0));
        out += `<div class="a3bar" style="${cbox(b.r, b.c0, b.r + 1, b.c1 + 1)}"><i style="width:${(p * 100).toFixed(1)}%"></i></div>`;
      });
      const mounts = [];
      (A.charts || []).forEach((c, i) => {
        const b = byId[c.ref]; if (!b) return;
        const [ro, co, ro2, co2] = c.o || [0, 0, 0, 0];
        let l = X[c.c0] + co * sx, w = X[c.c1] + co2 * sx - l;
        const t = Y[c.r0] + ro * sy, hh = Y[c.r1] + ro2 * sy - t;
        GB.forEach((q) => { if (!(c.r0 < q.r1 && c.r1 >= q.r0)) return; const bx = X[q.c];   // 구역 사이 여백만큼 비켜서
          if (Math.abs(l - bx) < G) { w -= bx + G - l; l = bx + G; } else if (bx > l + 10 && bx - G < l + w) w = bx - G - l; });
        const id = "a3ch" + i;
        out += `<div class="a3ch${D.partial ? "" : " dd-c"}" id="${id}" data-r="${c.r0}" data-c="${c.c0}" style="left:${l.toFixed(1)}px;top:${t.toFixed(1)}px;width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px"><div class="chslot"></div></div>`;
        mounts.push(() => {
          const el = document.getElementById(id); if (!el) return;
          const one = Object.assign({}, b, { title: "" });
          const slot = $(".chslot", el), k = Math.max(0.2, fz);
          slot.style.zoom = k;
          slot.innerHTML = colChart(one, (w - 8) / k, (hh - 4) / k - (one.series.length > 1 ? 22 : 0));
        });
      });
      cv.style.width = (W * sx).toFixed(1) + "px"; cv.style.height = (H * sy).toFixed(1) + "px";
      cv.innerHTML = out;
      mounts.forEach((fn) => fn());
      // 칸에 다 안 들어가는 글자는 엑셀 '셀에 맞춤'처럼 줄이되 70% 아래로는 줄이지 않는다(점처럼 작은 글자가 투박해 보였음, 2026-12-14).
      // 더 줄여야 하면 칸 높이가 되는 곳은 두 줄로, 아니면 70% + 말줄임(…, 칸에 대면 전체 글자)
      const cz = parseFloat(getComputedStyle(cv).zoom) || 1;
      $$(".a3c > span", cv).forEach((sp) => {
        const d = sp.parentElement; if (d.classList.contains("w")) return;
        const avail = sp.style.maxWidth ? parseFloat(sp.style.maxWidth) : d.clientWidth - 6;
        const sw = Math.max(sp.scrollWidth, sp.getBoundingClientRect().width / cz);
        if (sw <= avail - 0.5) return;
        const f = parseFloat(d.style.fontSize) || 14, k = (avail - 1.5) / sw, meta = d.classList.contains("meta");
        if (k >= (meta ? 0.6 : 0.7)) { d.style.fontSize = (f * k).toFixed(1) + "px"; return; }
        if (!meta && !sp.style.maxWidth && d.clientHeight >= f * 1.85) {   // 두 줄(0.82 × 줄 높이 1.12 × 2)
          d.classList.add("w2"); d.style.fontSize = (f * 0.82).toFixed(1) + "px";
          const fits = () => sp.scrollHeight <= d.clientHeight + 1 && sp.scrollWidth <= avail + 0.5;
          if (fits()) return;
          d.classList.add("w2b"); if (fits()) return;   // 띄어쓰기 없는 말(기타(혼합자산))은 글자 사이에서
          d.classList.remove("w2", "w2b");
        }
        d.style.fontSize = (f * (meta ? 0.6 : 0.7)).toFixed(1) + "px";
      });
    };
    // 확대 = 화면 맞춤 위에 곱하는 배율(100% = 화면 맞춤). 두 손가락·두 번 누르기는 CSS zoom 으로 바로
    let z = 1;
    const setZ = (v, keep) => {
      z = Math.max(0.5, Math.min(4, Math.round(v * 100) / 100));
      cv.style.zoom = z; $("#zLab").textContent = Math.round(z * 100) + "%";
      if (keep) LS.set(zKey, z); else if (keep === false) LS.set(zKey, null);
    };
    let fitW = 0;
    const refit = () => { geo(); fitW = wrap.clientWidth; [sx, sy] = fitS(); draw(); };
    $("#zIn").onclick = () => setZ(z + 0.1, true); $("#zOut").onclick = () => setZ(z - 0.1, true); $("#zFit").onclick = () => { setZ(1, false); refit(); };
    const fb = $("#zFull");
    if (fb) {
      fb.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else wrap.requestFullscreen().catch(() => {}); };
      wrap.onfullscreenchange = () => { fb.textContent = document.fullscreenElement ? "전체 화면 닫기" : "전체 화면"; setTimeout(refit, 60); };
    }
    refit(); setZ(saved != null ? saved : 1);
    a3View = { fit: () => { refit(); } };
    if (window.ResizeObserver) {   // 윈도우: 화면 맞춤 뒤 페이지 세로 스크롤바가 생기면 칸 폭이 17px 줄어 오른쪽이 잘렸음(2026-12-14)
      const ro = new ResizeObserver(() => { if (!wrap.isConnected) { ro.disconnect(); return; } if (Math.abs(wrap.clientWidth - fitW) >= 1) refit(); });
      ro.observe(wrap);
    }
    let ddT = 0;
    cv.addEventListener("click", (e) => {
      const el = e.target.closest(".dd-c"); if (!el) return;
      const r = +el.dataset.r, c = +el.dataset.c;
      clearTimeout(ddT); ddT = setTimeout(() => drillAt(r, c, A), matchMedia("(pointer:coarse)").matches ? 320 : 0);
    });
    cv.addEventListener("dblclick", () => clearTimeout(ddT));
    wrap.addEventListener("touchstart", (e) => { if (e.touches.length > 1) clearTimeout(ddT); }, { passive: true });
    const zoomAt = (nz, mx, my) => {
      const cx = (wrap.scrollLeft + mx) / z, cy = (wrap.scrollTop + my) / z;
      setZ(nz, true); wrap.scrollLeft = cx * z - mx; wrap.scrollTop = cy * z - my;
    };
    let p0 = null, lastTap = 0;
    const dist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const mid = (e) => { const r = wrap.getBoundingClientRect(); return [(e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top]; };
    wrap.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) { p0 = { d: dist(e), z }; e.preventDefault(); return; }
      if (e.touches.length === 1) {
        const now = Date.now();
        if (now - lastTap < 300) {
          e.preventDefault(); const r = wrap.getBoundingClientRect(), t = e.touches[0];
          clearTimeout(ddT); if (z < 1.5) zoomAt(2.4, t.clientX - r.left, t.clientY - r.top); else setZ(1, false);
          lastTap = 0; return;
        }
        lastTap = now;
      }
    }, { passive: false });
    wrap.addEventListener("touchmove", (e) => { if (p0 && e.touches.length === 2) { e.preventDefault(); const [mx, my] = mid(e); zoomAt(p0.z * dist(e) / p0.d, mx, my); } }, { passive: false });
    wrap.addEventListener("touchend", (e) => { if (e.touches.length < 2) p0 = null; });
  }
  let a3View = null;

  // ── 엑셀 원본(서식 그대로의 격자) ──────────────────────
  let styleEl = null;
  function buildStyles() {
    const css = [];
    (D.styles || []).forEach(([bg, fc, b, i, al, bd], k) => {
      const r = [];
      if (/^#[0-9A-F]{6}$/i.test(bg) && bg.toUpperCase() !== "#FFFFFF") r.push(`background:${bg}`);
      if (/^#[0-9A-F]{6}$/i.test(fc) && fc.toUpperCase() !== "#000000") r.push(`color:${fc}`);
      if (b) r.push("font-weight:700"); if (i) r.push("font-style:italic");
      if (/^(left|right|center)$/.test(al)) r.push(`text-align:${al}`);
      const sides = ["top", "bottom", "left", "right"];
      String(bd || "0000").split("").forEach((w, j) => { if (+w) r.push(`border-${sides[j]}:${w}px solid #222`); });
      if (r.length) css.push(`.xs td.s${k}{${r.join(";")}}`);
      const q = a3Css(bg, fc, b, i, al, bd);
      if (q) css.push(`.a3 .a3c.s${k}{${q}}`);
    });
    if (!styleEl) { styleEl = document.createElement("style"); document.head.appendChild(styleEl); }
    styleEl.textContent = css.join("\n");
  }
  // 한눈에(A3) 서식(사용자 요청 2026-11-23: 검정 실선이 투박 → 앱 톤으로): 테두리는 옅은 선(굵은 선은 회색 강조), 채우기는 앱 색으로 바꿔 다크 모드에서도
  // 2026-12-14 다시 다듬음(사용자: '대시보드 디자인 너무 투박해'): 노랑 제목 띠 → 흰 바탕(+로고·밑줄), 합계 노랑은 옅게 + 위 회색 줄, 머리글 글자는 흐리게
  const A3BG = { "#FFBB00": "transparent", "#FFBC00": "transparent", "#FFC000": "transparent", "#F1F3F6": "transparent", "#F2F2F2": "transparent", "#D9D9D9": "transparent",
    "#FFFBE6": "var(--a3-sum)", "#FFF2CC": "var(--a3-sum)", "#FFE8A3": "var(--a3-sum2)", "#DCD7CE": "var(--a3-rs2)", "#CFDDF7": "var(--a3-rs3)", "#EDEDED": "transparent", "#FFFEF8": "transparent", "#FFFFFF": "transparent" };
  const BANDBG = /^#(FFBB00|FFBC00|FFC000)$/, HEADBG = /^#(F1F3F6|F2F2F2|D9D9D9)$/, MINPT = 8.5;
  const isBand = (k) => { const st = D.styles[k]; return !!st && BANDBG.test(String(st[0] || "").toUpperCase()); };
  const A3FG = /^#(2E3440|1A1A1A|3F4654|000000|222222|262626|333333)$/, A3MU = /^#(6E7480|8C8C8C|7F7F7F|808080|595959|A6A6A6|767171)$/;
  function a3Css(bg, fc, b, i, al, bd) {
    const r = [], B = String(bg || "").toUpperCase(), F = String(fc || "").toUpperCase();
    const band = BANDBG.test(B), head = HEADBG.test(B);
    if (/^#[0-9A-F]{6}$/.test(B)) r.push(`background:${A3BG[B] || `color-mix(in srgb, ${B} 40%, var(--panel))`}`);
    if (band) r.push("color:var(--fg)");
    else if (head) r.push("color:var(--muted)");
    else if (B === "#CFDDF7") r.push("color:var(--v1t)");   // 진한 노랑 바탕 = 다크에서도 어두운 글자
    else if (B === "#EDEDED") r.push("color:var(--muted)");
    else if (/^#[0-9A-F]{6}$/.test(F)) r.push(`color:${A3FG.test(F) ? "var(--fg)" : A3MU.test(F) ? "var(--muted)" : F === "#B8860B" ? "var(--rank)" : F === "#C00000" ? "var(--neg)" : `color-mix(in srgb, ${F} 80%, var(--fg))`}`);
    if (b) r.push(head ? "font-weight:600" : "font-weight:700"); if (i) r.push("font-style:italic");
    // 2026-12-16 깔끔하게(사용자: '연회색 모서리·사각형이 밤티'): 세로 줄은 모두 빼고(구역 사이는 여백), 머리글은 바탕 없이 아래 한 줄,
    // 묶음 제목 위 줄도 뺀다. 가로 줄은 아주 옅게, 굵은 줄(합계 위)만 회색
    const ttl = !!b && al === "left" && String(bd || "")[0] > "0" && (!B || B === "#FFFFFF") && !A3MU.test(F);
    if (head) { r.push("border-bottom:1px solid var(--a3-hl)"); return r.join(";"); }
    String(bd || "0000").split("").forEach((w, j) => { if (+w && j < 2 && !(ttl && j === 0)) r.push(`border-${j ? "bottom" : "top"}:${+w >= 2 ? "1px solid var(--rule)" : "1px solid var(--a3-ln)"}`); });
    return r.join(";");
  }
  // 묶음 제목 칸(굵게·왼쪽·위 테두리·채우기 없음·진한 글자) → 앞에 노랑 막대
  const a3Title = (k) => { const st = D.styles[k]; if (!st) return false; const [bg, fc, b, , al, bd] = st;
    return !!b && al === "left" && String(bd || "")[0] > "0" && (!bg || String(bg).toUpperCase() === "#FFFFFF") && !A3MU.test(String(fc || "").toUpperCase()); };
  const NUMRE = /^[-+(]?\s*[₩$€]?\s*[\d,]+(\.\d+)?\s*%?\)?$|^[\d,]+(\.\d+)?\s*(조원|억원|억|원|건|%)$/;
  const isNoBg = (k) => { const st = D.styles[k]; return !st || !st[0] || st[0].toUpperCase() === "#FFFFFF"; };

  // ── 엑셀 원본의 칸 주소·수식(사용자 요청 2026-12-14: '셀을 누르거나 F2 → 수식, 진짜 엑셀처럼') ──
  // 시트의 xl(scripts/dash_formulas.py): r·c = 격자 행·열의 엑셀 번호(이어지는 구간), u = 서로 다른 수식,
  // f = 격자 행 → [열, u 번호, …]. 수식 속 «행,열» = 그 칸에서 떨어진 칸 수(상대)·'$n' 고정·빈칸 = 열·행 전체 → decode 로 A1 꼴.
  const colL = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; };
  function xlOf(s) {
    if (!s || !s.xl) return null;
    if (s._xl !== undefined) return s._xl;
    const x = s.xl, runs = (a) => { const o = []; (a || []).forEach(([v, n]) => { for (let i = 0; i < n; i++) o.push(v + i); }); return o; };
    const R = runs(x.r), C = runs(x.c), F = new Map();
    if (R.length !== s.rows.length || C.length !== s.cols.length) return (s._xl = null);   // 격자와 어긋나면 주소·수식 없이
    Object.keys(x.f || {}).forEach((g) => { const a = x.f[g]; for (let i = 0; i + 1 < a.length; i += 2) F.set(g + ":" + a[i], a[i + 1]); });
    return (s._xl = { R, C, F, U: x.u || [] });
  }
  const XP = "«(\\$?-?\\d*),(\\$?-?\\d*)»";
  const XREF = new RegExp(`((?:'(?:[^']|'')+'|[^\\s'!(),;=<>&+\\-*/^{}"«»:%]+)!)?${XP}(?::${XP})?`, "g");
  const pTxt = (p) => (p.col == null ? "" : (p.ac ? "$" : "") + colL(p.col)) + (p.row == null ? "" : (p.ar ? "$" : "") + p.row);
  // 칸(격자 r, c)의 수식 → [{t: 글자}, {t, ref: {sh(시트, 없으면 같은 시트), a, b(범위 끝)}, k(색 번호)}] · 수식이 없으면 null
  function fSegs(xl, r, c) {
    const i = xl ? xl.F.get(r + ":" + c) : undefined;
    if (i == null || xl.U[i] == null || xl.R[r] == null || xl.C[c] == null) return null;
    const enc = xl.U[i], R = xl.R[r], C = xl.C[c], out = [], ks = new Map();
    const pt = (rr, cc) => ({ row: rr === "" ? null : rr[0] === "$" ? +rr.slice(1) : R + +rr, col: cc === "" ? null : cc[0] === "$" ? +cc.slice(1) : C + +cc, ar: rr[0] === "$", ac: cc[0] === "$" });
    let last = 0, m;
    XREF.lastIndex = 0;
    while ((m = XREF.exec(enc))) {
      if (m.index > last) out.push({ t: enc.slice(last, m.index) });
      const a = pt(m[2], m[3]), b = m[4] != null ? pt(m[4], m[5]) : null;
      const sh = m[1] ? m[1].slice(0, -1).replace(/^'(.*)'$/, "$1").replace(/''/g, "'") : "";
      const t = (m[1] || "") + pTxt(a) + (b ? ":" + pTxt(b) : "");
      if (!ks.has(t)) ks.set(t, ks.size % 8);
      out.push({ t, ref: { sh, a, b }, k: ks.get(t) });
      last = XREF.lastIndex;
    }
    if (last < enc.length) out.push({ t: enc.slice(last) });
    return out;
  }
  const fText = (segs) => segs.map((g) => g.t).join("");
  const fHtml = (segs, col) => segs.map((g, i) => (g.ref && col ? `<span class="xr k${g.k}" data-i="${i}" title="이 칸으로 이동">${h(g.t)}</span>` : h(g.t))).join("");
  let showFx = false, xBack = [], pendingCell = null;   // 수식 표시(Ctrl+`) · 참조로 옮기기 전 칸들 · 다른 시트로 옮길 때 고를 칸
  const pageOf = (name) => (name === DEMO && hasView(sheetBy(DEMO)) ? SUM : name);   // 대시보드 시트 = 요약 쪽

  function paintGrid(s, host) {
    const key = "kbnote-dz:" + s.name;
    const xl = xlOf(s);
    // 수식 정보가 없을 때 안내(F2·두 번 누르기·입력줄) — 파일 전체에 없는지, 이 시트만 칸 자리 대조에 실패했는지
    const NOFX = D.sheets.some((x) => x.xl) ? "이 시트는 수식 정보를 붙이지 못했습니다(대시보드를 다시 뽑으면 보임)" : "이 대시보드 파일에는 수식 정보가 없습니다(대시보드를 다시 올리면 보임)";
    const hw = xl ? Math.max(30, Math.round(14 + 7.5 * String(Math.max(...xl.R, 1)).length)) : 0;   // 행 번호 칸 폭
    const total = s.cols.reduce((a, b) => a + b, 0) + hw;
    const saved = LS.get(key, null);
    const freeze = LS.get("kbnote-dzfreeze", true);
    const pc = !mob();
    host.innerHTML = `
      <div class="sh-tools">
        <div class="sh-find"><input type="search" id="shq" placeholder="이 시트에서 찾기" aria-label="이 시트에서 찾기"><span class="sh-n" id="shn"></span>
          <button type="button" class="btn sm" id="shPrev" aria-label="이전 찾기">▲</button><button type="button" class="btn sm" id="shNext" aria-label="다음 찾기">▼</button></div>
        <div class="sh-zoom" role="group" aria-label="확대"><button type="button" class="btn sm" id="zOut" aria-label="축소">−</button><span id="zLab">100%</span><button type="button" class="btn sm" id="zIn" aria-label="확대">+</button><button type="button" class="btn sm" id="zFit">화면 맞춤</button></div>
        ${s.hdr ? `<label class="sh-fz"><input type="checkbox" id="shFz" ${freeze ? "checked" : ""}> 머리글 고정</label>` : ""}
        ${xl && xl.F.size ? `<label class="sh-fz" title="칸에 값 대신 수식 (Ctrl+\`)"><input type="checkbox" id="shFx" ${showFx ? "checked" : ""}> 수식 표시</label>` : ""}
      </div>
      <div class="fbar" id="fbar">
        <div class="fb-row">
          <input class="fb-nm" id="fbNm" value="" placeholder="—" aria-label="이름 상자 — 칸 주소(예: D12)를 넣고 Enter" autocomplete="off" spellcheck="false"${xl ? "" : " disabled"}>
          <span class="fb-fx" aria-hidden="true">fx</span>
          <div class="fb-v" id="fbV" aria-live="polite"></div>
          <div class="fb-b" id="fbB"></div>
          <button type="button" class="fb-ex" id="fbEx" aria-label="수식 입력줄 펼치기" aria-expanded="false" hidden>⌄</button>
        </div>
      </div>
      <div class="xwrap" id="xwrap" tabindex="0" aria-label="${h(s.short)} 표 — 방향키로 칸 이동, F2 수식 참조 표시"><table class="xs" id="xs"></table></div>`;
    const wrap = $("#xwrap"), tbl = $("#xs"), fbar = $("#fbar"), nm = $("#fbNm"), fv = $("#fbV"), ex = $("#fbEx"), subEl = $("#fbB");
    const view = gridView = { s, tds: [], hits: [], hi: -1, z: 1, sel: null, edit: false, segs: null, top: 0 };
    const cellAt = new Map(), nr = s.rows.length, nc = s.cols.length;
    let want = { r: 0, c: 0 };
    const fitZ = () => Math.max(0.35, Math.min(1.6, (wrap.clientWidth - 4) / total));
    let z = saved != null ? saved : (fitZ() >= (mob() ? 0.7 : 0.8) ? Math.min(1, fitZ()) : (mob() ? 0.8 : 1));
    const setZ = (v, keep) => {
      z = Math.max(0.35, Math.min(2, Math.round(v * 100) / 100)); view.z = z;
      tbl.style.setProperty("--z", z); wrap.style.setProperty("--z", z);
      const cl = tbl.querySelectorAll("col"), k0 = xl ? 1 : 0;
      if (xl && cl[0]) cl[0].style.width = (hw * z).toFixed(1) + "px";
      s.cols.forEach((w, i) => { if (cl[i + k0]) cl[i + k0].style.width = (w * z).toFixed(1) + "px"; });
      fill();
      $("#zLab").textContent = Math.round(z * 100) + "%";
      if (keep !== false) LS.set(key, z);
      requestAnimationFrame(() => { sticky(); size(); redraw(); });
    };
    $("#zIn").onclick = () => setZ(z + 0.1); $("#zOut").onclick = () => setZ(z - 0.1); $("#zFit").onclick = () => setZ(fitZ());
    const sticky = () => {
      const on = s.hdr && (!$("#shFz") || $("#shFz").checked), hs = s.hs || 0;
      const rows = tbl.tBodies[0] ? tbl.tBodies[0].rows : [];
      let top = tbl.tHead ? tbl.tHead.getBoundingClientRect().height : 0;
      for (let i = 0; i < Math.min(rows.length, s.hdr || 0); i++) {
        const fz = on && i >= hs; rows[i].classList.toggle("fz", fz);
        for (const td of rows[i].cells) td.style.top = fz ? top + "px" : "";
        if (fz) top += rows[i].getBoundingClientRect().height;
      }
      view.top = top;
    };
    if ($("#shFz")) $("#shFz").onchange = (e) => { LS.set("kbnote-dzfreeze", e.target.checked); sticky(); };
    const size = () => {
      const r = wrap.getBoundingClientRect(), bottom = mob() ? 78 : 14;
      wrap.style.maxHeight = Math.max(320, window.innerHeight - Math.max(r.top, 0) - bottom) + "px";
    };
    view.size = size; view.sticky = sticky; view.redraw = () => { fill(); redraw(); };
    // 표가 틀보다 좁으면 오른쪽을 빈 열(엑셀처럼 K, L …)로 채운다 — 머리 칸 + 줄마다 빈칸 하나(세로 격자선은 배경)
    const FW = 64; let fillN = -1;
    function fill() {
      const room = wrap.clientWidth - total * z;
      const n = room > 1 ? Math.ceil(room / (FW * z)) : 0;
      const lastW = n ? room - (n - 1) * FW * z : 0;
      tbl.style.width = (total * z + (n ? room : 0)).toFixed(1) + "px";
      if (n !== fillN) {
        tbl.querySelectorAll(".xfc, .xfh, .xfill").forEach((x) => x.parentNode.removeChild(x));
        fillN = n;
        if (n) {
          const cg = tbl.querySelector("colgroup"), hr = tbl.tHead && xl ? tbl.tHead.rows[0] : null, last = xl ? xl.C[xl.C.length - 1] : 0;
          for (let i = 0; i < n; i++) {
            const c = document.createElement("col"); c.className = "xfc"; cg.appendChild(c);
            if (hr) { const th = document.createElement("th"); th.className = "xch xfh"; th.textContent = colL(last + 1 + i); hr.appendChild(th); }
          }
          for (const tr of tbl.tBodies[0].rows) { const td = document.createElement("td"); td.className = "xfill"; td.colSpan = n; td.setAttribute("aria-hidden", "true"); tr.appendChild(td); }
        }
      }
      tbl.querySelectorAll(".xfc").forEach((c, i, a) => { c.style.width = (i === a.length - 1 ? lastW : FW * z).toFixed(1) + "px"; });
    }

    // 격자 그리기(수식 표시를 바꾸면 다시) — 칸마다 data-r·data-c = 격자 자리
    function draw() {
      const keep = view.sel ? [+view.sel.dataset.r, +view.sel.dataset.c] : null;
      tbl.innerHTML = gridHtml(s, showFx); fillN = -1;
      view.tds = Array.from(tbl.querySelectorAll("td[data-t]"));
      cellAt.clear();
      view.tds.forEach((td) => { const r0 = +td.dataset.r, c0 = +td.dataset.c; for (let a = 0; a < td.rowSpan; a++) for (let b = 0; b < td.colSpan; b++) cellAt.set((r0 + a) + ":" + (c0 + b), td); });
      view.sel = null; view.hits = []; view.hi = -1;
      if (q && q.value.trim()) find(true);
      fill();
      if (keep) select(cellAt.get(keep[0] + ":" + keep[1]), { focus: false, want: false });
    }
    const q = $("#shq"), cnt = $("#shn");
    let t = 0;
    q.oninput = () => { clearTimeout(t); t = setTimeout(() => find(), 160); };
    q.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); } };
    $("#shNext").onclick = () => step(1); $("#shPrev").onclick = () => step(-1);
    function find(quiet) {
      view.hits.forEach((td) => td.classList.remove("hit", "cur")); view.hits = []; view.hi = -1;
      const w = q.value.trim().toLowerCase();
      if (!w) { cnt.textContent = ""; return; }
      const ws = w.split(/\s+/);
      view.hits = view.tds.filter((td) => {
        let x = td.dataset.t + " " + (td.dataset.n || "");
        if (showFx && td.classList.contains("fx")) { const g = fSegs(xl, +td.dataset.r, +td.dataset.c); if (g) x += " " + fText(g); }
        x = x.toLowerCase(); return ws.every((k) => x.includes(k));
      });
      view.hits.forEach((td) => td.classList.add("hit"));
      cnt.textContent = view.hits.length ? `${view.hits.length}건` : "없음";
      if (view.hits.length && !quiet) step(1);
    }
    function step(d) {
      if (!view.hits.length) return;
      if (view.hi >= 0) view.hits[view.hi].classList.remove("cur");
      view.hi = (view.hi + d + view.hits.length) % view.hits.length;
      const td = view.hits[view.hi]; td.classList.add("cur");
      cnt.textContent = `${view.hi + 1}/${view.hits.length}`;
      const wr = wrap.getBoundingClientRect(), r = td.getBoundingClientRect();
      wrap.scrollBy({ left: r.left - wr.left - wr.width / 2 + r.width / 2, top: r.top - wr.top - wr.height / 2 + r.height / 2, behavior: "smooth" });
      select(td, { focus: false });
    }

    // ── 칸 고르기 · 수식 입력줄 ──
    const addr = (r, c) => (xl && xl.R[r] != null && xl.C[c] != null ? colL(xl.C[c]) + xl.R[r] : "");
    let onH = [];
    function heads(td) {
      onH.forEach((x) => x.classList.remove("on")); onH = [];
      if (!xl || !td || !tbl.tHead) return;
      const r0 = +td.dataset.r, c0 = +td.dataset.c, hc = tbl.tHead.rows[0].cells, br = tbl.tBodies[0].rows, w = +(td.dataset.w || 1);
      for (let b = 0; b < w; b++) if (hc[c0 + b + 1]) onH.push(hc[c0 + b + 1]);
      for (let a = 0; a < td.rowSpan; a++) if (br[r0 + a] && br[r0 + a].cells[0].tagName === "TH") onH.push(br[r0 + a].cells[0]);
      onH.forEach((x) => x.classList.add("on"));
    }
    function select(td, o = {}) {
      if (!td) return;
      if (view.sel) view.sel.classList.remove("pick");
      view.sel = td; td.classList.add("pick");
      if (o.want !== false) want = { r: o.r != null ? o.r : +td.dataset.r, c: o.c != null ? o.c : +td.dataset.c };
      heads(td); bar(); redraw();
      if (o.reveal) reveal(td);
      if (o.focus !== false) wrap.focus({ preventScroll: true });
    }
    function bar() {
      const td = view.sel;
      fbar.classList.remove("open"); ex.setAttribute("aria-expanded", "false");
      if (!td) { nm.value = ""; view.segs = null; fv.classList.remove("isf");
        fv.innerHTML = `<span class="fb-h">${!xl ? `칸을 누르면 값이 보입니다 (${NOFX})` : pc ? "칸을 누르면 주소·수식 · F2(두 번 누르기) 참조 칸 표시 · 방향키 이동 · Ctrl+` 수식 표시" : "칸을 누르면 주소와 수식이 보입니다"}</span>`; sub(); return; }
      const r = +td.dataset.r, c = +td.dataset.c;
      nm.value = addr(r, c);
      view.segs = fSegs(xl, r, c);
      fv.classList.toggle("isf", !!view.segs);
      fv.innerHTML = view.segs ? fHtml(view.segs, view.edit) : h(td.dataset.t);
      sub();
      requestAnimationFrame(() => { ex.hidden = !(fv.scrollWidth > fv.clientWidth + 1); });
    }
    function sub() {   // 수식 입력줄 오른쪽 단추: 돌아가기(참조로 옮긴 뒤) · 참조 보기(F2)
      const td = view.sel, b = [];
      if (xBack.length) { const x = xBack[xBack.length - 1]; b.push(`<button type="button" class="btn sm" id="fbBack" title="참조로 옮기기 전 칸으로">↩ ${h(x.n === s.name ? x.a : (sheetBy(x.n) ? sheetBy(x.n).short : x.n) + " " + x.a)}</button>`); }
      if (td && view.segs) b.push(`<button type="button" class="btn sm fb-f2" id="fbF2" aria-pressed="${view.edit}" title="${pc ? "F2 · 칸을 두 번 눌러도 됨 · Esc 닫기" : "참조한 칸을 색 상자로"}">참조 보기${pc ? " F2" : ""}</button>`);
      if (td && !xl) b.push(`<span class="fb-no">수식 정보 없음</span>`);
      subEl.innerHTML = b.join(""); subEl.hidden = !b.length;
      const bb = $("#fbBack"), f2 = $("#fbF2");
      if (bb) bb.onclick = back;
      if (f2) f2.onclick = () => { setEdit(!view.edit); wrap.focus({ preventScroll: true }); };
    }
    ex.onclick = () => { const o = fbar.classList.toggle("open"); ex.setAttribute("aria-expanded", String(o)); };
    // 이름 상자: 'D12' 또는 '시트!D12' → 그 칸으로(엑셀처럼)
    nm.onfocus = () => nm.select();
    nm.onkeydown = (e) => {
      if (e.key === "Escape") { e.preventDefault(); nm.value = view.sel ? addr(+view.sel.dataset.r, +view.sel.dataset.c) : ""; wrap.focus(); return; }
      if (e.key !== "Enter") return;
      e.preventDefault();
      const m = nm.value.trim().replace(/\$/g, "").match(/^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?([A-Za-z]{1,3})(\d{1,7})$/);
      if (!m) { nm.value = view.sel ? addr(+view.sel.dataset.r, +view.sel.dataset.c) : ""; return; }
      const sh = (m[1] || m[2] || "").replace(/''/g, "'"), cc = m[3].toUpperCase().split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
      goRef({ sh, a: { row: +m[4], col: cc }, b: null }, true);
    };

    // ── F2: 칸 안에 수식 · 참조 칸을 색 상자로(엑셀처럼). 읽기 전용 ──
    function setEdit(on) {
      view.edit = !!on && !!view.sel;
      fbar.classList.toggle("edit", view.edit);
      bar(); redraw();
      if (view.edit && view.sel) reveal(view.sel);
    }
    const rectIn = (el) => { const w = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
      return { x: r.left - w.left + wrap.scrollLeft - wrap.clientLeft, y: r.top - w.top + wrap.scrollTop - wrap.clientTop, w: r.width, h: r.height }; };
    const place = (el, rc) => { el.style.left = rc.x + "px"; el.style.top = rc.y + "px"; el.style.width = rc.w + "px"; el.style.height = rc.h + "px"; };
    // 엑셀 행·열 → 격자 자리(숨긴 행·열이면 그다음 보이는 칸)
    const gIdx = (arr, v, up) => { if (v == null) return up ? arr.length - 1 : 0; let i = arr.findIndex((x) => x >= v); if (i < 0) return up ? arr.length - 1 : -1; if (up && arr[i] > v) i -= 1; return i; };
    function refBox(ref) {
      const a = ref.a, b = ref.b || ref.a;
      const r1 = Math.min(a.row ?? 0, b.row ?? 0) || null, r2 = Math.max(a.row ?? 0, b.row ?? 0) || null;
      const c1 = Math.min(a.col ?? 0, b.col ?? 0) || null, c2 = Math.max(a.col ?? 0, b.col ?? 0) || null;
      const g1 = gIdx(xl.R, a.row == null ? null : r1, false), g2 = gIdx(xl.R, a.row == null ? null : r2, true);
      const k1 = gIdx(xl.C, a.col == null ? null : c1, false), k2 = gIdx(xl.C, a.col == null ? null : c2, true);
      if (g1 < 0 || k1 < 0 || g2 < g1 || k2 < k1) return null;
      const t1 = cellAt.get(g1 + ":" + k1), t2 = cellAt.get(g2 + ":" + k2);
      if (!t1 || !t2) return null;
      const p = rectIn(t1), q2 = rectIn(t2);
      return { x: p.x, y: p.y, w: q2.x + q2.w - p.x, h: q2.y + q2.h - p.y };
    }
    function redraw() {
      $$(".xedit, .xbox, .xnote", wrap).forEach((x) => x.remove());
      const td = view.sel;
      if (!td || !td.isConnected) return;
      if (td.dataset.n && !view.edit) {   // 메모 = 칸 옆 말풍선(엑셀 메모처럼)
        const rc = rectIn(td), m = document.createElement("div");
        m.className = "xnote"; m.innerHTML = `<b>메모</b>${h(td.dataset.n)}`;
        const room = wrap.scrollLeft + wrap.clientWidth - (rc.x + rc.w) - 12;
        m.style.top = rc.y + "px";
        if (room >= 200) m.style.left = rc.x + rc.w + 6 + "px"; else { m.style.left = Math.max(wrap.scrollLeft + 4, rc.x) + "px"; m.style.top = rc.y + rc.h + 4 + "px"; }
        wrap.appendChild(m);
      }
      if (!view.edit) return;
      const segs = view.segs, rc = rectIn(td);
      if (segs && xl) segs.forEach((g) => {
        if (!g.ref || (g.ref.sh && g.ref.sh !== s.name)) return;
        const bx = refBox(g.ref); if (!bx) return;
        const d = document.createElement("div"); d.className = `xbox k${g.k}`; place(d, bx); wrap.appendChild(d);
      });
      const ed = document.createElement("div");
      ed.className = "xedit"; ed.innerHTML = segs ? fHtml(segs, true) : h(td.dataset.t);
      ed.style.left = rc.x + "px"; ed.style.top = rc.y + "px"; ed.style.minWidth = rc.w + "px"; ed.style.minHeight = rc.h + "px";
      ed.style.maxWidth = Math.max(rc.w, wrap.clientWidth - (rc.x - wrap.scrollLeft) - 10) + "px";
      wrap.appendChild(ed);
    }
    function reveal(td) {
      const wr = wrap.getBoundingClientRect(), r = td.getBoundingClientRect(), tr = td.parentElement;
      const top = wr.top + wrap.clientTop + (tr.classList.contains("fz") ? 0 : view.top), left = wr.left + wrap.clientLeft + hw * z;
      const bottom = wr.top + wrap.clientTop + wrap.clientHeight, right = wr.left + wrap.clientLeft + wrap.clientWidth;
      if (!tr.classList.contains("fz")) { if (r.top < top) wrap.scrollTop -= top - r.top; else if (r.bottom > bottom) wrap.scrollTop += Math.min(r.bottom - bottom, r.top - top); }
      if (r.left < left) wrap.scrollLeft -= left - r.left; else if (r.right > right) wrap.scrollLeft += Math.min(r.right - right, r.left - left);
      redraw();
    }

    // ── 참조로 옮기기 · 돌아가기 ──
    function goRef(ref, typed) {
      const here = view.sel ? { n: s.name, p: sel, r: +view.sel.dataset.r, c: +view.sel.dataset.c, a: addr(+view.sel.dataset.r, +view.sel.dataset.c) } : null;
      const a = ref.a, b = ref.b || ref.a;
      const row = Math.min(a.row ?? 1, b.row ?? 1), col = Math.min(a.col ?? 1, b.col ?? 1);
      if (!ref.sh || ref.sh === s.name) {
        const g = gIdx(xl.R, row, false), k = gIdx(xl.C, col, false);
        if (g < 0 || k < 0) { note(`${typed ? "그 칸" : "참조한 칸"}은 이 화면에 없습니다(엑셀에서 숨긴 칸).`); return; }
        if (here && !typed) push(here);
        jump(g, k);
        return;
      }
      const t = sheetBy(ref.sh);
      if (!t || !(t.rows && t.rows.length)) { note(`'${ref.sh}' 시트는 앱에 없습니다(엑셀에서만 보는 시트).`); return; }
      if (here) push(here);
      pendingCell = { row, col, edit: view.edit };
      const pk = pageOf(t.name); mode[pk] = "g"; go(pk);
    }
    const push = (x) => { const l = xBack[xBack.length - 1]; if (!l || l.n !== x.n || l.r !== x.r || l.c !== x.c) xBack.push(x); if (xBack.length > 30) xBack.shift(); };
    function back() {
      const x = xBack.pop(); if (!x) return;
      if (x.n === s.name) { jump(x.r, x.c); return; }
      if (!sheetBy(x.n)) { sub(); return; }
      pendingCell = { g: x.r, k: x.c, edit: view.edit }; mode[x.p] = "g"; go(x.p);
    }
    const note = (m) => { if (typeof window.toast === "function") window.toast(m); };

    // ── 방향키 이동(엑셀처럼: Enter 아래·Tab 오른쪽·Ctrl+방향키 데이터 끝·Home·Ctrl+Home/End·PgUp/PgDn) ──
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    function jump(r, c, keep) {
      r = clamp(r, 0, nr - 1); c = clamp(c, 0, nc - 1);
      const td = cellAt.get(r + ":" + c); if (!td) return;
      select(td, { reveal: true, r: keep === "h" ? want.r : (keep === "v" ? r : null), c: keep === "v" ? want.c : (keep === "h" ? c : null) });
    }
    function move(dr, dc) {
      const td = view.sel, r0 = +td.dataset.r, c0 = +td.dataset.c;
      let r = dr ? (dr > 0 ? r0 + td.rowSpan - 1 + dr : r0 + dr) : want.r;
      let c = dc ? (dc > 0 ? c0 + td.colSpan - 1 + dc : c0 + dc) : want.c;
      if (r < 0 || r >= nr || c < 0 || c >= nc) { r = clamp(r, 0, nr - 1); c = clamp(c, 0, nc - 1); }
      jump(r, c, dr ? "v" : "h");
    }
    function edge(dr, dc) {
      const td = view.sel, r0 = +td.dataset.r, c0 = +td.dataset.c;
      let r = dr > 0 ? r0 + td.rowSpan - 1 : dr < 0 ? r0 : want.r, c = dc > 0 ? c0 + td.colSpan - 1 : dc < 0 ? c0 : want.c;
      // 글자가 넘쳐 덮은 빈칸은 빈칸(엑셀처럼) — 칸의 제 폭(data-w, 병합)까지만 값 칸
      const full = (y, x) => { const e = cellAt.get(y + ":" + x); return !!e && x - +e.dataset.c < +(e.dataset.w || 1) && (e.dataset.t !== "" || e.classList.contains("fx")); };
      const ok = (y, x) => y >= 0 && y < nr && x >= 0 && x < nc;
      if (!ok(r + dr, c + dc)) return;
      if (full(r, c) && full(r + dr, c + dc)) { while (ok(r + dr, c + dc) && full(r + dr, c + dc)) { r += dr; c += dc; } }
      else { r += dr; c += dc; while (ok(r + dr, c + dc) && !full(r, c)) { r += dr; c += dc; } }
      jump(r, c, dr ? "v" : "h");
    }
    wrap.addEventListener("keydown", (e) => {
      if (e.target !== wrap) return;
      const k = e.key, ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && (e.code === "Backquote" || k === "`") && $("#shFx")) { e.preventDefault(); $("#shFx").click(); return; }
      if (!view.sel) {
        if (/^(Arrow\w+|Tab|Enter|Home|F2|PageDown|PageUp)$/.test(k)) { e.preventDefault(); const f = view.tds[0]; if (f) select(f, { reveal: true }); }
        return;
      }
      if (k === "F2") { e.preventDefault(); if (!xl) { note(`수식을 볼 수 없습니다 — ${NOFX}`); return; } setEdit(!view.edit); return; }
      if (k === "Escape") { if (view.edit) { e.preventDefault(); e.stopPropagation(); setEdit(false); } return; }
      if (ctrl && k === "[") { e.preventDefault(); const g = view.segs && view.segs.find((x) => x.ref); if (g) goRef(g.ref); return; }
      if (ctrl && (k === "c" || k === "C") && !String(window.getSelection() || "")) {
        e.preventDefault();
        const txt = view.edit && view.segs ? fText(view.segs) : view.sel.dataset.t;
        if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => note(view.edit && view.segs ? "수식을 복사했습니다" : "값을 복사했습니다"), () => {});
        return;
      }
      const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
      if (mv) { e.preventDefault(); if (ctrl) edge(mv[0], mv[1]); else move(mv[0], mv[1]); return; }
      if (k === "Tab") { e.preventDefault(); if (view.edit) setEdit(false); move(0, e.shiftKey ? -1 : 1); return; }
      if (k === "Enter") { e.preventDefault(); if (view.edit) setEdit(false); move(e.shiftKey ? -1 : 1, 0); return; }
      if (k === "Home") { e.preventDefault(); jump(ctrl ? 0 : want.r, 0); return; }
      if (k === "End" && ctrl) { e.preventDefault(); jump(nr - 1, nc - 1); return; }
      if (k === "PageDown" || k === "PageUp") { e.preventDefault(); move((k === "PageDown" ? 1 : -1) * Math.max(1, Math.floor((wrap.clientHeight - view.top) / (21 * z)) - 1), 0); }
    });
    tbl.onclick = (e) => { const td = e.target.closest("td[data-t]"); if (td) select(td); };
    tbl.ondblclick = (e) => { const td = e.target.closest("td[data-t]"); if (td && !mob()) { select(td); if (xl) setEdit(true); else note(`수식을 볼 수 없습니다 — ${NOFX}`); } };
    const refClick = (e) => { const x = e.target.closest(".xr[data-i]"); if (!x || !view.segs) return; const g = view.segs[+x.dataset.i]; if (g && g.ref) { e.preventDefault(); goRef(g.ref); } };
    wrap.addEventListener("click", (e) => { if (e.target.closest(".xedit")) refClick(e); });
    fv.onclick = refClick;
    if ($("#shFx")) $("#shFx").onchange = (e) => { showFx = e.target.checked; draw(); requestAnimationFrame(sticky); wrap.focus({ preventScroll: true }); };

    draw();
    setZ(z, saved != null);
    sub();
    if (pendingCell && xl) {
      const p = pendingCell; pendingCell = null;
      const g = p.g != null ? p.g : gIdx(xl.R, p.row, false), k = p.k != null ? p.k : gIdx(xl.C, p.col, false);
      requestAnimationFrame(() => { if (g >= 0 && k >= 0) { jump(g, k); if (p.edit) setEdit(true); } });
    } else pendingCell = null;
  }
  function gridHtml(s, showF) {
    const xl = xlOf(s), nc = s.cols.length;
    const cols = (xl ? `<col class="xhc">` : "") + s.cols.map((w) => `<col style="width:${w}px">`).join("");
    const fAt = (r, c) => (xl ? xl.F.get(r + ":" + c) : undefined);
    const occ = new Set(); let out = "";
    s.rows.forEach((row, r) => {
      let c = 0, tr = "";
      for (let i = 0; i < row.length; i++) {
        while (occ.has(r + ":" + c)) c++;
        const [t, k, cs0 = 1, rs = 1, note = ""] = row[i];
        const fi = fAt(r, c), segs = showF && fi != null ? fSegs(xl, r, c) : null;
        const dt = segs ? fText(segs) : t;
        let cs = cs0;
        const st = D.styles[k] || [];
        const nm = !segs && t && NUMRE.test(t.trim());
        // 글자가 오른쪽 빈 칸으로 넘침(엑셀처럼) — 수식이 있는 빈 칸('' 을 돌려주는 수식)에서는 멈춘다
        if (dt && rs === 1 && !nm && (segs || (st[4] !== "right" && st[4] !== "center")) && !/\n/.test(dt)) {
          let j = i + 1;
          while (j < row.length) {
            const nx = row[j];
            if (nx[0] || (nx[2] || 1) > 1 || (nx[3] || 1) > 1 || nx[4] || occ.has(r + ":" + (c + cs)) || fAt(r, c + cs) != null) break;
            const ns = D.styles[nx[1]] || [];
            if ((ns[0] || "") !== (st[0] || "") || (ns[5] && ns[5] !== "0000")) break;
            cs += 1; j += 1;
            if (cs > 12) break;
          }
          i = j - 1;
        }
        for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) occ.add((r + a) + ":" + (c + b));
        const ml = /\n/.test(dt), hh = (s.rh && s.rh[r]) || 0;
        const cls = [`s${k}`]; if (nm) cls.push("n"); if (ml) cls.push("w"); if (note) cls.push("nt"); if (isNoBg(k)) cls.push("nb"); if (fi != null) cls.push("fx"); if (segs) cls.push("fsh");
        const inner = ml ? `<div class="ml" style="--h:${Math.max(17, hh * rs)}">${h(dt).replace(/\n/g, "<br>")}</div>` : h(dt);
        tr += `<td class="${cls.join(" ")}"${cs > 1 ? ` colspan="${Math.min(cs, nc - c)}"` : ""}${rs > 1 ? ` rowspan="${rs}"` : ""} data-r="${r}" data-c="${c}"${cs0 > 1 ? ` data-w="${cs0}"` : ""} data-t="${h(t)}"${note ? ` data-n="${h(note)}"` : ""}>${inner}</td>`;
        c += cs;
      }
      out += `<tr>${xl ? `<th class="xrh" scope="row">${xl.R[r]}</th>` : ""}${tr}</tr>`;
    });
    const head = xl ? `<thead><tr class="xh"><th class="xh0"></th>${xl.C.map((v) => `<th class="xch" scope="col">${colL(v)}</th>`).join("")}</tr></thead>` : "";
    return `<colgroup>${cols}</colgroup>${head}<tbody>${out}</tbody>`;
  }

  // 화면 폭이 휴대폰↔PC 로 바뀌면 다시 그림(표 ↔ 카드)
  let rt = 0;
  window.addEventListener("resize", () => {
    if (!D || !$("#dzBody")) return;
    if (gridView) { gridView.size(); gridView.sticky(); gridView.redraw(); }
    if (a3View && $("#a3")) a3View.fit();
    clearTimeout(rt); rt = setTimeout(() => {
      if (!document.body.classList.contains("dashmode")) return;
      if (lastMob !== mob()) { paint(); return; }
      const bd = $("#dzBody");
      if (!mob() && !gridView && !a3View && bd && bd.clientWidth && Math.abs(bd.clientWidth - packW) > 8 && $(".blk", bd)) { paintPage(); return; }   // 폭이 바뀌면 줄 배치를 다시
      hintX(bd);
      const cs = charts; charts = [];
      cs.forEach((c) => { const el = document.getElementById(c.id); if (!el) return; const w = $(".chslot", el).clientWidth; if (Math.abs(w - c.w) > 8) mountChart(c.id, c.b); else charts.push(c); });
    }, 150);
  });

  function focusFind() {
    const q = $("#gq") || $("#dzBody .tb-q") || $("#shq");
    if (q) { q.focus(); q.select(); return true; } return false;
  }
  // 리서치 탭 등 다른 화면에서 같은 블록(지표 카드·차트)을 그릴 때. id 접두어를 달리해 대시보드 요소와 겹치지 않는다
  function blocks(list, el, key) {
    const keep = idp, kd = D; idp = "r"; D = LIVE || D;   // 다른 탭(리서치·운용보고서·라인업·기관 상세)은 늘 최신 환율로
    try { const mounts = []; el.innerHTML = list.map((b, i) => blockHtml(b, `${key}:${b.id || i}`, mounts)).join(""); mounts.forEach((fn) => fn()); kfit(el); }
    finally { idp = keep; D = kd; }
  }
  // 약정 계산·화면에 쓰는 도우미(기관 상세) — 늘 최신
  const sheets = () => (LIVE ? LIVE.sheets : []);
  return { render, focusFind, blocks, data, open, walk, sheets };
})();
