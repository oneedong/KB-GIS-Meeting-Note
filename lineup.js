/*
 * 라인업 탭 — 해외대체 펀드 라인업(고객 제공용 엑셀 'Fund Line-up')을 휴대폰·PC에서 찾아보는 읽기 전용 화면.
 * 데이터: lineup.enc.json (미팅노트 DB와 같은 비밀번호·salt 로 잠근 사본. scripts/lineup_build.py → scripts/vault.mjs)
 *   { asof, title, source, acs[], notice[], funds[]: { no, fund, note?, gp, ac, type, strategy, target, geo, structure,
 *     size, ret, status, timeline, overview, details, track, lastmod('YY.MM.DD), lm(YYYY-MM-DD) } }
 *   funds[].mk·mks = '마케팅 라인업' 시트(LP용 PDF 원본)의 주요 내용 표 — A4 인쇄(openPrint)에만 쓴다.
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
  function open(no) { ac = ""; st = ""; q = ""; recent = false; cy = ""; geo = ""; sr = ""; focus = Number(no); }
  function render() { if (!D && state !== "loading" && state !== "error") ensure(); paint(); }

  const dot = (iso) => (iso ? iso.replace(/-/g, ".") : "");
  // 최근 수정 = 가장 최근 수정일과 같은 주(6일 안)에 고친 펀드 — 이번 업데이트에서 바뀐 펀드(주 1회 갱신이면 지난번 것은 빠진다)
  function recentSet() {
    if (D.diff) return new Set(D.funds.filter((f) => f.chg || f.nw).map((f) => f.no));   // 이번 갱신에서 칸이 바뀌었거나 새로 들어온 펀드(scripts/lineup_diff.mjs)
    const last = D.funds.map((f) => f.lm).filter(Boolean).sort().pop();
    if (!last) return new Set();
    const t = new Date(last + "T00:00:00").getTime() - 6 * 864e5;
    return new Set(D.funds.filter((f) => f.lm && new Date(f.lm + "T00:00:00").getTime() >= t).map((f) => f.no));
  }
  // ── 거르기·정렬 꼬리표(사용자 요청 2026-12-21 '그 밖에' — 통화·지역 필터와 클로징 일정 순 정렬) ─────────────
  // 셀 글자는 그대로 두고 칸 글자에서 읽기만 한다: 통화(목표규모·모집 일정·구조의 €·$ 등), 지역(투자지역 — 비중이 10% 미만으로만 나온 지역·'제외'는 빼고),
  // 구조(Closed-end / Open-end·Evergreen·Perpetual·BDC), 클로징(모집 일정의 'Final close …'·'다음/추가 클로징·1st close …' 뒤 첫 날짜).
  const CUR = [["USD", /US\$|USD|(^|[^A-Za-z])\$/], ["EUR", /€|\bEUR\b/], ["GBP", /£|\bGBP\b/], ["JPY", /¥|\bJPY\b/], ["CAD", /C\$|\bCAD\b/], ["AUD", /A\$|\bAUD\b/]];
  const GEO = [["북미", /북미|미국|캐나다|North America/gi], ["유럽", /유럽|영국|독일|프랑스|네덜란드|베네룩스|스페인|이탈리아|폴란드|스웨덴|스위스|아일랜드|노르딕|Europe/gi],
    ["아시아·태평양", /아시아|태평양|일본|호주|한국|싱가포르|뉴질랜드|중국|홍콩|인도|APAC|Asia/gi], ["중남미·기타", /라틴|중남미|남미|브라질|멕시코|콜롬비아|성장시장|신흥|중동|아프리카/gi],
    ["글로벌·OECD", /글로벌|Global|OECD|전\s?세계/gi]];
  const STRS = ["Closed-end", "Open-end·Evergreen"];
  const pad2 = (n) => String(n).padStart(2, "0");
  // 날짜 조각('27.03 · '26.12.31 · '27.H1 · '26.Q4 · '26말 · '27 중순 · '26년 내) → 정렬용 날짜(달만 있으면 그 달 말일, 해만 있으면 초 2월·중순 6월·그 밖 12월)
  const TOK = /'(\d{2})(?:\.(H[12]|Q[1-4]|[1-4]Q|\d{1,2})(?:\.(\d{1,2}))?)?(?:\s*년)?(?:\s*(말|초|중순|중반|상반기|하반기|내|중)(?![가-힣]))?/i;
  function when(s) {
    const m = TOK.exec(String(s || "")); if (!m) return null;
    const y = 2000 + +m[1], p = (m[2] || "").toUpperCase(), q = m[4] || "";
    let mo = /^H[12]$/.test(p) ? (p === "H1" ? 6 : 12) : /Q/.test(p) ? 3 * +p.replace(/\D/g, "") : p ? +p : 0;
    if (mo > 12) return null;
    const byMonth = !!mo;
    if (!mo) mo = q === "초" ? 2 : /^(중순|중반|중|상반기)$/.test(q) ? 6 : 12;
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const day = m[3] ? +m[3] : byMonth && !/[HQ]/.test(p) && q === "초" ? 5 : byMonth && q === "중순" ? 15 : last;
    let raw = m[0].trim();
    const r2 = /^\s*~\s*/.exec(String(s).slice(m.index + m[0].length)), m2 = r2 && TOK.exec(String(s).slice(m.index + m[0].length + r2[0].length));
    if (m2 && m2.index === 0) raw += "~" + m2[0].trim();   // '26말~'27초 — 글자는 범위 그대로, 정렬은 앞 날짜
    return { raw, d: `${y}-${pad2(mo)}-${pad2(day)}`, ym: `${y}-${pad2(mo)}`, exact: !!m[3] };
  }
  function closes(f) {
    let fc = null; const nx = [];
    String(f.timeline || "").split(/\n|\s\/\s/).forEach((sg) => {
      const fm = /final\s*close/i.exec(sg);
      if (fm) { const rest = sg.slice(fm.index + fm[0].length); if (!/^\s*(미발표|미정)/.test(rest)) { const w = when(rest); if (w && !fc) fc = w; } }
      const re = /(다음\s*클로징|추가\s*클로징|closing\s+[0-9a-z]+|(?:1st|first|initial|2nd|second|3rd|third|\d+th)\s*close)/gi; let m;
      while ((m = re.exec(sg.slice(0, fm ? fm.index : undefined)))) {
        const rest = sg.slice(m.index + m[0].length); if (/^\s*(미실시|미발표|미정)/.test(rest)) continue;
        const w = when(rest.split(/final\s*close/i)[0]); if (w) nx.push(w);
      }
    });
    return { fc, nx };
  }
  const TG = new WeakMap();
  function tags(f) {
    let t = TG.get(f); if (t) return t;
    const money = [f.size, f.timeline, f.structure].join("\n"), g = String(f.geo || "");
    const geo = GEO.filter(([, re]) => {   // 그 지역 말 바로 뒤 비중(%)이 모두 10% 미만이면 뺀다 · '…제외'도 뺀다
      let any = false, pc = [], m; re.lastIndex = 0;
      while ((m = re.exec(g))) {
        const after = g.slice(m.index + m[0].length, m.index + m[0].length + 24);
        if (/^(?:·[가-힣]+)*\s*제외/.test(after)) continue;
        any = true; const p = /^[가-힣A-Za-z]*\s*(?:약\s*)?(\d+(?:\.\d+)?)\s*%/.exec(after); if (p) pc.push(+p[1]);
      }
      return any && (!pc.length || Math.max(...pc) >= 10);
    }).map(([k]) => k);
    const s = String(f.structure || ""), sv = `${f.strategy || ""} ${f.type || ""}`;
    const str = /open-?end|evergreen|perpetual|\bBDC\b|개방형/i.test(s) ? STRS[1] : /closed-?end|폐쇄형/i.test(s) ? STRS[0] : /\bBDC\b|evergreen|open-?end|perpetual/i.test(sv) ? STRS[1] : "";
    t = { cur: CUR.filter(([, re]) => re.test(money)).map(([k]) => k), geo, str, cl: closes(f) };
    TG.set(f, t); return t;
  }
  const todayIso = () => (typeof today === "function" ? today() : new Date().toISOString().slice(0, 10));
  const ahead = (w, now) => !!w && (w.exact ? w.d >= now : w.ym >= now.slice(0, 7));   // 아직 안 지난 일정(달만 있으면 그 달까지)
  // 카드에 보일 다가오는 클로징: 다음 클로징(가장 이른 것) · Final close — 모집 완료 펀드는 빼고
  function nextCl(f) {
    if (f.status === "모집 완료") return null;
    const { fc, nx } = tags(f).cl, now = todayIso(), n = nx.filter((w) => ahead(w, now)).sort((a, b) => a.d.localeCompare(b.d))[0] || null, F = ahead(fc, now) ? fc : null;
    if (!n && !F) return null;
    return { n: n && (!F || n.d < F.d) ? n : null, F, key: [n, F].filter(Boolean).map((w) => w.d).sort()[0] };
  }
  let cy = "", geo = "", sr = "", sort = "";
  const SORTS = [["", "라인업 순"], ["close", "클로징 가까운 순"], ["lm", "최근 수정 순"]];
  const words = () => q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (f) => FIELDS.map((k) => f[k] || "").join("\n").toLowerCase();
  function mark(s) {   // 검색어 표시(글자는 그대로, 이스케이프 뒤에 감싼다)
    let out = h(s);
    words().forEach((w) => { const e = h(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); if (e) out = out.replace(new RegExp(e, "gi"), (m) => `<mark>${m}</mark>`); });
    return out;
  }
  const val = (s) => (s && s !== "-" ? mark(s) : `<span class="lu-na">-</span>`);

  // 긴 칸은 줄로 나눠 보여준다(사용자 요청 2026-12-24 '개요 가독성') — 글자는 엑셀 그대로이고 줄만 바꾼다.
  // 나누면서 화면에서 빠지는 글자('[ ]'·' / '·' – ')는 <s>(안 보이는 글자)로 남겨 복사·검색에는 그대로 있다. 나누는 규칙은 엑셀 인쇄 시트(scripts/lineup_a4.py)와 같다.
  const hid = (t) => `<s>${h(t)}</s>`;
  const JOIN = /^(?:(?:Net|Gross|Unlevered|Levered|TVPI|DPI|MOIC|Multiple)\b|\d+(?:\.\d+)?(?:%|x\b)|\d+년\s)/;   // 'Gross 20% / Net 15%' 처럼 한 값이 이어진 것은 나누지 않는다
  function cutAt(t, hit) {   // 괄호 밖에서만 자른다. hit(남은 글자) = 잘라 낼 글자 수(0 = 그 앞에서 자르기만), 안 자르면 -1
    const out = []; let d = 0, a = 0;
    for (let i = 0; i < t.length; i++) {
      const c = t[i]; if (c === "(") d++; else if (c === ")") d = Math.max(0, d - 1);
      const n = d ? -1 : hit(t.slice(i, i + 40), i); if (n < 0 || (n === 0 && i === a)) continue;
      out.push({ t: t.slice(a, i), sep: t.slice(i, i + n) }); a = i + n; i = Math.max(i, a - 1);
    }
    out.push({ t: t.slice(a), sep: "" }); return out;
  }
  const slash = (t) => cutAt(t, (r) => (r.startsWith(" / ") && !JOIN.test(r.slice(3)) ? 3 : -1));
  const circled = (t) => cutAt(t, (r) => (/^[①-⑳]/.test(r) ? 0 : -1));
  const ln = (x, cls) => `<span class="lu-ln${cls ? " " + cls : ""}">${x}</span>`;
  function long(k, v) {
    if (!has(v)) return val(v);
    const rows = String(v).split("\n"), nl = (i) => (i < rows.length - 1 ? hid("\n") : "");
    if (k === "overview") return rows.map((r, i) => {
      const m = /^(\[)([^\]]{1,12})(\])(\s*)([\s\S]*)$/.exec(r), ps = circled(m ? m[5] : r);
      const li = ps.map((p) => (/^[①-⑳]/.test(p.t) ? ln(`<em>${h(p.t[0])}</em>${mark(p.t.slice(1))}`, "li") : p.t.trim() ? ln(mark(p.t)) : hid(p.t))).join("");
      if (!m) return li + nl(i);
      const lab = `${hid(m[1])}${mark(m[2])}${hid(m[3])}`;   // 번호 항목이 이어지면 이름표를 따로 한 줄, 글 하나면 글 앞에
      return (/^[①-⑳]/.test(ps[0].t) ? `<b class="lu-ol">${lab}${hid(m[4])}</b>${li}` : ln(`<em class="lu-or">${lab}</em>${mark(m[4])}${ps.map((p) => mark(p.t)).join("")}`)) + nl(i);
    }).join("");
    if (k === "track") return rows.map((r, i) => {
      const m = /^([^–]{2,90}?)( – )([\s\S]+)$/.exec(r);
      return ln(m ? `<b>${mark(m[1])}</b>${hid(m[2])}${mark(m[3])}` : mark(r)) + nl(i);
    }).join("");
    return rows.map((r, i) => slash(r).map((p) => ln(mark(p.t) + (p.sep ? hid(p.sep) : ""))).join("") + nl(i)).join("");
  }

  const tagOk = (v, list) => !v || (v === "-" ? !list.length : list.includes(v));
  function filtered(base) {
    const ws = words(), rs = recent ? recentSet() : null;
    return D.funds.filter((f) => { const t = tags(f);
      return (!base || !ac || f.ac === ac) && (!st || f.status === st) && (!rs || rs.has(f.no)) && tagOk(cy, t.cur) && tagOk(geo, t.geo) && tagOk(sr, t.str ? [t.str] : [])
        && ws.every((w) => hay(f).includes(w)); });
  }
  const anyF = () => !!(q || st || recent || cy || geo || sr);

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
    const rc = recentSet().size, nNa = D.funds.filter((f) => !STATUS.includes(f.status)).length;
    // 거르기 선택(전체 펀드 기준 개수) — 값이 없는 펀드는 '미기재'
    const opt = (cur, all, lab) => { const cnt = (v) => D.funds.filter((f) => tagOk(v, lab(f))).length;
      return all.filter((v) => cnt(v)).concat(cnt("-") ? ["-"] : []).map((v) => `<option value="${h(v)}"${v === cur ? " selected" : ""}>${h(v === "-" ? "미기재" : v)} ${cnt(v)}</option>`).join(""); };
    el.innerHTML = `
      <header class="k-hd lu-head"><div><h2>해외대체 펀드 라인업</h2>
        <p class="k-lead"><b>기준일 ${h(dot(D.asof))}</b>${D.generatedAt ? ` · ${h(D.generatedAt)} 정리` : ""}</p></div><div class="lu-hb"><button type="button" class="btn" id="luA4">A4 인쇄</button></div></header>
      <div id="luKpi"></div>
      <div class="lu-top2"><div id="luChg"></div><div id="luNews"></div></div>
      <div class="lu-tools">
        <input id="luq" type="search" placeholder="펀드명·운용사·전략·지역·일정 검색" value="${h(q)}" aria-label="라인업 검색">
        <select id="luSt" aria-label="모집 상태"><option value="">상태 전체</option>${sts.map((s) => `<option${s === st ? " selected" : ""}>${h(s)}</option>`).join("")}</select>
        <select id="luCur" aria-label="통화" title="목표규모·모집 일정·구조 칸의 통화 표기(€·$ 등)"><option value="">통화 전체</option>${opt(cy, CUR.map(([k]) => k), (f) => tags(f).cur)}</select>
        <select id="luGeo" aria-label="투자지역" title="투자지역 칸 — 비중 10% 미만으로만 나온 지역은 뺌"><option value="">지역 전체</option>${opt(geo, GEO.map(([k]) => k), (f) => tags(f).geo)}</select>
        <select id="luStr" aria-label="펀드구조" title="펀드구조 칸 — Open-end·Evergreen·Perpetual·BDC / Closed-end"><option value="">구조 전체</option>${opt(sr, STRS, (f) => (tags(f).str ? [tags(f).str] : []))}</select>
        <select id="luSort" aria-label="정렬">${SORTS.map(([v, l]) => `<option value="${v}"${v === sort ? " selected" : ""}>${l}</option>`).join("")}</select>
        <button class="qbtn" id="luNew" type="button" aria-pressed="${recent}" title="${D.diff ? `이번 갱신(${h(dot(D.diff.from))} → ${h(dot(D.diff.to))})에서 칸이 바뀌었거나 새로 들어온 펀드만` : "이번 업데이트(가장 최근 수정일에서 6일 안)에 고친 펀드만"}">${D.diff ? "이번 갱신" : "최근 수정"} <span>${rc}</span></button>
      </div>
      <div class="utabs lu-seg" role="group" aria-label="자산군"></div>
      <div class="lu-cnt" id="luCnt"></div>
      <div id="luBody"></div>
      <div id="luCart" class="lu-cart" role="region" aria-label="담은 펀드" hidden></div>
      <p class="basis">${D.notice.map(h).join("<br>")}<br>원본: ${h(D.source || "")} · ${h(D.generatedAt || "")} 정리 · 엑셀 셀 글자를 그대로 보여주는 읽기 전용 화면입니다.
        통화·지역·구조·클로징 일정은 칸 글자에서 읽은 거르기용 표시입니다(셀은 그대로).</p>`;
    Dash.blocks([{ t: "kpis", id: "k", items: [
      { l: "전체 펀드", v: D.funds.length, f: "n0", u: "개", s: `${D.acs.length}개 자산군` },
      { l: "모집 중", v: n("모집 중"), f: "n0", u: "개", s: "Closed-end 펀드레이징 진행" },
      { l: "상시 모집", v: n("상시 모집"), f: "n0", u: "개", s: "Evergreen·BDC 등" },
      ...(n("모집 예정") ? [{ l: "모집 예정", v: n("모집 예정"), f: "n0", u: "개", s: "모집 개시 전" }] : []),
      { l: "모집 완료", v: n("모집 완료"), f: "n0", u: "개", s: "Final close 완료" },
      ...(nNa ? [{ l: "상태 미기재", v: nNa, f: "n0", u: "개", s: "엑셀 상태 칸이 '-'" }] : []),
    ] }], $("#luKpi"), "lu");
    paintChg();
    paintNews();
    paintCart();
    $("#luA4").onclick = () => openPrint();
    $("#luq").oninput = (e) => { q = e.target.value; paintBody(); };
    $("#luSt").onchange = (e) => { st = e.target.value; paintBody(); };
    $("#luCur").onchange = (e) => { cy = e.target.value; paintBody(); };
    $("#luGeo").onchange = (e) => { geo = e.target.value; paintBody(); };
    $("#luStr").onchange = (e) => { sr = e.target.value; paintBody(); };
    $("#luSort").onchange = (e) => { sort = e.target.value; paintBody(); };
    $("#luNew").onclick = (e) => { recent = !recent; e.currentTarget.setAttribute("aria-pressed", String(recent)); paintBody(); };
    paintBody();
  }

  function paintBody() {
    const seg = $(".lu-seg"), body = $("#luBody"); if (!seg || !body) return;
    const pool = filtered(false);
    seg.innerHTML = [""].concat(D.acs).map((a) => `<button type="button" data-ac="${h(a)}" aria-pressed="${a === ac}">${h(a ? SHORT[a] || a : "전체")} <span>${a ? pool.filter((f) => f.ac === a).length : pool.length}</span></button>`).join("");
    $$("button", seg).forEach((b) => b.onclick = () => { ac = b.dataset.ac; LS.set("kbnote-lac", ac); paintBody(); });
    const list = filtered(true);
    const cnt = $("#luCnt");
    cnt.innerHTML = `${list.length}개 펀드${anyF() || ac ? ` (전체 ${D.funds.length}개 중)` : ""}${anyF() ? ` <button type="button" class="lu-clr" id="luClr">조건 지우기</button>` : ""}`;
    const clr = $("#luClr", cnt); if (clr) clr.onclick = () => { q = ""; st = ""; recent = false; cy = ""; geo = ""; sr = ""; paint(); };
    if (!list.length) { body.innerHTML = `<div class="empty">조건에 맞는 펀드가 없습니다.</div>`; return; }
    const head = `<div class="lu-hd" aria-hidden="true">${HEAD.map((l) => `<span>${l}</span>`).join("")}</div>`;
    const sec = (title, fs, flat, cls) => `<section class="lu-sec${cls ? " " + cls : ""}"><h3>${title} <small>${fs.length}개</small></h3>${head}${fs.map((f) => card(f, flat)).join("")}</section>`;
    if (sort === "close") {   // 다가오는 클로징(다음 클로징·Final close 중 이른 것) 가까운 순 — 일정이 없거나 지난 펀드는 아래(모집 중·상시·예정 → 번호 순)
      const ord = (f) => { const i = OPEN.indexOf(f.status); return i < 0 ? 9 : i; };
      const soon = list.filter((f) => nextCl(f)).sort((a, b) => nextCl(a).key.localeCompare(nextCl(b).key) || a.no - b.no);
      const rest = list.filter((f) => !nextCl(f)).sort((a, b) => ord(a) - ord(b) || a.no - b.no);
      body.innerHTML = (soon.length ? sec("다가오는 클로징 가까운 순", soon, 1, "lu-flat") : "") + (rest.length ? sec("클로징 일정 없음·지남", rest, 1, "lu-flat") : "");
    } else if (sort === "lm") {
      body.innerHTML = sec("최근 수정 순", list.slice().sort((a, b) => String(b.lm || "").localeCompare(String(a.lm || "")) || a.no - b.no), 1, "lu-flat");
    } else {
      body.innerHTML = D.acs.filter((a) => list.some((f) => f.ac === a)).map((a) => sec(h(a), list.filter((f) => f.ac === a), 0)).join("");
    }
    const hit = focus && $(`.lu-f[data-no="${focus}"]`, body);
    focus = 0;
    if (hit) { hit.classList.add("lu-hit"); hit.scrollIntoView({ block: "center" }); setTimeout(() => hit.classList.remove("lu-hit"), 2600); }
    // 펀드(카드·줄)를 누르면 연동 정보 — 글자를 끌어서 고르는 중이면 열지 않는다(단추는 늘 연다)
    body.onclick = (e) => {
      const pb = e.target.closest(".lu-pv");
      if (pb) { const x = pb.nextElementSibling, on = pb.getAttribute("aria-expanded") !== "true"; x.hidden = !on; pb.setAttribute("aria-expanded", String(on)); pb.textContent = on ? "이전 글자 닫기" : "이전 글자"; return; }
      if (e.target.closest(".lu-pvb")) return;
      const ad = e.target.closest(".lu-add"); if (ad) { const f = D.funds.find((x) => x.no === +ad.dataset.add); if (f) toggleCart(f); return; }
      const a = e.target.closest(".lu-f"); if (!a || e.target.closest("a,input,select,textarea")) return;
      const sel = window.getSelection && getSelection(); if (sel && String(sel).trim() && !e.target.closest(".lu-lk")) return;
      openLink(+a.dataset.no);
    };
    if (!LK && !lkP && !lkErr) links();
  }

  // ── 이번 갱신 변동(사용자 요청 2026-12-21 '그 밖에' — 이번 갱신에서 바뀐 칸 보기) ─────────────
  // scripts/lineup_diff.mjs 가 직전 갱신(기준일이 다른 lineup.enc.json)과 비교해 넣은 diff·chg(바뀐 칸 키·이전 글자)·nw(새 펀드). 없으면 숨김.
  const LBL = { fund: "펀드명", note: "펀드명 보조", gp: "운용사", ac: "자산군", type: "투자유형", strategy: "전략", target: "투자대상", geo: "투자지역", structure: "펀드구조",
    size: "목표규모", ret: "목표수익률", status: "상태", timeline: "모집 일정·현황", overview: "개요", details: "비고", track: "주요 실적" };
  let chgAll = false;
  function paintChg() {
    const el = $("#luChg"); if (!el) return;
    const df = D && D.diff; if (!df) { el.innerHTML = ""; return; }
    const fs = D.funds.filter((f) => f.chg || f.nw), del = df.del || [];
    if (!fs.length && !del.length) { el.innerHTML = `<p class="lu-chg0">이번 갱신(${h(dot(df.from))} → ${h(dot(df.to))})에서 바뀐 칸이 없습니다.</p>`; return; }
    const rank = (f) => (f.nw ? 0 : (f.chg || []).some((c) => c.k === "status") ? 1 : 2);   // 새 펀드·상태 변경 먼저, 그다음 바뀐 칸 많은 순
    fs.sort((a, b) => rank(a) - rank(b) || (b.chg || []).length - (a.chg || []).length || a.no - b.no);
    const N = 4, show = chgAll ? fs : fs.slice(0, N);
    const row = (f) => {
      const what = f.nw ? `<span class="lu-cxt nw">새 펀드</span>` : (f.chg || []).map((c) => c.k === "status"
        ? `<span class="lu-ck on">상태 ${h(c.a || "-")} → ${h(f.status || "-")}</span>` : `<span class="lu-ck">${h(LBL[c.k] || c.k)}</span>`).join("");
      return `<li><button type="button" class="lu-cr" data-cgo="${f.no}"><span class="n">${f.no}</span><span class="o"><b>${h(f.fund)}</b><small>${h(f.gp)}</small></span><span class="k">${what}</span></button></li>`;
    };
    el.innerHTML = `<section class="blk pnl lu-chgs"><div class="bh"><h3>이번 갱신 변동 <small>${h(dot(df.from))} → ${h(dot(df.to))}</small></h3>
      <small class="bu">바뀐 펀드 ${df.n}개 · 칸 ${df.cells}개${df.add ? ` · 새 펀드 ${df.add}개` : ""}${del.length ? ` · 빠진 펀드 ${del.length}개` : ""} </small></div>
      ${fs.length ? `<ul class="lu-ml">${show.map(row).join("")}</ul>` : ""}
      ${fs.length > N ? `<button type="button" class="btn sm lu-mmore" id="luCMore">${chgAll ? "접기" : `${fs.length - N}개 더 보기`}</button>` : ""}
      ${del.length ? `<p class="lu-del"><b>빠진 펀드</b>${del.map((d) => `<span>${h(d.fund)} <small>${h(d.gp)}</small></span>`).join("")}</p>` : ""}</section>`;
    const mb = $("#luCMore", el); if (mb) mb.onclick = () => { chgAll = !chgAll; paintChg(); };
    $$("[data-cgo]", el).forEach((b) => b.onclick = () => { open(+b.dataset.cgo); paint(); });
  }

  // ── 담기 → LP용 요약(사용자 요청 2026-12-21 '그 밖에' — 개선 점검 24번: 'A 기관에 펀드 3개'를 골라 카톡·메일로) ─────────────
  // 카드·서랍의 '담기'로 모은 펀드(이 기기에만 기억 — 펀드명으로, 주간 갱신 뒤에도 같은 펀드) → 요약 복사(카톡·메일 글) · A4 인쇄(아래 openPrint 와 같은 디자인).
  // LP 배포용: 칸 글자 그대로 + 엑셀 각주만. 원본 파일 이름·비고·최종 수정일·연동 정보는 넣지 않는다(docs/LINEUP.md '출처를 쓰지 않는다').
  const CART_K = "kbnote-lucart";
  let cart = (() => { try { const a = JSON.parse(LS.get(CART_K, "[]")); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch (e) { return []; } })();
  const cartKey = (f) => String(f.fund || "").replace(/\s+/g, " ").trim().toLowerCase();
  const inCart = (f) => cart.includes(cartKey(f));
  const cartFunds = () => (D ? cart.map((k) => D.funds.find((f) => cartKey(f) === k)).filter(Boolean) : []);
  const addLabel = (on) => (on ? "담음" : "담기");
  function toggleCart(f) {
    const k = cartKey(f); cart = inCart(f) ? cart.filter((x) => x !== k) : cart.concat(k);
    LS.set(CART_K, JSON.stringify(cart)); syncCart();
  }
  function syncCart() {
    $$(".lu-add[data-add]").forEach((b) => { const f = D && D.funds.find((x) => x.no === +b.dataset.add), on = !!f && inCart(f); b.setAttribute("aria-pressed", String(on)); b.textContent = addLabel(on); });
    paintCart();
  }
  function paintCart() {
    const el = $("#luCart"), main = $("#luMain"); if (!el) return;
    const fs = cartFunds();
    if (main) main.classList.toggle("has-cart", !!fs.length);
    el.hidden = !fs.length;
    if (!fs.length) { el.innerHTML = ""; return; }
    el.innerHTML = `<b>담은 펀드 ${fs.length}</b><span class="nm">${h(fs.map((f) => f.fund).join(" · "))}</span>
      <span class="bt"><button type="button" class="btn sm primary" id="luCCopy">요약 복사</button><button type="button" class="btn sm" id="luCPrint">A4 인쇄</button><button type="button" class="btn sm" id="luCClr">비우기</button></span>`;
    $("#luCCopy", el).onclick = () => { const t = cartText(cartFunds()); if (typeof copy === "function") copy(t, `담은 펀드 ${fs.length}개 요약을 복사했습니다 — 카톡·메일에 붙여 넣으세요.`); };
    $("#luCPrint", el).onclick = () => openPrint("cart");
    $("#luCClr", el).onclick = () => { cart = []; LS.set(CART_K, "[]"); syncCart(); if (typeof toast === "function") toast("담은 펀드를 비웠습니다."); };
  }
  const has = (v) => v && v !== "-";
  const acTy = (f) => [f.ac, f.type].filter(has).join(" / ");
  // 카톡·메일용 글: 맨 위 제목·기준일, 펀드마다 칸 글자 그대로('-' 칸은 뺌, 여러 줄 칸은 들여쓰기), 끝에 엑셀 각주
  function cartText(fs) {
    const out = [D.title || "해외대체 펀드 라인업", `선택 펀드 ${fs.length}개 · 기준일 ${dot(D.asof)}`];
    const ln = (l, v) => { if (has(v)) out.push(`· ${l}: ${String(v).replace(/\n/g, "\n   ")}`); };
    fs.forEach((f, i) => {
      out.push("", `■ ${i + 1}. ${f.fund}${f.note ? " " + f.note : ""}`);
      ln("운용사", f.gp); ln("자산군/유형", acTy(f)); ln("전략", f.strategy); ln("투자대상", f.target); ln("투자지역", f.geo); ln("펀드구조", f.structure);
      ln("목표규모", f.size); ln("목표수익률", f.ret); ln("모집 상태", f.status); ln("모집 일정", f.timeline);
    });
    if ((D.notice || []).length) out.push("", ...D.notice);
    return out.join("\n");
  }
  // ── A4 인쇄(사용자 요청 2026-12-24: '라인업 엑셀 시트 PDF 를 A4 세로로 저장한 것으로 인쇄, 디자인은 통일') ─────────────
  // 엑셀 '마케팅 라인업' 시트(LP용 PDF 의 원본) 모양 그대로 A4 세로: 로고·제목 / 쪽마다 표 머리 / 자산군 띠 / 펀드 한 묶음 = 번호·펀드명·운용사·상태 + 주요 내용 표.
  // 주요 내용 = funds[].mk(scripts/lineup_build.py 가 시트의 칸 나눔·글자를 그대로 옮긴 것). 없는 펀드(예전 파일)는 라인업 칸으로 같은 꼴을 만든다.
  // 담은 펀드 인쇄도 같은 화면. 펀드 묶음은 쪽에서 갈리지 않게 높이를 재서 나눈다. LP 배포용이라 비고·최종 수정일·연동 정보·원본 파일 이름은 넣지 않는다.
  const PW = [6, 25, 16, 11.5, 14, 24, 11.6, 13.5, 13.4, 3.5, 11.5, 11.5, 28.5];   // 열 폭(mm, 합 190) — 번호·펀드명·운용사·상태·F~N
  const isHi = (r) => /하이라이트/.test(r[0][2]);
  const pLp = (f) => f.status !== "모집 완료" && (!f.mk || f.mk.r.some(isHi));   // LP용 PDF 와 같은 펀드: 모집 완료와 자료가 아직 없는(하이라이트 없는) 펀드는 뺀다
  function pRows(f) {
    if (f.mk) return f.mk.r;
    const L = (t) => [1, "l", t], T = (n, t) => [n, "t", has(t) ? t : "-"], j = (...a) => a.filter(has).join(" · ");
    const dots = (t) => { const p = String(t).split("\n").flatMap((x) => slash(x).map((y) => y.t.trim())).filter(Boolean); return p.length > 1 ? p.map((x) => "· " + x).join("\n") : p[0] || "-"; };
    const ov = String(f.overview || "-").split("\n").map((x) => circled(x).map((y) => y.t.trim()).filter(Boolean).join("\n")).join("\n");
    return [[L("투자 전략"), T(8, j(f.type, f.strategy, f.target))], [L("펀드 규모"), T(3, f.size), L("투자 지역"), T(4, f.geo)], [L("목표 수익률"), T(3, f.ret), L("구조·기간"), T(4, f.structure)],
      [L("펀드레이징"), T(8, dots(f.timeline))], [L("개요"), T(8, ov)], [L("투자 성과"), T(8, f.track)]];
  }
  function pCell(c, hi) {
    const [n, k, t, rs] = c, tag = k === "l" || k === "h" ? "th" : "td";
    const body = String(t).split("\n").map((x) => {   // '· ' 줄은 점을 내어 쓰고, 투자 하이라이트의 '· 낱말 : ' 은 낱말을 굵게(시트와 같음)
      const m = /^· /.test(x), w = hi && m && /^· (.+?)( : )([\s\S]*)$/.exec(x);
      return m ? `<p class="d">${w ? `· <b>${h(w[1])}</b>${h(w[2] + w[3])}` : h(x)}</p>` : `<p>${h(x)}</p>`;
    }).join("");
    return `<${tag} class="${k}"${n > 1 ? ` colspan="${n}"` : ""}${rs > 1 ? ` rowspan="${rs}"` : ""}>${body}</${tag}>`;
  }
  const pCols = `<colgroup>${PW.map((w) => `<col style="width:${w}mm">`).join("")}</colgroup>`;
  const pHead = `<table class="lu-xt lu-xh">${pCols}<tbody><tr><th>No.</th><th>Fund Name<br>(펀드명)</th><th>GP<br>(운용사)</th><th>Status<br>(모집상태)</th><th colspan="9">주요 내용 (Key Terms)</th></tr></tbody></table>`;
  function pFund(f) {
    const rows = pRows(f), n = rows.length;
    const lead = `<td class="no" rowspan="${n}">${f.no}</td><td class="nm" rowspan="${n}"><b>${h(f.fund)}</b>${[f.mk ? f.mk.d : f.note].filter(has).map((x) => `<small>${h(x)}</small>`).join("")}</td>`
      + `<td class="gp" rowspan="${n}">${h((f.mk && f.mk.g) || f.gp)}</td><td class="st ${TONE[f.status] || ""}" rowspan="${n}">${h(f.status || "-")}</td>`;
    return `<table class="lu-xt lu-pf" data-no="${f.no}">${pCols}<tbody>${rows.map((r, i) => `<tr>${i ? "" : lead}${r.map((c) => pCell(c, isHi(r))).join("")}</tr>`).join("")}</tbody></table>`;
  }
  let pMode = "lp";
  function pSets() {
    const lp = D.funds.filter(pLp), view = filtered(true), ct = cartFunds().slice().sort((a, b) => a.no - b.no), out = [["lp", "모집 완료 제외", lp], ["all", "전체", D.funds]];
    if ((anyF() || ac) && view.length) out.push(["view", "지금 고른 목록", view.slice().sort((a, b) => a.no - b.no)]);
    if (ct.length) out.push(["cart", "담은 펀드", ct]);
    return out;
  }
  function paintPages(el) {
    const S = pSets(), fs = (S.find((x) => x[0] === pMode) || S[0])[2], box = $(".lu-pgs", el), mk = D.mks || {};
    const acs = D.acs.filter((a) => fs.some((f) => f.ac === a)), own = pMode === "lp" || pMode === "all";   // 라인업 전체는 시트처럼 자산군마다 새 쪽, 고른 펀드는 이어서
    const top = `<header class="lu-ph"><img src="scripts/assets/kb_securities_logo.png" alt="KB Securities" width="500" height="68"><div><b class="t">${h(mk.title || String(D.title || "").replace(/^\[KB Securities\]\s*/, "") || "해외대체 펀드 라인업")}</b>`
      + `<span class="s">해외 대체투자 펀드 라인업 | 총 ${fs.length}개 펀드 · ${acs.length}개 자산군 | 기준일: ${h(dot(D.asof))}</span></div></header>`;
    const parts = [];
    acs.forEach((a, i) => { const g = fs.filter((f) => f.ac === a);
      g.forEach((f, k) => parts.push({ brk: own && i > 0 && !k, x: (k ? "" : `<div class="lu-pb">■ ${h((mk.bands || {})[a] || a)} · ${g.length}개 펀드</div>`) + pFund(f) })); });
    const nt = mk.notice || D.notice || []; if (nt.length) parts.push({ x: `<footer class="lu-pn">${nt.map((x) => `<p>${h(x)}</p>`).join("")}</footer>` });
    const wide = box.style.zoom; box.style.zoom = 1;
    box.innerHTML = `<section class="lu-pg"><div class="in">${top}${pHead}${parts.map((p) => `<div class="m">${p.x}</div>`).join("")}</div></section>`;
    const px = (e) => e.getBoundingClientRect().height, room = $(".lu-pg", box).clientWidth / 210 * (297 - 9 - 13), hd = px($(".lu-xh", box)), t0 = px($(".lu-ph", box));
    const hs = $$(".m", box).map(px), pages = [[]]; let used = t0 + hd;
    parts.forEach((p, i) => { if (pages[pages.length - 1].length && (p.brk || used + hs[i] > room)) { pages.push([]); used = hd; } pages[pages.length - 1].push(p.x); used += hs[i]; });
    box.innerHTML = pages.map((pg, i) => `<section class="lu-pg"><div class="in">${i ? "" : top}${pHead}${pg.join("")}</div><div class="lu-pno">${i + 1} / ${pages.length}</div></section>`).join("");
    box.style.zoom = wide; fitPages(el);
    $("#luPN", el).textContent = `A4 세로 ${pages.length}쪽`;
  }
  function fitPages(el) { const b = $(".lu-pgs", el), w = el.clientWidth - 24; if (b) b.style.zoom = Math.min(1, w / 794); }   // 휴대폰에서는 종이를 화면 폭에 맞춰 줄여 보여준다(인쇄는 원래 크기)
  function openPrint(mode) {
    if (!D) return false; const S = pSets(); pMode = S.some((x) => x[0] === mode) ? mode : S.some((x) => x[0] === "view") ? "view" : "lp";
    let el = $("#luPrint");
    if (!el) { el = document.createElement("div"); el.id = "luPrint"; el.className = "lu-print"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "라인업 A4 인쇄"); document.body.appendChild(el); }
    el.innerHTML = `<div class="lu-ptools"><b>라인업 A4 인쇄</b><select id="luPSet" aria-label="인쇄할 펀드">${S.map(([k, l, x]) => `<option value="${k}"${k === pMode ? " selected" : ""}>${l} ${x.length}개</option>`).join("")}</select><small id="luPN"></small><span class="sp"></span>
        <button type="button" class="btn sm primary" id="luPGo">인쇄·PDF 저장</button><button type="button" class="btn sm" id="luPX">닫기</button></div><div class="lu-pgs"></div>`;
    el.hidden = false; document.body.classList.add("lu-printing"); el.scrollTop = 0;
    paintPages(el);
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(() => { if (!el.hidden) paintPages(el); });   // 글꼴이 늦게 오면 높이를 다시 잰다
    if (!(history.state && history.state.lup)) { try { history.pushState({ lup: 1 }, "", location.hash); } catch (e) {} }
    $("#luPSet", el).onchange = (e) => { pMode = e.target.value; paintPages(el); el.scrollTop = 0; };
    $("#luPX", el).onclick = () => closePrint();
    $("#luPGo", el).onclick = () => printDoc(`KB_Securities_Offshore_Fund_Line-Up_${String(D.asof || "").slice(2, 7).replace("-", "")}`);
    $("#luPGo", el).focus();
    return true;
  }
  addEventListener("resize", () => { const el = $("#luPrint"); if (el && !el.hidden) fitPages(el); });
  function closePrint(fromPop) {
    const el = $("#luPrint"); if (!el || el.hidden) return false;
    el.hidden = true; el.innerHTML = ""; document.body.classList.remove("lu-printing");
    if (!fromPop && history.state && history.state.lup) { try { history.back(); } catch (e) {} }
    return true;
  }
  addEventListener("popstate", () => { const el = $("#luPrint"); if (el && !el.hidden) closePrint(true); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") { const el = $("#luPrint"); if (el && !el.hidden) closePrint(); } });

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
  let fnOpen = false;   // 휴대폰: 기사 목록은 한 줄로 접어 두고 누르면 펼침(검색 칸이 화면 아래로 밀리지 않게)
  function paintNews() {
    const el = $("#luNews"); if (!el) return;
    const it = (FN && FN.items) || [];
    if (!it.length) { el.innerHTML = ""; return; }
    if (matchMedia("(max-width:760px)").matches && !fnOpen) {
      el.innerHTML = `<button type="button" class="lu-nwbar" id="luNOpen" aria-expanded="false"><b>판매·라인업 펀드 기사 ${it.length}건</b><span>최근 ${h(dot(kst(it[0])).slice(5))} · ${h(it[0].tko && it[0].lang !== "ko" ? it[0].tko : it[0].title)}</span></button>`;
      $("#luNOpen", el).onclick = () => { fnOpen = true; paintNews(); };
      return;
    }
    const N = 3, show = fnAll ? it : it.slice(0, N);
    el.innerHTML = `<section class="blk pnl lu-mts lu-news${fnAll ? " all" : ""}"><div class="bh"><h3>판매·라인업 펀드 기사 <small>${it.length}건</small></h3>
      ${FN.asof ? `<small class="bu">${h(dot(FN.asof))} 기준</small>` : ""}</div>
      <ul class="lu-ml">${show.map((x) => newsLi(x)).join("")}</ul>
      ${it.length > N ? `<button type="button" class="btn sm lu-mmore" id="luNMore">${fnAll ? "접기" : `${it.length - N}건 더 보기`}</button>` : ""}</section>`;
    const mb = $("#luNMore", el); if (mb) mb.onclick = () => { fnAll = !fnAll; paintNews(); };
    $$("[data-lno]", el).forEach((b) => b.onclick = () => openLink(+b.dataset.lno));
  }

  // 모든 칸을 바로 보여준다(사용자 요청 2026-11-17: 펀드를 눌러 펼치지 않고 다 보이게).
  // 짧은 칸 여섯(FACTS)은 '이름표 값' 한 줄씩 쌓아 한 열로, 긴 칸(LONG)은 저마다 넓은 열로(사용자 요청 2026-12-24 '열 간격 최적화').
  const FACTS = [["size", "목표규모"], ["ret", "목표수익률"], ["ts", "유형·전략"], ["target", "투자대상"], ["geo", "투자지역"], ["structure", "펀드구조"]];
  const LONG = [["timeline", "모집 일정·현황"], ["overview", "개요"], ["track", "주요 실적"], ["details", "비고"]];
  const HEAD = ["No", "펀드·운용사", "규모·수익률·전략·지역·구조", "모집 일정·현황, 비고", "개요", "주요 실적"];
  const pill = (f) => (f.status && f.status !== "-" ? `<em class="lu-pill ${TONE[f.status] || ""}">${h(f.status)}</em>` : `<span class="lu-na">-</span>`);
  function card(f, flat) {
    const v = { ts: [f.type, f.strategy].filter((x) => x && x !== "-").join(" · ") || "-" };
    const nc = nextCl(f), clTxt = nc ? [nc.n ? `다음 클로징 ${nc.n.raw}` : "", nc.F ? `Final close ${nc.F.raw}` : ""].filter(Boolean) : [];
    // 이번 갱신에서 바뀐 칸: 칸 왼쪽 노란 줄 + '변경' + '이전 글자'(누르면 전 글자 — 서랍은 열지 않음)
    const CH = new Map(D.diff ? (f.chg || []).map((c) => [c.k, c]) : []), CK = { nm: ["fund", "note", "gp"], ts: ["type", "strategy"] };
    const cx = (k) => (CK[k] || [k]).filter((x) => CH.has(x));
    const tag = (ks) => (ks.length ? `<span class="lu-cxt" title="이번 갱신(${h(dot(D.diff.from))} → ${h(dot(D.diff.to))})에서 바뀜">변경</span>` : "");
    const pv = (ks) => (ks.length ? `<button type="button" class="lu-pv" aria-expanded="false">이전 글자</button><div class="lu-pvb" hidden>${ks.map((x) => `<p><b>${h(LBL[x] || x)} · ${h(dot(D.diff.from))}</b>${h(CH.get(x).a || "-")}</p>`).join("")}</div>` : "");
    const nw = D.diff && f.nw ? `<span class="lu-cxt nw" title="이번 갱신(${h(dot(D.diff.from))} → ${h(dot(D.diff.to))})에 새로 들어온 펀드">새 펀드</span>` : "";
    const ks = cx("nm");
    const nm = `<div class="lu-c lu-nm"><div class="lu-nt"><b>${mark(f.fund)}${nw}${tag(ks)}</b>${f.note ? `<em>${mark(f.note)}</em>` : ""}<small>${mark(f.gp)}${flat ? ` · ${h(SHORT[f.ac] || f.ac)}` : ""}</small>`
      + (clTxt.length ? `<span class="lu-cl" title="모집 일정 칸에서 읽은 다가오는 클로징">${clTxt.map(h).join(" · ")}</span>` : "") + pv(ks)
      + `<div class="lu-acts"><button type="button" class="lu-lk" data-lk="${f.no}" aria-haspopup="dialog">${lkLabel(f.no)}</button>`
      + `<button type="button" class="lu-add" data-add="${f.no}" aria-pressed="${inCart(f)}" title="LP용 요약(카톡·메일 글·인쇄)에 담기">${addLabel(inCart(f))}</button></div></div>`
      + `<div class="lu-side">${pill(f)}${CH.has("status") ? `<span class="lu-cxt" title="이전 상태: ${h(CH.get("status").a || "-")}">상태 변경</span>` : ""}<span class="lu-lm2">수정 ${h(f.lastmod)}</span></div></div>`;
    const cell = ([k, l]) => { const c = cx(k), x = k in v ? v[k] : f[k];
      if (k === "details" && !has(x) && !c.length) return "";   // 비고가 비어 있으면 자리를 두지 않는다
      return `<div class="lu-c lu-${k}${c.length ? " lu-cx" : ""}"><i>${l}${tag(c)}</i><span>${LONG.some((y) => y[0] === k) ? long(k, x) : val(x)}</span>${pv(c)}</div>`; };
    return `<article class="lu-f" data-no="${f.no}"><div class="lu-c lu-no">${f.no}</div><div class="lu-a">${nm}<div class="lu-g">${FACTS.map(cell).join("")}</div></div>`
      + `<div class="lu-b">${LONG.slice(0, 2).map(cell).join("")}</div><div class="lu-z">${LONG.slice(2).map(cell).join("")}</div></article>`;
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
      try { LK = LuLink.build(D, dz, typeof M !== "undefined" && Array.isArray(M) ? M : []); LK.dz = dz; PV = null; }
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
    [["ct", ""], ["cth", "PA 계약 현황(2023~25)"]].forEach(([s, nm]) => (o[s] || []).forEach((it) => {
      const c = it.r.c, k = [c.dt || "", kn(c.cp), kn(c.ty)].join("|"); if (seen.has(k)) return; seen.add(k);
      cons.push({ c: { dt: c.dt || "", cp: c.cp, ty: c.ty, st: c.st || c.g || "", fe: c.fe, fd: it.p || c.fd, mm: c.mm, sh: nm || `PA 계약 현황(${it.y})` }, ct: s === "ct" });
    }));
    const rev = (o.cash || []).map((it) => { const c = it.r.c; return { c: { d: c.b || c.a || "", ty: c.ty, st: c.st, k: c.k, i: "", fd: c.fd, sh: `${it.y} 현금기준`, n: c.n } }; })
      .concat((o.hist || []).map((it) => { const c = it.r.c; return { c: { d: c.d || "", ty: c.ty, st: c.sd || c.st, k: c.k, i: c.i, fd: c.fd, sh: "수익 이력", n: c.n } }; }));
    const si = o.si || [];
    const sd = (o.sd || []).map((it) => { const c = it.r.c, x = (si.find((y) => y.r.c.no === c.no || y.r.c.fd === c.fd) || { r: { c: {} } }).r.c;
      return { c: Object.assign({}, c, { dp: x.dp, cd: x.cd, sdd: x.sd, md: x.md, sl: x.sl, co: x.co }) }; });
    const byD = (a, b) => String(b.m.date || "").localeCompare(String(a.m.date || ""));
    o._m = {
      com, chips: [...chips.values()].sort((a, b) => b.us - a.us || b.n - a.n), fy, kf, cons, rev,
      led: (o.led || []).map((it) => ({ c: it.r.c })),
      mk: (o.mk || []).map((it) => ({ y: it.y, c: it.r.c })), mon: (o.mon || []).map((it) => ({ y: it.y, c: Object.assign({ m: it.h }, it.r.c) })),
      cf: (o.cf || []).map((it) => ({ c: Object.assign({ m: it.h }, it.r.c) })), rf: (o.rf || []).map((it) => ({ c: Object.assign({ p: it.p }, it.r.c) })),
      sd, rs: (o.rs || []).map((it) => ({ y: it.y, c: it.r.c })), mt: (o.mt || []).slice().sort(byD), mg: (o.mg || []).slice().sort(byD),
    };
    return o._m;
  }
  // ── 전작(이전 호수) 약정 기관 = 재약정 후보(사용자 요청 2026-12-21 '그 밖에' — 개선 점검 20번) ─────────────
  // 연동은 번호가 같아야 붙으므로(lineup-link.js) 새 호수 펀드 서랍에 직전 호수를 판매한 기관이 안 보였다.
  // 펀드 이름의 번호(로마 숫자·N호)를 1~3 낮춘 이름으로 같은 규칙(LuLink.build)을 약정내역·기관별 약정에 돌리고,
  // 행의 전체 펀드명(없으면 약칭)이 그 이름과 충분히 맞을 때(점수 2 이상 — 이름에 없는 낱말이 섞인 자매 펀드는 빠짐)만, 지금 호수에 붙은 행은 빼고 쓴다.
  const RNU = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
  function lowerName(name, from, to) {
    const sub = (t) => t.replace(new RegExp(`(^|[^A-Za-z])${RNU[from]}(?=[A-D]?(?![A-Za-z]))`, "g"), (m, a) => a + RNU[to])
      .replace(/(^|[^\d])(\d{1,2})(\s*호)/g, (m, a, n, b) => (+n === from ? a + to + b : m));
    // 괄호는 번호를 낮출 수 있는 것만 남긴다(번호가 붙은 약칭·옛 이름은 빼서 지금 호수 행에 붙지 않게)
    return sub(String(name).replace(/\(([^)]*)\)/g, (m, x) => (sub(x) !== x ? `(${x})` : " "))).replace(/\s+/g, " ").trim();
  }
  let PV = null;   // Map(라인업 번호 → [{ back, name, rows: [{ k, it }] }])
  function prevBuild() {
    PV = new Map();
    if (!LK || !LK.T || !D) return PV;
    const P = [];
    D.funds.forEach((f) => {
      const num = [...LuLink.prep(f).v[0].num]; if (num.length !== 1) return;
      const n = RNU.indexOf(num[0].toUpperCase()); if (n < 2) return;
      for (let b = 1; b <= Math.min(3, n - 1); b++) P.push({ fund: lowerName(f.fund, n, n - b), gp: f.gp, no: f.no * 10 + b, _f: f, _b: b });
    });
    if (!P.length) return PV;
    let PK;
    try { PK = LuLink.build({ funds: P }, { sheets: [{ name: "prev", view: ["og", "cm", "hi"].map((k) => LK.T[k] && LK.T[k].b).filter(Boolean) }] }, []); }
    catch (e) { console.error(e); return PV; }
    P.forEach((p) => {
      const o = PK.get(p.no) || {}, Fp = LuLink.prep(p), self = LK.get(p._f.no) || {};
      const mine = new Set(["og", "cm", "hi"].flatMap((k) => (self[k] || []).map((it) => it.r.c)));
      const ok = (c) => !mine.has(c) && LuLink.score(Fp, c.fn || c.ab || "") >= 2;
      const rows = ["cm", "hi", "og"].flatMap((k) => (o[k] || []).filter((it) => ok(it.r.c)).map((it) => ({ k, it })));
      if (rows.length) { const a = PV.get(p._f.no) || []; a.push({ back: p._b, name: p.fund, rows }); PV.set(p._f.no, a); }
    });
    return PV;
  }
  // 한 펀드의 전작 약정 기관(기관마다 한 줄: 호수·약정연월·금액들) — 약정내역(cm·hi) 행을 쓰고, 기관별 약정(og)은 같은 기관·호수의 약정내역 행이 없을 때만
  function prevOf(no) {
    if (!LK) return [];
    if (!PV) prevBuild();
    const L = PV.get(no) || []; if (!L.length) return [];
    const done = doneIds(no), curL = new Set(model(no).chips.map((c) => kn(c.l))), out = new Map();
    L.forEach((v) => {
      const seen = new Set();
      const add = (lp, c, ym) => {
        if (feeOnly(lp)) return;
        const org = orgFor(lp), key = org ? "o:" + org.id : "l:" + kn(lp), vk = key + "|" + v.back;
        const us = typeof c.us === "number" ? c.us : Object.keys(c).filter((k) => /^u\d{4}$/.test(k)).map((k) => c[k]).find((x) => typeof x === "number" && x) || null;
        const e = out.get(key) || { org, l: org ? org.name : lp, it: [], back: 9, us: 0, done: org ? done.has(org.id) : curL.has(kn(lp)) };
        e.it.push({ back: v.back, ab: c.ab || c.fn || v.name, ym: String(ym || ""), am: c.am, cy: c.cy || "USD" });
        e.back = Math.min(e.back, v.back); e.us += +us || 0; out.set(key, e); seen.add(vk);
      };
      const usedK = new Set();   // 기관별 약정 행은 연결 키(r.lk = 약정내역 행 키)로 이미 쓴 약정내역 행과 겹치면 뺀다(기관 표기가 달라도)
      v.rows.filter((x) => x.k !== "og").forEach((x) => { usedK.add(lkKey(x.k, x.it.r.c)); add(x.it.r.c.lp || "", x.it.r.c, x.it.r.c.ym || x.it.r.c.yr); });
      v.rows.filter((x) => x.k === "og").forEach((x) => {
        const lp = String(x.it.h || "").replace(/^\d+\.\s*/, ""), org = orgFor(lp), key = org ? "o:" + org.id : "l:" + kn(lp);
        if (seen.has(key + "|" + v.back) || (x.it.r.lk || []).some((k) => usedK.has(kn(k)))) return;
        add(lp, x.it.r.c, x.it.r.c.yr);
      });
    });
    return [...out.values()].sort((a, b) => a.done - b.done || a.back - b.back || b.us - a.us || a.l.localeCompare(b.l, "ko"));
  }
  const amtS = (am, cy) => (typeof am !== "number" ? "" : cy === "KRW" ? `${NUM(am / 1e8, 1)}억원` : `${cy || "USD"} ${NUM(am / 1e6, 1).replace(/\.0$/, "")}M`);
  function prevHtml(f) {
    const P = prevOf(f.no); if (!P.length) return "";
    const b0 = Math.min(...P.map((x) => x.back)), top = P.filter((x) => x.back === b0), rest = P.filter((x) => x.back !== b0);
    const row = (x) => {
      const its = x.it.slice().sort((a, b) => a.back - b.back || String(b.ym).localeCompare(String(a.ym)));
      const inner = `<span class="o"><b>${h(x.l)}</b>${x.org ? `<small>${h(x.org.type || "")}</small>` : ""}</span>
        <span class="k">${x.done ? `<em class="lu-rt done">이번 호수도 약정</em>` : `<em class="lu-rt">재약정 후보</em>`}</span>
        <span class="s">${its.map((i) => [i.ab, i.ym, amtS(i.am, i.cy)].filter(Boolean).map(h).join(" · ")).join(" / ")}</span>`;
      return `<li>${x.org ? `<button type="button" class="lu-fo" data-oid="${h(x.org.id)}">${inner}</button>` : `<div class="lu-fo">${inner}</div>`}</li>`;
    };
    const cand = P.filter((x) => !x.done).length;
    return `<section class="blk pnl lu-fit lu-pre"><div class="bh"><h3>전작 약정 기관 <small>재약정 후보</small></h3><small class="bu">같은 운용사·같은 이름에서 번호만 작은 이전 호수에 약정한 기관 ${P.length}곳 · 이번 호수 아직 ${cand}곳 · 대시보드 약정내역·기관별 약정 기준${P.some((x) => x.org) ? "" : ""}</small></div>
      <ul class="lu-ml">${top.map(row).join("")}</ul>
      ${rest.length ? `<ul class="lu-ml" hidden>${rest.map(row).join("")}</ul><button type="button" class="btn sm lu-pmore">더 이전 호수 ${rest.length}곳 더 보기</button>` : ""}</section>`;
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
  // ── 미팅에서 논의한 펀드(사용자 요청 2026-12-21 '그 밖에' — 개선 점검 21번) ─────────────
  // 미팅 '관련 미팅'은 글자로만 찾아 241건 중 6건만 잡혔다(원문은 'N호'·'운용사 + 전략'으로 적음). 미팅 기록 funds(docs/CONVERT.md):
  //   [{ fund: 그때 라인업 펀드 이름, r: 반응, q?: 원문에 펀드 이름이 없어 운용사·전략·호수로 고른 근거 }]
  // → 펀드 서랍 '제안·논의 이력', 제안 후보 기관의 반응 표시, 미팅 상세·기관 상세의 펀드 칸(app.js)
  const FR = { "제안": "pp", "관심": "in", "검토": "rv", "자료 요청": "rq", "보류": "hd", "패스": "no", "약정": "cm", "언급": "mn" };
  const frTag = (x) => `<span class="sg fr fr-${FR[x.r] || "mn"}">${h(x.r || "언급")}</span>${x.q ? `<em class="fq" title="${h("원문에 펀드 이름이 없어 고른 근거 — " + x.q)}">추정</em>` : ""}`;
  const nk = (s) => String(s || "").toLowerCase().replace(/[^0-9a-z가-힣]+/g, "");
  let FB = null, TK = null;
  // 기록된 이름 → 지금 라인업 펀드. 이름이 같으면 그 펀드, 라인업에서 이름이 바뀌었으면 같은 연결 규칙(lineup-link.js score — 번호가 다르면 0)으로 하나만 맞을 때
  function fundBy(name) {
    if (!D || !name) return null;
    if (!FB || FB.d !== D) FB = { d: D, m: new Map(), P: null };
    const k = nk(name); if (FB.m.has(k)) return FB.m.get(k);
    let f = D.funds.find((x) => nk(x.fund) === k) || null;
    if (!f) {
      FB.P = FB.P || D.funds.map(LuLink.prep);
      let best = 0, who = [];
      FB.P.forEach((F) => { const s = LuLink.score(F, name); if (s > best) { best = s; who = [F.f]; } else if (s && s === best) who.push(F.f); });
      f = best >= 2 && who.length === 1 ? who[0] : null;
    }
    FB.m.set(k, f); return f;
  }
  // 펀드 번호 → [{ m: 미팅, x: funds 항목 }] (최근 미팅 먼저)
  function talksOf(no) {
    if (!D) return [];
    const MM = typeof M !== "undefined" && Array.isArray(M) ? M : [];
    if (!TK || TK.d !== D || TK.M !== MM || TK.n !== MM.length) {
      const map = new Map();
      MM.forEach((m) => (Array.isArray(m.funds) ? m.funds : []).forEach((x) => {
        const f = x && fundBy(x.fund); if (!f) return;
        const a = map.get(f.no) || []; if (!a.some((y) => y.m === m)) a.push({ m, x }); map.set(f.no, a);
      }));
      map.forEach((a) => a.sort((p, q) => String(q.m.date || "").localeCompare(String(p.m.date || ""))));
      TK = { d: D, M: MM, n: MM.length, map };
    }
    return TK.map.get(no) || [];
  }
  // 서랍 '제안·논의 이력' — 기관·날짜·반응, 줄 = 미팅 글에서 펀드(없으면 운용사)가 나온 첫 줄
  function talkHtml(f, tk, m) {
    const F = LuLink.prep(f), orgs = new Set(tk.map((t) => t.m.org)).size;
    const row = (t) => {
      const p = (m.mt.find((y) => y.m === t.m) || {}).p;
      const ln = (LuLink.lineOf(t.m, p || null, p ? null : F.main) || "").replace(/^[-*•·\s]+/, "") || (t.x.q ? `(${t.x.q})` : "");
      return `<li><button type="button" class="lu-mi" data-mid="${h(t.m.id)}"><span class="d">${h(dot(t.m.date))}</span><span class="o"><b>${h(t.m.org)}</b>${frTag(t.x)}${t.m.category && t.m.category !== "LP" ? `<em class="lu-mk">${h(t.m.category)} 미팅</em>` : ""}</span>${ln ? `<span class="s">${h(ln.length > 160 ? ln.slice(0, 158) + "…" : ln)}</span>` : ""}</button></li>`;
    };
    return `<section class="blk pnl lu-mts lu-tks"><div class="bh"><h3>제안·논의 이력</h3><small class="bu">미팅 기록에 이 펀드를 '논의한 펀드'로 적은 미팅 ${tk.length}건 · 기관 ${orgs}곳 · 반응은 원문에 적힌 것만 · '추정' = 원문에 펀드 이름이 없어 운용사·전략·호수로 고름</small></div>
      <ul class="lu-ml">${tk.map(row).join("")}</ul></section>`;
  }
  const tkSum = (tk) => Object.keys(FR).map((r) => [r, tk.filter((t) => (t.x.r || "언급") === r).length]).filter((x) => x[1]).map(([r, n]) => `${r} ${n}`).join(" · ");

  function lkLabel(no) {
    if (!LK) return lkErr ? "연동 정보" : "연동 정보 <i>…</i>";
    const m = model(no), tk = talksOf(no), tids = new Set(tk.map((t) => t.m.id));
    const f = D && D.funds.find((x) => x.no === no), fc = f && f.status !== "모집 완료" ? cands(f).list.length : 0;
    const ps = [["계약", m.cons.length, "건"], ["약정", m.chips.length, "곳"], ["입금", m.led.length, "건"], ["RFP", m.rf.length, "건"], ["논의", tk.length, "건"], ["미팅", m.mt.concat(m.mg).filter((x) => !tids.has(x.m.id)).length, "건"], ["기사", newsOf(no).length, "건"], ["후보", fc, "곳"], ["전작", prevOf(no).length, "곳"]]
      .filter((x) => x[1]).map(([l, n, u]) => `<span>${l} <b>${n}</b>${u}</span>`);
    return ps.length ? `연동 ${ps.join("")}` : "연동 정보";
  }

  function openLink(no) {
    const f = D && D.funds.find((x) => x.no === no); if (!f) return;
    cur = no;
    let el = $("#luDd");
    if (!el) { el = document.createElement("div"); el.id = "luDd"; el.className = "dd-wrap"; document.body.appendChild(el); }
    el.innerHTML = `<div class="dd-back" data-x="1"></div><aside class="dd lu-dd" role="dialog" aria-modal="true" aria-labelledby="luDdT">
      <header class="dd-h"><div><h3 id="luDdT">${h(f.fund)}</h3><div class="lu-dgp">${h([f.gp, f.ac, f.status && f.status !== "-" ? f.status : ""].filter(Boolean).join(" · "))}</div></div>
        <span class="lu-dbt"><button type="button" class="btn sm lu-shr" title="이 펀드 요약(엑셀 칸 글자 그대로)을 카톡·메일로 — 휴대폰은 공유 창, PC 는 복사">${typeof canShare === "function" && canShare() ? "공유" : "요약 복사"}</button><button type="button" class="btn sm lu-add" data-add="${f.no}" aria-pressed="${inCart(f)}" title="LP용 요약(카톡·메일 글·인쇄)에 담기">${addLabel(inCart(f))}</button><button type="button" class="btn sm" data-x="1">닫기</button></span></header>
      <div id="luDdB"><div class="dd-none">연동 정보를 모으는 중…</div></div></aside>`;
    el.hidden = false; document.body.classList.add("dd-on-body");
    if (!(history.state && history.state.lu)) { try { history.pushState({ lu: no }, "", location.hash); } catch (e) {} }
    $$("[data-x]", el).forEach((b) => b.onclick = () => closeLink());
    $(".lu-add", el).onclick = () => toggleCart(f);
    $(".lu-shr", el).onclick = () => { if (typeof shareText === "function") shareText(f.fund, cartText([f]), "펀드 요약을 복사했습니다 — 카톡·메일에 붙여 넣으세요."); };   // 그 밖에 ⑤(53번 ③)
    $(".dd-h [data-x]", el).focus();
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
    // 해마다 나뉜 표(마케팅·월별 발생·로드쇼): 최근 해부터 한 표씩. 지난해 억원은 그 해 환율로(ry)
    const byY = (rows) => [...new Set(rows.map((x) => x.y || Y))].sort().reverse().map((y) => [y, rows.filter((x) => (x.y || Y) === y), y === Y ? { cu: 1 } : { cu: 1, ry: y }]);
    const toCy = (rows, pairs, y = Y) => rows.map((x) => { const X = x.c.cy || "USD"; if (X === "USD") return x; const k = m.kf(X, y), c = Object.assign({}, x.c);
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
    // 제안·논의 이력에 든 미팅은 '관련 미팅'에서 뺀다(같은 미팅이 두 번 나오지 않게)
    const tk = talksOf(f.no), tids = new Set(tk.map((t) => t.m.id)), mt = m.mt.filter((x) => !tids.has(x.m.id)), mg = m.mg.filter((x) => !tids.has(x.m.id));
    if (tk.length) K.push({ l: "제안·논의", v: tk.length, f: "n0", u: "건", s: `기관 ${new Set(tk.map((t) => t.m.org)).size}곳 · ${tkSum(tk)}` });
    if (mt.length + mg.length) K.push({ l: "관련 미팅", v: mt.length + mg.length, f: "n0", u: "건", s: `펀드 언급 ${mt.length} · 운용사 ${mg.length}` });
    const S = [];   // [{ id, l, n, blocks | html }]
    if (D.diff && (f.chg || f.nw)) {   // 이번 갱신에서 바뀐 칸 — 이전 → 지금(셀 글자 그대로)
      const df = D.diff, cur = (k) => (k === "ts" ? "" : f[k]);
      S.push({ id: "lchg", l: "변경", n: f.nw ? 1 : f.chg.length, html: `<section class="blk pnl lu-mts lu-cdd"><div class="bh"><h3>이번 갱신 변경</h3><small class="bu">${h(dot(df.from))} → ${h(dot(df.to))} 라인업 갱신${f.nw ? "에 새로 들어온 펀드" : `에서 바뀐 칸 ${f.chg.length}개 · 이전 → 지금`}</small></div>
        ${f.nw ? "" : `<dl class="lu-cdl">${f.chg.map((c) => `<dt>${h(LBL[c.k] || c.k)}</dt><dd><p class="a"><b>이전</b>${h(c.a || "-")}</p><p class="b"><b>지금</b>${h(cur(c.k) || "-")}</p></dd>`).join("")}</dl>`}</section>` });
    }
    const tbl = (id, title, sub, cols, rows, x) => Object.assign({ t: "table", id, title, sub, cols, rows: rows.map((r, i) => Object.assign({ _i: i }, r)) }, x || {});
    if (m.com.length) {
      const chips = m.chips.map((c) => c.org ? `<button type="button" class="lu-oc" data-oid="${h(c.org.id)}" title="기관 상세로">${h(c.l)}</button>` : `<span class="lu-oc">${h(c.l)}</span>`).join("");
      S.push({ id: "lc", l: "약정 기관", n: m.chips.length, html: m.chips.length ? `<div class="lu-orgs"><span class="lu-l">약정 기관 ${m.chips.length}곳</span>${chips}</div>` : "",
        blocks: [tbl("lc", "약정 기관·수수료", `대시보드 약정내역(2022~현재·2010~2021)${nonU.length ? ` · ${one || "약정 통화"} 수수료 = USD 수수료 × 총약정금액 ÷ USD 환산` : ""}`, [
          T_("lp", "기관"), T_("ym", "약정", "text", { nw: 1 }), T_("am", "총약정금액", "amt"), T_("us", "USD 환산", "usd", { cu: 1 }),
          T_("ft", "수수료 합계(USD, 2022~)", "usd2", { cu: 1 }), ...(nonU.length ? [T_("fc", `수수료 합계(${one || "약정 통화"}, 2022~)`, "amt2")] : []), T_("rt", "수수료율", "pct2"), T_("st", "수수료 상태", "tag"), T_("rc", "입금결의일", "text", { nw: 1 }),
          T_("nm", "기관(기관별 약정 표기)", "text", { d: 1 }), T_("ab", "펀드(약칭)", "text", { d: 1 }), T_("fn", "펀드명(전체)", "text", { d: 1 }), T_("fe2", "보수 조건", "text", { d: 1 }),
          T_("fr", "잔여 보수·보고 리소스", "text", { d: 1 }), T_("ps", "펀드 상태", "text", { d: 1 }), T_("vi", "국내재간접 운용사", "text", { d: 1 }), T_("sh", "약정 시트", "text", { d: 1 })],
          m.com.map((x) => ({ c: x.c, x: x.x })), { sort: { k: "ym", d: -1 }, card: { title: "lp", sub: ["ym"], amt: "am", meta: ["us", "ft"].concat(nonU.length ? ["fc"] : [], ["rt", "rc"]), chips: ["st"] } })] });
      const fyCols = FYC.slice(0, 3).concat(nonU.map((X) => T_("c_" + X, `수수료(${X}${curs.length > 1 ? " 약정분" : ""})`, "m2")), FYC[3]);
      if (m.fy.length > 1) S.push({ id: "ly", blocks: [tbl("ly", "연도별 수수료", "약정내역(2022~) 기관 합계 · 수수료율 = 수수료 ÷ USD 환산", fyCols, m.fy.map((z) => ({ c: z })), { compact: 1 })] });
    }
    if (tk.length) S.push({ id: "ltk", l: "제안·논의", n: tk.length, html: talkHtml(f, tk, m) });
    { const ph = prevHtml(f); if (ph) S.push({ id: "lpv", l: "전작 약정", n: prevOf(f.no).length, html: ph }); }
    if (f.status !== "모집 완료") { const fh = fitHtml(f, m), fc = fh ? cands(f).list.length : 0; if (fh) S.push({ id: "lp", l: "제안 후보", n: fc, html: fh }); }
    if (m.cons.length) S.push({ id: "lt", l: "계약", n: m.cons.length, blocks: [tbl("lt", "계약", "PA 계약 현황(2023~)", [
      T_("dt", "계약일", "date"), T_("cp", "계약 상대방"), T_("ty", "계약 종류"), T_("st", "체결현황·구분", "tag"), T_("fe", "Fee"), T_("fd", "관련 펀드 표기"),
      T_("mm", "메모", "text", { d: 1 }), T_("sh", "시트", "text", { d: 1 })], m.cons, { sort: { k: "dt", d: -1 }, card: { title: "cp", sub: ["dt", "ty"], meta: ["fe"], chips: ["st"] } })] });
    if (m.led.length) S.push({ id: "ll", l: "입금", n: m.led.length, blocks: [tbl("ll", "수수료 입금", "외화 수수료 입금 내역", [
      T_("d", "입금결의일", "date"), T_("ty", "보수 유형", "tag"), T_("fx", "외화", "amt2"), T_("k", "원화(결의금액)", "won"), T_("lp", "관련 LP"), T_("fd", "펀드·내용"),
      T_("pr", "신고기간", "text", { d: 1 }), T_("inv", "인보이스", "text", { d: 1 }), T_("bs", "산정근거·LP", "text", { d: 1 }), T_("cam", "약정금액", "text", { d: 1 }),
      T_("crt", "수수료율", "text", { d: 1 }), T_("cfd", "약정 펀드(약칭)", "text", { d: 1 }), T_("cfe", "약정내역 수수료", "text", { d: 1 }), T_("nt", "비고", "text", { d: 1 }), T_("no", "NO", "int", { d: 1, nosum: 1 })],
      m.led, { sort: { k: "d", d: -1 }, card: { title: "d", sub: ["lp"], amt: "k", meta: ["fx"], chips: ["ty"] } })] });
    if (m.rev.length) S.push({ id: "lr", l: "수익 인식", n: m.rev.length, blocks: [tbl("lr", "수익 인식", "현금기준 수익(2026~)·수익 이력(2018~2025)", [
      T_("d", "일자", "date"), T_("ty", "보수 유형", "tag"), T_("st", "구분", "tag"), T_("k", "금액(원)", "won"), T_("i", "기관"), T_("fd", "펀드 표기"),
      T_("n", "비고", "text", { d: 1 }), T_("sh", "시트", "text", { d: 1 })], m.rev, { sort: { k: "d", d: -1 } })] });
    const mkB = [];
    const nU = (R) => R.some((x) => (x.c.cy || "USD") !== "USD");
    byY(m.mk).forEach(([y, R, cu]) => { const src = T.mk && T.mk.b, mkNU = nU(R); mkB.push(tbl("lm" + (y === Y ? "" : y), `${y} 주요 마케팅 펀드 리스트`, "월별 로드쇼(●)·약정", [
      T_("fd", "Fund Name"), T_("ac", "자산군", "tag"), T_("mo", "월별 로드쇼·약정", "months"), T_("fe", "Fee(bp)", "m2"), T_("sm", "판매(mil)", "m2"), T_("fu", `${y} 발생(USD)`, "usd2", cu),
      ...(mkNU ? [T_("fux", `${y} 발생(${cyLab(R)})`, "amt2")] : []), T_("fk", "발생(억)", "eok"), T_("rc", `${y} 인식(억)`, "wk"), T_("ur", "미인식(억)", "eok"), T_("st", "상태", "tag"), T_("nrs", "로드쇼 횟수", "n0", { d: 1 })], mkNU ? toCy(R, [["fu", "fux"]], y) : R, { mlabels: src && src.mlabels, compact: 1 })); });
    byY(m.mon).forEach(([y, R, cu]) => { const monNU = nU(R); mkB.push(tbl("lmo" + (y === Y ? "" : y), `${y} 월별 발생`, `월별 실적 시트${monNU ? ` · ${cyLab(R)} = USD × 약정내역 ${y} 환산 비율` : ""}`, [T_("m", "월"), T_("lp", "기관"), T_("us", "약정(USD 환산)", "usd", cu),
      ...(monNU ? [T_("ucx", `약정(${cyLab(R)})`, "amt")] : []), T_("fu", "발생 수수료(USD)", "usd2", cu), ...(monNU ? [T_("fcx", `발생 수수료(${cyLab(R)})`, "amt2")] : []),
      T_("fk", "발생(억원)", "wk"), T_("ca", "Cash 수취(억원)", "wk"), T_("rt", "수수료율", "pct2"), T_("nt", "비고", "tag")], monNU ? toCy(R, [["us", "ucx"], ["fu", "fcx"]], y) : R)); });
    if (m.cf.length) mkB.push(tbl("lcf", "연도별 CF", "(총정리) 연도별 CF", [T_("m", "시기"), T_("sec", "구분", "tag"), T_("ty", "보수 유형", "tag"), T_("am", "금액", "amt2"), T_("st", "상태", "tag"), T_("nt", "메모")], m.cf));
    if (mkB.length) S.push({ id: "lm", l: "마케팅·발생", n: m.mk.length + m.mon.length + m.cf.length, blocks: mkB });
    if (m.rf.length) S.push({ id: "lf", l: "RFP", n: m.rf.length, blocks: [tbl("lf", "RFP·RFI 제출", "RFP·RFI 시트의 제출기관 줄", [
      T_("dl", "제출 기한", "date"), T_("lp1", "실시 LP 기관"), T_("dp", "LP 담당부서"), T_("kd", "구분", "tag"), T_("sr", "세부전략"), T_("p", "제출 펀드 표기"), T_("sel", "선정", "long"),
      T_("rq", "모집 요건", "text", { d: 1 }), T_("et", "기타", "text", { d: 1 })], m.rf, { sort: { k: "dl", d: -1 } })] });
    if (m.sd.length) S.push({ id: "ls", l: "시딩", n: m.sd.length, blocks: [tbl("ls", "해외대체 시딩", "당사 펀드가 이 펀드에 투자(투자대상 기준) · 약정 = 심사 승인금액", [
      T_("fd", "당사 펀드"), T_("ck", "약정(억원)", "wk"), T_("dr", "누적 인출(억원)", "wk"), T_("nav", "NAV(억원)", "wk"), T_("irr", "XIRR", "pct"), T_("moic", "MOIC", "x2"), T_("dpi", "DPI", "x2"),
      T_("dp", "심사부", "text", { d: 1 }), T_("cd", "약정일", "text", { d: 1 }), T_("sdd", "최초 설정일", "date", { d: 1 }), T_("md", "만기일", "date", { d: 1 }), T_("sl", "판매사", "text", { d: 1 }),
      T_("co", "공동투자자", "text", { d: 1 }), T_("tg1", "투자대상", "text", { d: 1 }), T_("last", "최근 거래일", "date", { d: 1 })], m.sd)] });
    if (mt.length + mg.length) {
      const one = (x, k) => {
        const ln = LuLink.lineOf(x.m, x.p, x.p ? null : x.k).replace(/^[-*•·\s]+/, "");
        const kind = k === "mt" ? "펀드 언급" : x.gp ? "운용사 미팅" : x.p ? "시리즈 언급" : "운용사 언급";
        return `<li><button type="button" class="lu-mi" data-mid="${h(x.m.id)}"><span class="d">${h(dot(x.m.date))}</span><span class="o"><b>${h(x.m.org)}</b><em class="lu-mk${k === "mt" ? " on" : ""}">${kind}</em></span>${ln ? `<span class="s">${h(ln.length > 160 ? ln.slice(0, 158) + "…" : ln)}</span>` : ""}</button></li>`;
      };
      const top = mg.slice(0, 6), rest = mg.slice(6);
      S.push({ id: "lmt", l: "미팅", n: mt.length + mg.length, html: `<section class="blk pnl lu-mts"><div class="bh"><h3>관련 미팅</h3><small class="bu">펀드 이름·약칭이 나온 미팅 ${mt.length}건 · 운용사 미팅·언급 ${mg.length}건${tk.length ? " · 제안·논의 이력에 든 미팅은 뺌" : ""}</small></div>
        <ul class="lu-ml">${mt.map((x) => one(x, "mt")).join("")}${top.map((x) => one(x, "mg")).join("")}</ul>
        ${rest.length ? `<ul class="lu-ml" hidden>${rest.map((x) => one(x, "mg")).join("")}</ul><button type="button" class="btn sm lu-mmore">운용사 미팅·언급 ${rest.length}건 더 보기</button>` : ""}</section>` });
    }
    const nw = newsOf(f.no);
    if (nw.length) { const K2 = newsKeys(f.no);
      S.push({ id: "lnw", l: "기사", n: nw.length, html: `<section class="blk pnl lu-mts"><div class="bh"><h3>관련 기사</h3><small class="bu">마켓 앱 기사 중 이 펀드(라인업·약정내역 표기)와 운용사·펀드명이 맞는 ${nw.length}건</small></div>
        <ul class="lu-ml">${nw.map((x) => newsLi(x, K2)).join("")}</ul></section>` }); }
    if (m.rs.length) S.push({ id: "lrs", blocks: byY(m.rs).map(([y, R]) => tbl("lrs" + (y === Y ? "" : y), `${y} 운용사 로드쇼·세미나`, "운용사 기준(이 펀드만이 아닐 수 있음)", [T_("pd", "기간"), T_("gp", "GP"), T_("kd", "행사", "tag")], R, { compact: 1 })) });
    // 대시보드에서 원본 시트 열기(찾기 칸에 이 펀드 표기)
    const q1 = (rows, k) => (rows.find((x) => x.c[k]) || { c: {} }).c[k] || "";
    const GO = [["cm", "약정내역", q1(m.com, "ab")], ["og", "기관별 약정", q1(m.com, "ab")], ["ct", "계약서", (m.cons.find((x) => x.ct) || { c: {} }).c.fd],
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
    const pm = $(".lu-pmore", B); if (pm) pm.onclick = () => { const u = pm.previousElementSibling; u.hidden = false; pm.remove(); };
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
    const fundMt = new Set((m.mt || []).map((x) => x.m.id)), prevOrg = new Set(prevOf(f.no).filter((x) => x.org).map((x) => x.org.id)), tk = talksOf(f.no);
    const row = (x) => {
      const ms = typeof meetingsOf === "function" ? meetingsOf(x.o).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))) : [];
      const fm = ms.find((y) => fundMt.has(y.id)), v = x.hit[0][1], pv = prevOrg.has(x.o.id), t = tk.find((y) => ms.includes(y.m));   // 이 기관과 이 펀드를 논의한 가장 최근 미팅
      return `<li><button type="button" class="lu-fo" data-oid="${h(x.o.id)}"><span class="o"><b>${h(x.o.name)}</b><small>${h(x.o.type || "")}</small></span>
        <span class="k">${x.hit.map(([k, vv]) => sgTag(k, vv)).join("")}${oeTag(x.ov)}${pv ? `<em class="lu-rt" title="이 펀드의 이전 호수에 약정한 기관">전작 약정</em>` : ""}${t ? `<em class="lu-mk on" title="미팅 기록의 논의한 펀드">논의 ${h(dot(t.m.date).slice(5))}</em>${frTag(t.x)}` : fm ? `<em class="lu-mk on">이 펀드 언급 미팅 ${h(dot(fm.date).slice(5))}</em>` : ""}</span>
        ${v.note ? `<span class="s">${h(v.note)}</span>` : ""}<span class="d">${v.date ? `신호 ${h(dot(v.date))}` : "신호 날짜 없음"}${isOld(v) ? " · 6개월 넘음" : ""} · ${ms[0] ? `최근 미팅 ${h(dot(ms[0].date))}` : "미팅 기록 없음"}</span></button></li>`;
    };
    const now = c.list.filter((x) => !isOld(x.hit[0][1])), old = c.list.filter((x) => isOld(x.hit[0][1]));
    const ksTxt = c.ks.filter((k) => k !== OE).map(shortK).join("·");
    return `<section class="blk pnl lu-fit"><div class="bh"><h3>제안 후보 기관</h3><small class="bu">이 펀드 전략(${h(ksTxt)}${c.ks.includes(OE) ? " · 오픈엔드" : ""})에 진행·관심·약정 신호가 있는 기관 ${c.list.length}곳 · 최근 6개월 ${now.length}곳${c.skip ? ` · 이미 약정한 ${c.skip}곳 뺌` : ""}</small></div>
      ${now.length ? `<ul class="lu-ml">${now.map(row).join("")}</ul>` : `<p class="dd-none">최근 6개월 안의 신호는 없습니다.</p>`}
      ${old.length ? `<ul class="lu-ml lu-old" hidden>${old.map(row).join("")}</ul><button type="button" class="btn sm lu-fmore">6개월 넘은 신호 ${old.length}곳 더 보기</button>` : ""}</section>`;
  }

  // 운용보고서 펀드 → 라인업(그 밖에 ③, 2026-12-21 — 개선 점검 25번): 피투자펀드와 같은 펀드(back 0)·다음 호수(back 1~3 = 라인업 펀드 번호를 그만큼 낮춘 이름)
  //   texts = 피투자펀드 약칭·전체 펀드명들, gp = 보고서의 GP 칸(있으면 라인업 운용사 열쇠와도 맞아야). 이름은 점수 2 이상(prevOf 와 같은 기준 — 이름에 없는 낱말이 섞인 자매 펀드는 빠짐)
  function nextOf(texts, gp) {
    const T = (texts || []).map((t) => String(t || "").trim()).filter(Boolean);
    return data().then((d) => {
      if (!d || !T.length) return [];
      const fit = (P) => (!gp || LuLink.keyHit(P.main, gp)) && T.some((t) => LuLink.score(P, t) >= 2), out = [];
      d.funds.forEach((f) => {
        const P0 = LuLink.prep(f);
        if (fit(P0)) { out.push({ f, back: 0 }); return; }
        const num = [...P0.v[0].num]; if (num.length !== 1) return;
        const n = RNU.indexOf(num[0].toUpperCase()); if (n < 2) return;
        for (let b = 1; b <= Math.min(3, n - 1); b++) if (fit(LuLink.prep({ no: f.no, fund: lowerName(f.fund, n, n - b), gp: f.gp }))) { out.push({ f, back: b }); return; }
      });
      return out.sort((a, b) => a.back - b.back || a.f.no - b.f.no);
    });
  }
  // 운용보고서 펀드의 '관련 기사'(그 밖에 ③): 판매 펀드 기사 중 보유 행(운용사|약칭) 키가 맞는 것 — 줄 모양은 라인업과 같게(newsLi)
  function newsFor(keys) { return news().then((N) => (N.items || []).filter((x) => (x.funds || []).some((f) => keys.has(f.key)))); }

  // 점검(tests/smoke.mjs)에서 가상 펀드를 넣고 뺀 뒤 연동 캐시를 비운다
  function _reset() { LK = null; lkP = null; lkErr = false; PV = null; FB = null; TK = null; PREP = null; }
  return { render, data, open, openLink, openPrint, strats, cands, fitFor, sgTag, oeTag, byGp, rowFunds, pill, when, tags, nextCl, fundBy, talksOf, frTag, FR, nextOf, newsFor, newsLi, _reset };
})();
