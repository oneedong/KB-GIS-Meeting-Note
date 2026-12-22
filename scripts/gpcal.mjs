#!/usr/bin/env node
// GP 캘린더(gpcal.enc.json) 합치기·점검 — docs/GPCAL.md '매일 갱신'
//
//   node scripts/gpcal.mjs list  <SP>/gpcal.json                              지금 일정 한 줄씩(id · 날짜 · 상태 · 이름)
//   node scripts/gpcal.mjs merge <SP>/gpcal.json(없으면 -) <SP>/gpcal.patch.json <SP>/gpcal.new.json [--at "YYYY-MM-DD HH:MM"]
//   node scripts/gpcal.mjs next  <SP>/gpcal.json [10]                         오늘 찾아볼 GP(찾은 지 오래된 것부터) — 거래 있는 GP 목록은 암호문 안(scan)
//   node scripts/gpcal.mjs check <SP>/gpcal.json
//
// patch = { add:[일정], update:[{id, …바꿀 칸}], remove:[{id, why}], watch:[…](통째로 바꿈), scanned:["GP 이름"], gps:["새 GP"], rel:["부서 관련 업계 주최"](통째로 바꿈) } — 비어 있어도 된다(확인한 시각만 바뀜).
// 일정 = { host, name, k:"gp"|"ind", st:"확정"|"예상", s:"YYYY-MM-DD", e?, ap?:"5월 중순", m?:"YYYY-MM", ty, city, cc, place?, url?, src, note?, org? }
//   확정 = s(시작일)가 있다. 날짜를 모르는 예상 = s 없이 m(달) + ap(때를 적은 글자) — 날짜를 지어내지 않는다.
//   cc = 나라 두 글자(KR·JP·SG·HK·AU·US·GB…). org = 앱 기관 이름이 host 와 다를 때만.
// 규칙(사용자 요청 2026-12-22): 2027년부터, 로드쇼 제외, GP 공식행사는 다. 어기면 저장하지 않는다.
import { readFileSync, writeFileSync } from 'node:fs';

