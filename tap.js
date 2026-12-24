/*
 * 태핑 플랜 탭 — 내년(2027) 자산군별로 어떤 기관을 태핑하면 좋을지(사용자 요청 2026-11-27).
 * 데이터: 미팅노트 DB(data.enc.json)의 tap — 기관명·발언이 들어 있어 공개 코드에는 두지 않는다.
 *   { year, asof, basis, classes[]: { key, name, subs[](전략 수요판 신호 이름), summary[], sched[{ t, org, do }],
 *     items[]: { org, orgId, tier(1 우선 태핑·2 2027 계획 확인·3 재개 대기·조건부·4 제외), strat, said, cond?, when?, act?, src[미팅 id], hear?(전언) } } }
 * '현재 신호'는 기관 signals(전략 수요판과 같은 데이터)에서 그때그때 읽고, 플랜에 없는데 그 자산군 신호(진행·관심·약정)가 있는 기관은 '플랜 밖 신호'로 맨 아래에 붙인다.
 * 표는 PC 에서 한 줄, 휴대폰은 같은 표를 카드처럼(tap.css). 기관 이름 → 기관 상세, 날짜 → 그 미팅.
 */
const Tap = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LS = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const TIERS = [[1, "우선 태핑", "2027년 투자 의향을 직접 밝힌 기관"], [2, "2027 계획 확인", "올해 진행·관심이 있고 내년 계획은 아직 못 들은 기관"],
                 [3, "재개 대기·조건부", "보류 중이거나 내부 제약이 풀려야 하는 기관"], [4, "제외", "투자하지 않겠다고 밝힌 기관"]];
  const LIVE = ["진행", "관심", "약정"];
  // 기관별 콜 리스트(사용자 요청 2026-12-21 '2단계' 10번): 자산군을 넘어 기관마다 한 줄 — 자산군·구분, 관심 전략, 다음 액션, 최근 미팅, 최근 만난 사람(연락처), 복사
  const ORGV = "__org", QUIET = 180, TSHORT = { 1: "우선", 2: "계획 확인", 3: "조건부", 4: "제외" };
  const CN = { PC: "PC", PE: "PE", INFRA: "인프라", RE: "부동산" };
  let T = null, ck = LS.get("kbnote-tapc", "PC"), ty = "", q = "", srt = LS.get("kbnote-tapsort", "");
  const off = new Set();   // 접어 둔 구분(tier)
  let hitOid = "";   // 다음 그리기에서 눈에 띄게 할 기관 줄(콜 리스트 칩·통합 검색)

  const orgs = () => (typeof O !== "undefined" ? O : []);
  const meets = () => (typeof M !== "undefined" ? M : []);
  function set(tap) { T = tap && Array.isArray(tap.classes) && tap.classes.length ? tap : null; }
  const cls = () => (T ? T.classes.find((c) => c.key === ck) || T.classes[0] : null);
  const md = (d) => { const m = String(d || "").match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[1]}/${+m[2]}` : ""; };

  const nOrg = () => new Set(T.classes.flatMap((c) => c.items.map((i) => i.orgId))).size;
  const segHtml = () => `<div class="utabs tp-seg" role="group" aria-label="자산군">${T.classes.map((x) => `<button type="button" data-c="${h(x.key)}" aria-pressed="${x.key === ck}">${h(x.name)} <small>${x.items.length}</small></button>`).join("")}<button type="button" class="tp-cv" data-c="${ORGV}" aria-pressed="${ck === ORGV}" title="자산군을 넘어 기관마다 한 줄 — 최근 미팅·만난 사람·복사">기관별 콜 리스트 <small>${nOrg()}</small></button></div>`;

  function render() {
    const host = $("#tpMain"); if (!host) return;
    if (!T) { host.innerHTML = `<div class="empty">태핑 플랜이 아직 없습니다. Claude에 '태핑 플랜 업데이트'를 요청해 주세요.</div>`; return; }
    if (ck === ORGV) { renderCall(host); return; }
    const c = cls(); ck = c.key;
    if (hitOid) { const it = c.items.find((i) => i.orgId === hitOid); if (it) off.delete(it.tier); }   // 그 기관 구분이 접혀 있으면 펼침
    const byId = new Map(orgs().map((o) => [o.id, o])), mById = new Map(meets().map((m) => [m.id, m]));
    const types = [...new Set(c.items.map((i) => (byId.get(i.orgId) || {}).type).filter(Boolean))];
    const ql = q.trim().toLowerCase();
    const ok = (i) => {
      const o = byId.get(i.orgId) || {};
      if (ty && o.type !== ty) return false;
      if (!ql) return true;
      return ql.split(/\s+/).every((w) => [i.org, ...(o.aliases || []), i.strat, i.said, i.cond, i.when, i.act].join(" ").toLowerCase().includes(w));
    };
    const vis = c.items.filter(ok);
    const sig = (o) => (c.subs || []).filter((k) => (o.signals || {})[k]).map((k) => { const v = o.signals[k];
      const lb = (typeof SHORT !== "undefined" && SHORT[k]) || k;   // 전략 수요판과 같은 짧은 이름(PD·DL, Credit Sec. …)
      const old = typeof sigOld === "function" && sigOld(v);   // 6개월 넘은 신호는 흐리게(app.js)
      return `<span class="tp-sg${old ? " old" : ""}" title="${h(k)} ${h(v.s)}${v.note ? " · " + h(v.note) : ""}${old ? " · 6개월 넘은 신호" : ""}"><span class="sg s-${h(v.s)}">${h(lb)} ${h(v.s)}</span>${v.date ? `<small>${h(md(v.date))}</small>` : ""}</span>`; }).join("");
    const srcs = (i) => (i.src || []).map((id) => { const m = mById.get(id); return m ? `<button type="button" class="link tp-src" data-gm="${h(id)}" title="${h(m.org)} 미팅">${h(md(m.date))}</button>` : ""; }).join("");
    const row = (i) => { const o = byId.get(i.orgId) || {};
      return `<tr>
        <td class="tp-o" data-l="기관"><button type="button" class="link" data-go="${h(i.orgId)}">${h(i.org)}</button>${i.hear ? `<span class="tp-hear" title="다른 기관·운용사를 통해 들은 내용이 섞여 있음">전언</span>` : ""}<small>${h(o.type || "")}</small></td>
        <td class="tp-st" data-l="관심 전략">${h(i.strat)}</td>
        <td class="tp-said" data-l="발언·동향">${h(i.said)}</td>
        <td class="tp-cond" data-l="조건·선호">${h(i.cond || "")}</td>
        <td class="tp-when" data-l="시점">${h(i.when || "")}</td>
        <td class="tp-act" data-l="다음 액션">${h(i.act || "")}</td>
        <td class="tp-sig" data-l="현재 신호">${sig(o)}</td>
        <td class="tp-srcs" data-l="근거 미팅">${srcs(i)}</td></tr>`; };
    const head = `<thead><tr><th>기관</th><th>관심 전략</th><th>2027 관련 발언 · 최근 동향</th><th>조건 · 선호</th><th>시점</th><th>다음 액션(제안)</th><th>현재 신호</th><th>근거 미팅</th></tr></thead>`;
    const tiers = TIERS.map(([k, n, desc]) => {
      const L = vis.filter((i) => i.tier === k), all = c.items.filter((i) => i.tier === k).length;
      const closed = off.has(k);
      return `<section class="tp-tier t${k}${closed ? " closed" : ""}"><h3><button type="button" class="tp-tg" data-tier="${k}" aria-expanded="${!closed}"><span class="tp-n">${k}</span>${h(n)} <b>${L.length}${L.length !== all ? `/${all}` : ""}곳</b><small>${h(desc)}</small></button></h3>
        ${closed ? "" : L.length ? `<div class="tp-tw"><table class="tp-t">${head}<tbody>${L.map(row).join("")}</tbody></table></div>` : `<div class="tp-none">${all ? "찾는 조건에 맞는 기관이 없습니다." : "해당 기관 없음"}</div>`}</section>`;
    }).join("");
    // 플랜 밖 신호: 이 자산군 신호(진행·관심·약정)가 있는데 플랜에 없는 기관(GP·내부 제외) — 새 미팅으로 생긴 수요를 놓치지 않게
    const inPlan = new Set(c.items.map((i) => i.orgId));
    const extra = orgs().filter((o) => !inPlan.has(o.id) && o.type !== "GP" && o.type !== "내부" && o.type !== "개인" && (!ty || o.type === ty)
      && (c.subs || []).some((k) => LIVE.includes(((o.signals || {})[k] || {}).s))
      && (!ql || [o.name, ...(o.aliases || [])].join(" ").toLowerCase().includes(ql)));
    const when = [...new Set((c.sched || []).map((s) => s.t))];   // 때(12월·2027 1Q·수시)마다 한 묶음
    const sched = when.map((t) => `<div class="tp-sg1"><h4>${h(t)}</h4><ul>${c.sched.filter((s) => s.t === t).map((s) => `<li><b>${h(s.org)}</b>${h(s.do)}</li>`).join("")}</ul></div>`).join("");
    host.innerHTML = `
      <header class="k-hd tp-head"><div><h2>태핑 플랜</h2><p class="k-lead"><b>${h(T.year)}년</b> 자산군별 태핑 대상 기관 · 작성 ${h(T.asof)} · 근거 ${h(T.basis)}</p></div></header>
      <div class="tp-bar">
        ${segHtml()}
        <div class="tp-tools"><select id="tpType" aria-label="업권"><option value="">업권 전체</option>${types.map((t) => `<option${t === ty ? " selected" : ""}>${h(t)}</option>`).join("")}</select>
          <input id="tpq" type="search" placeholder="기관·전략·내용 찾기" value="${h(q)}" autocomplete="off"></div>
      </div>
      <div class="tp-top">
        <section class="tp-box"><h3>요약</h3><ol class="tp-sum">${(c.summary || []).map((s) => `<li>${h(s)}</li>`).join("")}</ol></section>
        <section class="tp-box"><h3>태핑 일정(안) <small>당부서 제안</small></h3><div class="tp-sched">${sched}</div></section>
      </div>
      ${tiers}
      <section class="tp-tier tp-extra"><h3>플랜 밖 신호 <b>${extra.length}곳</b><small>전략 수요판에 ${h(c.name)} 신호(진행·관심·약정)가 있지만 플랜에 없는 기관</small></h3>
        ${extra.length ? `<div class="tp-ex">${extra.map((o) => `<div class="tp-exi"><button type="button" class="link" data-go="${h(o.id)}">${h(o.name)}</button><small>${h(o.type || "")}</small><div>${sig(o)}</div></div>`).join("")}</div>` : `<div class="tp-none">없음</div>`}</section>
      <p class="basis">기관 발언은 미팅 당시 기준입니다. '다음 액션'·'태핑 일정(안)'·'당부서 계획·판단'은 당부서 의견이고, '전언'은 다른 기관·운용사를 통해 들은 내용입니다. 현재 신호는 기관 탭의 전략 시그널을 그대로 보여 줍니다.</p>`;
    wireCommon(host);
    $$(".tp-tg", host).forEach((b) => b.onclick = () => { const k = +b.dataset.tier; off.has(k) ? off.delete(k) : off.add(k); render(); });
    if (hitOid) {   // 그 기관 줄: 잠깐 강조 + 가운데로(탭을 막 연 경우 app.js 가 스크롤을 되돌린 뒤에도 한 번 더)
      const r = $(`#tpMain .tp-t [data-go="${CSS.escape(hitOid)}"]`), tr = r && r.closest("tr"); hitOid = "";
      if (tr) { tr.classList.add("tp-hit"); tr.scrollIntoView({ block: "center" }); requestAnimationFrame(() => { if (tr.isConnected) tr.scrollIntoView({ block: "center" }); }); setTimeout(() => tr.classList.remove("tp-hit"), 2200); }
    }
  }
  function wireCommon(host) {
    $$(".tp-seg [data-c]", host).forEach((b) => b.onclick = () => { ck = b.dataset.c; LS.set("kbnote-tapc", ck); ty = ""; render(); });
    // 콜 리스트의 자산군 칩 → 그 자산군 표에서 그 기관 줄로(찾기·업권은 비움, 접힌 구분은 펼침)
    $$(".tp-ch[data-c]", host).forEach((b) => b.onclick = () => { open(b.dataset.c, b.dataset.oid); render(); });
    const tsel = $("#tpType", host); if (tsel) tsel.onchange = (e) => { ty = e.target.value; render(); };
    const qi = $("#tpq", host); let tm = 0;
    if (qi) qi.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { q = qi.value; const at = qi.selectionStart; render(); const n = $("#tpq"); n.focus(); try { n.setSelectionRange(at, at); } catch (e) {} }, 200); };
    $$("[data-go]", host).forEach((b) => b.onclick = () => { if (typeof goOrg === "function") goOrg(b.dataset.go); });
    $$("[data-gm]", host).forEach((b) => b.onclick = () => { if (typeof gotoMeeting === "function") gotoMeeting(b.dataset.gm); });
  }

  // ── 기관별 콜 리스트 ─────────────────────────────────────────────
  const since = (d) => (d ? Math.floor((Date.parse(typeof today === "function" ? today() : new Date().toISOString().slice(0, 10)) - Date.parse(d)) / 864e5) : Infinity);
  function lastOf(o) {   // 그 기관(이름·약칭)의 가장 최근 미팅
    if (!o || typeof meetingsOf !== "function") return null;
    return meetingsOf(o).reduce((a, m) => (!a || (m.date || "") > (a.date || "") ? m : a), null);
  }
  function metPeople(o, n = 3) {   // 최근 미팅 참석자 중 인물에 있는 사람(최근 것 먼저, 같은 기관 인물만 — app.js 참석자 ↔ 인물과 같은 규칙)
    if (!o || [meetingsOf, peopleOf, parseAtt, attPeople].some((f) => typeof f !== "function")) return [];
    const ps = peopleOf(o).filter((p) => !p.status); if (!ps.length) return [];   // 휴직·퇴사·이동(재직 상태)은 연락할 사람에서 뺀다
    const out = [], seen = new Set();
    for (const m of meetingsOf(o).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""))) {
      parseAtt(m.attendees).forEach((a) => attPeople(a.who, ps).forEach((p) => { if (!seen.has(p.id)) { seen.add(p.id); out.push({ p, d: m.date }); } }));
      if (out.length >= n) break;
    }
    return out.slice(0, n);
  }
  const telOf = (p) => String(p.mobile || p.phone || "").trim();
  const pName = (p) => `${p.name}${p.title ? " " + p.title : ""}`;
  function callRows() {
    const byId = new Map(orgs().map((o) => [o.id, o])), m = new Map();
    T.classes.forEach((c) => c.items.forEach((i) => { if (!m.has(i.orgId)) m.set(i.orgId, { id: i.orgId, org: i.org, o: byId.get(i.orgId) || null, L: [] }); m.get(i.orgId).L.push({ c, i }); }));
    return [...m.values()].map((r) => {
      r.L.sort((a, b) => a.i.tier - b.i.tier || T.classes.indexOf(a.c) - T.classes.indexOf(b.c));
      r.best = Math.min(...r.L.map((x) => x.i.tier)); r.n = r.L.filter((x) => x.i.tier < 4).length;
      r.lm = lastOf(r.o); r.last = r.lm ? r.lm.date || "" : ""; r.days = since(r.last); r.ppl = metPeople(r.o);
      return r;
    });
  }
  function callText(id, rows) {   // 한 기관 콜 메모(복사용) — 발언과 당부서 의견(다음 액션)을 나눠 적는다
    const r = (rows || callRows()).find((x) => x.id === id); if (!r) return "";
    const o = r.o || {}, L = [`${r.org}${o.type ? ` (${o.type})` : ""} — ${T.year} 태핑 플랜`];
    r.L.forEach(({ c, i }) => {
      L.push(`· ${CN[c.key] || c.name} ${i.tier} ${(TIERS.find((t) => t[0] === i.tier) || [])[1] || ""}: ${i.strat || ""}`);
      if (i.said) L.push(`  발언·동향${i.hear ? "(전언 포함)" : ""}: ${i.said}`);
      if (i.cond) L.push(`  조건·선호: ${i.cond}`);
      if (i.when) L.push(`  시점: ${i.when}`);
      if (i.act) L.push(`  다음 액션(당부서 제안): ${i.act}`);
    });
    L.push(`최근 미팅: ${r.last ? `${r.last} (${r.days}일 전)` : "없음"}`);
    if (r.ppl.length) L.push(`최근 만난 사람: ${r.ppl.map(({ p }) => `${pName(p)}${[p.dept || p.team, telOf(p)].filter(Boolean).length ? ` (${[p.dept || p.team, telOf(p)].filter(Boolean).join(", ")})` : ""}`).join(" / ")}`);
    const sg = Object.entries(o.signals || {}).filter(([, v]) => v && LIVE.includes(v.s)).map(([k, v]) => `${(typeof stratShort === "function" ? stratShort(k) : k)} ${v.s}${v.date ? `(${md(v.date)})` : ""}`);
    if (sg.length) L.push(`현재 신호: ${sg.join(", ")}`);
    return L.join("\n");
  }
  async function copyTxt(t, msg) {
    let ok = true;
    try { await navigator.clipboard.writeText(t); }
    catch (e) { const ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (_) { ok = false; } ta.remove(); }
    if (typeof toast === "function") toast(ok ? msg : "복사하지 못했습니다.");
  }
  function renderCall(host) {
    const all = callRows(), types = [...new Set(all.map((r) => (r.o || {}).type).filter(Boolean))];
    const ql = q.trim().toLowerCase();
    const hay = (r) => [r.org, ...((r.o || {}).aliases || []), ...r.L.flatMap(({ c, i }) => [c.name, CN[c.key], i.strat, i.said, i.cond, i.when, i.act]), ...r.ppl.map(({ p }) => p.name)].join(" ").toLowerCase();
    const excl = all.filter((r) => r.best === 4);
    const vis = all.filter((r) => r.best < 4 && (!ty || (r.o || {}).type === ty) && (!ql || ql.split(/\s+/).every((w) => hay(r).includes(w))));
    const byName = (a, b) => a.org.localeCompare(b.org, "ko");
    const cmp = { old: (a, b) => (a.last || "").localeCompare(b.last || "") || a.best - b.best || byName(a, b),
      multi: (a, b) => b.n - a.n || a.best - b.best || (a.last || "").localeCompare(b.last || ""), name: byName }[srt]
      || ((a, b) => a.best - b.best || b.n - a.n || (a.last || "").localeCompare(b.last || "") || byName(a, b));
    vis.sort(cmp);
    const multi = all.filter((r) => r.best < 4 && r.n >= 2).length, quiet = all.filter((r) => r.best < 4 && r.days > QUIET).length;
    const row = (r) => { const o = r.o || {};
      const chips = r.L.map(({ c, i }) => `<button type="button" class="tp-ch t${i.tier}" data-c="${h(c.key)}" data-oid="${h(r.id)}" title="${h(c.name)} · ${h((TIERS.find((t) => t[0] === i.tier) || [])[1] || "")} · ${h(i.strat || "")} — 누르면 그 자산군 표">${h(CN[c.key] || c.name)} <b>${i.tier}</b><small>${h(TSHORT[i.tier] || "")}</small></button>`).join("");
      const per = (k) => { const L = r.L.filter((x) => x.i[k]); return L.length ? L.map(({ c, i }) => `<div>${r.L.length > 1 ? `<small>${h(CN[c.key] || c.name)}</small>` : ""}${h(i[k])}</div>`).join("") : ""; };
      const lm = r.lm ? `<button type="button" class="link" data-gm="${h(r.lm.id)}" title="${h(r.lm.org || r.org)} 미팅">${h(r.last)}</button><small class="${r.days > QUIET ? "old" : ""}">${r.days}일 전</small>` : `<small class="old">미팅 없음</small>`;
      const ppl = r.ppl.map(({ p, d }) => { const t = telOf(p);
        return `<div class="tp-p"><b>${h(pName(p))}</b>${p.dept || p.team ? `<small>${h(p.dept || p.team)}</small>` : ""}${t ? `<a href="tel:${h(t.replace(/[^\d+]/g, ""))}">${h(t)}</a>` : ""}<small title="이 사람이 참석한 가장 최근 미팅">${h(md(d))}</small></div>`; }).join("");
      return `<tr>
        <td class="tp-o" data-l="기관"><button type="button" class="link" data-go="${h(r.id)}">${h(r.org)}</button>${r.L.some((x) => x.i.hear) ? `<span class="tp-hear" title="다른 기관·운용사를 통해 들은 내용이 섞여 있음">전언</span>` : ""}<small>${h(o.type || "")}</small></td>
        <td class="tp-cls" data-l="자산군·구분">${chips}</td>
        <td class="tp-st" data-l="관심 전략">${per("strat")}</td>
        <td class="tp-act" data-l="다음 액션">${per("act")}</td>
        <td class="tp-lm" data-l="최근 미팅">${lm}</td>
        <td class="tp-pp" data-l="만난 사람">${ppl}</td>
        <td class="tp-cpc" data-l=""><button type="button" class="btn sm tp-cp" data-cp="${h(r.id)}" title="이 기관 콜 메모(플랜·최근 미팅·만난 사람·현재 신호)를 복사">복사</button></td></tr>`; };
    const SORTS = [["", "구분순(우선 태핑 먼저)"], ["old", "오래 안 만난 순"], ["multi", "자산군 많은 순"], ["name", "이름순"]];
    host.innerHTML = `
      <header class="k-hd tp-head"><div><h2>태핑 플랜</h2><p class="k-lead"><b>${h(T.year)}년</b> 기관별 콜 리스트 · 작성 ${h(T.asof)} · 근거 ${h(T.basis)}</p></div></header>
      <div class="tp-bar">
        ${segHtml()}
        <div class="tp-tools call"><select id="tpType" aria-label="업권"><option value="">업권 전체</option>${types.map((t) => `<option${t === ty ? " selected" : ""}>${h(t)}</option>`).join("")}</select>
          <select id="tpSort" aria-label="정렬">${SORTS.map(([k, l]) => `<option value="${k}"${k === srt ? " selected" : ""}>${h(l)}</option>`).join("")}</select>
          <input id="tpq" type="search" placeholder="기관·전략·내용·사람 찾기" value="${h(q)}" autocomplete="off">
          <button type="button" class="btn sm" id="tpCopyAll" title="보이는 목록을 표로 복사(엑셀·시트에 붙여넣기)">목록 복사</button></div>
      </div>
      <p class="tp-cnt"><b>${vis.length}곳</b>${vis.length !== all.length - excl.length ? ` / ${all.length - excl.length}곳` : ""} · 자산군 2개 이상 ${multi}곳 · ${QUIET}일 넘게 미팅 없음 <span class="old">${quiet}곳</span>${excl.length ? ` · 모든 자산군이 '제외'인 ${excl.length}곳은 뺌` : ""}</p>
      ${vis.length ? `<div class="tp-tw"><table class="tp-t tp-call"><thead><tr><th>기관</th><th>자산군·구분</th><th>관심 전략</th><th>다음 액션(제안)</th><th>최근 미팅</th><th>최근 만난 사람</th><th></th></tr></thead><tbody>${vis.map(row).join("")}</tbody></table></div>` : `<div class="tp-none">찾는 조건에 맞는 기관이 없습니다.</div>`}
      <p class="basis">한 기관이 여러 자산군 플랜에 있으면 한 줄로 모았습니다(구분 숫자 1 우선 태핑 · 2 계획 확인 · 3 재개 대기·조건부 · 4 제외 — 누르면 그 자산군 표). 최근 만난 사람 = 그 기관 미팅 참석자 중 인물 탭에 있는 사람(최근 미팅 먼저, 3명까지). '다음 액션'은 당부서 제안입니다.</p>`;
    wireCommon(host);
    $("#tpSort", host).onchange = (e) => { srt = e.target.value; LS.set("kbnote-tapsort", srt); render(); };
    $$("[data-cp]", host).forEach((b) => b.onclick = () => copyTxt(callText(b.dataset.cp, all), "콜 메모를 복사했습니다."));
    $("#tpCopyAll", host).onclick = () => {
      const cl = (s) => String(s ?? "").replace(/[\t\r\n]+/g, " / ").trim();
      const lines = [["기관", "업권", "자산군·구분", "관심 전략", "다음 액션(제안)", "최근 미팅", "최근 만난 사람", "연락처"].join("\t")].concat(vis.map((r) => [
        r.org, (r.o || {}).type || "", r.L.map(({ c, i }) => `${CN[c.key] || c.name} ${i.tier} ${TSHORT[i.tier] || ""}`).join(", "),
        r.L.filter((x) => x.i.strat).map(({ c, i }) => `${CN[c.key] || c.name}: ${i.strat}`).join(" / "), r.L.filter((x) => x.i.act).map(({ c, i }) => `${CN[c.key] || c.name}: ${i.act}`).join(" / "),
        r.last || "없음", r.ppl.map(({ p }) => pName(p)).join(", "), r.ppl.map(({ p }) => telOf(p)).filter(Boolean).join(", ")].map(cl).join("\t")));
      copyTxt(lines.join("\n"), `${vis.length}곳을 표로 복사했습니다(엑셀·시트에 붙여넣기).`);
    };
  }
  // 다른 곳(기관 상세 등)에서 자산군을 골라 연다
  // 다른 곳에서 열기: key = 자산군, oid = 그 기관 줄(찾기·업권은 비움, 접힌 구분은 펼침 — 다음 render 에서)
  function open(key, oid) { if (key) { ck = key; LS.set("kbnote-tapc", ck); } if (oid) { ty = ""; q = ""; hitOid = oid; } }
  // 기관 상세용: 그 기관이 들어 있는 자산군별 항목
  function of(orgId) { return T ? T.classes.flatMap((c) => c.items.filter((i) => i.orgId === orgId).map((i) => ({ c, i }))) : []; }
  return { set, render, open, of, callText, data: () => T };
})();
