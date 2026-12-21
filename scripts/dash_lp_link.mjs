#!/usr/bin/env node
// 대시보드 약정 LP ↔ 앱 기관 연결 점검(사용자 요청 2026-12-21 '데이터가 덜 새게' 19번 — 약정 고객인데 기관 프로필이 없으면
// 기관 상세의 약정·수수료, 대시보드 이름 → 기관 상세, 6개월 무미팅 칩이 모두 비어 보인다). 대시보드를 업데이트할 때마다 돌려 보고한다(docs/DASHBOARD.md).
//
//   node scripts/dash_lp_link.mjs <평문 dash.json> <평문 data.json> [--seen <파일>] [--json]
//
// --seen: 지난번까지 보고한 '안 됨' 표기(sha1 앞 12자리 — 이름은 남지 않음)를 담은 파일(저장소 밖 작업 폴더에 두고 지우지 않음).
//   있으면 첫 줄 + 새로 안 붙는 표기만 보이고 파일에 더한다. 없으면 지금 안 되는 곳을 기억만 하고(처음 실행) 목록은 보이지 않는다 —
//   매일 대시보드 업데이트마다 같은 목록을 되풀이하지 않게. --seen 없이 돌리면 전체 목록.
//
// - LP 목록 = 대시보드 '기관별 약정(2010~현재)'(표 id og — 기관마다 묶음) + '약정내역(2022~현재)'(표 id cm)에만 있는 기관 표기.
//   기타·(미기재)·Annual Fee·Reporting fee 줄(검증 합계용 — 기관이 아님)은 뺀다.
// - 연결 규칙은 앱과 같다(app.js nk·nameKeys·lpKeys·orgKeys, dash.js orgByLabel): 앱 기관(내부·개인·GP 빼고)의 이름·약칭(괄호 밖·안 각각)과
//   대시보드 표기(괄호 밖·안, 부서·계정 꼬리 뗀 것)가 하나라도 같으면 연결. 바꾸면 여기도 같이.
// - 안 되는 곳을 약정 USD(USD 환산 합) 순으로: 건수·약정 연도·최근 약정(기준일 연도 - 2 이후) 표시, 비슷한 앱 기관(표기가 서로 들어 있음)이 있으면
//   '약칭 더하기 후보', GP·내부·개인 기관과 맞으면 그 종류. 고치는 법: 같은 기관이면 orgs[].aliases 에 대시보드 표기를 더하고(upsert 패치),
//   앱에 없는 고객이면 기관 프로필을 만든다(사용자 확인 뒤). 이 스크립트는 아무것도 바꾸지 않는다.
// 출력에 기관 이름이 나온다 — 터미널·대화에만, 커밋·공개 문서에 옮기지 않는다.
import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2), JSONOUT = args.includes('--json');
const si = args.indexOf('--seen'), SEEN = si >= 0 ? args[si + 1] : '';
const files = args.filter((a, i) => !a.startsWith('--') && !(si >= 0 && i === si + 1));
if (files.length < 2 || (si >= 0 && !SEEN)) { console.error('사용법: node scripts/dash_lp_link.mjs <평문 dash.json> <평문 data.json> [--seen <파일>] [--json]'); process.exit(2); }
const D = JSON.parse(readFileSync(resolve(files[0]), 'utf8')), db = JSON.parse(readFileSync(resolve(files[1]), 'utf8'));

// ── app.js 와 같은 열쇠 ──
const nk = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');
function nameKeys(s) { s = String(s ?? '').trim(); const k = [nk(s)], m = /^(.+?)\s*\(([^)]+)\)$/.exec(s); if (m) k.push(nk(m[1]), nk(m[2])); return k.filter(Boolean); }
function lpKeys(s) { const k = nameKeys(s), t = String(s ?? '').trim(); [t.split(/\s+/)[0] || '', t.replace(/[A-Z]{2,}$/, '')].forEach((y) => { const v = nk(y); if (v.length >= 3 && !k.includes(v)) k.push(v); }); return k; }
function orgKeys(o) { const k = new Set(); [o.name, ...(o.aliases || [])].forEach((n) => nameKeys(n).forEach((x) => k.add(x))); return k; }

const idx = { lp: new Map(), other: new Map() };
for (const o of db.orgs || []) { const m = /^(내부|개인|GP)$/.test(o.type || '') ? idx.other : idx.lp; for (const k of orgKeys(o)) if (!m.has(k)) m.set(k, o); }
const find = (m, l) => { for (const k of lpKeys(l)) if (m.has(k)) return m.get(k); return null; };

// ── 대시보드 표 ──
function walk(blocks, fn) { (blocks || []).forEach((b) => { if (b.t === 'row') walk(b.blocks, fn); else if (b.t === 'tabs') (b.items || []).forEach((x) => walk(x.blocks, fn)); else fn(b); }); }
const table = (id) => { let f = null; for (const s of D.sheets || []) walk(s.view, (b) => { if (!f && b.t === 'table' && b.id === id) f = { s: s.name, b }; }); return f; };
const og = table('og'), cm = table('cm');
if (!og) { console.error("대시보드에 '기관별 약정'(표 id og)이 없습니다 — dash_views·dash_curate 의 표 id 를 확인"); process.exit(1); }
const asofY = +(String(D.asof || D.generatedAt || '').slice(0, 4)) || new Date().getFullYear(), RECENT = asofY - 2;

