#!/usr/bin/env node
// 태핑 플랜 밖 신호 — 주 1회 알림용 (사용자 요청 2026-12-18: "'플랜 밖 신호'가 새로 생기면 주 1회 알려줘")
//
//   node scripts/tap_watch.mjs <data.json> [--seen <seen.txt>] [--since YYYY-MM-DD] [--json]
//
// 앱 태핑 플랜 탭의 '플랜 밖 신호'(tap.js)와 같은 기준: 자산군 subs 전략 중 진행·관심·약정 신호가 있는데
// 그 자산군 플랜(tap.classes[].items)에 없는 기관(GP·내부 제외).
// '새로' = --seen 파일에 없는 것(키: 자산군|기관 id|전략|상태|신호 날짜 — 신호가 바뀌면 다시 새것).
//   --seen 파일이 없으면(처음·컨테이너 재시작) 신호 날짜가 --since(기본 = 플랜 작성일 tap.asof) 뒤인 것만 새것으로 본다.
//   실행하면 지금 보이는 키를 모두 --seen 에 적는다(다음 주에는 그 뒤 생긴 것만).
// 기관명이 나오므로 출력·seen 파일은 스크래치패드에만(커밋·공개 금지).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const LIVE = ['진행', '관심', '약정'];
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith('--') && !['--seen', '--since'].includes(args[i - 1]));
if (!file) { console.error('사용법: node scripts/tap_watch.mjs <data.json> [--seen <seen.txt>] [--since YYYY-MM-DD] [--json]'); process.exit(2); }
const db = JSON.parse(readFileSync(file, 'utf8'));
const T = db.tap;
if (!T || !(T.classes || []).length) { console.log('태핑 플랜(tap)이 없습니다.'); process.exit(0); }

const seenFile = opt('--seen');
const hadSeen = !!(seenFile && existsSync(seenFile));
const seen = new Set(hadSeen ? readFileSync(seenFile, 'utf8').split('\n').map((l) => l.split('\t')[0]).filter(Boolean) : []);
const since = opt('--since') || T.asof || '';

const out = [];
for (const c of T.classes) {
  const inPlan = new Set((c.items || []).map((i) => i.orgId));
  for (const o of db.orgs || []) {
    if (inPlan.has(o.id) || o.type === 'GP' || o.type === '내부' || o.type === '개인') continue;
    const sg = (c.subs || []).map((k) => [k, (o.signals || {})[k]]).filter(([, v]) => v && LIVE.includes(v.s));
    if (!sg.length) continue;
    const items = sg.map(([k, v]) => {
      const key = [c.key, o.id, k, v.s, v.date || ''].join('|');
      const fresh = hadSeen ? !seen.has(key) : (v.date || '') > since;
      return { key, strat: k, s: v.s, date: v.date || '', note: v.note || '', fresh };
    });
    out.push({ cls: c.key, clsName: c.name, org: o.name, orgId: o.id, type: o.type, items, fresh: items.some((i) => i.fresh) });
  }
}
const fresh = out.filter((x) => x.fresh);
if (seenFile) {
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const add = out.flatMap((x) => x.items).filter((i) => !seen.has(i.key)).map((i) => `${i.key}\t${day}`);
  if (add.length || !hadSeen) writeFileSync(seenFile, (hadSeen ? readFileSync(seenFile, 'utf8') : '') + add.map((l) => l + '\n').join(''));
}
if (args.includes('--json')) { console.log(JSON.stringify({ asof: T.asof, year: T.year, since: hadSeen ? null : since, total: out.length, fresh }, null, 1)); process.exit(0); }
console.log(`${T.year} 태핑 플랜 밖 신호: 전체 ${out.length}건 · 새로 ${fresh.length}건${hadSeen ? '' : ` (기록 없음 — 신호 날짜 ${since} 뒤를 새것으로)`}`);
for (const x of fresh) {
  console.log(`- [${x.clsName}] ${x.org} (${x.type}) — ` + x.items.filter((i) => i.fresh).map((i) => `${i.strat} ${i.s} ${i.date}${i.note ? ' · ' + i.note : ''}`).join(' / '));
}
