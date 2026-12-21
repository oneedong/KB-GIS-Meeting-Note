#!/usr/bin/env node
// DB 입력 점검 — 빠진 연결을 한 번에 본다(사용자 요청 2026-12-21 '데이터가 덜 새게' 21번). 고치지는 않는다(사람이 판단 → upsert 패치).
//
//   node scripts/lint.mjs <data.json> [--json]
//
// 1. 기관 프로필 없는 인물 — 기관 상세·조직도·참석자 ↔ 인물 연결에서 빠짐(GP·PA 쪽 사람이 LP 미팅에 나왔을 때 자주)
// 2. 기관 프로필 없는 미팅(내부 제외) — 기관 상세 미팅 이력·수요판에서 빠짐
// 3. 전략 칸(assets)이 빈 LP 미팅 중 요약정리에 전략 말이 있는 것 — 전략 수요판·신호 갱신 후보에서 빠짐(scripts/strat.mjs 힌트, 확정 아님)
// 4. 재직 상태(휴직·퇴사·이동)인데 그 뒤 미팅·메일에 나온 인물(lastSeen > statusAt) — 돌아왔는지
// 5. 같은 기관 안에서 같은 부서·팀을 다르게 적은 표기(scripts/dept.mjs) — 조직도가 두 칸
// upsert.mjs 가 새로 넣는 것은 같은 규칙으로 막거나 경고한다. 이 스크립트는 이미 들어 있는 것까지 본다('미팅노트 업데이트해줘' 4번 끝).
// 기관명·인물명이 나오므로 출력은 터미널·스크래치패드에서만(커밋·공개 금지).
import { readFileSync } from 'node:fs';
import { stratHints } from './strat.mjs';
import { deptBase, deptSplits } from './dept.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) { console.error('사용법: node scripts/lint.mjs <data.json> [--json]'); process.exit(2); }
const db = JSON.parse(readFileSync(file, 'utf8'));

const known = new Map();
for (const o of db.orgs || []) { known.set(o.name, o); for (const a of o.aliases || []) if (!known.has(a)) known.set(a, o); }
const P = db.people || [], M = db.meetings || [];

const R = {
  people: P.filter((p) => !known.has(p.org)).map((p) => ({ id: p.id, org: p.org, name: p.name, title: p.title || '', src: p.source || '' })),
  meetings: M.filter((m) => m.category !== '내부' && !known.has(m.org)).map((m) => ({ id: m.id, org: m.org, cat: m.category })),
  assets: M.filter((m) => m.category === 'LP' && !(m.assets || []).length).map((m) => ({ id: m.id, org: m.org, h: stratHints(m.body) })).filter((x) => x.h.length),
  back: P.filter((p) => p.status && p.lastSeen && p.lastSeen > (p.statusAt || '')).map((p) => ({ id: p.id, org: p.org, name: p.name, status: p.status, statusAt: p.statusAt || '', lastSeen: p.lastSeen })),
  split: [],
};
const byOrg = new Map();
for (const p of P) { const o = known.get(p.org)?.name || p.org; if (!byOrg.has(o)) byOrg.set(o, []); byOrg.get(o).push(p); }
for (const [org, ps] of byOrg) {
  const n = (f, v) => ps.filter((x) => x[f] === v).length;
  for (const [a, b] of deptSplits(ps.map((x) => x.dept))) R.split.push({ org, f: '부서', a, b, na: n('dept', a), nb: n('dept', b) });
  for (const d of [...new Set(ps.map((x) => deptBase(x.dept)))])
    for (const [a, b] of deptSplits(ps.filter((x) => deptBase(x.dept) === d).map((x) => x.team))) R.split.push({ org, f: '팀', a, b, na: n('team', a), nb: n('team', b) });
}

if (args.includes('--json')) { console.log(JSON.stringify(R)); process.exit(0); }
const N = Object.values(R).reduce((s, v) => s + v.length, 0);
console.log(`DB 입력 점검 — 프로필 없는 기관의 인물 ${R.people.length}명 · 프로필 없는 기관의 미팅 ${R.meetings.length}건 · 전략 칸이 빈데 전략 말이 있는 LP 미팅 ${R.assets.length}건`
  + ` · 상태 뒤에 다시 나온 인물 ${R.back.length}명 · 갈라진 부서·팀 표기 ${R.split.length}쌍${N ? '' : ' — 없음'}`);
const sec = (t, L, f) => { if (!L.length) return; console.log(`\n${t}`); L.forEach((x, i) => console.log(`  ${i + 1}. ${f(x)}`)); };
sec('■ 기관 프로필 없는 인물 → patch orgs 에 기관(GP·PA 면 type "GP", basis "미팅노트에서 자동 생성된 기관 — 프로필 미작성") 또는 기존 기관 이름으로', R.people,
  (x) => `${x.org} · ${x.name}${x.title ? ' ' + x.title : ''} (${x.id}${x.src ? ', ' + x.src : ''})`);
sec('■ 기관 프로필 없는 미팅 → orgs 에 추가하거나 기존 기관의 aliases 에', R.meetings, (x) => `${x.id} [${x.cat}] ${x.org}`);
sec('■ 전략 칸이 빈 LP 미팅 — 요약정리의 전략 말(힌트). 의향·계획이면 assets 에 전략 키, 설명·안 한다는 말뿐이면 그대로', R.assets,
  (x) => `${x.id} ${x.org}: ${x.h.map((h) => `'${h.w}'(${h.k}?)`).join(', ')}`);
sec('■ 재직 상태인데 그 뒤에 다시 나온 인물 → 돌아왔으면 status: ""', R.back, (x) => `${x.org} · ${x.name}: '${x.status}'(${x.statusAt || '날짜 없음'}) → ${x.lastSeen} 에 나옴 (${x.id})`);
sec('■ 같은 부서·팀을 다르게 적은 표기(조직도 두 칸) → 하나로 맞출지 사용자에게', R.split, (x) => `${x.org} ${x.f}: '${x.a}'(${x.na}명) · '${x.b}'(${x.nb}명)`);
