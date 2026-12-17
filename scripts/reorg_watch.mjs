#!/usr/bin/env node
// 조직·인사 기사 주간 점검 도우미 (사용자 요청 2026-12-18: '주 1회 웹 검색으로 국내 LP 인사 기사를 찾아 반영을 제안')
//
//   node scripts/reorg_watch.mjs <data.json> --orgs                 앱의 국내 LP 기관(이름·약칭·업권·최근 변동일) — 검색어·기관 맞추기용
//   node scripts/reorg_watch.mjs <data.json> --check <cand.json>    찾은 기사 후보를 DB 와 대조
//
// cand.json = [{ org(기사 속 기관 표기), d(효력일·발표일 YYYY-MM-DD), k(조직개편·신설·통합·폐지·명칭 변경·선임·승진·이동·퇴임·내정·거론),
//                t(한 줄), who?, from?, to?, unit?, src:[{t(매체), url, date}] }]
// --check 는 기관을 DB 이름·약칭으로 맞추고(못 맞추면 '앱에 없는 기관'), 이미 같은 날·같은 종류·같은 사람(또는 같은 기사 주소)의
// 변동이 orgs[].reorg 에 있으면 '이미 있음', 사람이 people 에 있으면 '인물 있음(부서·직급)'으로 표시한다.
// 제안 패치(upsert 형식 { orgs:[{name, reorg:[…]}] })를 --out 에 쓴다 — 반영은 사용자가 하라고 할 때만(CLAUDE.md '조직개편·인사 기사 반영').
// 기관명·사람 이름이 나오므로 출력·후보·패치는 스크래치패드에만.
import { readFileSync, writeFileSync } from 'node:fs';

const KINDS = ['조직개편', '신설', '통합', '폐지', '명칭 변경', '선임', '승진', '이동', '퇴임', '내정', '거론'];
const LP = ['공제회', '연기금', '보험', '은행', '캐피탈', '증권', '저축은행', '운용사', '기타'];
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith('--') && !['--check', '--out'].includes(args[i - 1]));
if (!file || !(args.includes('--orgs') || opt('--check'))) {
  console.error('사용법: node scripts/reorg_watch.mjs <data.json> --orgs | --check <cand.json> [--out <patch.json>]'); process.exit(2);
}
const db = JSON.parse(readFileSync(file, 'utf8'));
const orgs = (db.orgs || []).filter((o) => LP.includes(o.type));
const sq = (s) => String(s || '').replace(/[\s()·.,㈜]/g, '').toLowerCase();
const day = (d) => String(d || '').slice(0, 10);

if (args.includes('--orgs')) {
  for (const t of LP) {
    const L = orgs.filter((o) => o.type === t);
    if (!L.length) continue;
    console.log(`\n[${t}] ${L.length}곳`);
    for (const o of L) {
      const last = (o.reorg || []).map((r) => day(r.d)).sort().pop() || '';
      console.log(`- ${o.name}${(o.aliases || []).length ? ' (' + o.aliases.join(', ') + ')' : ''}${last ? ' · 최근 변동 ' + last : ''}`);
    }
  }
  process.exit(0);
}

const cand = JSON.parse(readFileSync(opt('--check'), 'utf8'));
const find = (name) => {
  const n = sq(name);
  return orgs.find((o) => [o.name, ...(o.aliases || [])].some((a) => sq(a) === n))
    || orgs.find((o) => [o.name, ...(o.aliases || [])].some((a) => sq(a).length >= 3 && (n.includes(sq(a)) || sq(a).includes(n))));
};
const patch = new Map();
let bad = 0;
for (const c of cand) {
  const err = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day(c.d))) err.push('날짜');
  if (!KINDS.includes(c.k)) err.push('종류');
  if (!(c.src || []).some((s) => s.url)) err.push('출처 주소');
  const o = find(c.org);
  const tag = `${day(c.d)} ${c.k} ${c.who || c.unit || ''} — ${c.t}`;
  if (err.length) { bad++; console.log(`오류  ${c.org} ${tag} (빠짐: ${err.join('·')})`); continue; }
  if (!o) { console.log(`앱에 없는 기관  ${c.org} ${tag}`); continue; }
  const urls = new Set((c.src || []).map((s) => s.url));
  const dup = (o.reorg || []).find((r) => (r.src || []).some((s) => urls.has(s.url))
    || (day(r.d) === day(c.d) && r.k === c.k && (r.who || '') === (c.who || '') && (r.unit || '') === (c.unit || '')));
  if (dup) { console.log(`이미 있음  ${o.name} ${tag}`); continue; }
  const p = c.who ? (db.people || []).find((x) => x.name === c.who && (x.org === o.name || (o.aliases || []).includes(x.org))) : null;
  console.log(`새 제안  ${o.name} ${tag}${p ? ` · 인물 있음(${[p.dept, p.team, p.title].filter(Boolean).join(' · ')})` : c.who ? ' · 인물 없음' : ''}${['내정', '거론'].includes(c.k) ? ' · 보도' : ''}`);
  const { org, ...r } = c;
  if (['내정', '거론'].includes(c.k)) r.st = '보도';
  if (!patch.has(o.name)) patch.set(o.name, []);
  patch.get(o.name).push(r);
}
if (opt('--out')) {
  writeFileSync(opt('--out'), JSON.stringify({ orgs: [...patch].map(([name, reorg]) => ({ name, reorg })) }, null, 1));
  console.log(`\n제안 패치 → ${opt('--out')} (기관 ${patch.size}곳) — 사용자가 반영하라고 하면 upsert.mjs 로`);
}
if (bad) process.exit(1);
