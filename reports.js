/*
 * 운용보고서 탭 — 재간접·멀티에셋 펀드 운용보고서를 LP 관점 10개 표준 항목(A~J)과 이슈자산으로 정리한 화면.
 * 데이터: reports.enc.json (미팅노트 DB와 같은 비밀번호·salt 로 잠근 사본. scripts/reports_build.mjs → scripts/vault.mjs)
 *   funds[]: { id, short, manager, underlying, fundName, structure, asOf, period, asOfNote, A~J{}, holdings[], nonaccrual[], watchlist[],
 *              issues[](자산 단위), flags[](펀드 단위), gaps[], checks[], derived[] } — 형식은 docs/REPORTS.md
 * 화면(2026-12-11 다시 짬 — 사용자 요청: 'AI 티 나는 디자인 말고 전문 디자이너가 한 것처럼, 업무하면서 가독성 좋게. 색은 KB 그대로'):
 *   펀드 고르기 = PC(1180px~) 왼쪽 목록 #rpNav(대시보드 시트 목록과 같은 틀) · 그보다 좁으면 머리의 선택 상자 #rpFsel.
 *   전체 개요 → 밑줄 탭: 요약(지표 줄·주의 사항·펀드 현황 표·주요 이슈자산) · 이슈자산(표 — 줄을 누르면 그 아래로 핵심 수치·경과·GP 대응·LP 확인 질문,
 *     펀드별 묶음 | 수준순, 수준·추이·펀드 거르기) · 비교표(A~J 나란히) · 공시·확인(펀드 단위 이슈·공시 누락·수치 확인)
 *   펀드 하나 → 한 장(머리·바로가기 밑줄 줄(스크롤 따라 표시)·부실 줄·핵심 지표 8칸·변동 추이(지표×분기)·이슈자산 표·펀드 이슈·편입자산·GP 보고서 기재 목록·A~J 정의표·공시 누락/확인/산출 근거)
 *   변동 추이(2026-12-18, 사용자 요청: '16개 펀드 운용보고서 다 반영하고 변동 추이도 분석') = 전체 개요 탭 '변동 추이'(지표 하나를 펀드 × 분기 표로, 방향 거르기)
 *     + 펀드 한 장 '변동 추이' 절 + 요약의 '분기 변동' 블록. 데이터는 f.trend · D.trendSummary(docs/REPORTS.md)
 *   색은 수준(높음 빨강·중간 주황 — 작은 네모 + 글자)과 추이(악화 빨강·개선 초록 글자)에만. 나머지는 잉크·가는 선, 선택 표시는 KB 노랑.
 *   휴대폰은 같은 표를 카드처럼 쌓는다(reports.css 의 @container rpb). 펀드 한 장은 openDetail 기록 → 뒤로가기로 들어온 보기.
 *   이슈자산 = 운용사가 분류한 자산만(2026-12-22, 사용자 요청: '이슈자산이 왜이렇게 많아 … 운용사 기준으로') — 나머지는 접힌 '그 외 모니터링'(issuesOf · refsOf)
 *   그 밖에 ③(2026-12-21, 사용자 요청 '그 밖에 … 다 순서대로 차근차근' — 개선 점검 25·26·16번):
 *     펀드 한 장 '보유 기관 · 관련' = 대시보드 약정내역에서 이 펀드에 든 기관(이 운용사 경유 · 같은 피투자펀드 다른 경로) + 관련 미팅·기사·라인업 같은/다음 호수
 *     기관 상세 '운용보고서'·약정 행 '운용보고서 ›'(app.js — heldBy·rowFunds) · 전체 개요 '확인 요청' 보기(운용사별 질문·공시 누락 모음, 답 받음 체크·복사)
 */
