#!/usr/bin/env node
/*
 * 판매·라인업 펀드 관련 기사 — KB GIS Market 앱이 모은 기사 중 당사 판매 펀드(대시보드 약정내역 cm·hi)·라인업 펀드와
 * '운용사 + 펀드(호수·약칭·이름)'가 맞는 기사만 골라 암호문 fundnews.enc.json 에 쌓는다(사용자 요청 2026-12-20:
 * '마켓앱에 있는 기사가 우리 부서가 판매한 펀드와 연관이 있다면 이 앱에도 반영 — 잘 모르겠으면 반영하지 말고').
 * 공개 코드라 펀드·기관 이름은 두지 않는다(펀드 목록은 복호화한 대시보드·라인업에서). 운용사 한글 표기 표(GP_KO)만 둔다(일반 GP명).
 *
 *   1) 후보: node scripts/fundnews.mjs cand <Market 저장소 폴더> <SP>/dash.json <SP>/lineup.json <SP>/fn-cand.json [--days 45] [--seen <SP>/fundnews.json]
 *      → 기사마다 맞은 펀드·근거(운용사 낱말·호수/약칭이 나온 문장)·등급(A 약칭·이름까지 / B 운용사 + 호수만, 그 운용사에 같은 호수 펀드가 하나뿐)
 *   2) 검토: 후보를 읽고(제목·근거 문장) 확실한 것만 <SP>/fn-ok.json = ["기사id|펀드키", …] 로. 애매하면 넣지 않는다.
 *   3) 반영: node scripts/fundnews.mjs apply <SP>/fn-cand.json <SP>/fn-ok.json <SP>/fundnews.json(이전 평문, 없으면 -) <SP>/fundnews.new.json
 *      → node scripts/vault.mjs encrypt <SP>/fundnews.new.json fundnews.enc.json --salt-from data.enc.json → 커밋(펀드명·기관명 쓰지 말 것)
 *   점검: node scripts/fundnews.mjs --selftest (가상 데이터)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// 운용사 한글·다른 표기(널리 알려진 운용사만) — 대시보드·라인업의 운용사 칸(괄호 뺀 소문자·첫 낱말) → 기사에서 찾을 정규식. 표에 없으면 운용사 칸 영문 그대로 찾는다.
const GP_KO = {
  arclight: 'ArcLight|아크라이트', isq: 'I\\s?Squared|ISQ|아이스퀘어드|아이스퀘어', 'i squared': 'I\\s?Squared|ISQ|아이스퀘어드|아이스퀘어',
  blackstone: 'Blackstone|블랙스톤', brookfield: 'Brookfield|브룩필드', bsp: 'Benefit Street|BSP|베네핏\\s?스트리트',
  carlyle: 'Carlyle|칼라일', 'eqt exeter': 'EQT\\s?Exeter|Exeter|엑시터', 'global infrastructure partners': 'Global Infrastructure Partners|GIP|글로벌\\s?인프라스트럭처\\s?파트너스', eqt: 'EQT|이큐티', blackrock: 'BlackRock|블랙록',
  apollo: 'Apollo|아폴로', 'silver lake': 'Silver\\s?Lake|실버레이크', ares: 'Ares|아레스', barings: 'Barings|베어링스', permira: 'Permira|퍼미라',
  'goldman sachs': 'Goldman\\s?Sachs|골드만\\s?삭스', 'cvc dif': 'DIF|CVC\\s?DIF', dif: 'DIF', cip: 'Copenhagen Infrastructure|CIP|코펜하겐',
  greystar: 'Greystar|그레이스타', gip: 'Global Infrastructure Partners|GIP|글로벌인프라스트럭처파트너스',
  crescent: 'Crescent|크레센트', pg: 'Partners Group|파트너스\\s?그룹', 'partners group': 'Partners Group|파트너스\\s?그룹', kkr: 'KKR',
  stepstone: 'StepStone|스텝스톤', goldentree: 'GoldenTree|골든트리', oaktree: 'Oaktree|오크트리', oha: 'Oak Hill|OHA|오크힐', stonepeak: 'Stonepeak|스톤피크',
  nb: 'Neuberger|노이버거|뉴버거', neuberger: 'Neuberger|노이버거|뉴버거', pantheon: 'Pantheon|판테온', coller: 'Coller|콜러', icg: 'ICG|Intermediate Capital',
  nuveen: 'Nuveen|누빈', wellington: 'Wellington|웰링턴', apax: 'Apax|에이팩스|아팩스', allianz: 'Allianz|알리안츠', pemberton: 'Pemberton|펨버턴|펨버튼',
  pag: 'PAG', infrared: 'InfraRed|인프라레드', pimco: 'PIMCO|핌코', macquarie: 'Macquarie|맥쿼리', ardian: 'Ardian|아디안', tpg: 'TPG', cvc: 'CVC',
};
const RN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 펀드 이름의 번호(로마 숫자·아라비아 숫자, 'VIII-B' 의 VIII) — 없으면 0
export function seriesOf(name) {
  const s = String(name || '').replace(/\([^)]*\)/g, ' ');
  const m = s.match(/\b(XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II)(?:-[A-D])?\b/) || s.match(/\bFund\s+(\d{1,2})\b/i);
  if (!m) return 0;
  const r = RN.indexOf(m[1]); return r > 0 ? r : (+m[1] || 0);
}
// 글에서 번호 n 이 펀드 호수로 쓰인 자리: 'VIII'·'8호'·'Fund 8'·'eighth fund' — 위치 배열
function seriesHits(text, n) {
  if (!n) return [];
  const re = new RegExp(`(?<![A-Za-z])${RN[n]}(?![A-Za-z])|(?<!\\d)${n}\\s?호|Fund\\s+${n}(?!\\d)|${ORD[n] || 'x^'}\\s+(?:fund|flagship|vintage)`, 'g');
  return [...text.matchAll(re)].map((m) => m.index);
}
const GENW = new Set('fund funds lp l p the of and sicav raif sif scsp scs slp sca sarl feeder offshore onshore levered unlevered master parallel co inc ltd limited llc llp ag ab sa plc non us usd eur cayman lux luxembourg delaware b c a d i ii iii iv v vi vii viii ix x xi xii'.split(' '));
const GENERIC = new Set('global energy infrastructure real estate private credit capital asset management european europe asia direct senior partners group investment investments investors advisors lending solutions opportunities secondary growth value core plus income enhanced strategy financing evergreen diversified transition finance total return hybrid debt equity property industrial logistics structured products markets specialty syndicated clo nav bdc late stage closed end gp north america american fund'.split(' '));

// 펀드 목록: 대시보드 약정내역(cm·hi) + 라인업 → [{ key, kind:'cm'|'lu', gp, ab, fn, no?, n, gpRe, words, core, abRe, fam }]
const toks = (s) => String(s || '').replace(/\([^)]*\)/g, ' ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export function fundsOf(dash, lineup) {
  const find = (id) => { for (const s of dash.sheets || []) for (const b of s.view || []) { const st = [b]; while (st.length) { const x = st.pop(); if (!x || typeof x !== 'object') continue; if (x.id === id) return x; for (const v of Object.values(x)) if (v && typeof v === 'object') st.push(v); } } return null; };
  const rows = (b) => (b ? (b.rows || (b.secs || []).flatMap((s) => s.rows || [])) : []);
  const F = new Map();
  for (const id of ['cm', 'hi']) for (const r of rows(find(id))) {
    const c = r.c || {}; if (!c.gp || !(c.ab || c.fn)) continue;
    const key = `${c.gp}|${c.ab || c.fn}`;
    if (!F.has(key)) F.set(key, { key, kind: 'cm', gp: c.gp, ab: c.ab || '', fn: c.fn || c.ab, ac: c.ac || '', lps: new Set() });
    if (c.lp) F.get(key).lps.add(c.lp);
  }
  for (const f of (lineup && lineup.funds) || []) {
    const ab = (String(f.fund).match(/\(([A-Za-z][A-Za-z0-9 .\-]{1,14})\)/) || [])[1] || '';
    F.set(`lu|${f.no}`, { key: `lu|${f.no}`, kind: 'lu', no: f.no, gp: f.gp, ab, fn: String(f.fund).replace(/\s*\([^)]*\)\s*$/, ''), ac: f.ac || '', lps: new Set() });
  }
  return [...F.values()].map((f) => {
    const g0 = String(f.gp).replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
    const g = g0.replace(/\s+(?:management|asset management|global investors|global management|capital management|partners|group|investments?|capital|llc|lp|inc\.?)$/g, '').trim();
    const pat = GP_KO[String(f.gp).toLowerCase()] || GP_KO[g0] || GP_KO[g] || GP_KO[g.split(/\s+/)[0]] || esc(String(f.gp).replace(/\s*\([^)]*\)/g, '').trim()).replace(/\s+/g, '\\s?');
    const gpWords = new Set([...toks(f.gp), ...toks(pat.replace(/\\s\?/g, ' '))]);
    const ft = toks(f.fn);
    const words = [...new Set(ft.filter((w) => w.length >= 3 && !GENW.has(w) && !GENERIC.has(w) && !gpWords.has(w)))];
    const n = seriesOf(f.fn) || seriesOf(f.ab);
    // 이름 본체: 운용사 낱말·법인 꼬리(L.P.·SCSp·Offshore·Feeder…)를 뺀 'Infrastructure Partners Fund VIII' 꼴 — 끝이 그 펀드 번호여야 쓴다
    const LEGAL = new Set('l p lp scsp scs sicav raif sif feeder cayman offshore onshore unlevered levered non us usd eur no 1 master parallel a b c d'.split(' '));
    const ct = ft.filter((w, i) => !(i < 2 && gpWords.has(w)) && !LEGAL.has(w));
    const ni = ct.findIndex((w) => (RN.indexOf(w.toUpperCase()) === n && n > 0) || w === String(n));
    const coreT = ni >= 0 ? ct.slice(0, ni + 1).join(' ') : ct.join(' ');
    const core = n && ni >= 1 ? coreT : '';
    const fam = coreT.split(' ').filter((w) => !GENW.has(w)).join(' ') + '|' + n;   // 같은 펀드(판매·라인업 양쪽에 있는 경우) 묶음
    const abOk = f.ab && /[A-Za-z]/.test(f.ab) && f.ab.replace(/\s/g, '').length >= 3 && !/[가-힣]/.test(f.ab);
    return { ...f, lps: [...f.lps], n, gpRe: new RegExp(`(?<![A-Za-z가-힣])(?:${pat})(?![a-z])`, 'g'), gpSrc: pat, fnT: new Set(ft), words, core, fam,
      coreRe: core ? new RegExp(`(?<![A-Za-z0-9])${core.split(' ').map((w) => (w === 'fund' ? '(?:fund[\\s\\-]*)?' : esc(w) + '[\\s\\-]*')).join('').replace(/\[\\s\\-\]\*$/, '')}(?![A-Za-z0-9])`, 'i') : null,
      abRe: abOk ? new RegExp(`(?<![A-Za-z0-9])${esc(f.ab).replace(/\\ /g, ' ').replace(/\s+/g, '\\s?')}(?![A-Za-z0-9])`) : null };
  });
}

// 기사 하나 → 맞은 펀드 [{ key, grade, why }]. 운용사 이름이 기사에 있어야 하고, 그 펀드를 가리키는 표시가 있어야 한다.
//  A  약칭(운용사 근처, 5자 이상이면 기사 어디든) · 이름 본체('Infrastructure Partners Fund VIII') · 고유 낱말 전부가 운용사 가까이(번호도)
//  B  운용사 바로 뒤 40자 안의 호수('아크라이트 8호', 'EQT Infrastructure VI') — 사이 영문 낱말이 모두 그 펀드 이름 안의 낱말일 때만,
//     그 운용사에 같은 호수 펀드(묶음)가 하나뿐일 때만
export function matchArticle(text, funds) {
  const t = String(text || '');
  const lw = t.toLowerCase();
  const out = [];
  const famN = new Map();   // 운용사 + 호수 → 서로 다른 펀드 묶음
  for (const f of funds) if (f.n) { const k = f.gpSrc + '|' + f.n; if (!famN.has(k)) famN.set(k, new Set()); famN.get(k).add(f.fam); }
  for (const f of funds) {
    const gm = [...t.matchAll(f.gpRe)];
    if (!gm.length) continue;
    const gps = gm.map((m) => m.index);
    const near = (i, d = 90) => gps.some((g) => Math.abs(g - i) <= d);
    const sentence = (i) => { const a = Math.max(0, t.lastIndexOf('.', i - 1) + 1, t.lastIndexOf('\n', i - 1) + 1); const b = t.slice(i).search(/[.\n]/); return t.slice(Math.max(a, i - 160), b < 0 ? i + 160 : Math.min(i + b + 1, i + 200)).trim(); };
    let grade = '', why = '';
    if (f.abRe) { const m = t.match(f.abRe); if (m && (near(m.index) || f.ab.replace(/\s/g, '').length >= 5)) { grade = 'A'; why = sentence(m.index); } }
    if (!grade && f.coreRe) { const m = t.match(f.coreRe); if (m && near(m.index, f.core.split(' ').length >= 3 ? 150 : 25)) { grade = 'A'; why = sentence(m.index); } }
    if (!grade && f.words.length && (f.words.length >= 2 || f.n)) {
      const ws = f.words.slice(0, 3);
      for (const i0 of [...lw.matchAll(new RegExp(`\\b${esc(ws[0])}\\b`, 'g'))].map((m) => m.index)) {
        const win = lw.slice(Math.max(0, i0 - 150), i0 + 150);
        // 번호가 있는 펀드는 고유 낱말 바로 뒤 60자 안에 그 번호가 있어야('Strategic Partners X' 는 IX 가 아님)
        if (ws.every((w) => new RegExp(`\\b${esc(w)}\\b`).test(win)) && near(i0, 150) && (!f.n || seriesHits(t.slice(i0, i0 + 60), f.n).length)) { grade = 'A'; why = sentence(i0); break; }
      }
    }
    if (!grade && f.n && famN.get(f.gpSrc + '|' + f.n).size === 1) {
      for (const m of gm) {
        const end = m.index + m[0].length;
        const hit = seriesHits(t.slice(end, end + 40), f.n)[0];
        if (hit === undefined) continue;
        const between = toks(t.slice(end, end + hit));
        if (between.every((w) => f.fnT.has(w) || GENW.has(w) || w === 's')) { grade = 'B'; why = sentence(m.index); break; }
      }
    }
    if (grade) out.push({ key: f.key, grade, why: why.slice(0, 300) });
  }
  return out;
}

function articles(marketDir, days) {
  const news = JSON.parse(readFileSync(`${marketDir}/news.json`, 'utf8'));
  const since = Date.now() - days * 864e5;
  return news.filter((a) => Date.parse(a.ts) >= since).map((a) => {
    let body = a.body || '';
    if (a.b) { try { const j = JSON.parse(readFileSync(`${marketDir}/bodies/${a.id}.json`, 'utf8')); body = j.body || body; if (j.ko && j.ko.p) body += '\n' + j.ko.p.join('\n'); } catch {} }
    return { a, text: [a.ko, a.tko, a.en, body].filter(Boolean).join('\n') };
  });
}

function cand(argv) {
  const [marketDir, dashP, luP, outP] = argv;
  const days = +(argv[argv.indexOf('--days') + 1] || 0) || 45;
  const seenP = argv.includes('--seen') ? argv[argv.indexOf('--seen') + 1] : '';
  const seen = new Set();
  if (seenP && seenP !== '-' && existsSync(seenP)) for (const x of JSON.parse(readFileSync(seenP, 'utf8')).items || []) for (const f of x.funds || []) seen.add(`${x.id}|${f.key}`);
  const funds = fundsOf(JSON.parse(readFileSync(dashP, 'utf8')), JSON.parse(readFileSync(luP, 'utf8')));
  const byKey = new Map(funds.map((f) => [f.key, f]));
  const out = [];
  for (const { a, text } of articles(marketDir, days)) {
    for (const m of matchArticle(text, funds)) {
      if (seen.has(`${a.id}|${m.key}`)) continue;
      const f = byKey.get(m.key);
      out.push({ cid: `${a.id}|${m.key}`, id: a.id, title: a.ko, tko: a.tko || '', source: a.source, date: a.date, ts: a.ts, url: a.url, gurl: a.gurl || '', lang: a.lang,
        fund: { key: f.key, kind: f.kind, gp: f.gp, ab: f.ab, fn: f.fn, no: f.no || null, ac: f.ac }, grade: m.grade, why: m.why });
    }
  }
  out.sort((x, y) => (x.grade + y.ts).localeCompare(y.grade + x.ts));
  writeFileSync(outP, JSON.stringify(out, null, 1));
  console.log(`펀드 ${funds.length}개(판매 ${funds.filter((f) => f.kind === 'cm').length} · 라인업 ${funds.filter((f) => f.kind === 'lu').length}) · 기사 최근 ${days}일 → 후보 ${out.length}건(A ${out.filter((x) => x.grade === 'A').length} · B ${out.filter((x) => x.grade === 'B').length}) → ${outP}`);
}

// 검토에서 고른 후보만 이전 목록에 더한다(같은 기사는 하나로 — 펀드는 여럿 붙을 수 있음)
function apply([candP, okP, prevP, outP]) {
  const C = JSON.parse(readFileSync(candP, 'utf8')), ok = new Set(JSON.parse(readFileSync(okP, 'utf8')));
  const prev = prevP && prevP !== '-' && existsSync(prevP) ? JSON.parse(readFileSync(prevP, 'utf8')) : { items: [] };
  const byId = new Map((prev.items || []).map((x) => [x.id, x]));
  let added = 0;
  for (const c of C) {
    if (!ok.has(c.cid)) continue;
    const x = byId.get(c.id) || { id: c.id, title: c.title, tko: c.tko, source: c.source, date: c.date, ts: c.ts, url: c.url, gurl: c.gurl, lang: c.lang, funds: [] };
    if (!x.funds.some((f) => f.key === c.fund.key)) { x.funds.push({ ...c.fund, why: c.why }); added++; }
    byId.set(c.id, x);
  }
  const items = [...byId.values()].sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
  const now = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
  writeFileSync(outP, JSON.stringify({ kind: 'fundnews', v: 1, generatedAt: now, asof: now.slice(0, 10), n: items.length, items }));
  console.log(`반영 ${added}건 더함 → 기사 ${items.length}건 → ${outP}`);
}

function selftest() {
  const dash = { sheets: [{ view: [{ id: 'cm', rows: [
    { c: { gp: 'Arclight', ab: 'IPF VIII-B', fn: 'Sample Infrastructure Partners Fund VIII-B, L.P.', lp: '가상기관' } },
    { c: { gp: 'Blackstone', ab: 'BREP VIII', fn: 'Blackstone Real Estate Partners VIII', lp: '가상기관' } },
    { c: { gp: 'Blackstone', ab: 'BCP VIII', fn: 'Blackstone Capital Partners VIII', lp: '가상기관' } },
  ] }] }] };
  const lineup = { funds: [{ no: 1, fund: 'Test Growth Partners V (TGP V)', gp: 'Wellington Management', ac: 'Private Equity' }] };
  const F = fundsOf(dash, lineup);
  const k = (t) => matchArticle(t, F).map((m) => m.key + ':' + m.grade).join(',');
  const r1 = k('국내 기관들이 아크라이트 8호 펀드에 출자약정을 했다.');                 // 운용사 + 호수(그 운용사에 VIII 하나) → B
  const r2 = k('Blackstone closes BREP VIII.');                                        // 약칭 → A, BCP VIII 은 아님
  const r3 = k('Blackstone raised $8 billion for its new fund.');                      // 금액 '8' 은 호수 아님 → 없음
  const r4 = k('블랙스톤 8호 펀드');                                                     // 같은 운용사에 8호가 둘 → 고르지 않음
  const r5 = k('Wellington closes Test Growth Partners V at $1bn.');                   // 라인업 이름 낱말 + 호수 → A
  const r6 = k('ArcLight 소식. ' + 'x'.repeat(200) + ' 8호 펀드');                      // 운용사와 호수가 멀리 떨어짐 → 없음
  const r7 = k('Blackstone completes buy from CVC Capital Partners Fund VII.');            // 다른 운용사 펀드의 호수 → 없음
  const r8 = k('Blackstone Real Estate Partners X closes; Blackstone Strategic Partners X too.'); // BREP VIII 아님 → 없음
  const r9 = k('Arclight 소식: Fund VIII 아닌 Ares Fund VIII');                              // 사이에 다른 영문 이름 → 없음
  const ok = r7 === '' && r8 === '' && r9 === '' && r1 === 'Arclight|IPF VIII-B:B' && r2 === 'Blackstone|BREP VIII:A' && r3 === '' && r4 === '' && r5 === 'lu|1:A' && r6 === '';
  console.log(ok ? 'SELFTEST PASS' : `SELFTEST FAIL ${JSON.stringify({ r1, r2, r3, r4, r5, r6, r7, r8, r9 })}`);
  if (!ok) process.exit(1);
}

const [mode, ...rest] = process.argv.slice(2);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (mode === '--selftest') selftest();
  else if (mode === 'cand') cand(rest);
  else if (mode === 'apply') apply(rest);
  else { console.error('사용: cand <market> <dash.json> <lineup.json> <out.json> [--days N] [--seen prev.json] | apply <cand> <ok> <prev|-> <out> | --selftest'); process.exit(2); }
}