const LP = new Map();   // 표기 → { l, usd, n, yrs:Set, src:Set }
const NOTLP = /^\(?(미기재|기타|-)\)?$|^(annual|reporting)\s*fee$/i;
let skipped = 0;
const add = (l, usd, yr, src) => { l = String(l || '').trim(); if (!l) return; if (NOTLP.test(l)) { skipped++; return; } const x = LP.get(l) || { l, usd: 0, n: 0, yrs: new Set(), src: new Set() }; x.usd += +usd || 0; x.n++; if (yr) x.yrs.add(String(yr)); x.src.add(src); LP.set(l, x); };
for (const sec of og.b.secs || []) { const l = String(sec.h || '').replace(/^\s*\d+[.)]\s*/, ''); for (const r of sec.rows || []) add(l, r.c.us, String(r.c.yr || '').slice(0, 4), 'og'); }
if (cm) {   // 약정내역(2022~)에만 있는 표기(기관별 약정 묶음과 열쇠가 하나도 안 겹치는 것) — 아직 기관별 약정에 안 들어간 새 약정 등
  const ogKeys = new Set([...LP.keys()].flatMap((l) => lpKeys(l)));
  const fy = cm.b.cols.map((c) => (/^u(\d{4})$/.exec(c.k) || [])[1]).filter(Boolean);
  for (const r of cm.b.secs ? cm.b.secs.flatMap((x) => x.rows) : cm.b.rows || []) {
    const l = String(r.c.lp || '').trim(); if (!l || lpKeys(l).some((k) => ogKeys.has(k))) continue;
    const y = fy.find((v) => +r.c['u' + v]);   // 약정연월이 없으면 USD 환산이 들어 있는 연도
    add(l, y ? +r.c['u' + y] : 0, String(r.c.ym || '').slice(0, 4) || y || '', 'cm');
  }
}

const all = [...LP.values()].map((x) => {
  const o = find(idx.lp, x.l), other = o ? null : find(idx.other, x.l), yrs = [...x.yrs].sort();
  let near = [];
  if (!o && !other) {   // 이름이 겹치는 앱 기관: 표기 열쇠(3글자 이상)가 앱 기관 열쇠에 들어 있거나 그 반대 — 같은 기관인지는 사람이 본다(운용 위탁처·계열사일 수 있음)
    const ks = lpKeys(x.l).filter((k) => k.length >= 3), seen = new Set();
    for (const [k, org] of idx.lp) if (!seen.has(org) && ks.some((q) => (k.length >= 3 && (k.includes(q) || q.includes(k))))) { seen.add(org); near.push(org.name); }
    near = near.slice(0, 3);
  }
  return { l: x.l, usd: x.usd, n: x.n, y0: yrs[0] || '', y1: yrs[yrs.length - 1] || '', recent: (yrs[yrs.length - 1] || '') >= String(RECENT), onlyCm: !x.src.has('og'), org: o && o.name, other: other && `${other.type} ${other.name}`, near };
});
const tot = all.reduce((a, x) => a + x.usd, 0), un = all.filter((x) => !x.org).sort((a, b) => b.usd - a.usd), unUsd = un.reduce((a, x) => a + x.usd, 0);
const pct = (v) => (tot ? (v / tot * 100).toFixed(1) : '0.0') + '%', M = (v) => 'USD ' + (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M';

if (JSONOUT) { console.log(JSON.stringify({ asof: D.asof || '', lp: all.length, linked: all.length - un.length, unlinked: un, unUsdPct: tot ? unUsd / tot : 0, recentSince: RECENT }, null, 1)); process.exit(0); }
console.log(`대시보드 ${D.asof || ''} 약정 LP ${all.length}곳(기관별 약정${cm ? ' + 약정내역에만 있는 표기' : ''}${skipped ? `, 기타·미기재·fee 줄 ${skipped}개 뺌` : ''}) — 앱 기관과 연결 ${all.length - un.length}곳 · 안 됨 ${un.length}곳`
  + ` (약정 USD 기준 ${pct(unUsd)}, ${RECENT}년 이후 약정 ${un.filter((x) => x.recent).length}곳)`);
let show = un;
if (SEEN) {
  const hx = (l) => createHash('sha1').update(nk(l)).digest('hex').slice(0, 12);
  if (!existsSync(SEEN)) { writeFileSync(SEEN, un.map((x) => hx(x.l)).join('\n') + (un.length ? '\n' : '')); console.log(`(처음 실행 — 지금 안 되는 ${un.length}곳을 기억함. 다음부터 새로 안 붙는 표기만 보임. 전체 목록은 --seen 없이)`); process.exit(0); }
  const seen = new Set(readFileSync(SEEN, 'utf8').split(/\s+/).filter(Boolean));
  show = un.filter((x) => !seen.has(hx(x.l)));
  if (show.length) appendFileSync(SEEN, show.map((x) => hx(x.l)).join('\n') + '\n');
  if (!show.length) { console.log('새로 안 붙는 표기 없음'); process.exit(0); }
}
if (!show.length) process.exit(0);
console.log(`${SEEN ? '새로 ' : ''}연결 안 됨 — 약정 USD 순(같은 기관이면 orgs[].aliases 에 표기를 더하고, 앱에 없는 고객이면 기관 프로필을 만들지 사용자에게):`);
show.forEach((x, i) => console.log(`  ${String(i + 1).padStart(2)}. ${x.l} — ${M(x.usd)} · ${x.n}건 · ${x.y0 === x.y1 ? x.y0 : `${x.y0}~${x.y1}`}${x.recent ? ` · ${RECENT}~ 약정` : ''}${x.onlyCm ? ' · 약정내역에만' : ''}`
  + (x.other ? ` · 앱에는 ${x.other}` : '') + (x.near.length ? ` · 이름이 겹치는 앱 기관(같은 기관인지 확인): ${x.near.join(', ')}` : '')));
