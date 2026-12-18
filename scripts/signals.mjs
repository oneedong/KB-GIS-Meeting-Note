#!/usr/bin/env node
// 전략 신호 갱신 후보 (사용자 요청 2026-12-18: '새 미팅으로 기관의 전략 신호가 바뀌었으면 갱신을 제안')
//
//   node scripts/signals.mjs <data.json> [--patch <patch.json>] [--days 180] [--json]
//
// 기관(GP·내부 제외)마다, 신호 날짜보다 새 미팅(시장정보 제외)의 assets 에 나온 전략을 찾는다.
//   갱신 후보 = 그 전략 신호가 있는데 미팅이 더 새로움 · 새 신호 후보 = 그 전략 신호가 없음
// --patch 를 주면 그 패치의 meetings(이번에 넣은 미팅)만 본다 — '미팅노트 업데이트' 4번 뒤에 돌린다.
// 없으면 최근 --days 일(기본 180, 앱의 '신호 확인'과 같은 기준) 미팅을 본다.
// 후보는 미팅 원문을 읽고 docs/CONVERT.md '기관 시그널' 기준(의향이 분명할 때만)으로 사람이 판단한다 — 이 스크립트는 바꾸지 않는다.
// 기관명이 나오므로 출력은 터미널·스크래치패드에서만(커밋·공개 금지).
import { readFileSync } from 'node:fs';

const STRATS = ['PE Buyout', 'PE Secondary', 'Co-invest', 'Growth/VC', 'PD/DL', 'Opp Credit/SS', 'Credit Secondary', '인프라 Debt', '인프라 Equity',
  '인프라 Secondary', '부동산 Debt', '부동산 Equity', '항공기', 'Open-end/BDC', '헤지펀드', 'ABF/CLO/구조화', 'GP Financing'];
const SIG_OLD = 180;

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith('--') && !['--patch', '--days'].includes(args[i - 1]));
if (!file) { console.error('사용법: node scripts/signals.mjs <data.json> [--patch <patch.json>] [--days 180] [--json]'); process.exit(2); }
const db = JSON.parse(readFileSync(file, 'utf8'));
const days = +(opt('--days') || SIG_OLD);
const patchIds = opt('--patch') ? new Set((JSON.parse(readFileSync(opt('--patch'), 'utf8')).meetings || []).map((m) => m.id).filter(Boolean)) : null;
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const age = (d) => Math.round((Date.parse(today) - Date.parse(d)) / 864e5);

function candidates(db, { days = SIG_OLD, ids = null, now = today } = {}) {
  const t0 = Date.parse(now), out = [];
  for (const o of db.orgs || []) {
    if (o.type === 'GP' || o.type === '내부' || o.type === '개인') continue;
    const names = new Set([o.name, ...(o.aliases || [])]), best = {};
    for (const m of db.meetings || []) {
      if (!names.has(m.org) || m.category === '시장정보') continue;
      if (ids ? !ids.has(m.id) : (t0 - Date.parse(m.date)) / 864e5 > days) continue;
      for (const k of m.assets || []) {
        if (!STRATS.includes(k)) continue;
        const v = (o.signals || {})[k];
        if (v && v.date && m.date <= v.date) continue;
        if (!best[k] || m.date > best[k].m.date) best[k] = { k, v, m };
      }
    }
    const L = Object.values(best).sort((a, b) => STRATS.indexOf(a.k) - STRATS.indexOf(b.k));
    if (L.length) out.push({ org: o.name, orgId: o.id, items: L.map(({ k, v, m }) => ({ strat: k, now: v ? { s: v.s, date: v.date, note: v.note || '' } : null, meeting: { id: m.id, date: m.date } })) });
  }
  return out.sort((a, b) => Math.max(...b.items.map((i) => Date.parse(i.meeting.date))) - Math.max(...a.items.map((i) => Date.parse(i.meeting.date))));
}

const C = candidates(db, { days, ids: patchIds });
const stale = (db.orgs || []).flatMap((o) => Object.entries(o.signals || {}).filter(([, v]) => v.date && age(v.date) > SIG_OLD).map(([k]) => k)).length;
const total = (db.orgs || []).reduce((n, o) => n + Object.keys(o.signals || {}).length, 0);
if (args.includes('--json')) { console.log(JSON.stringify({ today, days, candidates: C, stale, total }, null, 1)); process.exit(0); }
const n = C.reduce((a, c) => a + c.items.length, 0);
console.log(`전략 신호 갱신 후보 — ${patchIds ? `이번 패치 미팅 ${patchIds.size}건` : `최근 ${days}일 미팅`} 기준: 기관 ${C.length}곳 · ${n}건`);
for (const c of C) {
  console.log(`\n■ ${c.org} (${c.orgId})`);
  for (const i of c.items) console.log(`  - ${i.strat}: ${i.now ? `지금 ${i.now.s} ${i.now.date}${i.now.note ? ' · ' + i.now.note : ''}` : '신호 없음'} → ${i.meeting.date} 미팅 ${i.meeting.id}`);
}
console.log(`\n참고: 6개월(${SIG_OLD}일) 넘은 신호 ${stale}/${total}개 — 앱에서 흐리게 보임.`);
console.log('후보마다 미팅 원문을 읽고, 의향이 분명하면 patch orgs[].signals 로 갱신·사용자에게 목록 보고, 애매하면 바꾸지 않고 "제안"으로만 알린다(docs/CONVERT.md).');