const Reports = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LS = { get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const mob = () => matchMedia("(max-width:760px)").matches;
  const stick = () => (typeof stickTop === "function" ? stickTop() : 0);
  const VIEWS = [["sum", "요약"], ["trend", "변동 추이"], ["issue", "이슈자산"], ["cmp", "비교표"], ["disc", "공시·확인"], ["ask", "확인 요청"]];
  let D = null, state = "idle", err = "";
  // scope = 보고 있는 펀드 id('' = 전체). 앱을 다시 열면 전체부터.
  let view = LS.get("kbnote-rpview", "sum"), scope = "", wantDetail = false, wantIssue = "", grp = LS.get("kbnote-rpgrp", "fund");
  const F = { lv: "", tr: "", loc: "", fund: "" }, OPEN = new Set(), PICK = new Set();
  // 변동 추이 보기: m = 비교할 지표(표준 키), dir = 방향 거르기
  const TF = { m: LS.get("kbnote-rptm", "gIrr"), dir: "" };
  if (!VIEWS.some((v) => v[0] === view)) view = "sum";
  if (grp !== "fund" && grp !== "lv") grp = "fund";

  // ── 데이터 열기 ─────────────────────────────────────────
  let loadP = null;
  function ensure() {
    if (D) return Promise.resolve(D);
    if (loadP) return loadP;
    state = "loading"; paint();
    loadP = Vault.openExtra("reports.enc.json").then((r) => {
      if (r.data && Array.isArray(r.data.funds) && r.data.funds.length) { D = r.data; state = "ready"; }
      else { state = "error"; err = r.error || "broken"; }
      loadP = null; paint(); return D;
    });
    return loadP;
  }
  // 통합 검색이 읽을 때(없거나 못 열면 null)
  function data() {
    if (D) return Promise.resolve(D);
    if (state === "error" && (err === "missing" || err === "mismatch")) return Promise.resolve(null);
    return ensure().catch(() => null);
  }
  // 다른 탭에서 열기: { fund: id } → 그 펀드 쪽, { issue: key } → 전체 · 이슈자산에서 펼쳐서
  function open(o) {
    if (o && o.fund) { scope = o.fund; wantDetail = true; backView = ""; }
    if (o && o.issue) { scope = ""; view = "issue"; F.lv = F.tr = F.loc = F.fund = ""; OPEN.add(o.issue); wantIssue = o.issue; LS.set("kbnote-rpview", view); }
  }
  function render() { if (!D && state !== "loading" && state !== "error") ensure(); paint(); }

  // ── 도우미 ──────────────────────────────────────────────
  const LV = { high: "높음", mid: "중간", low: "참고" }, LO = { high: 0, mid: 1, low: 2 }, HOLD = { ok: "정상", watch: "주의", concern: "우려" };
  const TO = { "악화": 0, "신규": 1, "유지": 2, "개선": 3 }, TC = { "악화": "worse", "개선": "better", "신규": "new", "유지": "flat" };
  const arr = (x) => (Array.isArray(x) ? x : []);
  const has = (v) => v != null && String(v).trim() !== "" && String(v).trim() !== "—";
  const norm = (n) => String(n || "").toLowerCase().replace(/[^a-z0-9가-힣]/g, "").replace(/(inc|llc|ltd|corp|co)$/, "");
  const lvo = (l) => LO[l] ?? 3;
  // 수준 = 작은 네모 + 글자(높음 빨강·중간 주황·참고 회색 빈 네모), 추이 = 글자만(악화 빨강·개선 초록)
  const lvTag = (l) => `<span class="rp-lv rp-lv--${h(l)}">${LV[l] || ""}</span>`;
  const trTag = (t) => { t = t || "비교불가"; return `<span class="rp-tr rp-tr--${TC[t] || "na"}">${h(t)}</span>`; };
  const NA = `<i class="rp-na">미기재</i>`;
  const rj = (...v) => v.filter(has).join(" · ");
  const val = (v) => (has(v) ? h(v) : NA);
  const funds = () => (D ? D.funds : []);
  const fundBy = (id) => funds().find((f) => f.id === id);
  const latest = () => { const d = funds().map((f) => f.asOf || "").filter(Boolean).sort(); return d[d.length - 1] || ""; };
  const dates = () => [...new Set(funds().map((f) => f.asOf).filter(Boolean))].sort();
  // 최신 기준일보다 한 분기 가까이(45일 넘게) 이전이면 '이전' 표시 — 9/29 결산과 9/30 분기말처럼 며칠 차이는 같은 분기로 본다
  const isOld = (f, lt = latest()) => !!(f.asOf && lt && (Date.parse(lt) - Date.parse(f.asOf)) > 45 * 864e5);
  const ymd = (d) => String(d || "").replace(/^(\d{4})-(\d{2})-(\d{2})$/, (m, y, mo, dd) => `${y.slice(2)}.${+mo}.${+dd}`);
  const range = (ds) => (ds.length ? ymd(ds[0]) + (ds.length > 1 ? " ~ " + ymd(ds[ds.length - 1]) : "") : "미기재");

  // 이슈자산 = 운용사(해외 GP·국내 운용사)가 이슈자산·Watchlist·Non-accrual·Default 로 분류한 자산만(2026-12-22, 사용자 요청: '운용사 기준으로 이슈자산/watchlist 로 분류한 자산').
  //   근거 = issues[].cls { t 분류, who 누가, asOf 기준일, src 자료 } 또는 GP 보고서 기재 목록(nonaccrual·watchlist)에 있는 이름.
  //   분류가 없는 항목(보고서 수치를 보고 고른 분석 의견)은 refsOf = '그 외 모니터링' — 접어 두고 건수·주의 사항·기관 상세·브리핑에 넣지 않는다. noCls = 분류가 없는 까닭 한 줄
  const bySev = (a, b) => lvo(a.level) - lvo(b.level) || (TO[a.trend] ?? 4) - (TO[b.trend] ?? 4);
  const wlT = (w) => { const r = Number(w.rating); return "GP Watchlist" + (r >= 3 && r <= 5 ? " 등급 " + r : ""); };
  function clsOf(f, x) {
    if (x.cls && has(x.cls.t)) return x.cls;
    const k = norm(x.asset), gpn = (f.A && f.A.gp) || "";
    if (arr(f.nonaccrual).some((n) => norm(n.name) === k)) return { t: "Non-accrual", who: gpn, asOf: "", src: "GP 보고서 기재 목록" };
    const w = arr(f.watchlist).find((n) => norm(n.name) === k);
    return w ? { t: wlT(w), who: gpn, asOf: "", src: "GP 보고서 기재 목록" } : null;
  }
  const ownOf = (f) => arr(f.issues).filter((x) => x && x.asset).map((x) => ({ ...x, cls: clsOf(f, x), fund: f.short, fid: f.id, fundAsOf: f.asOf }));
  function issuesOf(f) {
    const list = ownOf(f).filter((x) => x.cls), seen = new Set(list.map((x) => norm(x.asset)));
    const add = (o) => { const k = norm(o.asset); if (!k || seen.has(k)) return; seen.add(k); list.push({ ...o, cls: clsOf(f, o), fund: f.short, fid: f.id, fundAsOf: f.asOf, auto: 1 }); };
    arr(f.nonaccrual).forEach((n) => add({ asset: n.name, type: [], level: "mid", trend: "비교불가", exposure: has(n.pct) ? "비중 " + n.pct : "", metrics: [[n.principal, n.fv].filter(has).join(" → ")].filter(has), summary: n.note || n.ind || "" }));
    arr(f.watchlist).forEach((w) => add({ asset: w.name, type: [], level: "low", trend: w.tag === "신규" ? "신규" : "비교불가", exposure: has(w.pct) ? "비중 " + w.pct : "", metrics: [w.principal].filter(has), summary: w.ind || "" }));
    return list.sort(bySev);
  }
  function refsOf(f) {
    const own = ownOf(f), list = own.filter((x) => !x.cls), seen = new Set(issuesOf(f).map((x) => norm(x.asset)));
    if (!own.length) arr(f.holdings).forEach((x) => { if ((x.level !== "concern" && x.level !== "watch") || seen.has(norm(x.name))) return;
      list.push({ asset: x.name, type: ["편입자산 " + HOLD[x.level]], level: x.level === "concern" ? "mid" : "low", trend: "비교불가", exposure: x.size || "", metrics: [x.terms].filter(has), summary: x.status || "", cls: null, fund: f.short, fid: f.id, fundAsOf: f.asOf }); });
    return list.sort(bySev);
  }
  // 소재지(2026-12-22, 사용자 요청: '이슈자산들 어느 나라·어느 지역 자산인지') = loc { a 권역, c 국가, r 지역, k 기준, src 근거 }
  //   k: 자산(부동산·발전소처럼 그 자산이 있는 곳) · 본사(기업 대출·지분은 회사 본사) · 사업지역 · 포트폴리오(펀드·묶음은 나라별 비중). 확인 못 하면 비워 두고 '미기재'
  const AREA = ["유럽", "북미", "아시아", "중남미", "중동"], LKIND = { "자산": "자산 위치", "본사": "", "사업지역": "사업 지역", "포트폴리오": "편입자산 비중" };
  const locOf = (x) => { const l = x && x.entries ? x.entries.map((e) => e.loc).find((v) => v && has(v.c)) : x && x.loc; return l && has(l.c) ? l : null; };
  const areaOf = (x) => (locOf(x) || {}).a || "";
  const locTxt = (l) => (l ? rj(l.c, has(l.r) ? l.r + (l.k === "본사" ? " 본사" : "") : "") : "");
  // 펀드 하나의 이슈자산 한 건 → 줄(같은 자산이 다른 펀드에도 있으면 also 에 그 펀드 이름)
  function asCard(x) {
    const key = norm(x.asset), of = x.cls ? issuesOf : refsOf, also = funds().filter((o) => o.id !== x.fid && of(o).some((y) => norm(y.asset) === key)).map((o) => o.short);
    return { key, k: key + "@" + x.fid, name: x.asset, level: x.level, trend: x.trend || "비교불가", funds: [x.fund], entries: [x], also };
  }
  // 펀드를 가로질러 같은 자산끼리 묶기(여러 펀드에 같은 차주가 나오면 '공통')
  function groups(of = issuesOf) {
    const map = new Map();
    funds().forEach((f) => of(f).forEach((x) => { const k = norm(x.asset); if (!map.has(k)) map.set(k, { key: k, name: x.asset, entries: [] }); map.get(k).entries.push(x); }));
    return [...map.values()].map((g) => { g.entries.sort((a, b) => lvo(a.level) - lvo(b.level)); g.level = g.entries[0].level; g.trend = g.entries[0].trend || "비교불가"; g.funds = [...new Set(g.entries.map((e) => e.fund))]; return g; })
      .sort((a, b) => lvo(a.level) - lvo(b.level) || (TO[a.trend] ?? 4) - (TO[b.trend] ?? 4) || a.name.localeCompare(b.name));
  }
  const shared = () => groups().filter((g) => g.funds.length > 1).map((g) => ({ name: g.name, key: g.key, funds: g.funds }));
  const flagsAll = () => funds().flatMap((f) => arr(f.flags).map((x) => ({ ...x, fund: f.short, fid: f.id }))).sort((a, b) => lvo(a.level) - lvo(b.level));
  const counts = (list) => { const c = { high: 0, mid: 0, low: 0 }; list.forEach((x) => { if (c[x.level] != null) c[x.level]++; }); return c; };

  // ── 보유 기관 · 관련 미팅 · 기사 · 라인업(그 밖에 ③, 2026-12-21 — 개선 점검 25·16번) ─────────────
  // 피투자펀드(멀티에셋은 편입자산 이름마다) → 대시보드 약정내역(cm 2022~ · hi 2010~21)의 같은 펀드 행. 라인업 펀드 연동과 같은 맞춤(lineup-link.js LuLink.build —
  //   행의 운용사 칸이 이 펀드 GP 여야(멀티에셋은 이름 첫 낱말), 번호(로마 숫자·N호)는 같아야). 공개 코드라 기관·펀드 이름은 두지 않는다.
  //   f.hold = { ab[]: 대시보드 약칭이 보고서 표기와 달라 안 맞을 때 그 약칭, vi[]: '국내재간접 운용사' 칸 표기가 f.manager 와 다를 때 그 표기 }
  //   — 이름이라 암호화된 데이터에 Claude 가 적는다(docs/REPORTS.md '보유 기관')
  // 경유 = 행의 국내재간접 운용사(vi)가 이 펀드 운용사면 '보유 기관'(이 운용사 경유), 아니면 '다른 경로'(직접투자·다른 운용사 — 피투자펀드 이슈는 같음)
  // 관련 미팅 = 피투자펀드 이름·약칭이 나온 미팅 + 그 GP 와 한 미팅, 관련 기사 = 판매 펀드 기사 중 이 펀드 행(운용사|약칭)과 같은 펀드, 라인업 = 같은 펀드·다음 호수
  const mgrK = (s) => String(s || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/아마도|\b(?:usd|krw|eur)\b/g, " ").replace(/\s+/g, "").replace(/(자산운용|대체투자운용|투자운용|운용|assetmanagement)$/, "");
  const nk = (s) => String(s || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^0-9a-z가-힣]+/g, "");
  const feeRow = (lp) => !String(lp || "").trim() || /\bfee\b|수수료|기관 미기재/i.test(String(lp));   // 'Reporting fee' 같은 수수료 줄(기관 아님)
  const selfRow = (lp) => /^KB증권/.test(String(lp || "").trim());                                   // 당사 계정(시딩·PI 등) — 맨 뒤에
  const lpK = (s) => (typeof lpKeys === "function" ? lpKeys(s) : [String(s || "").toLowerCase().replace(/\s+/g, "")]);
  const curM = () => (typeof M !== "undefined" && Array.isArray(M) ? M : []);
  let OX = null;
  function lpOrg(lp) {   // 약정내역 기관 표기 → DB 기관(app.js orgKeys·lpKeys — 대시보드 연동과 같은 규칙, 운용사(GP) 기관은 빼고)
    const OO = typeof O !== "undefined" && Array.isArray(O) ? O : [];
    if (!OX || OX.O !== OO || OX.n !== OO.length) {
      const m = new Map();
      if (typeof orgKeys === "function") OO.filter((o) => o.type !== "GP").forEach((o) => orgKeys(o).forEach((k) => { if (!m.has(k)) m.set(k, o); }));
      OX = { O: OO, n: OO.length, m };
    }
    for (const k of lpK(lp)) if (OX.m.has(k)) return OX.m.get(k);
    return null;
  }
  const usdOf = (c) => {
    if (typeof c.us === "number") return c.us;
    const u = Object.keys(c).filter((k) => /^u\d{4}$/.test(k)).sort().reverse().map((k) => c[k]).find((v) => typeof v === "number" && v);
    return u || (c.cy === "USD" && typeof c.am === "number" ? c.am : 0);
  };
  const m1 = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const amtOf = (c) => (typeof c.am !== "number" ? (has(c.am) ? String(c.am) : "") : c.cy === "KRW" ? `${m1(c.am / 1e8)}억원` : `${c.cy || "USD"} ${m1(c.am / 1e6)}M`);
  let LX = null, lxP = null, lxNone = false;
  const lxOk = () => !!LX && LX.d === D && LX.M === curM() && LX.n === curM().length;
  function links() {
    if (lxOk()) return Promise.resolve(LX);
    if (lxP) return lxP;
    if (typeof LuLink === "undefined" || typeof Dash === "undefined" || !Dash.data) { lxNone = true; return Promise.resolve(null); }
    lxP = Promise.all([data(), Dash.data()]).then(([d, dz]) => {
      if (!d || !dz) { lxP = null; lxNone = true; return null; }
      const X = lxBuild(d, dz), L = typeof Lineup !== "undefined" ? Lineup : null;
      return Promise.all([...X.E.values()].map((e) => Promise.all([
        L && L.nextOf ? L.nextOf(e.texts, e.gp).catch(() => []) : [],
        L && L.newsFor && e.keys.size ? L.newsFor(e.keys).catch(() => []) : [],
      ]).then(([nx, nw]) => { e.next = nx || []; e.news = nw || []; }))).then(() => { LX = X; lxP = null; lxNone = false; return LX; });
    }).catch((e) => { console.error(e); lxP = null; lxNone = true; return null; });
    return lxP;
  }
  // 재간접은 투자대상(A.off — '정식 펀드명 (약칭)')도 이름으로: ' — '·' → '·' · ' 로 나눈 조각마다(3낱말 이상), 괄호는 약칭(= underlying)만 남기고,
  //   underlying 이 약칭(대문자 2자 이상·3낱말 이하)이면 '조각 (약칭)' — 라인업 펀드 이름과 같은 꼴이라 약칭만으로는 안 맞던 행이 맞는다
  const acro = (u) => /[A-Z]{2}/.test(u) && u.split(/\s+/).length <= 3;
  function offNames(f) {
    const u = String(f.underlying || "").trim(), off = String((f.A && f.A.off) || "");
    return off.split(/\s+(?:—|→|·)\s+/).map((x) => x.replace(/\(([^)]*)\)/g, (m, p) => (nk(p) === nk(u) ? m : " ")).replace(/\s+/g, " ").trim())
      .filter((x) => x.split(" ").length >= 3).map((x) => (acro(u) && !x.includes("(") ? `${x} (${u})` : x));
  }
  function lxBuild(d, dz) {
    const MT = curM(), P = [];
    d.funds.forEach((f, i) => {
      const multi = f.structure === "multi";
      (multi ? arr(f.holdings).map((x) => x && x.name) : [f.underlying].concat(offNames(f))).filter(has).forEach((n, j) =>
        P.push({ no: (i + 1) * 100 + j, fund: multi || j ? String(n) : String(n).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim(), gp: multi ? "" : String((f.A && f.A.gp) || ""), _f: f }));
    });
    const B = LuLink.build({ funds: P }, dz, MT, new Set(["cm", "hi"])), T = B.T || {};
    const rowsOf = (k) => { const t = T[k]; return t ? (t.b.secs || [{ h: "", rows: t.b.rows || [] }]).flatMap((x) => x.rows.map((r) => ({ r, h: x.h || "" }))) : []; };
    const E = new Map(d.funds.map((f) => [f.id, { f, rows: new Map(), mt: new Map(), mg: new Map(), gk: [] }]));
    const put = (e, k, c) => { if (!e.rows.has(c)) e.rows.set(c, k); };
    P.forEach((p) => {
      const o = B.get(p.no) || {}, e = E.get(p._f.id);
      e.gk.push(...LuLink.prep(p).main);
      ["cm", "hi"].forEach((k) => (o[k] || []).forEach((it) => put(e, k, it.r.c)));
      (o.mt || []).forEach((x) => { if (!e.mt.has(x.m)) e.mt.set(x.m, x); });
      (o.mg || []).forEach((x) => { if (x.gp && !e.mg.has(x.m)) e.mg.set(x.m, x); });
    });
    const all = { cm: rowsOf("cm"), hi: rowsOf("hi") };
    d.funds.forEach((f) => {
      const ab = new Set(arr(f.hold && f.hold.ab).map(nk).filter(Boolean)); if (!ab.size) return;
      const e = E.get(f.id);
      ["cm", "hi"].forEach((k) => all[k].forEach((it) => { if (ab.has(nk(it.r.c.ab)) || ab.has(nk(it.r.c.fn))) put(e, k, it.r.c); }));
    });
    // 약정연월이 없는 행은 기관별 약정(og)의 같은 펀드·같은 기관 줄에서 약정연도
    const og = rowsOf("og").map((it) => ({ c: it.r.c, k: new Set(lpK(String(it.h || "").replace(/^\d+\.\s*/, ""))) }));
    const yearOf = (c) => {
      if (has(c.ym)) return String(c.ym); if (has(c.yr)) return String(c.yr);
      const K = lpK(c.lp), x = og.find((y) => nk(y.c.ab) === nk(c.ab) && nk(y.c.gp) === nk(c.gp) && K.some((k) => y.k.has(k)));
      return x && has(x.c.yr) ? String(x.c.yr) : "";
    };
    const byRow = new Map(), ord = (a, b) => a.self - b.self || b.us - a.us || a.l.localeCompare(b.l, "ko");
    E.forEach((e) => {
      const f = e.f, m0 = mgrK(f.manager), alt = new Set(arr(f.hold && f.hold.vi).map(mgrK).filter(Boolean));
      const same = (vi) => { const k = mgrK(vi); return !!k && (k === m0 || alt.has(k)); };
      const G = { s: new Map(), o: new Map() };
      e.rows.forEach((k, c) => {
        if (feeRow(c.lp)) return;
        const s = same(c.vi), org = lpOrg(c.lp), key = org ? "o:" + org.id : "l:" + nk(c.lp), MM = s ? G.s : G.o;
        const g = MM.get(key) || { org, l: org ? org.name : String(c.lp || "").trim(), it: [], us: 0, self: selfRow(c.lp) };
        g.it.push({ c, k, y: yearOf(c), vi: String(c.vi || "").trim() }); g.us += usdOf(c); MM.set(key, g);
        const a = byRow.get(c) || []; if (!a.some((x) => x.id === f.id)) a.push({ id: f.id, same: s }); byRow.set(c, a);
      });
      e.same = [...G.s.values()].sort(ord); e.other = [...G.o.values()].sort(ord);
      e.mts = [...e.mt.values()].map((x) => ({ m: x.m, p: x.p, named: true }))
        .concat([...e.mg.values()].filter((x) => !e.mt.has(x.m)).map((x) => ({ m: x.m, k: x.k, named: false })))
        .sort((a, b) => String(b.m.date || "").localeCompare(String(a.m.date || "")));
      e.keys = new Set([...e.rows.keys()].map((c) => `${c.gp}|${c.ab || c.fn}`));
      const fns = [...e.rows.keys()].map((c) => c.fn).filter(has);
      e.texts = [...new Set((f.structure === "multi" ? arr(f.holdings).map((x) => x && x.name) : [f.underlying, f.A && f.A.off].concat(fns)).filter(has).map((x) => String(x).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim()))].slice(0, 8);
      e.gp = f.structure === "multi" ? "" : String((f.A && f.A.gp) || "");
      e.next = []; e.news = [];
    });
    return { d, M: MT, n: MT.length, E, byRow };
  }
  // 기관 상세 '운용보고서'(app.js fillORp): 이 기관이 약정한 피투자펀드의 보고서(hold = 이 운용사 경유 · path = 다른 경로) + 이 기관이 국내 운용사(mgr)·해외 GP(gp)인 보고서
  const ROLE = { hold: 0, path: 1, mgr: 2, gp: 3 };
  function heldOf(L, o) {
    const names = [o.name].concat(o.aliases || []).filter(Boolean), out = [];
    L.E.forEach((e) => {
      const f = e.f, s = e.same.find((g) => g.org === o), x = s ? null : e.other.find((g) => g.org === o);
      let role = s ? "hold" : x ? "path" : "";
      if (!role && typeof orgOf === "function" && f.manager && orgOf(f.manager) === o) role = "mgr";
      if (!role && o.type === "GP" && names.some((n) => LuLink.keyHit(e.gk, n))) role = "gp";
      if (role) out.push({ f, role, g: s || x || null });
    });
    return out.sort((a, b) => ROLE[a.role] - ROLE[b.role] || String(b.f.asOf || "").localeCompare(String(a.f.asOf || "")) || (a.f.order || 0) - (b.f.order || 0));
  }
  function heldBy(o) { return links().then((L) => (L && o ? heldOf(L, o) : [])); }
  const heldNow = (o) => (lxOk() && o ? heldOf(LX, o) : null);   // 브리핑 복사(그때 이미 모았으면)
  // 기관 상세 약정 행 → '운용보고서 ›': 대시보드 약정내역 행(c) → [{ id, same }]
  function rowFunds() { return links().then((L) => (L ? L.byRow : null)); }
  const lkOf = (f) => (lxOk() ? LX.E.get(f.id) || null : null);

  // ── 그리기 ──────────────────────────────────────────────
  function paint() {
    const sec = $("#p-reports"), top = $("#rpTop"), body = $("#rpBody");
    if (!sec || sec.hidden || !body) { if (sec && typeof tabStale === "function") tabStale("reports"); return; }   // 탭이 보일 때만(통합 검색이 데이터만 읽을 때는 그리지 않음 — 못 그린 것은 app.js 에 알림)
    if (typeof syncSoon === "function") syncSoon();   // 주소 = 보고 있는 펀드(app.js)
    let nav = $("#rpNav");
    if (!nav) { nav = document.createElement("nav"); nav.id = "rpNav"; nav.className = "rp-nav"; nav.setAttribute("aria-label", "운용보고서 펀드"); sec.prepend(nav); }
    sec.classList.toggle("rp-ready", !!D);
    if (!D) {
      nav.innerHTML = ""; top.innerHTML = ""; top.classList.remove("rp-top--fund");
      const msg = state === "error"
        ? ({ missing: "아직 올라온 운용보고서 정리가 없습니다.", mismatch: "운용보고서 자료가 다른 비밀번호로 잠겨 있습니다. Claude에 운용보고서 업데이트를 다시 요청해 주세요.",
             network: "운용보고서 자료를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.", locked: "먼저 비밀번호로 앱을 열어 주세요." }[err] || "운용보고서 자료를 열지 못했습니다.")
        : "운용보고서를 여는 중…";
      body.innerHTML = `<div class="empty">${h(msg)}</div>`;
      if (state === "error") { const b = document.createElement("button"); b.className = "btn sm"; b.textContent = "다시 시도"; b.onclick = () => { state = "idle"; ensure(); }; body.firstChild.append(document.createElement("br"), b); }
      return;
    }
    if (scope && !fundBy(scope)) scope = "";
    if (!scope && sec.classList.contains("detail")) sec.classList.remove("detail");
    const g = groups();
    nav.innerHTML = navHtml(g);
    top.classList.toggle("rp-top--fund", !!scope);
    top.innerHTML = topHtml(g);
    $$("[data-scope]", nav).forEach((b) => b.onclick = () => (b.dataset.scope ? goFund(b.dataset.scope) : goAll()));
    const sel = $("#rpFsel", top);
    if (sel) sel.onchange = () => (sel.value ? goFund(sel.value) : goAll());
    $$("[data-v]", top).forEach((b) => b.onclick = () => { view = b.dataset.v; LS.set("kbnote-rpview", view); paint(); window.scrollTo({ top: 0 }); });
    // ← 전체: 휴대폰 기록(openDetail)이 있으면 app.js 가 닫고(뒤로가기 → popstate), 없으면 여기서 바로 전체로
    $$("[data-back]", top).forEach((b) => b.addEventListener("click", () => { if (!sec.classList.contains("detail")) goAll(); }));
    if (scope) paintOne(body, fundBy(scope));
    else ({ sum: paintSum, trend: paintTrend, issue: paintIssue, cmp: paintCmp, disc: paintDisc, ask: paintAsk })[view](body, g);
    wire(body);
    const on = nav.querySelector('[aria-current="true"]');
    if (on && nav.scrollHeight > nav.clientHeight + 4) { const r = on.offsetTop - nav.clientHeight / 2 + on.offsetHeight / 2; nav.scrollTop = Math.max(0, r); }
    spy();
  }

  // 왼쪽 펀드 목록(PC): 전체 개요 + 펀드(이름 · 기간·기준일 · 이슈자산 건수, 높음·중간이 있으면 그 색 네모)
  function navHtml(g) {
    const all = funds(), lt = latest();
    return `<button type="button" class="rp-ni rp-ni--all" data-scope="" aria-current="${!scope}"><b>전체 개요</b><span>펀드 ${all.length} · 이슈자산 ${g.length}</span></button>
      <div class="rp-nav-l">펀드 <small>${all.length}</small></div>
      ${all.map((f) => { const is = issuesOf(f), c = counts(is), w = c.high ? "high" : c.mid ? "mid" : "";
        return `<button type="button" class="rp-ni" data-scope="${h(f.id)}" aria-current="${scope === f.id}" title="${h(f.fundName || f.short)}">
          <b>${h(f.short)}</b><span${isOld(f, lt) ? ' class="old"' : ""}>${h(f.period)} · ${h(ymd(f.asOf))}</span>
          <em class="rp-ni-c${w ? " " + w : ""}" title="이슈자산 ${is.length}건${c.high ? " · 높음 " + c.high : ""}${c.mid ? " · 중간 " + c.mid : ""}">${is.length}</em></button>`; }).join("")}`;
  }
  // 맨 위: 전체 개요면 제목·요약 줄·펀드 상자·밑줄 탭, 펀드 한 장이면 ← 전체·펀드 상자만(PC 는 왼쪽 목록이 대신)
  function topHtml(g) {
    const all = funds();
    const sel = `<label class="rp-fsel"><span>펀드</span><select id="rpFsel"><option value="">전체 개요 · 펀드 ${all.length}개</option>${all.map((f) => `<option value="${h(f.id)}"${scope === f.id ? " selected" : ""}>${h(f.short)} · ${h(f.period)}</option>`).join("")}</select></label>`;
    if (scope) return `<div class="rp-bar"><button type="button" class="btn sm rp-back" data-back>← 전체</button>${sel}</div>`;
    return `<div class="rp-head"><div class="rp-head-t"><div class="eyebrow">LP 관점 10개 표준 항목${D.generatedAt ? ` · ${h(D.generatedAt)} 정리` : ""}</div>
        <h2>${h(D.title || "운용보고서")}</h2>
        <div class="rp-head-m"><span>펀드 ${all.length}개</span><span>기준일 ${h(range(dates()))}</span><span>이슈자산 ${g.length}건</span></div></div>${sel}</div>
      <nav class="rp-tabs" aria-label="운용보고서 보기">${VIEWS.map(([k, l]) => { const n = k === "issue" ? g.length : k === "ask" ? askOpen() : null;
        return `<button type="button" data-v="${k}" aria-pressed="${view === k}"${k === "ask" ? ` title="아직 답을 받지 않은 요청 ${n}건 — 운용사별 질문·공시 누락 모음"` : ""}>${l}${n != null ? `<span>${n}</span>` : ""}</button>`; }).join("")}</nav>`;
  }

  // 공통 클릭: 펀드로·이슈로·보기 전환·기관으로
  function wire(el) {
    $$("[data-fund]", el).forEach((b) => b.onclick = (e) => { e.preventDefault(); const side = !!scope && !!b.closest(".rp-pn"); goFund(b.dataset.fund); if (side && typeof syncUrl === "function") syncUrl(false); });   // ‹ 이전 · 다음 › = 옆으로(주소만 바꿈)
    $$("tr[data-row]", el).forEach((tr) => tr.onclick = (e) => { if (e.target.closest("button,a,summary")) return; goFund(tr.dataset.row); });
    $$("[data-issue]", el).forEach((b) => b.onclick = (e) => { e.preventDefault(); open({ issue: b.dataset.issue }); paint(); });
    $$("[data-gv]", el).forEach((b) => b.onclick = () => { view = b.dataset.gv; LS.set("kbnote-rpview", view); paint(); window.scrollTo({ top: 0 }); });
    $$("[data-org]", el).forEach((b) => b.onclick = () => { if (typeof gotoOrg === "function") gotoOrg(b.dataset.org); });
    // 보유 기관 → 기관 상세 · 관련 미팅 → 그 미팅 · 라인업 → 펀드 연동 서랍(그 밖에 ③)
    $$("[data-oid]", el).forEach((b) => b.onclick = () => { if (typeof goOrg === "function") goOrg(b.dataset.oid); });
    $$("[data-mid]", el).forEach((b) => b.onclick = () => { if (typeof gotoMeeting === "function") gotoMeeting(b.dataset.mid); });
    $$("[data-lu]", el).forEach((b) => b.onclick = () => { if (typeof Lineup !== "undefined") Lineup.openLink(+b.dataset.lu); });
    $$("[data-lkmore]", el).forEach((b) => b.onclick = () => { const l = b.previousElementSibling; if (l) l.hidden = false; b.remove(); });
    $$("details.rp-is,details.rp-qi", el).forEach((d) => d.addEventListener("toggle", () => { if (d.open) OPEN.add(d.dataset.k); else { OPEN.delete(d.dataset.k); OPEN.delete(d.dataset.base); } }));
    $$("details.rp-refs", el).forEach((d) => d.addEventListener("toggle", () => { refOpen = d.open; }));
    if (wantIssue) {
      const t = el.querySelector(`details.rp-is[data-base="${CSS.escape(wantIssue)}"]`); wantIssue = "";
      if (t) requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, t.getBoundingClientRect().top + window.scrollY - stick() - 12) }));
    }
  }
  // 펀드 쪽 = 주소 #reports/펀드id(app.js syncUrl). 뒤로가기(← 전체·안드로이드 뒤로) = app.js route → go('') → 들어온 보기·스크롤 자리로
  let backView = "", backY = 0;
  function go(id) {   // 바뀌었으면 true(app.js route — 안 바뀌었으면 그린 그대로)
    id = id || "";
    if (id === scope) return false;
    if (id) { if (!scope) { const sec = $("#p-reports"); backView = view; backY = sec && !sec.hidden ? window.scrollY : 0; } scope = id; wantDetail = true; return true; }
    scope = ""; if (backView) { view = backView; LS.set("kbnote-rpview", view); } backView = "";
    const y = backY; requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: y })));
    return true;
  }
  function goFund(id) {
    if (!scope) { backView = view; backY = window.scrollY; }
    scope = id; wantDetail = true; paint(); window.scrollTo({ top: 0 });
  }
  function goAll() {
    const sec = $("#p-reports");
    if (sec.classList.contains("detail") && typeof closeDetail === "function") closeDetail();   // 쌓아 둔 기록도 되돌림
    scope = ""; if (backView) { view = backView; LS.set("kbnote-rpview", view); } backView = ""; paint();
    const y = backY; requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: y })));
  }

  // ── 요약 ────────────────────────────────────────────────
  const stat = (l, v, u, s, tone, extra) => `<div class="rp-stat${tone ? " " + tone : ""}"><span class="rp-stat-l">${l}</span><b>${v}<small>${u}</small></b>${extra || ""}<span class="rp-stat-s">${s}</span></div>`;
  const lvCounts = (c) => ["high", "mid", "low"].map((k) => `<span class="rp-lvn ${k}${c[k] ? " on" : ""}">${LV[k]} ${c[k]}</span>`).join("");
  const dist = (c) => (c.high + c.mid + c.low ? `<span class="rp-dist" aria-hidden="true">${["high", "mid", "low"].map((k) => (c[k] ? `<i class="${k}" style="flex:${c[k]}"></i>` : "")).join("")}</span>` : "");
  function paintSum(el, g) {
    const all = funds(), c = counts(g), na = all.reduce((a, f) => a + arr(f.nonaccrual).length, 0), fl = flagsAll(), fc = counts(fl);
    const worse = g.filter((x) => x.trend === "악화"), gaps = all.reduce((a, f) => a + arr(f.gaps).length, 0), ds = dates(), key = g.filter((x) => x.level !== "low");
    el.innerHTML = `<div class="rp-stats">
        ${stat("펀드", all.length, "개", `기준일 ${h(range(ds))}`)}
        ${stat("이슈자산 <small>운용사 분류</small>", g.length, "건", lvCounts(c), "", dist(c))}
        ${stat("악화 추이", worse.length, "건", worse.length ? h(worse.slice(0, 2).map((x) => x.name).join(", ")) + (worse.length > 2 ? ` 외 ${worse.length - 2}건` : "") : "없음", worse.length ? "bad" : "")}
        ${stat("Non-accrual", na, "건", na ? h(all.filter((f) => arr(f.nonaccrual).length).map((f) => f.short).join(", ")) : "보고서상 없음", na ? "bad" : "")}
        ${stat("펀드 단위 이슈", fl.length, "건", lvCounts(fc), "", dist(fc))}
        ${stat("공시 누락", gaps, "건", "운용사에 보완 요청할 항목")}
      </div>
      ${ds.length > 1 ? `<p class="rp-asof"><b>기준일이 펀드마다 다릅니다</b>${ds.length}개 시점(${h(range(ds))}). 같은 시점 비교가 아니므로 수치는 아래 표의 기준일과 함께 보세요.</p>` : ""}
      ${attHtml(g)}
      ${trendBrief()}
      <section class="rp-blk"><div class="rp-bh"><h3>펀드 현황 <small>${all.length}개</small></h3><span class="rp-bh-s">줄을 누르면 그 펀드 정리로</span></div>${ovHtml()}</section>
      ${key.length ? `<section class="rp-blk"><div class="rp-bh"><h3>주요 이슈자산 <small>높음·중간 ${key.length}건 / 전체 ${g.length}건</small></h3><button type="button" class="rp-more" data-gv="issue">이슈자산 전체 보기</button></div>${issueTable(key, true)}</section>` : ""}
      ${foot()}`;
  }
  // 주의 사항: Non-accrual · 높음 이슈자산 · 여러 펀드에 함께 나오는 Watchlist 차주 — 한 줄에 하나
  function attHtml(g) {
    const rows = [], seen = new Set();
    const row = (k, tone, name, fs, text, key) => `<div class="rp-att-r ${tone}"><span class="rp-att-k">${h(k)}</span><b class="rp-att-n">${h(name)}</b><span class="rp-att-f">${fs.map(h).join(", ")}</span><span class="rp-att-x">${text}</span>${key ? `<button type="button" class="rp-more" data-issue="${h(key)}">자세히</button>` : "<span></span>"}</div>`;
    funds().forEach((f) => arr(f.nonaccrual).forEach((n) => { seen.add(norm(n.name)); rows.push(row("Non-accrual", "high", n.name, [f.short], h(`투자원금 ${n.principal || "-"} → 평가 ${n.fv || "-"}${has(n.note) ? ". " + n.note : ""}`), norm(n.name))); }));
    g.filter((x) => x.level === "high" && !seen.has(x.key)).forEach((x) => rows.push(row("높음", "high", x.name, x.funds, h(x.entries[0].summary || ""), x.key)));
    const sh = shared();
    if (sh.length) {
      const same = sh.every((s) => s.funds.join("|") === sh[0].funds.join("|"));
      rows.push(row("공통 자산", "watch", `이슈자산 ${sh.length}곳`, same ? sh[0].funds : [...new Set(sh.flatMap((s) => s.funds))],
        sh.map((s) => `<button type="button" class="link" data-issue="${h(s.key)}">${h(s.name)}</button>${same ? "" : ` <small>(${h(s.funds.join(", "))})</small>`}`).join(" · ") + `<span class="rp-att-s">여러 펀드에 함께 나오는 이슈자산입니다 — 펀드를 합한 익스포저는 개별 보고서 기준보다 큽니다.</span>`, ""));
    }
    return rows.length ? `<section class="rp-blk"><div class="rp-bh"><h3>주의 사항 <small>${rows.length}건</small></h3></div><div class="rp-att">${rows.join("")}</div></section>` : "";
  }
  // 펀드 현황 표(휴대폰은 같은 표를 카드로 — 칸 이름은 data-l)
  function ovHtml() {
    const lt = latest(), clip = (v, cls) => (has(v) ? `<span class="rp-clip${cls ? " " + cls : ""}" title="${h(v)}">${h(v)}</span>` : NA);
    return `<div class="rp-tw"><table class="rp-t rp-ov rp-cards"><thead><tr><th class="c-f">펀드</th><th class="c-d">기준</th><th class="c-v">약정 · 소진</th><th class="c-v">평가</th><th class="c-v">수익률</th><th class="c-n">이슈자산</th><th class="c-i">주요 이슈</th><th class="c-n">공시 누락</th></tr></thead><tbody>${funds().map((f) => {
      const B = f.B || {}, C = f.C || {}, is = issuesOf(f), c = counts(is), t = is[0], tf = arr(f.flags).slice().sort((a, b) => lvo(a.level) - lvo(b.level))[0];
      const lead = t ? `<span class="rp-ov-it">${lvTag(t.level)}<b>${h(t.asset)}</b>${t.trend === "악화" ? trTag("악화") : ""}</span>${clip(t.summary, "s")}`
        : tf ? `<span class="rp-ov-it">${lvTag(tf.level)}<b>${h(tf.title)}</b></span>${clip(tf.target, "s")}` : `<span class="rp-none">운용사 분류 이슈자산 없음</span>`;
      return `<tr class="rp-ovr" data-row="${h(f.id)}">
        <td class="c-f"><button type="button" class="rp-ov-nm" data-fund="${h(f.id)}">${h(f.short)}</button><span>${h(f.manager || "")} → ${h(f.underlying || "")}</span></td>
        <td class="c-d" data-l="기준"><span${isOld(f, lt) ? ' class="old" title="최신 기준일보다 이전 보고서"' : ""}>${h(f.period)}</span> <span>${h(ymd(f.asOf))}</span></td>
        <td class="c-v" data-l="약정 · 소진">${clip(rj(B.commit, B.deploy))}</td><td class="c-v" data-l="평가">${clip(C.nav || C.dnav)}</td><td class="c-v" data-l="수익률">${clip(C.irr)}</td>
        <td class="c-n" data-l="이슈자산"><b>${is.length}</b>${c.high || c.mid ? `<span class="rp-lvs">${c.high ? `<em class="high">높음 ${c.high}</em>` : ""}${c.mid ? `<em class="mid">중간 ${c.mid}</em>` : ""}</span>` : ""}</td>
        <td class="c-i" data-l="주요 이슈">${lead}</td>
        <td class="c-n" data-l="공시 누락"><b>${arr(f.gaps).length}</b></td></tr>`; }).join("")}</tbody></table></div>`;
  }
  const foot = () => `<p class="basis rp-foot">${h(D.notice || "")} <b>이슈자산</b>은 해외 GP·국내 운용사가 이슈자산·Watchlist·Non-accrual·Default로 분류한 자산만 셉니다(분류·기준일·자료는 줄을 펼치면). 운용사가 분류하지 않은 항목은 ‘그 외 모니터링’에 따로 두고 건수에 넣지 않습니다. 수준(높음·중간·참고)과 추이는 보고서 수치를 근거로 한 분석 판단이며 GP 등급이 아닙니다.<br>새 운용보고서는 Claude에 PDF를 주고 “운용보고서 업데이트해줘”라고 하면 이 탭에 반영됩니다.</p>`;

  // ── 이슈자산 표(요약·이슈자산 보기·펀드 한 장에서 같이 씀) ──
  // 줄 = <details class="rp-is">: summary 가 표의 한 줄(수준 · 자산·유형 · 현황 · 핵심 수치 · 추이 · (펀드)), 펼치면 바로 아래에 상세
  // gr.k = 펼침 기억 키(펀드별 묶음은 '자산@펀드'), gr.key = 자산 키(통합 검색·'자세히'로 열 때), gr.also = 같은 자산이 나오는 다른 펀드
  // 보도 참고(2026-12-23, 사용자 요청: '밑에 참고 달아서 글씨 색을 다르게') = news { t 한 줄, x 확인 내용, src: [{ t 매체, date, url }] }
  //   보고서 문구는 그대로 두고 현황 바로 밑에 파란 글씨 + 기사 링크. 자산이 같은지 확인한 것만 넣는다(docs/REPORTS.md)
  const newsOf = (gr) => (gr.entries.find((e) => e.news && has(e.news.t)) || {}).news;
  const newsSrc = (s) => { const n = h(s.t) + (has(s.date) ? " " + h(ymd(s.date)) : ""); return /^https:\/\//.test(s.url || "") ? `<a href="${h(s.url)}" target="_blank" rel="noopener noreferrer">${n}</a>` : n; };
  const issueHead = (wf) => `<div class="rp-ih" aria-hidden="true"><span class="rp-c-lv">수준</span><span class="rp-c-n">자산 · 소재지 · 분류</span><span class="rp-c-x">현황</span><span class="rp-c-m">핵심 수치 · 익스포저</span><span class="rp-c-t">추이</span>${wf ? `<span class="rp-c-f">펀드</span>` : ""}<span class="rp-c-c"></span></div>`;
  const issueTable = (list, wf) => `<div class="rp-it${wf ? " wf" : ""}">${issueHead(wf)}${list.map((x) => issueRow(x, wf)).join("")}</div>`;
  function issueRow(gr, wf) {
    const e = gr.entries[0], types = [...new Set(gr.entries.flatMap((x) => arr(x.type)))], k = gr.k || gr.key, open = OPEN.has(k) || OPEN.has(gr.key);
    const metric = arr(e.metrics)[0], loc = locOf(gr), news = newsOf(gr), cls = [...new Set(gr.entries.map((x) => x.cls && x.cls.t).filter(Boolean))];
    return `<details class="rp-is rp-is--${h(gr.level)}" data-k="${h(k)}" data-base="${h(gr.key)}"${open ? " open" : ""}>
      <summary><span class="rp-c-lv">${lvTag(gr.level)}</span>
        <span class="rp-c-n"><b>${h(gr.name)}</b><span class="rp-loc${loc ? "" : " na"}">${loc ? h(locTxt(loc)) : "소재지 미기재"}</span>${cls.map((t) => `<span class="rp-cls">${h(t)}</span>`).join("")}${types.length ? `<span class="rp-ty">${types.map(h).join(" · ")}</span>` : ""}${!wf && gr.also && gr.also.length ? `<span class="rp-sh" title="${h(gr.also.join(", "))}에도 있음">공통 · ${h(gr.also.join(", "))}</span>` : ""}</span>
        <span class="rp-c-x"><span class="rp-sum">${h(e.summary || "")}</span>${news ? `<span class="rp-news"><b>참고 · 보도</b> ${h(news.t)}${arr(news.src).length ? ` <span class="rp-news-s">(${arr(news.src).map(newsSrc).join(" · ")})</span>` : ""}</span>` : ""}</span>
        <span class="rp-c-m">${has(metric) ? `<span>${h(metric)}</span>` : ""}${has(e.exposure) ? `<small>${h(e.exposure)}</small>` : ""}</span>
        <span class="rp-c-t">${trTag(gr.trend)}</span>
        ${wf ? `<span class="rp-c-f">${gr.funds.map((f) => `<span>${h(f)}</span>`).join("")}${gr.funds.length > 1 ? `<span class="rp-sh">공통</span>` : ""}</span>` : ""}
        <span class="rp-c-c" aria-hidden="true"></span></summary>
      <div class="rp-ix">${gr.entries.map((x) => entryHtml(x, gr.entries.length > 1 || wf, e.summary)).join("")}</div>
    </details>`;
  }
  function entryHtml(x, showFund, head) {
    const hist = arr(x.history).filter((v) => v && (v.d || v.t)), ms = arr(x.metrics).filter(has);
    const loc = locOf(x);
    const meta = [["소재지", loc ? `${locTxt(loc)} — ${[LKIND[loc.k], loc.src].filter(has).join(", ")}` : "미기재"], has(x.exposure) && ["익스포저", x.exposure], has(x.asOf || x.fundAsOf) && ["기준", x.asOf || ymd(x.fundAsOf)],
      ["운용사 분류", x.cls ? rj(x.cls.t, x.cls.who, x.cls.asOf) : "이슈자산으로 분류하지 않음" + (has(x.noCls) ? " — " + x.noCls : "")], x.cls && has(x.cls.src) && ["분류 근거", x.cls.src], x.news && has(x.news.x) && ["보도 확인", x.news.x]].filter(Boolean);
    const note = [has(x.related) && h(x.related), x.auto && "GP 보고서 기재 목록(Watchlist·Non-accrual)에서 옮긴 항목이라 수준·추이는 기본값입니다."].filter(Boolean).join(" ");
    return `<div class="rp-en">
      ${showFund ? `<div class="rp-en-h"><button type="button" class="link" data-fund="${h(x.fid)}">${h(x.fund)}</button>${lvTag(x.level)}</div>` : ""}
      ${has(x.summary) && x.summary !== head ? `<p class="rp-en-s">${h(x.summary)}</p>` : ""}
      <div class="rp-en-g${hist.length ? "" : " n2"}">
        <div class="rp-en-c"><div class="rp-lab">핵심 수치</div>${ms.length ? `<ul class="rp-ml">${ms.map((m) => `<li>${h(m)}</li>`).join("")}</ul>` : `<p class="rp-none">보고서상 수치 없음</p>`}
          ${meta.length ? `<dl class="rp-meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${h(v)}</dd></div>`).join("")}</dl>` : ""}</div>
        ${hist.length ? `<div class="rp-en-c"><div class="rp-lab">경과</div><ol class="rp-hist">${hist.map((v) => `<li><i>${h(v.d || "")}</i><span>${h(v.t || "")}</span></li>`).join("")}</ol></div>` : ""}
        <div class="rp-en-c"><div class="rp-lab">GP 대응 <small>보고서 기재</small></div><p>${h(x.gp || "보고서상 GP 코멘트 없음")}</p>
          <div class="rp-q"><div class="rp-lab">LP 확인 질문</div><p>${h(x.question || "—")}</p></div></div>
      </div>
      ${note ? `<p class="rp-rel">${note}</p>` : ""}
    </div>`;
  }
  // 그 외 모니터링(운용사가 이슈자산으로 분류하지 않은 항목) — 접어 두고 건수에 넣지 않는다. 검색 등으로 그 자산을 열면 펼친 채
  let refOpen = false;
  const refBox = (list, wf) => (list.length ? `<details class="rp-dd rp-refs"${refOpen || list.some((x) => OPEN.has(x.k || x.key)) ? " open" : ""}><summary>그 외 모니터링 ${list.length}건 <small>운용사가 이슈자산으로 분류하지 않은 항목 · 보고서 수치를 보고 고른 분석 의견 · 이슈자산 건수에 넣지 않음</small></summary>${issueTable(list, wf)}</details>` : "");
  // 펀드 단위 이슈 한 줄(공시·확인 보기·펀드 한 장)
  function flagRow(x, showFund) {
    return `<div class="rp-fl rp-fl--${h(x.level)}"><div class="rp-fl-h">${lvTag(x.level)}<b>${h(x.title)}</b>${has(x.target) ? `<span class="rp-fl-t">${h(x.target)}</span>` : ""}${showFund ? `<button type="button" class="link rp-fl-f" data-fund="${h(x.fid)}">${h(x.fund)}</button>` : ""}</div>
      ${has(x.detail) ? `<p class="rp-fl-d">${h(x.detail)}</p>` : ""}
      <div class="rp-fl-g"><div><div class="rp-lab">GP 대응 <small>보고서 기재</small></div><p>${h(x.response || "보고서상 GP 코멘트 없음")}</p></div>
        <div class="rp-q"><div class="rp-lab">LP 확인 질문</div><p>${h(x.question || "—")}</p></div></div></div>`;
  }

  // ── 펀드 한 장(왼쪽 목록·펀드 상자에서 고른 펀드) ──────────────────
  function paintOne(el, f) {
    const all = funds(), i = all.indexOf(f);
    el.innerHTML = `<article class="rp-one" id="rpMain">${fundHtml(f, { prev: all[i - 1], next: all[i + 1], i, n: all.length })}</article>`;
    const bar = el.querySelector(".rp-jump");
    $$("[data-jump]", el).forEach((b) => b.onclick = () => {
      const t = el.querySelector("#rpj-" + b.dataset.jump); if (!t) return;
      spyHold = Date.now() + 900; setCur(bar, b.dataset.jump);
      window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - stick() - (bar ? bar.offsetHeight : 0) - 14, behavior: "smooth" });
    });
    if (wantDetail) { wantDetail = false; if (mob() && typeof openDetail === "function") openDetail(); }
    // 보유 기관·관련(대시보드·라인업·기사)은 처음 한 번 모은 뒤 이 펀드를 보고 있으면 다시 그린다(못 모으면 그 칸 없이)
    if (!lxOk() && !lxNone) links().then((L) => { const sec = $("#p-reports"); if (L && scope === f.id && sec && !sec.hidden) paint(); });
  }
  function fundHtml(f, nav = {}) {
    const A = f.A || {}, B = f.B || {}, C = f.C || {}, Dd = f.D || {}, E = f.E || {}, Fq = f.F || {}, G = f.G || {}, H = f.H || {}, I = f.I || {}, J = f.J || {};
    const lt = latest(), old = isOld(f, lt);
    const dl = (rows) => `<dl class="rp-dl">${rows.map(([k, v]) => `<div><dt>${h(k)}</dt><dd>${val(v)}</dd></div>`).join("")}</dl>`;
    const sec = (t, n, body, sub, id) => `<section class="rp-sec"${id ? ` id="rpj-${id}"` : ""}><div class="rp-bh"><h3>${t}${n != null ? ` <small>${n}건</small>` : ""}</h3>${sub ? `<span class="rp-bh-s">${sub}</span>` : ""}</div>${body}</section>`;
    const hold = arr(f.holdings), fl = arr(f.flags), na = arr(f.nonaccrual), wl = arr(f.watchlist);
    const iss = issuesOf(f).map((x) => asCard(x)), refs = refsOf(f).map((x) => asCard(x));
    const fact = (l, v) => `<div class="rp-fact"><span>${l}</span><b>${val(v)}</b></div>`;
    const org = typeof orgOf === "function" && f.manager && orgOf(f.manager);
    const lists = (t, l, cls) => `<div class="rp-note${cls ? " " + cls : ""}"><div class="rp-lab">${t} <small>${arr(l).length}</small></div>${arr(l).length ? `<ul>${arr(l).map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : `<p class="rp-none">없음</p>`}</div>`;
    const lk = lkOf(f), lkN = lk ? lk.same.length + lk.other.length + lk.mts.length + lk.news.length + lk.next.length : 0;
    const jumps = [lkN && ["lk", lk.same.length ? `보유 기관 ${lk.same.length}` : "관련"], ["facts", "핵심 지표"], f.trend && arr(f.trend.q).length && ["tr", "변동 추이"], f.qcmp && ["qc", `${f.qcmp.a} → ${f.qcmp.b}`], (iss.length || refs.length) && ["iss", `이슈자산 ${iss.length}`], f.qa && arr(f.qa.items).length && ["qa", `${f.qa.title || "Q&A"} ${f.qa.items.length}`], fl.length && ["fl", `펀드 이슈 ${fl.length}`], hold.length && ["hold", `편입자산 ${hold.length}`],
      (na.length || wl.length) && ["gp", `GP 보고서 기재 ${na.length + wl.length}`], ["a", "A~J 항목"], ["notes", `공시 누락 ${arr(f.gaps).length} · 확인 ${arr(f.checks).length}`]].filter(Boolean);
    return `<header class="rp-fh"><div class="rp-fh-t"><div class="eyebrow">${h(f.manager || "")} · ${f.structure === "multi" ? "멀티에셋" : "재간접"} · ${h(f.period)} (${h(f.asOf)})</div>
          <h2>${h(f.short)}</h2>${has(f.fundName) ? `<div class="rp-fh-n">${h(f.fundName)}</div>` : ""}
          ${old || f.fileName ? `<div class="rp-fh-m">${old ? `<span class="old">최신 기준일(${h(ymd(lt))})보다 이전 보고서</span>` : ""}${f.fileName ? `<span>${h(f.fileName)}</span>` : ""}</div>` : ""}</div>
        <div class="rp-pn">${org ? `<button type="button" class="btn sm" data-org="${h(f.manager)}">기관 보기</button>` : ""}
          ${nav.n ? `<span class="rp-pn-g"><button type="button" class="btn sm" ${nav.prev ? `data-fund="${h(nav.prev.id)}" title="${h(nav.prev.short)}"` : "disabled"}>‹ 이전</button><span class="rp-pn-n">${nav.i + 1} / ${nav.n}</span><button type="button" class="btn sm" ${nav.next ? `data-fund="${h(nav.next.id)}" title="${h(nav.next.short)}"` : "disabled"}>다음 ›</button></span>` : ""}</div></header>
      <nav class="rp-jump" aria-label="이 펀드 바로가기">${jumps.map(([k, l], j) => `<button type="button" data-jump="${k}" aria-current="${j === 0}">${h(l)}</button>`).join("")}</nav>
      <div class="rp-fb">
        ${has(f.asOfNote) ? `<p class="rp-asof"><b>기준일</b>${h(f.asOfNote)}</p>` : ""}
        ${nplHtml(f)}
        ${lkHtml(f)}
        <div class="rp-facts" id="rpj-facts">${fact("약정", B.commit)}${fact("소진율", B.deploy)}${fact("누적 출자", B.called)}${fact("미인출 약정", B.unfunded)}${fact("평가액 · NAV", C.nav)}${fact("기준가 · 순자산", C.dnav)}${fact("IRR", C.irr)}${fact("TVPI · MOIC · DPI", rj(C.tvpi, C.moic, C.dpi))}</div>
        ${trendSec(f)}
        ${qcmpSec(f)}
        ${iss.length || refs.length ? sec("이슈자산", iss.length, (iss.length ? issueTable(iss, false) : `<p class="rp-none rp-iss0">운용사가 이슈자산·Watchlist로 분류한 자산이 없습니다.</p>`) + refBox(refs, false), iss.length ? "운용사 분류 기준 · 줄을 누르면 핵심 수치·경과·GP 대응·LP 확인 질문" : "", "iss") : ""}
        ${qaSec(f)}
        ${fl.length ? sec("펀드 단위 이슈", fl.length, `<div class="rp-fls">${fl.map((x) => flagRow(x, false)).join("")}</div>`, "", "fl") : ""}
        ${hold.length ? sec("편입자산", hold.length, holdHtml(hold), "", "hold") : ""}
        ${na.length || wl.length ? sec("GP 보고서 기재 · Non-accrual · Watchlist", na.length + wl.length, gpHtml(gpRows(f), false), "GP·운용사 보고서에 적힌 그대로", "gp") : ""}
        <div class="rp-aj">
          ${sec("A · 펀드 개요", null, dl([["투자대상", A.off], ["GP · 운용사", A.gp], ["구조", A.structure], ["투자전략", A.strategy], ["목표수익률", A.target], ["설정 · 만기", rj(A.incept, A.maturity)]]), "", "a")}
          ${sec("B · C 약정 · 성과", null, dl([["약정 · 소진율", rj(B.commit, B.deploy)], ["누적 출자", B.called], ["미인출 약정", B.unfunded], ["누적 분배 · 회수", B.recovered], ["NAV · 기준가", rj(C.nav, C.dnav)], ["IRR", C.irr], ["TVPI · MOIC · DPI", rj(C.tvpi, C.moic, C.dpi)], ["분배율", C.dist], ["Total Net Return", C.tnr]]))}
          ${sec("D · E 포트폴리오 건전성", null, dl([["투자기업", Dd.cos], ["First Lien / Floating", [Dd.firstlien, Dd.floating].filter(has).join(" / ")], ["Leverage · LTV", Dd.lev], ["EBITDA · 이자보상", rj(Dd.ebitda, Dd.cover)], ["Yield · Spread", Dd.yield], ["섹터 · 분산", Dd.sector], ["Non-accrual", E.na], ["GP Watchlist", E.wl]]))}
          ${sec("F · G 유동성 · 이슈 대응", null, dl([["환매 · 유동성", Fq.redeem], ["주요 이슈", G.issue], ["GP 대응", G.resolution]]))}
          ${sec("H · I · J 환헤지 · 보수 · 거버넌스", null, dl([["환헤지", rj(H.hedge, H.fwd)], ["역외 · 하위 GP 보수", I.offFee], ["국내 보수", I.domFee], ["Key Person", J.person], ["LPA 위반 여부", J.lpa], ["조직 · 전략 변경", J.org]]))}
        </div>
        <section class="rp-sec" id="rpj-notes"><div class="rp-bh"><h3>공시 누락 · 수치 확인 · 산출 근거</h3><span class="rp-bh-s">운용사에 보완·확인 요청할 항목</span></div>
          <div class="rp-notes">${lists("공시 누락", f.gaps, "gap")}${lists("수치 확인 · 표기 오류", f.checks, "chk")}${lists("산출 근거", f.derived)}</div></section>
        <p class="basis">Claude 정리${f.updatedAt ? ` · 최종 수정 ${h(f.updatedAt)}` : ""} · "(산출)"은 보고서 수치로 계산한 값입니다.</p>
      </div>`;
  }
  // 부실 여부를 먼저: Non-accrual·Watchlist(GP 보고서 기재) + 이슈자산 높음·중간 건수 — '부실자산 있나?'에 바로 답하는 줄
  function nplHtml(f) {
    const E = f.E || {}, na = arr(f.nonaccrual).length, wl = arr(f.watchlist).length, is = issuesOf(f), c = counts(is);
    const tone = na || c.high ? "bad" : is.length ? "warn" : "ok";
    const head = na ? `Non-accrual ${na}건` : is.length ? `이슈자산 ${is.length}건${c.high ? ` (높음 ${c.high})` : ""}` : "이슈자산 없음";
    return `<div class="rp-npl rp-npl--${tone}"><div class="rp-npl-h"><span>부실 · Watchlist</span><b>${h(head)}${wl ? ` · GP Watchlist ${wl}건` : ""}</b></div>
      <dl class="rp-npl-d"><div><dt>부실</dt><dd>${val(E.na)}</dd></div><div><dt>Watchlist</dt><dd>${val(E.wl)}</dd></div></dl></div>`;
  }
  // '보유 기관 · 관련'(그 밖에 ③): 모으는 중이면 한 줄, 못 모으면(대시보드 없음) 없음
  const hoSub = (g, other) => [g.it.map((x) => [x.y, amtOf(x.c)].filter(Boolean).join(" ")).filter(Boolean).join(" / "),
    other ? [...new Set(g.it.map((x) => x.vi || "경유 미기재"))].map((v) => (/직접|미기재/.test(v) ? v : v + " 경유")).join(" · ") : ""].filter(Boolean).join(" · ");
  function hoRow(g, other) {
    const tp = g.self ? "당사" : g.org ? g.org.type || "" : "", s = hoSub(g, other), cls = `rp-ho${g.self ? " self" : ""}`;
    const inner = `<b>${h(g.l)}</b>${tp ? `<small>${h(tp)}</small>` : ""}${s ? `<span>${h(s)}</span>` : ""}`;
    return g.org ? `<button type="button" class="${cls}" data-oid="${h(g.org.id)}" title="${h(g.org.name)} — 기관 상세">${inner}</button>` : `<span class="${cls}">${inner}</span>`;
  }
  function mtRow(x) {
    const ln = typeof LuLink !== "undefined" ? (LuLink.lineOf(x.m, x.p || null, x.p ? null : x.k) || "").replace(/^[-*•·\s]+/, "") : "";
    return `<li><button type="button" class="lu-mi" data-mid="${h(x.m.id)}"><span class="d">${h(String(x.m.date || "").replace(/-/g, "."))}</span><span class="o"><b>${h(x.m.org || "")}</b><em class="lu-mk${x.named ? " on" : ""}">${x.named ? "펀드 언급" : "GP 미팅"}</em></span>${ln ? `<span class="s">${h(ln.length > 150 ? ln.slice(0, 148) + "…" : ln)}</span>` : ""}</button></li>`;
  }
  function lkHtml(f) {
    if (lxNone && !lxOk()) return "";
    const e = lkOf(f);
    if (!e) return `<section class="rp-sec rp-lk" id="rpj-lk" aria-busy="true"><div class="rp-bh"><h3>보유 기관 · 관련</h3><span class="rp-bh-s">대시보드 약정내역·미팅노트·라인업에서 모으는 중…</span></div></section>`;
    const S = e.same, X = e.other, mts = e.mts, nw = e.news, nx = e.next, N = 4;
    if (!S.length && !X.length && !mts.length && !nw.length && !nx.length) return `<section class="rp-sec rp-lk" id="rpj-lk"><div class="rp-bh"><h3>보유 기관 · 관련</h3><span class="rp-bh-s">대시보드 약정내역·미팅노트·라인업에 이 펀드와 맞는 것이 없습니다</span></div></section>`;
    const mgr = [f.manager].concat(arr(f.hold && f.hold.vi)).filter(has);
    const cnt = (L) => { const n = L.filter((g) => !g.self).length, s = L.length - n; return `${n}곳${s ? ` · 당사 ${s}` : ""}`; };
    const list = (L, li) => `<ul class="lu-ml">${L.slice(0, N).map(li).join("")}</ul>${L.length > N ? `<ul class="lu-ml" hidden>${L.slice(N).map(li).join("")}</ul><button type="button" class="rp-more rp-lkm" data-lkmore>${L.length - N}건 더 보기</button>` : ""}`;
    const luBtn = (x) => `<button type="button" class="rp-lu" data-lu="${x.f.no}" title="라인업 펀드 연동 정보(약정 기관·수수료·관련 미팅)"><b>${h(x.f.fund)}</b><span>${x.back ? "다음 호수" : "같은 펀드"} · ${h(x.f.gp || "")}</span>${typeof Lineup !== "undefined" && Lineup.pill ? Lineup.pill(x.f) : ""}</button>`;
    const sub = [mts.length && `<div class="rp-lkc"><div class="rp-lab">관련 미팅 <small>${mts.length}</small></div>${list(mts, mtRow)}</div>`,
      nw.length && `<div class="rp-lkc"><div class="rp-lab">관련 기사 <small>${nw.length}</small></div>${list(nw, (x) => Lineup.newsLi(x, e.keys))}</div>`,
      nx.length && `<div class="rp-lkc"><div class="rp-lab">라인업 <small>${nx.some((x) => x.back) ? "다음 호수 — 전작 실적·이슈를 제안 근거로" : "같은 펀드"}</small></div><div class="rp-lus">${nx.map(luBtn).join("")}</div></div>`].filter(Boolean);
    return `<section class="rp-sec rp-lk" id="rpj-lk"><div class="rp-bh"><h3>보유 기관 <small>${cnt(S)}</small></h3><span class="rp-bh-s">대시보드 약정내역에서 이 ${f.structure === "multi" ? "편입자산(피투자펀드)" : "피투자펀드"}에 ${h(mgr.join(" · ") || "운용사 미기재")} 경유로 약정한 기관 · 누르면 기관 상세</span></div>
      ${S.length ? `<div class="rp-hos">${S.map((g) => hoRow(g, false)).join("")}</div>` : `<p class="rp-none">이 운용사를 거친 약정 행이 없습니다${X.length ? " — 같은 피투자펀드는 아래 다른 경로" : ""}.</p>`}
      ${X.length ? `<details class="rp-hx"><summary>같은 피투자펀드 · 다른 경로 <b>${cnt(X)}</b><small>직접투자·다른 운용사 경유 — 피투자펀드 이슈는 같음</small></summary><div class="rp-hos">${X.map((g) => hoRow(g, true)).join("")}</div></details>` : ""}
      ${sub.length ? `<div class="rp-lkg">${sub.join("")}</div>` : ""}</section>`;
  }
  function holdHtml(hold) {
    return `<div class="rp-tw"><table class="rp-t rp-ht rp-cards"><thead><tr><th class="c-nm">자산</th><th>상태</th><th>유형</th><th>규모</th><th class="c-w">주요 조건</th><th class="c-w">현황</th><th>기준</th></tr></thead><tbody>${hold.map((x) => `<tr>
      <td class="c-nm"><b>${h(x.name)}</b></td><td class="c-st" data-l="상태"><span class="rp-hs ${h(x.level)}">${h(HOLD[x.level] || "")}</span></td><td class="c-s" data-l="유형">${h(x.type)}</td><td class="c-s" data-l="규모">${h(x.size)}</td>
      <td class="c-w" data-l="주요 조건">${h(x.terms)}</td><td class="c-w" data-l="현황">${h(x.status)}</td><td class="c-d" data-l="기준">${h(x.asOf)}</td></tr>`).join("")}</tbody></table></div>`;
  }
  // GP 보고서 기재 목록: 등급 칸(내부등급 3~5 · NA = Non-accrual · W = 등급 없이 Watchlist로만 적힘)
  //   출처 칸 = 그 줄의 src·asOf, 없으면 같은 이름 이슈자산의 분류 근거(cls — 날짜는 수치가 아니라 분류의 기준일이라 '분류 … 기준'). 공개 여부 = pub(true|false), 없으면 출처에 SEC 제출 서류가 있는지로 —
  //   'SEC 공시'는 누구나 볼 수 있는 자료, '투자자 한정'은 투자자에게만 보낸 보고서·회신
  const SEC_DOC = /\b(?:10-[QK]|8-K|N-CSRS?|N-PORT)\b|\bSEC\b|EDGAR/i;
  function gpRows(f) {
    const src = (n) => { const x = arr(f.issues).find((y) => y && y.cls && norm(y.asset) === norm(n.name)), c = (x && x.cls) || {}, s = has(n.src) ? n.src : c.src || "";
      return { src: s, srcAt: has(n.asOf) ? n.asOf + " 기준" : !has(n.src) && has(c.asOf) ? "분류 " + c.asOf + " 기준" : "", pub: typeof n.pub === "boolean" ? n.pub : has(s) ? SEC_DOC.test(s) : null }; };
    const row = (n) => ({ ...n, ...src(n), loc: locOf(arr(f.issues).find((y) => y && norm(y.asset) === norm(n.name))), fund: f.short, fid: f.id });
    return arr(f.nonaccrual).map((n) => ({ ...row(n), na: 1 })).concat(arr(f.watchlist).map(row));
  }
  function gpHtml(list, showFund) {
    const sh = new Set(shared().map((s) => s.key));
    return `<div class="rp-tw"><table class="rp-t rp-gpt${showFund ? "" : " rp-gpt--1"} rp-cards"><thead><tr><th class="c-r">등급</th><th class="c-nm">차주</th><th>업종 · 메모</th><th class="c-n">원금 → 평가</th><th class="c-n">비중</th><th class="c-src">출처 · 기준일</th>${showFund ? `<th>펀드</th>` : ""}</tr></thead><tbody>${list.map((n) => {
      const r = Number(n.rating), rt = n.na ? "na" : r >= 3 && r <= 5 ? String(r) : "w";
      return `<tr><td class="c-r"><span class="rp-rt r${rt}" title="${n.na ? "Non-accrual" : rt === "w" ? "GP Watchlist (등급 미기재)" : "내부등급 " + rt}">${n.na ? "NA" : rt === "w" ? "W" : rt}</span></td>
        <td class="c-nm"><b>${h(n.name)}</b>${sh.has(norm(n.name)) ? ` <span class="rp-sh">공통</span>` : ""}${n.tag ? ` <span class="rp-tag">${h(n.tag)}</span>` : ""}${n.loc ? `<span class="rp-loc">${h(locTxt(n.loc))}</span>` : ""}</td>
        <td class="c-w" data-l="업종 · 메모"><div>${h(n.ind || "")}${n.na && n.note ? `<span class="rp-sub">${h(n.note)}</span>` : ""}</div></td>
        <td class="c-n" data-l="원금 → 평가">${h(n.principal || "—")}${n.na && n.fv ? ` → ${h(n.fv)}` : ""}</td><td class="c-n" data-l="비중">${h(n.pct || "—")}</td>
        <td class="c-src" data-l="출처 · 기준일"><div>${n.pub == null ? "" : `<span class="rp-pub" title="${n.pub ? "미국 SEC에 제출한 서류 — 누구나 볼 수 있음" : "투자자에게만 보낸 보고서·회신 — 공개 자료 아님"}">${n.pub ? "SEC 공시" : "투자자 한정"}</span>`}${val(n.src)}${has(n.srcAt) ? `<span class="rp-sub">${h(n.srcAt)}</span>` : ""}</div></td>
        ${showFund ? `<td data-l="펀드"><button type="button" class="link" data-fund="${h(n.fid)}">${h(n.fund)}</button></td>` : ""}</tr>`;
    }).join("")}</tbody></table></div>`;
  }
  // 바로가기 줄: 지금 보이는 부분 표시(누른 직후 부드럽게 내려가는 동안은 누른 것 그대로)
  let spyHold = 0, spyRaf = 0;
  const setCur = (bar, k) => { if (!bar) return; $$("[data-jump]", bar).forEach((b) => b.setAttribute("aria-current", String(b.dataset.jump === k))); const on = bar.querySelector('[aria-current="true"]');
    if (on && bar.scrollWidth > bar.clientWidth) { const l = on.offsetLeft - 24, r = on.offsetLeft + on.offsetWidth - bar.clientWidth + 24; if (bar.scrollLeft > l) bar.scrollLeft = l; else if (bar.scrollLeft < r) bar.scrollLeft = r; } };
  function spy() {
    const sec = document.querySelector("#p-reports"), bar = document.querySelector("#rpMain .rp-jump");
    if (!bar || !sec || sec.hidden || Date.now() < spyHold) return;
    const off = stick() + bar.offsetHeight + 24, bs = $$("[data-jump]", bar);
    let cur = bs.length ? bs[0].dataset.jump : "";
    bs.forEach((b) => { const t = document.getElementById("rpj-" + b.dataset.jump); if (t && t.getBoundingClientRect().top <= off) cur = b.dataset.jump; });
    if (bs.length && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = bs[bs.length - 1].dataset.jump;
    setCur(bar, cur);
  }
  window.addEventListener("scroll", () => { if (!spyRaf) spyRaf = requestAnimationFrame(() => { spyRaf = 0; spy(); }); }, { passive: true });

  // ── 이슈자산(펀드를 가로질러) ─────────────────────────────
  function paintIssue(el, all) {
    const cnt = (k, v) => all.filter((g) => g[k] === v).length;
    const okLv = (x) => !F.lv || x.level === F.lv, okTr = (x) => !F.tr || (x.trend || "비교불가") === F.tr, okLoc = (x) => !F.loc || areaOf(x) === F.loc;
    const list = all.filter((g) => okLv(g) && okTr(g) && okLoc(g) && (!F.fund || g.entries.some((e) => e.fid === F.fund)));
    // 펀드별 묶음: 펀드 순서대로, 그 펀드의 이슈자산(수준·추이·지역 거르기 적용)
    const byFund = funds().filter((f) => !F.fund || f.id === F.fund).map((f) => ({ f, cards: issuesOf(f).filter((x) => okLv(x) && okTr(x) && okLoc(x)).map((x) => asCard(x)) })).filter((b) => b.cards.length || (!F.lv && !F.tr && !F.loc));
    const shown = grp === "fund" ? byFund.flatMap((b) => b.cards) : list, allOpen = shown.length && shown.every((g) => OPEN.has(g.k || g.key));
    const refs = groups(refsOf).filter((g) => okLv(g) && okTr(g) && okLoc(g) && (!F.fund || g.entries.some((e) => e.fid === F.fund)));
    const opt = (key, v, l, n, sq) => `<button type="button" class="rp-opt" data-f="${key}" data-fv="${h(v)}" aria-pressed="${F[key] === v}">${sq ? `<i class="rp-sq ${h(v)}"></i>` : ""}${l}${n != null ? `<span>${n}</span>` : ""}</button>`;
    const gp = funds().flatMap(gpRows)
      .sort((a, b) => (b.na ? 9 : Number(b.rating) || 3) - (a.na ? 9 : Number(a.rating) || 3));
    el.innerHTML = `<div class="rp-tools">
        <div class="rp-tg" role="group" aria-label="수준"><span class="rp-tg-l">수준</span><div class="rp-opts">${opt("lv", "", "전체", all.length)}${["high", "mid", "low"].map((l) => opt("lv", l, LV[l], cnt("level", l), 1)).join("")}</div></div>
        <div class="rp-tg" role="group" aria-label="추이"><span class="rp-tg-l">추이</span><div class="rp-opts">${opt("tr", "", "전체")}${["악화", "신규", "유지", "개선"].map((t) => opt("tr", t, t, cnt("trend", t))).join("")}</div></div>
        <div class="rp-tg" role="group" aria-label="소재지"><span class="rp-tg-l">소재지</span><div class="rp-opts">${opt("loc", "", "전체")}${AREA.filter((a) => all.some((g) => areaOf(g) === a)).map((a) => opt("loc", a, a, all.filter((g) => areaOf(g) === a).length)).join("")}</div></div>
        <label class="rp-tg"><span class="rp-tg-l">펀드</span><select id="rpIf"><option value="">전체</option>${funds().map((f) => `<option value="${h(f.id)}"${F.fund === f.id ? " selected" : ""}>${h(f.short)}</option>`).join("")}</select></label>
        <div class="rp-tg rp-tg-r" role="group" aria-label="묶기"><span class="rp-tg-l">보기</span><div class="rp-opts">${[["fund", "펀드별"], ["lv", "수준순"]].map(([v, l]) => `<button type="button" class="rp-opt" data-ig="${v}" aria-pressed="${grp === v}">${l}</button>`).join("")}</div></div>
        <button type="button" class="rp-more" id="rpOpenAll">${allOpen ? "모두 접기" : "모두 펼치기"}</button>
      </div>
      ${!shown.length ? `<div class="rp-empty">조건에 맞는 이슈자산이 없습니다. 거르기를 바꿔 보세요.</div>`
        : grp === "fund" ? `<div class="rp-it">${issueHead(false)}${byFund.map(({ f, cards }) => { const c = counts(cards);
            return `<section class="rp-ig"><div class="rp-ig-h"><button type="button" class="rp-ig-n" data-fund="${h(f.id)}">${h(f.short)}</button><span class="rp-ig-s">${h(f.manager || "")} → ${h(f.underlying || "")}</span>
              <span class="rp-ig-d${isOld(f) ? " old" : ""}">${h(f.period)} · ${h(ymd(f.asOf))}</span><span class="rp-ig-c">${cards.length}건${c.high ? ` · <em class="high">높음 ${c.high}</em>` : ""}${c.mid ? ` · <em class="mid">중간 ${c.mid}</em>` : ""}</span></div>
              ${cards.length ? cards.map((x) => issueRow(x, false)).join("") : `<p class="rp-ig-0">운용사 분류 이슈자산 없음 · 부실: ${val((f.E || {}).na)}</p>`}</section>`; }).join("")}</div>`
        : issueTable(list, true)}
      ${refBox(refs, true)}
      ${gp.length ? `<section class="rp-blk"><div class="rp-bh"><h3>GP 보고서 기재 목록 <small>Non-accrual · Watchlist ${gp.length}건</small></h3><span class="rp-bh-s">GP·운용사 보고서에 적힌 그대로 · 등급 없이 Watchlist로만 적힌 차주는 W · SEC 공시 = 공개, 투자자 한정 = 비공개</span></div>${gpHtml(gp, true)}</section>` : ""}
      ${foot()}`;
    $$("[data-f]", el).forEach((b) => b.onclick = () => { F[b.dataset.f] = b.dataset.fv; paint(); });
    $("#rpIf", el).onchange = (e) => { F.fund = e.target.value; paint(); };
    $$("[data-ig]", el).forEach((b) => b.onclick = () => { grp = b.dataset.ig; LS.set("kbnote-rpgrp", grp); paint(); });
    $("#rpOpenAll", el).onclick = () => { shown.forEach((g) => { if (allOpen) { OPEN.delete(g.k || g.key); OPEN.delete(g.key); } else OPEN.add(g.k || g.key); }); paint(); };
  }

  // ── 변동 추이(분기별) ─────────────────────────────────────
  // 데이터: f.trend = { dir, note, points[], cols[[키, 이름, 단위]], q[{ q, d(국문 기준일), off(역외 기준일), ev, <키>: 값 }], kb{ 대시보드 KB증권 지분 } }
  //   표준 키(펀드를 가로질러 비교): gIrr 역외 IRR·수익률 · gMul 역외 배수 · dIrr 국내 수익률 · bp 기준가 · called 소진율 · wl Watchlist
  //   값은 보고서 그대로 — 빈칸은 그 분기 보고서가 없거나 그 칸이 미기재. 변화의 색은 좋아짐(초록)·나빠짐(빨강)만, 소진율·순자산처럼 방향이 없는 지표는 잉크
  const MET = [["gIrr", "역외 IRR · 수익률"], ["gMul", "역외 배수"], ["dIrr", "국내 수익률"], ["bp", "기준가"], ["called", "소진율"], ["wl", "Watchlist"]];
  const TDIR = ["악화", "혼조", "유지", "개선", "비교불가"];
  const UP = new Set(["gIrr", "gMul", "dIrr", "dMul", "bp", "abp", "itd", "qret", "pgi", "tmc", "nps", "dist"]), DOWN = new Set(["wl", "lev"]);
  if (!MET.some((m) => m[0] === TF.m)) TF.m = "gIrr";
  const tq = (f) => arr(f.trend && f.trend.q);
  const qKey = (q) => { let m = /^([1-4])Q(\d{2})$/.exec(q || ""); if (m) return (2000 + +m[2]) * 4 + (+m[1] - 1); m = /^(\d{2})\.(\d{1,2})말$/.exec(q || ""); if (m) return (2000 + +m[1]) * 4 + (+m[2] - 1) / 3; return 1e9; };
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  // 소수 자릿수는 한 줄(같은 지표) 안에서 맞춘다 — % 는 최소 1자리, 배수는 최소 2자리(11 → 11.0%, 1.1 → 1.10x)
  const decs = (v) => { const m = /\.(\d+)$/.exec(String(+(+v).toFixed(4))); return m ? m[1].length : 0; };
  const rowDec = (vals, u) => { const d = Math.max(0, ...vals.filter((v) => num(v) != null).map(decs)); return Math.min(4, u === "%" ? Math.max(1, d) : u === "x" ? Math.max(2, d) : d); };
  const fmtN = (v, u, dp) => { if (v == null) return ""; const d = dp ?? rowDec([v], u); const s = v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); return u === "%" ? s + "%" : u === "x" ? s + "x" : s; };
  const unitOf = (f, k) => { const c = arr(f.trend && f.trend.cols).find((c) => c[0] === k); return c ? c[2] || "" : ""; };
  const labOf = (f, k) => { const c = arr(f.trend && f.trend.cols).find((c) => c[0] === k); return c ? c[1] : ""; };
  // 마지막 두 값의 변화: % 단위는 %p, 배수는 x, 그 밖은 증감률(산출)
  function delta(series, k, u) {
    const pts = series.filter((p) => num(p.v) != null);
    if (pts.length < 2) return null;
    const a = pts[pts.length - 2], b = pts[pts.length - 1], d = b.v - a.v;
    const txt = u === "%" ? `${d > 0 ? "+" : ""}${+d.toFixed(2)}%p` : u === "x" ? `${d > 0 ? "+" : ""}${+d.toFixed(2)}x` : u === "건" ? `${d > 0 ? "+" : ""}${d}건` : a.v ? `${d > 0 ? "+" : ""}${+((d / Math.abs(a.v)) * 100).toFixed(1)}%` : "";
    const tone = !d ? "flat" : UP.has(k) ? (d > 0 ? "better" : "worse") : DOWN.has(k) ? (d > 0 ? "worse" : "better") : "flat";
    return { txt, tone, from: a.q, to: b.q };
  }
  // 작은 선(값이 2개 이상일 때) — 잉크 한 색, 마지막 점만 변화 색
  function spark(series, tone) {
    const pts = series.filter((p) => num(p.v) != null); if (pts.length < 2) return "";
    const W = 64, H = 18, vs = pts.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs), r = hi - lo || 1;
    const xy = pts.map((p, i) => [2 + (i * (W - 4)) / (pts.length - 1), 2 + (H - 4) * (1 - (p.v - lo) / r)]);
    const [lx, ly] = xy[xy.length - 1];
    return `<svg class="rp-spk" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xy.map((c) => c.map((n) => n.toFixed(1)).join(",")).join(" ")}"/><circle class="${tone}" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.4"/></svg>`;
  }
  const dirTag = (d) => `<span class="rp-tr rp-tr--${({ "악화": "worse", "개선": "better", "혼조": "new" })[d] || "na"}">${h(d || "비교불가")}</span>`;
  const qHead = (r) => `<b>${h(r.q)}</b>${r.d ? `<span>국문 ${h(ymd(r.d))}</span>` : ""}${r.off && r.off !== r.d ? `<span>역외 ${h(ymd(r.off))}</span>` : ""}`;

  // 요약 안의 짧은 블록: 방향별 펀드 수 + 한 줄
  function trendBrief() {
    const ts = funds().filter((f) => f.trend), S = D.trendSummary || {};
    if (!ts.length) return "";
    const c = (d) => ts.filter((f) => (f.trend.dir || "비교불가") === d);
    return `<section class="rp-blk"><div class="rp-bh"><h3>분기 변동 <small>${ts.length}개 펀드</small></h3><button type="button" class="rp-more" data-gv="trend">변동 추이 보기</button></div>
      <div class="rp-tb">${has(S.lead) ? `<p class="rp-tb-l">${h(S.lead)}</p>` : ""}
        <div class="rp-tb-d">${TDIR.map((d) => { const l = c(d); return l.length ? `<div><span>${dirTag(d)} <b>${l.length}</b></span><em>${l.map((f) => `<button type="button" class="link" data-fund="${h(f.id)}">${h(f.short)}</button>`).join(" · ")}</em></div>` : ""; }).join("")}</div></div></section>`;
  }

  function paintTrend(el) {
    const all = funds().filter((f) => f.trend), S = D.trendSummary || {}, k = TF.m;
    const cnt = (d) => all.filter((f) => (f.trend.dir || "비교불가") === d).length;
    const rows = all.filter((f) => !TF.dir || (f.trend.dir || "비교불가") === TF.dir);
    // 분기 칸 = 고른 지표 값이 하나라도 있는 분기(오래된 것부터)
    const qs = [...new Set(all.flatMap((f) => tq(f).filter((r) => num(r[k]) != null).map((r) => r.q)))].sort((a, b) => qKey(a) - qKey(b));
    const opt = (key, v, l, n) => `<button type="button" class="rp-opt" data-t${key}="${h(v)}" aria-pressed="${TF[key] === v}">${l}${n != null ? `<span>${n}</span>` : ""}</button>`;
    const body = rows.map((f) => {
      const u = unitOf(f, k), lab = labOf(f, k), byQ = new Map(tq(f).map((r) => [r.q, r]));
      const series = tq(f).slice().sort((a, b) => qKey(a.q) - qKey(b.q)).map((r) => ({ q: r.q, v: num(r[k]) }));
      const dl = lab ? delta(series, k, u) : null, kb = f.trend.kb || {}, dp = rowDec(series.map((p) => p.v), u);
      return `<tr class="rp-ovr" data-row="${h(f.id)}">
        <td class="c-f"><button type="button" class="rp-ov-nm" data-fund="${h(f.id)}">${h(f.short)}</button><span>${lab ? h(lab) : "이 지표 없음"}</span>${has(f.trend.note) ? `<em class="rp-trn" title="${h(f.trend.note)}">${h(f.trend.note)}</em>` : ""}</td>
        ${qs.map((q) => { const r = byQ.get(q), v = r ? num(r[k]) : null;
          return `<td class="c-n c-q" data-l="${h(q)}"${r ? ` title="${h([r.d && "국문 " + r.d, r.off && "역외 " + r.off, r.ev].filter(Boolean).join(" · "))}"` : ""}>${v != null ? h(fmtN(v, u, dp)) : `<i class="rp-q0">·</i>`}</td>`; }).join("")}
        <td class="c-n c-dl" data-l="최근 변화">${dl ? `<span class="rp-dl-v">${spark(series, dl.tone)}<span class="rp-tr rp-tr--${dl.tone}">${h(dl.txt)}</span></span><small>${h(dl.from)} → ${h(dl.to)}</small>` : `<i class="rp-q0">—</i>`}</td>
        <td class="c-d" data-l="방향">${dirTag(f.trend.dir)}</td>
        <td class="c-n" data-l="KB증권 XIRR">${num(kb.xirr) != null ? h(fmtN(kb.xirr, "%", 2)) : "—"}</td></tr>`;
    }).join("");
    el.innerHTML = `${has(S.lead) || arr(S.points).length ? `<section class="rp-blk"><div class="rp-bh"><h3>분기별 변동 요약</h3>${S.asOf ? `<span class="rp-bh-s">${h(S.asOf)} 정리 · 분석 판단(GP 공식 등급 아님)</span>` : ""}</div>
        <div class="rp-tb">${has(S.lead) ? `<p class="rp-tb-l">${h(S.lead)}</p>` : ""}${arr(S.points).length ? `<ul class="rp-tb-p">${S.points.map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : ""}
          ${arr(S.missing).length ? `<div class="rp-tb-m"><div class="rp-lab gap">보고서가 없어 비어 있는 칸</div><ul>${S.missing.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>` : ""}</div></section>` : ""}
      <div class="rp-tools">
        <div class="rp-tg" role="group" aria-label="지표"><span class="rp-tg-l">지표</span><div class="rp-opts rp-opts--w">${MET.map(([v, l]) => opt("m", v, l)).join("")}</div></div>
        <div class="rp-tg" role="group" aria-label="방향"><span class="rp-tg-l">방향</span><div class="rp-opts rp-opts--w">${opt("dir", "", "전체", all.length)}${TDIR.map((d) => (cnt(d) ? opt("dir", d, d, cnt(d)) : "")).join("")}</div></div>
      </div>
      ${rows.length ? `<div class="rp-tw"><table class="rp-t rp-trt rp-cards"><thead><tr><th class="c-f">펀드 · 지표</th>${qs.map((q) => `<th class="c-n c-q">${h(q)}</th>`).join("")}<th class="c-n c-dl">최근 변화</th><th class="c-d">방향</th><th class="c-n c-x">KB증권 XIRR<br><small>26.10말 · 대시보드</small></th></tr></thead><tbody>${body}</tbody></table></div>`
        : `<div class="rp-empty">조건에 맞는 펀드가 없습니다.</div>`}
      <p class="basis rp-foot">분기 = 국문 운용보고서 기준 분기. 역외 수치는 대부분 한 분기 늦습니다(칸에 마우스를 올리면 국문·역외 기준일과 그 분기 주요 변화). 빈칸(·)은 그 분기 보고서가 없거나 미기재입니다. 펀드마다 지표 정의가 달라(예: ADS는 1Y Net Return, EQT VI는 Gross IRR) 펀드 이름 아래의 지표 이름을 함께 보세요. KB증권 XIRR은 대시보드 시딩 관리판(26.10말) 값입니다. 방향은 보고서 수치를 근거로 한 분석 판단입니다.</p>`;
    $$("[data-tm]", el).forEach((b) => b.onclick = () => { TF.m = b.dataset.tm; LS.set("kbnote-rptm", TF.m); paint(); });
    $$("[data-tdir]", el).forEach((b) => b.onclick = () => { TF.dir = b.dataset.tdir; paint(); });
  }

  // 펀드 한 장의 '변동 추이': 지표 × 분기 표 + 주요 변화 줄 + 변동 요인 + KB증권 지분(대시보드)
  function trendSec(f) {
    const t = f.trend; if (!t || !tq(f).length) return "";
    const q = tq(f).slice().sort((a, b) => qKey(a.q) - qKey(b.q)), cols = arr(t.cols), kb = t.kb || null;
    const row = ([k, l, u]) => { const series = q.map((r) => ({ q: r.q, v: num(r[k]) })), dl = delta(series, k, u), uu = u === "건" ? "" : u, dp = rowDec(series.map((p) => p.v), uu);
      return `<tr><th scope="row">${h(l)}${u && u !== "%" && u !== "x" && u !== "건" ? ` <small>${h(u)}</small>` : ""}</th>${q.map((r) => { const v = r[k]; return `<td class="c-n">${v == null ? `<i class="rp-q0">·</i>` : typeof v === "number" ? h(fmtN(v, uu, dp)) : h(v)}</td>`; }).join("")}
        <td class="c-n c-dl">${dl ? `<span class="rp-dl-v">${spark(series, dl.tone)}<span class="rp-tr rp-tr--${dl.tone}">${h(dl.txt)}</span></span>` : ""}</td></tr>`; };
    const kbTxt = kb ? [has(kb.deploy) && "소진율 " + kb.deploy, has(kb.nav) && "NAV " + kb.nav, num(kb.xirr) != null && "XIRR " + fmtN(kb.xirr, "%", 2), has(kb.moic) && "MOIC " + kb.moic, has(kb.dpi) && "DPI " + kb.dpi].filter(Boolean).join(" · ") : "";
    return `<section class="rp-sec" id="rpj-tr"><div class="rp-bh"><h3>변동 추이 <small>${q.length}개 시점</small></h3><span class="rp-bh-s">보고서 수치 그대로 · 빈칸(·) = 보고서 없음·미기재</span></div>
      <p class="rp-tn">${dirTag(t.dir)}<span>${h(t.note || "")}</span></p>
      <div class="rp-tw"><table class="rp-t rp-tq" style="min-width:${180 + q.length * 104 + 120}px"><thead><tr><th>지표</th>${q.map((r) => `<th class="c-n">${qHead(r)}</th>`).join("")}<th class="c-n">최근 변화</th></tr></thead>
        <tbody>${cols.map(row).join("")}<tr class="rp-tq-ev"><th scope="row">주요 변화</th>${q.map((r) => `<td>${h(r.ev || "")}</td>`).join("")}<td></td></tr></tbody></table></div>
      ${arr(t.points).length ? `<ul class="rp-tp">${t.points.map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : ""}
      ${kbTxt ? `<p class="rp-kb"><b>KB증권 지분</b><span>${h(kbTxt)}</span><small>대시보드 시딩 관리판 ${h(ymd(kb.asOf || ""))}</small></p>` : ""}</section>`;
  }

  // 펀드 한 장의 '직전 분기 비교'(f.qcmp — 있을 때만): 묶음별 표(항목 · 이전 · 이번 · 변화 · 해석·출처), 변화 색은 좋아짐·나빠짐만
  function qcmpSec(f) {
    const c = f.qcmp; if (!c || !arr(c.groups).length) return "";
    const tr = (r) => `<tr><th scope="row">${h(r.k)}</th><td class="rp-qa" data-l="${h(c.a)}">${val(r.a)}</td><td class="rp-qb" data-l="${h(c.b)}">${val(r.b)}</td>
      <td class="c-n" data-l="변화">${has(r.c) ? `<span class="rp-tr rp-tr--${h(r.tone || "flat")}">${h(r.c)}</span>` : r.tone !== "flat" ? `<span class="rp-tr rp-tr--${h(r.tone)}">${r.tone === "better" ? "개선" : "악화"}</span>` : ""}</td>
      <td class="rp-qn" data-l="해석·출처">${h(r.n || "")}</td></tr>`;
    return `<section class="rp-sec" id="rpj-qc"><div class="rp-bh"><h3>직전 분기 비교 <small>${h(c.a)} → ${h(c.b)}</small></h3><span class="rp-bh-s">${h([c.aD && ymd(c.aD), c.bD && ymd(c.bD)].filter(Boolean).join(" → "))} · 보고서 수치 그대로, 변화는 산출</span></div>
      ${has(c.lead) ? `<p class="rp-tn"><span>${h(c.lead)}</span></p>` : ""}
      ${c.groups.map((g) => `<div class="rp-qg"><div class="rp-lab">${h(g.t)}</div><div class="rp-tw"><table class="rp-t rp-qc rp-cards"><thead><tr><th>항목</th><th>${h(c.a)}</th><th>${h(c.b)}</th><th class="c-n">변화</th><th>해석 · 출처</th></tr></thead><tbody>${g.rows.map(tr).join("")}</tbody></table></div></div>`).join("")}
      ${arr(c.points).length ? `<ul class="rp-tp">${c.points.map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : ""}</section>`;
  }

  // 펀드 한 장의 '심사부 Q&A'(f.qa — 있을 때만): 줄 = 질문 + 한 줄 답(접힌 채로도 보임), 펼치면 답·근거(분기별 문서·쪽)·보고서에 없는 것·운용사에 물어볼 문구
  function qaSec(f) {
    const c = f.qa, its = c ? arr(c.items) : []; if (!its.length) return "";
    const p = (l, t, sm) => (has(t) ? `<div class="rp-lab">${l}${sm ? ` <small>${sm}</small>` : ""}</div><p>${h(t)}</p>` : "");
    const row = (x, i) => { const k = `qa${i}@${f.id}`; return `<details class="rp-qi" data-k="${h(k)}"${OPEN.has(k) ? " open" : ""}>
      <summary><span class="rp-qi-n">Q${i + 1}</span><span class="rp-qi-t"><b>${h(x.q)}</b><span>${h(x.s)}</span></span><span class="rp-c-c" aria-hidden="true"></span></summary>
      <div class="rp-qi-x"><div class="rp-en-c">${p("답", x.ans)}${p("왜 중요한가", x.why)}${p("질문 뜻", x.mean)}</div>
        <div class="rp-en-c">${arr(x.ev).length ? `<div class="rp-lab">근거 <small>문서·쪽(요약)</small></div><ol class="rp-hist">${x.ev.map((v) => `<li><i>${h(v.d || "")}</i><span>${h(v.t)}</span></li>`).join("")}</ol>` : ""}
          ${p("보고서에 없는 것", x.unk)}${has(x.ask) ? `<div class="rp-q">${p("운용사에 물어볼 문구", x.ask)}</div>` : ""}</div></div></details>`; };
    return `<section class="rp-sec" id="rpj-qa"><div class="rp-bh"><h3>${h(c.title || "Q&A")} <small>${its.length}건</small></h3><span class="rp-bh-s">${h([has(c.date) && ymd(c.date) + " 정리", has(c.asOf) && ymd(c.asOf) + " 보고서 기준"].filter(Boolean).join(" · "))} · 줄을 누르면 근거와 운용사에 물어볼 문구</span></div>
      ${has(c.lead) ? `<p class="rp-tn"><span>${h(c.lead)}</span></p>` : ""}
      <div class="rp-qis">${its.map(row).join("")}</div>
      ${arr(c.notes).length ? `<ul class="rp-tp">${c.notes.map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : ""}
      ${arr(c.terms).length ? `<details class="rp-hx"><summary>용어 풀이 <small>${c.terms.length}개</small></summary><dl class="rp-dl">${c.terms.map((t) => `<div><dt>${h(t.k)}</dt><dd>${h(t.v)}</dd></div>`).join("")}</dl></details>` : ""}
      ${has(c.src) ? `<p class="rp-rel">${h(c.src)}</p>` : ""}</section>`;
  }

  // ── 비교표 ─────────────────────────────────────────────
  const ROWS = [["A", "A · 펀드 식별정보"], ["_asof", "보고 기준일"], ["A.off", "투자대상", "A", ["off"]], ["A.gp", "GP · 운용사", "A", ["gp"]], ["A.st", "구조", "A", ["structure"]], ["A.sg", "투자전략", "A", ["strategy"]], ["A.tg", "목표수익률", "A", ["target"]], ["A.dt", "설정 · 만기", "A", ["incept", "maturity"]],
    ["B", "B · 약정 · 소진 · 회수"], ["B.c", "약정금액", "B", ["commit"]], ["B.d", "소진율 · 누적출자", "B", ["deploy", "called"]], ["B.u", "미인출 약정", "B", ["unfunded"]], ["B.r", "누적 분배 · 회수", "B", ["recovered"]],
    ["C", "C · 성과지표"], ["C.n", "NAV · 기준가", "C", ["nav", "dnav"]], ["C.i", "IRR", "C", ["irr"]], ["C.t", "TVPI · MOIC · DPI", "C", ["tvpi", "moic", "dpi"]], ["C.d", "분배율", "C", ["dist"]], ["C.r", "Total Net Return", "C", ["tnr"]],
    ["D", "D · 포트폴리오 건전성"], ["_hold", "편입자산"], ["D.c", "투자기업 수", "D", ["cos"]], ["D.f", "First Lien / Floating", "D", ["firstlien", "floating"]], ["D.l", "Leverage · LTV", "D", ["lev"]], ["D.e", "EBITDA · 이자보상", "D", ["ebitda", "cover"]], ["D.y", "Yield · Spread", "D", ["yield"]], ["D.s", "섹터 · 분산", "D", ["sector"]],
    ["E", "E · 부실 · 이슈자산"], ["E.n", "Non-accrual", "E", ["na"]], ["E.w", "GP Watchlist", "E", ["wl"]], ["_issues", "이슈자산"], ["_flags", "펀드 단위 이슈"],
    ["F", "F · 유동성 · 환매"], ["F.r", "환매 현황", "F", ["redeem"]], ["G", "G · 이슈 및 대응방안"], ["G.i", "주요 이슈", "G", ["issue"]], ["G.r", "GP 대응", "G", ["resolution"]],
    ["H", "H · 환헤지"], ["H.h", "헤지 · Forward", "H", ["hedge", "fwd"]], ["I", "I · 보수 구조"], ["I.o", "역외 · 하위 GP 보수", "I", ["offFee"]], ["I.d", "국내 보수", "I", ["domFee"]],
    ["J", "J · 거버넌스 · 공시 품질"], ["J.p", "Key Person", "J", ["person"]], ["J.l", "LPA 위반 여부", "J", ["lpa"]], ["J.o", "조직 · 전략 변경", "J", ["org"]], ["_gaps", "공시 누락"]];
  const isGrp = (r) => r.length === 2 && r[0][0] !== "_";
  function cell(f, r, lt) {
    const id = r[0];
    if (id[0] === "_") return special(id, f, lt);
    const g = f[r[2]] || {}, vals = r[3].map((k) => g[k]).filter(has);
    let s = vals.length ? vals.map(h).join(" · ") : NA;
    if (vals.length && /미기재|비공개|미제공/.test(vals.join(" "))) s = `<span class="rp-none">${s}</span>`;
    if (id === "E.n" && arr(f.nonaccrual).length) s = `<b class="rp-hot">${arr(f.nonaccrual).length}건</b> · ` + s;
    return s;
  }
  function special(id, f, lt) {
    const cc = (c) => ["high", "mid", "low"].filter((k) => c[k]).map((k) => `${lvTag(k)} <b>${c[k]}</b>`).join(" ");
    if (id === "_asof") { const old = isOld(f, lt); return `<span class="rp-cd${old ? " old" : ""}">${h(f.period)} · ${h(f.asOf || "미기재")}</span>${has(f.asOfNote) ? `<div class="rp-sub">${h(f.asOfNote)}</div>` : ""}`; }
    if (id === "_hold") { const x = arr(f.holdings); if (!x.length) return `<span class="rp-none">단일 피투자펀드</span>`; return `<b>${x.length}건</b><ul class="rp-hl">${x.map((y) => `<li><span class="rp-hs ${h(y.level)}"></span>${h(y.name)}</li>`).join("")}</ul>`; }
    if (id === "_issues") { const is = issuesOf(f); if (!is.length) return `<span class="rp-none">없음</span>`; return `<div class="rp-cc">${cc(counts(is))}</div><div class="rp-sub">${is.slice(0, 5).map((x) => h(x.asset)).join(" / ")}${is.length > 5 ? ` 외 ${is.length - 5}건` : ""}</div>`; }
    if (id === "_flags") { const fl = arr(f.flags); if (!fl.length) return `<span class="rp-none">없음</span>`; return `<div class="rp-cc">${cc(counts(fl))}</div><div class="rp-sub">${fl.map((x) => h(x.title)).join(" / ")}</div>`; }
    if (id === "_gaps") { const g = arr(f.gaps); if (!g.length) return `<span class="rp-none">없음</span>`; return `<b>${g.length}건</b><div class="rp-sub">${g.map(h).join(" · ")}</div>`; }
    return "";
  }
  function paintCmp(el) {
    const all = funds(); if (!PICK.size) all.forEach((f) => PICK.add(f.id));
    const fs = all.filter((f) => PICK.has(f.id)), lt = latest();
    const picks = `<div class="rp-tools rp-pick" role="group" aria-label="비교할 펀드"><span class="rp-tg-l">비교할 펀드 <b>${fs.length}</b> / ${all.length}</span><div class="rp-cks">${all.map((f) => `<button type="button" class="rp-ck" data-pk="${h(f.id)}" aria-pressed="${PICK.has(f.id)}">${h(f.short)}</button>`).join("")}</div></div>`;
    let body = "";
    if (!fs.length) body = `<div class="rp-empty">비교할 펀드를 하나 이상 고르세요.</div>`;
    else if (mob()) {   // 휴대폰: 항목 묶음(A~J)별 접이식 — 항목마다 펀드 값을 차례로
      let cur = null; const out = [];
      ROWS.forEach((r) => {
        if (isGrp(r)) { cur = { t: r[1], rows: [] }; out.push(cur); return; }
        cur.rows.push(`<div class="rp-cr"><div class="rp-cr-l">${h(r[1])}</div>${fs.map((f) => `<div class="rp-cr-v"><span class="rp-cr-f">${h(f.short)}</span><div>${cell(f, r, lt)}</div></div>`).join("")}</div>`);
      });
      body = `<div class="rp-cm">${out.map((g, i) => `<details class="rp-cg"${i < 2 ? " open" : ""}><summary>${h(g.t)}</summary>${g.rows.join("")}</details>`).join("")}</div>`;
    } else {
      let t = `<thead><tr><th class="rp-c0">항목</th>${fs.map((f) => `<th><button type="button" class="rp-chd" data-fund="${h(f.id)}"><b>${h(f.short)}</b><span>${h(f.manager || "")} → ${h(f.underlying || "")}</span><span class="d${isOld(f, lt) ? " old" : ""}">${h(f.period)} · ${h(ymd(f.asOf))}</span></button></th>`).join("")}</tr></thead><tbody>`;
      ROWS.forEach((r) => {
        if (isGrp(r)) { t += `<tr class="rp-grp"><th class="rp-c0">${h(r[1])}</th><td colspan="${fs.length}"></td></tr>`; return; }
        t += `<tr><th class="rp-c0">${h(r[1])}</th>${fs.map((f) => `<td>${cell(f, r, lt)}</td>`).join("")}</tr>`;
      });
      body = `<div class="rp-cw"><table class="rp-cmp">${t}</tbody></table></div>`;
    }
    el.innerHTML = `${picks}${body}<p class="basis rp-foot">10개 표준 항목(A~J)으로 펀드를 나란히 봅니다. 기준일이 서로 다르니 수치는 기준일과 함께 보세요. 펀드 이름을 누르면 그 펀드 정리로 갑니다.</p>`;
    $$("[data-pk]", el).forEach((b) => b.onclick = () => { const k = b.dataset.pk; if (PICK.has(k)) PICK.delete(k); else PICK.add(k); if (!PICK.size) all.forEach((f) => PICK.add(f.id)); paint(); });
  }

  // ── 공시·확인 ──────────────────────────────────────────
  function paintDisc(el) {
    const fl = flagsAll(), nG = funds().reduce((a, f) => a + arr(f.gaps).length, 0), nC = funds().reduce((a, f) => a + arr(f.checks).length, 0);
    el.innerHTML = `<section class="rp-blk"><div class="rp-bh"><h3>펀드 단위 이슈 <small>${fl.length}건</small></h3><span class="rp-bh-s">한 자산에 국한되지 않는 이슈 — 포트폴리오 전체·환매·차입·환헤지·공시 수준 등</span></div>
        ${fl.length ? `<div class="rp-fls">${fl.map((x) => flagRow(x, true)).join("")}</div>` : `<div class="rp-empty">펀드 단위 이슈가 없습니다.</div>`}</section>
      <section class="rp-blk"><div class="rp-bh"><h3>공시 누락 · 수치 확인 <small>누락 ${nG}건 · 확인 ${nC}건</small></h3><span class="rp-bh-s">운용사에 보완·확인 요청할 항목</span></div>
        <div class="rp-dg">${funds().map((f) => { const g = arr(f.gaps), c = arr(f.checks), d = arr(f.derived);
          return `<div class="rp-dc"><div class="rp-dc-h"><button type="button" class="rp-dc-n" data-fund="${h(f.id)}">${h(f.short)}</button><span${isOld(f) ? ' class="old"' : ""}>${h(f.period)} · ${h(ymd(f.asOf))}</span></div>
            <div class="rp-dc-b">${g.length ? `<div><div class="rp-lab gap">공시 누락 <small>${g.length}</small></div><ul>${g.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>` : ""}
            ${c.length ? `<div><div class="rp-lab chk">수치 확인 <small>${c.length}</small></div><ul>${c.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>` : ""}
            ${d.length ? `<details class="rp-dd"><summary>산출 근거 ${d.length}</summary><ul>${d.map((x) => `<li>${h(x)}</li>`).join("")}</ul></details>` : ""}
            ${!g.length && !c.length ? `<p class="rp-none">없음</p>` : ""}</div></div>`; }).join("")}</div></section>
      ${foot()}`;
  }

  // ── 확인 요청(그 밖에 ③ — 개선 점검 26번) ────────────────────
  // 운용사에 물어볼 것을 운용사 → 펀드로 모은 목록: LP 확인 질문(이슈자산 issues[].question · 펀드 단위 flags[].question — 높음부터)·공시 누락(gaps)·수치 확인(checks).
  // '답 받음' 체크는 이 기기에만(localStorage) — 다음 보고서에서 풀린 요청은 Claude 가 f.resolved 로 옮겨 '지난 요청 중 해소'로 남긴다(docs/REPORTS.md).
  const ASK_K = "kbnote-rpask", AKIND = { q: "이슈자산", fq: "펀드 단위", mq: "모니터링", gap: "공시 누락", chk: "수치 확인" };
  let AK = null;
  const hash = (s) => { let x = 5381; for (const c of String(s)) x = ((x << 5) + x + c.codePointAt(0)) >>> 0; return x.toString(36); };
  const askSet = () => { if (!AK) { try { AK = new Set(JSON.parse(LS.get(ASK_K, "[]"))); } catch (e) { AK = new Set(); } } return AK; };
  const askSave = () => { const live = new Set(funds().flatMap((f) => asksOf(f).map((x) => x.k))); LS.set(ASK_K, JSON.stringify([...askSet()].filter((k) => live.has(k)))); };
  function asksOf(f) {
    const q = issuesOf(f).filter((x) => has(x.question)).map((x) => ({ kind: "q", lv: x.level, ctx: x.asset, t: x.question }))
      .concat(arr(f.flags).filter((x) => x && has(x.question)).map((x) => ({ kind: "fq", lv: x.level, ctx: x.title, t: x.question })))
      .sort((a, b) => lvo(a.lv) - lvo(b.lv))
      .concat(refsOf(f).filter((x) => has(x.question)).map((x) => ({ kind: "mq", ctx: x.asset, t: x.question })));   // 운용사가 분류하지 않은 자산의 질문은 수준 없이 뒤에
    return q.concat(arr(f.gaps).filter(has).map((t) => ({ kind: "gap", t: String(t) })), arr(f.checks).filter(has).map((t) => ({ kind: "chk", t: String(t) })))
      .map((x) => ({ ...x, k: `${f.id}:${x.kind}:${hash(x.t + "|" + (x.ctx || ""))}` }));
  }
  function askGroups() {
    const S = askSet(), G = new Map();
    funds().forEach((f) => {
      const it = asksOf(f).map((x) => ({ ...x, done: S.has(x.k) })), rs = arr(f.resolved).filter((x) => x && has(x.t));
      if (!it.length && !rs.length) return;
      const m = String(f.manager || "").trim() || "운용사 미기재";
      if (!G.has(m)) G.set(m, { m, fs: [], open: 0, done: 0, hi: 0 });
      const g = G.get(m); g.fs.push({ f, it, rs });
      it.forEach((x) => { if (x.done) g.done++; else { g.open++; if (x.lv === "high") g.hi++; } });
    });
    return [...G.values()].sort((a, b) => b.hi - a.hi || b.open - a.open || a.m.localeCompare(b.m, "ko"));
  }
  const askOpen = () => (D ? askGroups().reduce((a, g) => a + g.open, 0) : 0);
  function askText(g) {
    const one = (x) => (x.kind === "q" || x.kind === "fq" || x.kind === "mq" ? `[${AKIND[x.kind]}${has(x.ctx) ? " · " + x.ctx : ""}] ` : `[${AKIND[x.kind]}] `) + String(x.t).trim();
    const fs = g.fs.map(({ f, it }) => ({ f, it: it.filter((x) => !x.done) })).filter((x) => x.it.length);
    return `${g.m} — 운용보고서 확인 요청 (${typeof today === "function" ? today() : ""})\n\n` + fs.map(({ f, it }) =>
      `■ ${f.short} (${[f.period, has(f.asOf) && "기준일 " + f.asOf].filter(has).join(" · ")})\n${it.map((x, i) => `${i + 1}. ${one(x)}`).join("\n")}`).join("\n\n");
  }
  function paintAsk(el) {
    const all = LS.get("kbnote-rpaskall", "") === "1", G = askGroups(), nO = G.reduce((a, g) => a + g.open, 0), nD = G.reduce((a, g) => a + g.done, 0);
    const item = (x) => `<li class="rp-aski${x.done ? " done" : ""}"><label><input type="checkbox" data-ak="${h(x.k)}"${x.done ? " checked" : ""} aria-label="답 받음">
      <span class="rp-askt"><span class="rp-askm"><em class="rp-askk k-${x.kind}">${AKIND[x.kind]}</em>${x.lv ? lvTag(x.lv) : ""}${has(x.ctx) ? `<b>${h(x.ctx)}</b>` : ""}</span><span class="rp-askq">${h(x.t)}</span></span></label></li>`;
    const fund = ({ f, it, rs }) => { const show = all ? it : it.filter((x) => !x.done), dn = it.length - it.filter((x) => !x.done).length;
      return `<div class="rp-askf"><div class="rp-dc-h"><button type="button" class="rp-dc-n" data-fund="${h(f.id)}">${h(f.short)}</button><span${isOld(f) ? ' class="old"' : ""}>${h(f.period)} · ${h(ymd(f.asOf))}${dn && !all ? ` · 답 받음 ${dn}` : ""}</span></div>
        ${show.length ? `<ol class="rp-askl">${show.map(item).join("")}</ol>` : `<p class="rp-none">${it.length ? "모두 답 받음" : "요청 없음"}</p>`}
        ${rs.length ? `<details class="rp-dd rp-askr"><summary>지난 요청 중 해소 ${rs.length}</summary><ul>${rs.map((x) => `<li>${h(x.t)}${has(x.by) || has(x.note) ? ` <small>${h(rj(has(x.by) ? x.by + " 보고서" : "", x.note))}</small>` : ""}</li>`).join("")}</ul></details>` : ""}</div>`; };
    el.innerHTML = `<section class="rp-blk rp-askh"><div class="rp-bh"><h3>확인 요청 <small>아직 ${nO}건${nD ? ` · 답 받음 ${nD}건` : ""}</small></h3>
        <span class="rp-bh-s">운용사별로 모은 LP 확인 질문(이슈자산·펀드 단위, 높음부터)·공시 누락·수치 확인 · '답 받음' 체크는 이 기기에만 · 복사해 메일에 붙이기</span></div>
        ${nD ? `<label class="rp-askall"><input type="checkbox" id="rpAskAll"${all ? " checked" : ""}> 답 받은 것도 보기</label>` : ""}</section>
      ${G.length ? G.map((g, i) => `<section class="rp-blk rp-askg"><div class="rp-bh"><h3>${h(g.m)} <small>${g.open ? `${g.open}건${g.hi ? ` · 높음 ${g.hi}` : ""}` : "모두 답 받음"}</small></h3><span class="rp-bh-s">펀드 ${g.fs.length}개</span>
          <button type="button" class="btn sm rp-askcp" data-askcp="${i}"${g.open ? "" : " disabled"} title="답 받지 않은 요청만 — 운용사에 보낼 메일 본문">운용사별 복사</button></div>
        ${g.fs.map(fund).join("")}</section>`).join("") : `<div class="rp-empty">운용사에 확인할 요청이 없습니다.</div>`}
      ${foot()}`;
    const t = $("#rpAskAll", el); if (t) t.onchange = () => { LS.set("kbnote-rpaskall", t.checked ? "1" : ""); paint(); };
    $$("[data-ak]", el).forEach((c) => c.onchange = () => { const S = askSet(); if (c.checked) S.add(c.dataset.ak); else S.delete(c.dataset.ak); askSave(); const y = window.scrollY; paint(); window.scrollTo({ top: y }); });
    $$("[data-askcp]", el).forEach((b) => b.onclick = () => { const g = G[+b.dataset.askcp]; if (!g) return;
      const t = askText(g), say = "확인 요청을 복사했습니다 — 메일에 붙여 넣으세요.";
      if (typeof shareText === "function") shareText(`${g.m} 확인 요청`, t, say); else if (typeof copy === "function") copy(t, say); });
  }

  // 휴대폰 ↔ PC 폭이 바뀌면 다시 그림(비교표 표 ↔ 접이식)
  let rt = 0, lastMob = mob();
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { const sec = document.querySelector("#p-reports"); if (D && sec && !sec.hidden && lastMob !== mob()) { lastMob = mob(); paint(); } }, 200); });

  // 시험(smoke): 대시보드·미팅을 바꾼 뒤 다시 모으기
  function _reset() { LX = null; lxP = null; lxNone = false; OX = null; AK = null; }
  return { render, data, open, go, scope: () => scope, groups: () => (D ? groups() : []), refGroups: () => (D ? groups(refsOf) : []), issuesOf, refsOf, locTxt, norm, heldBy, heldNow, rowFunds, links, fund: fundBy, holdTxt: hoSub, askOpen, _reset };
})();
