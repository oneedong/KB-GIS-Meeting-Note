/*
 * 라인업 펀드 ↔ 다른 자료 연결(사용자 요청 2026-12-14: 펀드를 누르면 계약·약정 기관·기관별 수수료 등 관련 정보를 모두 연동해서).
 * 라인업 엑셀에는 펀드 이름·운용사만 있으므로 이름·약칭으로 맞춘다 — 공개 코드라 기관·펀드 이름은 두지 않고 규칙만.
 *   대시보드(dash.enc.json): 약정내역 cm(2022~)·hi(2010~21)·기관별 약정 og·계약 ct(올해)·cth(이력)·마케팅 리스트 mk·월별 발생 mon·
 *     현금 수익 cash·수익 이력 hist·연도별 CF cf·RFP rf(제출기관 줄)·시딩 sd/si·로드쇼 rs(운용사 기준)
 *   수수료 원장(fees.enc.json → 대시보드에 붙은 표 led)·미팅노트(M: 펀드 이름·약칭이 나온 미팅 + 그 운용사 미팅)
 * 맞추는 법: 운용사 칸(또는 글 안 운용사 이름)으로 먼저 거르고 → 펀드 이름 점수(번호(로마 숫자·N호)는 같아야, 약칭·머리글자도) →
 *   한 행은 점수가 가장 높은 펀드(같으면 모두)에만 붙인다. 점검: node 로 build() 를 실제 데이터에 돌려 본다(평문은 스크래치패드에서만).
 */