export const MIN = '2027-01-01';
const ROAD = /로드\s*쇼|road\s*-?\s*show|\bNDR\b/i;
const KEYS = ['id', 'host', 'name', 'k', 'st', 's', 'e', 'ap', 'm', 'ty', 'city', 'cc', 'place', 'url', 'src', 'note', 'org', 'at', 'chg'];
const SHOW = { st: '상태', s: '날짜', e: '날짜', ap: '날짜', m: '날짜', city: '장소', place: '장소', name: '이름' };
const isDay = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && !Number.isNaN(Date.parse(x)) && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x;
const isMon = (x) => /^\d{4}-(0[1-9]|1[0-2])$/.test(x || '');
export const startOf = (x) => x.s || `${x.m}-01`;
// 줄 세우는 날: 날짜를 모르면 '초' 5일·'중순' 15일·'말' 25일·적힌 날(9/21 또는 …)·그 밖엔 달 끝 (화면 gpcal.js ord 와 같은 규칙)
export const ordOf = (x) => { if (x.s) return x.s; const a = x.ap || '', d = /(\d{1,2})\/(\d{1,2})/.exec(a); return `${x.m}-${d ? d[2].padStart(2, '0') : /초/.test(a) ? '05' : /중순/.test(a) ? '15' : /말/.test(a) ? '25' : '31'}`; };
const lastOf = (x) => { if (x.s) return x.e || x.s; const [y, m] = x.m.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
// 같은 행사인지 보는 이름: 연도·괄호·기호를 뺀 소문자
const nameKey = (x) => String(x.name || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/20\d\d/g, '').replace(/[^a-z0-9가-힣]/g, '');
export const when = (x) => { if (!x.s) return x.ap || `${+x.m.slice(5)}월`; const f = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`; return f(x.s) + (x.e && x.e !== x.s ? `~${f(x.e)}` : ''); };
const slug = (x) => `${startOf(x).slice(0, 4)}-${String(x.name).toLowerCase().replace(/\([^)]*\)/g, '').replace(/20\d\d/g, '').replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)}`;

export function problems(x) {
  const p = [];
  for (const k of Object.keys(x)) if (!KEYS.includes(k)) p.push(`모르는 칸 ${k}`);
  for (const k of ['host', 'name', 'ty', 'src']) if (!String(x[k] || '').trim()) p.push(`${k} 없음`);
  if (!['gp', 'ind'].includes(x.k)) p.push('k 는 gp(GP 행사)·ind(업계 행사)');
  if (!['확정', '예상'].includes(x.st)) p.push('st 는 확정·예상');
  if (x.s) {
    if (!isDay(x.s)) p.push(`날짜 ${x.s}`);
    if (x.e && (!isDay(x.e) || x.e < x.s)) p.push(`끝 날짜 ${x.e}`);
    if (x.e && isDay(x.e) && isDay(x.s) && (Date.parse(x.e) - Date.parse(x.s)) / 864e5 > 14) p.push('14일 넘는 행사 — 날짜 확인');
  } else {
    if (x.st === '확정') p.push('확정은 날짜(s)가 있어야 함');
    if (!isMon(x.m) || !String(x.ap || '').trim()) p.push('날짜를 모르면 m(YYYY-MM)과 ap(때를 적은 글자)');
    if (x.e) p.push('s 없이 e');
  }
  if ((isDay(x.s) || isMon(x.m)) && startOf(x) < MIN) p.push(`${MIN.slice(0, 4)}년 앞 일정(${startOf(x)})`);
  if (ROAD.test([x.name, x.ty, x.note].join(' '))) p.push('로드쇼는 넣지 않음');
  if (x.url && !/^https:\/\/[^\s"'<>]+$/.test(x.url)) p.push('url 은 https');
  if (x.cc && !/^[A-Z]{2}$/.test(x.cc)) p.push('cc 는 나라 두 글자');
  return p;
}
function dups(items) {
  const out = [];
  items.forEach((a, i) => items.slice(i + 1).forEach((b) => {
    const same = nameKey(a) === nameKey(b) && startOf(a).slice(0, 4) === startOf(b).slice(0, 4);
    if (a.id === b.id || same) out.push(`${a.id} · ${b.id} — 같은 행사(${a.name})`);
  }));
  return out;
}
export function checkAll(d) {
  const e = [];
  if (d.kind !== 'gpcal' || !Array.isArray(d.items)) return ['gpcal 형식이 아님'];
  d.items.forEach((x) => problems(x).forEach((p) => e.push(`${x.id || x.name}: ${p}`)));
  e.push(...dups(d.items));
  if (d.rel && !(Array.isArray(d.rel) && d.rel.every((x) => typeof x === 'string' && x.trim()))) e.push('rel 은 주최 이름 목록');
  (d.watch || []).forEach((w) => { if (!w.host || !w.name || !w.last) e.push(`watch: host·name·last 가 있어야 함(${w.name || '?'})`); if (ROAD.test(w.name)) e.push('watch: 로드쇼는 넣지 않음'); });
  return e;
}
export function merge(cur, patch, at) {
  const day = at.slice(0, 10), d = cur ? structuredClone(cur) : { kind: 'gpcal', v: 1, base: day, items: [], watch: [] };
  const log = [], err = [];
  for (const k of Object.keys(patch)) if (!['add', 'update', 'remove', 'watch', 'scanned', 'gps', 'rel'].includes(k)) err.push(`patch: 모르는 칸 ${k}`);
  for (const r of patch.remove || []) {
    const i = d.items.findIndex((x) => x.id === r.id);
    if (i < 0) { err.push(`remove: 없는 id ${r.id}`); continue; }
    if (!r.why) { err.push(`remove: ${r.id} 까닭(why) 없음`); continue; }
    log.push(`- 뺌 ${when(d.items[i])} ${d.items[i].name} (${r.why})`); d.items.splice(i, 1);
  }
  for (const u of patch.update || []) {
    const x = d.items.find((y) => y.id === u.id);
    if (!x) { err.push(`update: 없는 id ${u.id}`); continue; }
    const was = { ...x }, ch = Object.keys(u).filter((k) => k !== 'id' && JSON.stringify(u[k] ?? null) !== JSON.stringify(x[k] ?? null));
    if (!ch.length) continue;
    for (const k of ch) if (u[k] === null || u[k] === '') delete x[k]; else x[k] = u[k];
    if (x.s) { delete x.m; delete x.ap; }
    const what = [...new Set(ch.map((k) => SHOW[k]).filter(Boolean))];
    // 화면에 보이는 것이 바뀌면 '바뀜' 표시(전 값과 함께). 링크·메모만 바뀌면 조용히
    if (what.length) x.chg = { d: day, was: [what.includes('날짜') ? when(was) : '', what.includes('상태') ? was.st : '', what.includes('장소') ? [was.city, was.place].filter(Boolean).join(' ') : '', what.includes('이름') ? was.name : ''].filter(Boolean).join(' · ') };
    log.push(`* 바뀜 ${x.name}: ${what.join('·') || ch.join('·')} (${when(was)} ${was.st} → ${when(x)} ${x.st})`);
  }
  for (const a of patch.add || []) {
    const x = { ...a, at: day }; if (!x.k || !x.host) { err.push(`add: k·host 없음(${x.name || '?'})`); continue; }
    if (x.s || x.m) { let id = x.id || slug(x), n = 2; const b = id; while (d.items.some((y) => y.id === id)) id = `${b}-${n++}`; x.id = id; }
    if (x.e === x.s) delete x.e;
    d.items.push(x); log.push(`+ 새로 ${x.s || x.m ? when(x) : '?'} ${x.name} (${x.st})`);
  }
  if (patch.watch) d.watch = patch.watch;
  if (patch.rel) d.rel = patch.rel;   // 화면 '부서 관련' = GP 행사 + 이 주최의 업계 행사
  // 돌아가며 찾는 GP(거래 있는 GP — 순서가 곧 중요도): gps = 새로 넣음, scanned = 오늘 찾아봄
  d.scan = d.scan || [];
  for (const g of patch.gps || []) if (!d.scan.some((x) => x.gp === g)) d.scan.push({ gp: g, at: '' });
  for (const g of patch.scanned || []) { const x = d.scan.find((y) => y.gp === g); if (x) x.at = day; else err.push(`scanned: 목록에 없는 GP ${g}`); }
  // 날짜가 정해진 행사는 '못 찾은 행사' 목록에서 뺀다(같은 이름)
  d.watch = (d.watch || []).filter((w) => !d.items.some((x) => nameKey(x) === nameKey(w)));
  if (!err.length) { err.push(...checkAll(d)); if (!err.length) d.items.sort((a, b) => ordOf(a).localeCompare(ordOf(b)) || lastOf(a).localeCompare(lastOf(b)) || (a.k === 'gp' ? 0 : 1) - (b.k === 'gp' ? 0 : 1) || a.name.localeCompare(b.name)); }
  d.generatedAt = at;
  return { d, log, err };
}

const [cmd, ...av] = process.argv.slice(2);
if (cmd && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
  if (cmd === 'list') {
    const d = read(av[0]);
    console.log(`확인 ${d.generatedAt} · 일정 ${d.items.length}건 · 날짜 못 찾은 행사 ${(d.watch || []).length}건`);
    for (const x of d.items) console.log([x.id, x.s ? `${x.s}${x.e ? '~' + x.e : ''}` : `${x.m} (${x.ap})`, x.st, x.k, x.name, [x.city, x.cc].filter(Boolean).join(' '), x.src, x.url || ''].join(' | '));
    for (const w of d.watch || []) console.log(['  ?', w.host, w.name, w.last, w.city || ''].join(' | '));
  } else if (cmd === 'next') {
    const S = (read(av[0]).scan || []).map((x, i) => ({ ...x, i })).sort((a, b) => a.at.localeCompare(b.at) || a.i - b.i);
    console.log(S.slice(0, +av[1] || 10).map((x) => `${x.gp}${x.at ? ` (지난번 ${x.at})` : ' (처음)'}`).join('\n'));
  } else if (cmd === 'check') {
    const e = checkAll(read(av[0])); if (e.length) { console.error(e.join('\n')); process.exit(1); } console.log('이상 없음');
  } else if (cmd === 'merge') {
    const ai = av.indexOf('--at'); let at = ai >= 0 ? av.splice(ai, 2)[1] : new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(at)) { console.error('--at "YYYY-MM-DD HH:MM"'); process.exit(2); }
    const { d, log, err } = merge(av[0] === '-' ? null : read(av[0]), read(av[1]), at);
    if (err.length) { console.error('저장하지 않음:\n' + err.join('\n')); process.exit(1); }
    writeFileSync(av[2], JSON.stringify(d, null, 1) + '\n');
    console.log(log.length ? log.join('\n') : '바뀐 일정 없음(확인 시각만)'); console.log(`→ 일정 ${d.items.length}건 · 확인 ${at}`);
  } else { console.error('사용법: node scripts/gpcal.mjs list|next|merge|check … (파일 머리 주석 참고)'); process.exit(2); }
}