const LuLink = (() => {
  const RN = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv"];
  const ROMAN = /^(ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii|xiii|xiv|xv)$/;   // 'i' 는 펀드 이름 끝에 올 때만 번호(lastI)
  // 소문자 · 舊 · 따옴표 빼기 · 'N호' → 로마 숫자 · 영문/숫자와 한글 사이 띄우기('OLEND를' → olend 를)
  const norm = (s) => String(s ?? "").toLowerCase().replace(/舊/g, " ").replace(/[’'`]/g, "")
    .replace(/(^|[^\d])(\d{1,2})\s*호/g, (m, a, n) => (+n >= 1 && +n <= 15 ? `${a} ${RN[+n]} ` : m))
    .replace(/([a-z0-9])(?=[가-힣])/g, "$1 ").replace(/([가-힣])(?=[a-z0-9])/g, "$1 ");
  // 'IXB'·'IIIB'(번호 + 시리즈 글자) → 'ix' + 'b'
  const split = (w) => w.flatMap((x) => { const m = /^(ii|iii|iv|vi|vii|viii|ix|xi|xii)([a-d])$/.exec(x); return m ? [m[1], m[2]] : [x]; });
  const words = (s) => split(norm(s).split(/[^0-9a-z가-힣]+/).filter(Boolean));
  const wordsJ = (s) => norm(s).replace(/(\w)-(\w)/g, "$1$2").split(/[^0-9a-z가-힣]+/).filter(Boolean);   // Core-Plus → coreplus
  // 펀드 이름에서 뜻이 없는 말(법인 꼬리·구조)
  const GEN = new Set("fund funds lp l p the of and sicav raif sif scsp scs slp sca sarl feeder offshore onshore levered unlevered master parallel co inc ltd limited llc llp ag ab sa plc non us usd eur cayman lux luxembourg delaware".split(" "));
  const LEG = new Set("llp llc lp l p inc ag ab sa plc ltd limited co corporation company".split(" "));
  // 운용사 이름 첫 낱말로 쓰지 않을 말(업계 일반어)
  const COMMON = new Set("global energy infrastructure real estate private credit capital asset management european europe asia direct senior partners group investment investments investors advisors the".split(" "));
  const nums = (w) => {
    const s = new Set(w.filter((x) => ROMAN.test(x)));
    const t = w.filter((x) => !GEN.has(x)); if (t.length > 1 && t[t.length - 1] === "i") s.add("i");   // 'Fund I'
    return s;
  };
  // 운용사 이름 열쇠: strong = 전체 붙임·첫 낱말·펀드 첫 낱말, weak = 머리글자. main = 괄호 밖 이름에서 나온 strong(모회사 괄호 제외)
  function brandKeys(gp, fund) {
    const all = new Set(), strong = new Set(), main = new Set();
    const paren = [...String(gp || "").matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
    [String(gp || "").replace(/\([^)]*\)/g, " "), ...paren].forEach((p, pi) => {
      let w = words(p); while (w[0] === "the") w.shift();
      const i = w.findIndex((x) => LEG.has(x)); if (i > 0) w = w.slice(0, i);
      if (!w.length) return;
      const put = (k, st) => { if (k.length < 2) return; all.add(k); if (st) { strong.add(k); if (!pi) main.add(k); } };
      put(w.join(""), 1);
      if (!COMMON.has(w[0])) { if (w[0].length >= 3) put(w[0], 1); else if (w[1]) put(w[0] + w[1], 1); }
      if (w.length >= 2) put(w.map((x) => x[0]).join(""), 0);
    });
    const fw = words(fund)[0];
    if (fw && fw.length >= 2 && !COMMON.has(fw) && !GEN.has(fw)) { all.add(fw); strong.add(fw); main.add(fw); }
    return { all: [...all], strong: [...strong], main: [...main] };
  }
  function seqs(w, n = 4) { const S = new Set(); for (let i = 0; i < w.length; i++) { let s = ""; for (let j = i; j < Math.min(i + n, w.length); j++) { s += w[j]; S.add(s); } } return S; }
  const keyHit = (keys, g) => { const c = words(g).join(""); return !!c && keys.some((k) => c === k || (k.length >= 3 && c.startsWith(k)) || (c.length >= 4 && k.startsWith(c))); };
  const gpOk = (F, g) => keyHit(F.bk, g);                         // 운용사 칸이 이 펀드 운용사인가
  const textBrand = (F, text) => { const S = seqs(words(text)); return F.bk.some((k) => S.has(k)); };   // 글 안에 운용사 이름
  const initials = (w) => w.map((x) => x[0]).join("");
  function acr(wl) {   // 이어진 낱말(2~7개) 머리글자 → 그 낱말들
    const M = new Map();
    wl.forEach((w) => { for (let i = 0; i < w.length; i++) for (let j = i + 2; j <= Math.min(w.length, i + 7); j++) { const a = initials(w.slice(i, j)); if (a.length >= 3 && !M.has(a)) M.set(a, w.slice(i, j)); } });
    return M;
  }
  const CC = new Map();
  function cand(text) {   // 글 하나 → 낱말·번호·토큰·머리글자(펀드와 상관없는 부분, 캐시)
    const key = String(text ?? ""); let c = CC.get(key); if (c) return c;
    const w = words(key), wj = wordsJ(key), num = nums(w);
    const isN = (x) => ROMAN.test(x) || (x === "i" && num.has("i"));
    const tk0 = [...new Set(w.filter((x) => (x.length >= 2 || /\d/.test(x)) && !isN(x) && !GEN.has(x)))];
    const nw = w.filter((x) => !isN(x)), nj = wj.filter((x) => !isN(x));
    // 'Fund' 가 없는 이름은 붙여서도 머리글자를 만든다(… Infrastructure ↔ GIF)
    c = { w, num, tk0, ac: acr([nw, nj].concat(nw.includes("fund") ? [] : [nw.concat("fund")])) };
    CC.set(key, c); return c;
  }
  const own = (F, c) => c.tk0.filter((x) => !F.gw.has(x) && !F.bs.has(x));
  function prep(f) {
    const nm = String(f.fund || "");
    const paren = [...nm.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].replace(/^\s*舊\s*/, "").trim());
    const base = nm.replace(/\([^)]*\)/g, " ");
    const B = brandKeys(f.gp, base);
    const F = { f, no: f.no, gw: new Set(words(f.gp)), bk: B.all, bs: new Set(B.all), strong: B.strong, main: B.main };
    const alts = [base];
    if (f.note && /^\s*舊/.test(f.note)) alts.push(f.note.replace(/^\s*舊\s*/, ""));
    paren.filter((p) => words(p).length >= 4).forEach((p) => alts.push(p));
    F.v = alts.map((a) => { const c = cand(a); return { w: c.w, num: c.num, tk: own(F, c), ac: c.ac }; });
    F.ab = paren.filter((p) => /[a-z]/i.test(p) && words(p).length <= 3 && words(p).some((x) => x.length >= 3 && !ROMAN.test(x))).map(words);
    const fw = words(base)[0];
    paren.forEach((p) => { const w = words(p); if (w.length === 1 && ROMAN.test(w[0]) && fw) F.ab.push([fw, w[0]]); });   // '(3호)' → 펀드 첫 낱말 + iii
    return F;
  }
  const tokEq = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
  // 후보 글 하나(약칭·펀드명·계약 '관련 펀드' 한 조각)와 펀드 하나 → 점수(0 = 아님)
  function score(F, text) {
    const C = cand(text), w = C.w; if (!w.length) return 0;
    let best = 0;
    const hasSeq = (a) => { for (let i = 0; i + a.length <= w.length; i++) if (a.every((x, j) => w[i + j] === x)) return true; return false; };
    // 약칭이 그대로 있거나('SDL IV'), 약칭 글자가 후보 낱말들의 머리글자(옛 이름 약칭 ↔ 긴 펀드명)
    const abHit = F.ab.some((a) => {
      if (hasSeq(a)) return true;
      const t = a.filter((x) => !ROMAN.test(x)), n = a.filter((x) => ROMAN.test(x));
      return t.length === 1 && t[0].length >= 3 && C.ac.has(t[0]) && n.every((x) => C.num.has(x));
    });
    if (abHit) best = 3.5;
    const ct = own(F, C);
    for (const V of F.v) {
      const nl = [...V.num], nc = C.num;
      if (abHit) { if (nl.every((x) => nc.has(x))) best = Math.max(best, 4); continue; }
      if (nl.length && !nl.every((x) => nc.has(x))) continue;                                // 번호가 다르면 다른 펀드
      const lt = V.tk, mL = new Set(), mC = new Set();
      lt.forEach((a) => ct.forEach((b) => { if (tokEq(a, b)) { mL.add(a); mC.add(b); } }));
      ct.forEach((b) => { const run = V.ac.get(b); if (run) { mC.add(b); run.forEach((x) => lt.includes(x) && mL.add(x)); } });
      lt.forEach((a) => { const run = C.ac.get(a); if (run) { mL.add(a); run.forEach((x) => ct.includes(x) && mC.add(x)); } });
      const fL = lt.length ? mL.size / lt.length : 0, fC = ct.length ? mC.size / ct.length : 0;
      let ok = false;
      if (!lt.length && !ct.length && nl.length) ok = true;                                   // '운용사 Fund XII' ↔ '약칭 XII'
      else if (ct.length && mC.size === ct.length && mL.size >= 1) ok = true;                 // 짧은 약칭이 다 설명됨
      else if (lt.length && fL >= 0.6 && fC >= 0.5) ok = true;                                // 긴 펀드명
      if (ok && !nl.length && nc.size && !(lt.length && mL.size === lt.length)) ok = false;   // 라인업엔 번호가 없는데 후보에는 있음
      if (!ok) continue;
      best = Math.max(best, fL + fC + (nl.length ? 0.5 : 0));
    }
    return best;
  }
  // 여러 펀드가 한 칸에(줄바꿈·쉼표·' / '·;) — 조각마다
  const parts = (t) => String(t ?? "").split(/\n|,(?!\s*(?:l\.?p|inc|llc|ltd)\b)|\s\/\s|;/i).map((x) => x.replace(/^\s*(?:\d+[.)]|[-·•])\s*/, "").trim()).filter((x) => words(x).length);

  // 미팅 글에서 펀드 찾기 — 낱말 줄(약칭 'SOF 6호'·핵심 이름 'Direct Lending Fund IV')이 나오고, 운용사 이름이 글에 있거나 그 운용사 미팅일 때만.
  //   번호가 없는 이름은 업계 일반어만으로 된 줄('Direct Lending')은 쓰지 않는다. 약칭에서 번호를 뺀 줄('GIP CAPS')은 약한 언급(ab 2 → 운용사 쪽 목록)
  const GENERIC = new Set([...COMMON].concat("lending credit solutions opportunities secondary growth value core plus coreplus income enhanced fund strategy financing evergreen diversified transition finance total return hybrid debt equity property industrial logistics structured products markets specialty syndicated clo nav bdc late stage closed end gp".split(" ")));
  function phrases(F) {
    const P = [], seen = new Set(), put = (s, ab) => { const k = s.join(" "); if (s.length && !seen.has(k)) { seen.add(k); P.push({ s, ab }); } };
    F.ab.forEach((a) => put(a, 1));
    F.ab.forEach((a) => { const t = a.filter((x) => !ROMAN.test(x)); if (t.length < a.length && t.length === 1 && t[0].length >= 4) put(t, 2); });
    const fw = words(F.f.fund)[0];
    F.v.forEach((V) => {
      let w = V.w.slice(); while (w.length && (F.bs.has(w[0]) || F.gw.has(w[0]) || w[0] === "the")) w.shift();
      const r = w.findIndex((x) => ROMAN.test(x) || (x === "i" && V.num.has("i")));
      const full = (r >= 0 ? w.slice(0, r + 1) : w).filter((x) => !["l", "p", "lp", "sicav", "raif", "sif", "scsp"].includes(x));
      const n = full.filter((x) => V.num.has(x)), t = full.filter((x) => !V.num.has(x) && !GEN.has(x));
      if (n.length ? t.length >= 1 : t.length >= 2 && t.some((x) => !GENERIC.has(x))) { put(full, 0); put(full.filter((x) => x !== "fund"), 0); }
      if (!t.length && n.length && fw) put([fw, ...n], 0);                                    // 'BC XII'
    });
    return P.filter((p) => p.s.length >= 2 || p.s[0].length >= 3);
  }
  function wordIndex(w) { const I = new Map(); w.forEach((x, i) => { if (!I.has(x)) I.set(x, []); I.get(x).push(i); }); return I; }
  const seqAt = (w, I, s) => (I.get(s[0]) || []).find((i) => s.every((x, j) => w[i + j] === x));

  // ── 연결 표 만들기 ─────────────────────────────────────
  // L = 라인업, dz = 대시보드 데이터(Dash.data(), 없으면 null), MT = 미팅 목록. 돌려주는 값: Map(no → { 출처 id: [{ r, h, p? }] , mt, mg })
  // only = 맞출 대시보드 표 id(Set, 없으면 전부) — 운용보고서 '보유 기관'은 약정내역(cm·hi)만(reports.js)
  function build(L, dz, MT, only) {
    const want = (src) => !only || only.has(src);
    const FS = L.funds.map(prep);
    const out = new Map(FS.map((F) => [F.no, {}]));
    const put = (F, src, item) => { const o = out.get(F.no); (o[src] = o[src] || []).push(item); };
    const T = {};
    const walk = (bs, fn) => (bs || []).forEach((b) => { if (b.t === "row") walk(b.blocks, fn); else if (b.t === "tabs") (b.items || []).forEach((x) => walk(x.blocks, fn)); else fn(b); });
    (dz && dz.sheets || []).forEach((s) => walk(s.view, (b) => {
      if (b.t !== "table" || !b.id) return;
      if (!T[b.id]) T[b.id] = { b, s: s.name, all: [b] }; else if (b.y) T[b.id].all.push(b);      // 해마다 나뉜 표(연도 단추, 2027-01-02)는 모든 해를 — y = 그 행의 해
    }));
    const AY = String((dz && dz.asof) || "").slice(0, 4);
    const rows = (id) => { const t = T[id]; if (!t) return []; return t.all.flatMap((b) => (b.secs || [{ h: "", rows: b.rows || [] }]).flatMap((x) => x.rows.map((r) => ({ r, h: x.h || "", y: b.y || AY })))); };
    // 한 행 → 점수가 가장 높은 펀드(같으면 모두). texts = 그 행의 펀드 표기들
    const assign = (src, item, texts, gate, done) => {
      let best = 0, who = [];
      FS.forEach((F) => {
        if (done && done.has(F.no) || !gate(F)) return;
        let s = 0; texts.forEach((t) => { const v = score(F, t); if (v > s) s = v; });
        if (s > best) { best = s; who = [F]; } else if (s && s === best) who.push(F);
      });
      who.forEach((F) => { put(F, src, item); if (done) done.add(F.no); });
      return who;
    };
    ["og", "cm", "hi"].filter(want).forEach((src) => rows(src).forEach((it) => { const c = it.r.c; assign(src, it, [c.ab, c.fn].filter(Boolean), (F) => gpOk(F, c.gp)); }));
    ["ct", "cth"].filter(want).forEach((src) => rows(src).forEach((it) => {
      const c = it.r.c, done = new Set();
      parts(c.fd || c.cp).forEach((p) => assign(src, Object.assign({ p }, it), [p], (F) => textBrand(F, p + " " + (c.cp || "")), done));
    }));
    if (want("rf")) rows("rf").forEach((it) => {   // 제출기관: '1. 운용사' 줄 아래 ' - [표시] 펀드' 줄
      let g = ""; const done = new Set();
      String(it.r.c.sb || "").split("\n").forEach((ln) => {
        const m = /^\s*\d+\.\s*(.+)$/.exec(ln); if (m) { g = m[1].trim(); return; }
        const f = /^\s*-\s*(?:\[[^\]]*\]\s*)?(.+)$/.exec(ln); if (!f) return;
        const p = f[1].trim(), gg = g;
        assign("rf", Object.assign({ p, g: gg }, it), [p], (F) => gpOk(F, gg) || textBrand(F, p + " " + gg), done);
      });
    });
    ["mk", "cash", "hist", "mon", "cf"].filter(want).forEach((src) => rows(src).forEach((it) => { const c = it.r.c; assign(src, it, parts(c.fd), (F) => gpOk(F, c.gp) || textBrand(F, c.fd)); }));
    if (want("led")) rows("led").forEach((it) => {
      const c = it.r.c, texts = parts(c.cfd).concat(parts(c.fd).map((x) => x.replace(/\s+—.*$/, "")));
      assign("led", it, texts, (F) => gpOk(F, c.gp) || textBrand(F, `${c.fd || ""} ${c.pay || ""}`));
    });
    const si = rows("si");
    if (want("sd")) rows("sd").forEach((it) => {   // 시딩: 당사 펀드가 투자한 해외 펀드(투자대상) 이름으로
      const c = it.r.c, tg = String(c.tg1 || ""), texts = [c.fd].concat(parts(tg));
      const x = si.find((y) => (c.no != null && y.r.c.no === c.no) || y.r.c.fd === c.fd);
      assign("sd", it, texts, (F) => textBrand(F, `${c.fd || ""} ${tg}`)).forEach((F) => { if (x) put(F, "si", x); });
    });
    if (want("rs")) rows("rs").forEach((it) => FS.forEach((F) => { if (keyHit(F.main, it.r.c.gp)) put(F, "rs", it); }));   // 로드쇼는 운용사 기준
    // 미팅: 펀드 이름·약칭이 나온 미팅(mt) + 그 운용사와 한 미팅·운용사 이름이 나온 미팅(mg — 모회사 괄호 이름은 빼고)
    const PH = new Map(FS.map((F) => [F.no, phrases(F)]));
    (MT || []).forEach((m) => {
      const txt = [m.body, m.raw].filter(Boolean).join("\n"), w = words(txt), I = wordIndex(w), S = seqs(w);
      FS.forEach((F) => {
        const gpm = keyHit(F.main, m.org), named = F.main.some((k) => S.has(k));
        if (!gpm && !named && !F.strong.some((k) => S.has(k))) return;
        const P = PH.get(F.no), hit = P.find((p) => p.ab !== 2 && seqAt(w, I, p.s) != null);
        if (hit) { put(F, "mt", { m, p: hit.s }); return; }
        const weak = P.find((p) => p.ab === 2 && seqAt(w, I, p.s) != null);
        if (gpm || named || weak) put(F, "mg", { m, gp: gpm, p: weak ? weak.s : null, k: F.main });
      });
    });
    out.T = T;
    return out;
  }
  // 미팅 글에서 펀드 낱말 줄(p)이 나온 줄, 없으면 운용사 이름(keys)이 나온 줄(미리보기)
  function lineOf(m, p, keys) {
    const ls = [m.body, m.raw].filter(Boolean).join("\n").split("\n").map((l) => l.trim()).filter(Boolean);
    const at = (l) => { const w = words(l); if (p) return seqAt(w, wordIndex(w), p) != null; const S = seqs(w); return (keys || []).some((k) => S.has(k)); };
    return ls.find(at) || "";
  }
  return { build, lineOf, words, score, prep, parts, keyHit };
})();
if (typeof module !== "undefined") module.exports = LuLink;
