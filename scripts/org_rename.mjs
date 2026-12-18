#!/usr/bin/env node
// 기관 이름 바꾸기 (사용자 요청 2026-12-18 '기관 목록 정리' — 역할·묶음이 붙은 이름을 회사 이름으로, 예: 삼성자산운용 LDI → 삼성자산운용)
//
//   node scripts/org_rename.mjs <data.json> "<예전 이름>" "<새 이름>" [--type 업권] [--alias 약칭]… [--dry-run]
//
// 바꾸는 곳: orgs[].name(예전 이름은 aliases 로 — 대시보드·검색 연결 유지), meetings[].org, people[].org,
//           tap(items·sched 의 org, summary 글자), ref.convertSpec(기관 약칭표 글자), 다른 기관 own(holders·pending)의 n.
// 바꾸지 않는 곳: 미팅 원문(raw)·요약정리(body)·인물 메모 — 원문 그대로 원칙.
// 새 이름이 다른 기관의 이름·약칭이면 멈춘다(합치기는 부서가 섞이므로 사람이 판단).
import { readFileSync, writeFileSync } from 'node:fs';

const TYPES = ['연기금', '공제회', '보험', '운용사', '은행', '증권', '캐피탈', '저축은행', '기타', '개인', 'GP', '내부'];
const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const vals = (k) => args.flatMap((a, i) => (args[i - 1] === k ? [a] : []));
const pos = args.filter((a, i) => !a.startsWith('--') && !['--type', '--alias'].includes(args[i - 1]));
const [file, from, to] = pos;
if (!file || !from || !to) { console.error('사용법: node scripts/org_rename.mjs <data.json> "<예전 이름>" "<새 이름>" [--type 업권] [--alias 약칭]… [--dry-run]'); process.exit(2); }
const type = vals('--type')[0];
if (type && !TYPES.includes(type)) { console.error(`업권 "${type}" 은 ${TYPES.join('·')} 중 하나`); process.exit(2); }

const db = JSON.parse(readFileSync(file, 'utf8'));
const o = (db.orgs || []).find((x) => x.name === from);
if (!o) { console.error(`기관 "${from}" 이 없습니다.`); process.exit(1); }
const clash = (db.orgs || []).find((x) => x !== o && [x.name, ...(x.aliases || [])].includes(to));
if (clash) { console.error(`"${to}" 은 이미 기관 "${clash.name}"(${clash.id})의 이름·약칭입니다 — 합치기는 따로 판단.`); process.exit(1); }

const n = { meetings: 0, people: 0, tap: 0, spec: 0, own: 0 };
const sub = (s) => (typeof s === 'string' && s.includes(from) ? s.split(from).join(to) : s);
if (from !== to) {
  o.name = to;
  for (const m of db.meetings || []) if (m.org === from) { m.org = to; n.meetings++; }
  for (const p of db.people || []) if (p.org === from) { p.org = to; n.people++; }
  for (const c of (db.tap && db.tap.classes) || []) {
    for (const i of c.items || []) if (i.orgId === o.id && i.org !== to) { i.org = to; n.tap++; }
    for (const s of c.sched || []) { const v = sub(s.org); if (v !== s.org) { s.org = v; n.tap++; } }
    c.summary = (c.summary || []).map((s) => { const v = sub(s); if (v !== s) n.tap++; return v; });
  }
  if (db.ref && typeof db.ref.convertSpec === 'string') { const v = sub(db.ref.convertSpec); if (v !== db.ref.convertSpec) { db.ref.convertSpec = v; n.spec++; } }
  for (const x of db.orgs || []) for (const h of [...((x.own || {}).holders || []), ...((x.own || {}).pending || [])]) if (h.n === from) { h.n = to; n.own++; }
}
o.aliases = [...new Set([...(o.aliases || []), from, ...vals('--alias')])].filter((a) => a && a !== to);
if (type) o.type = type;
o.updatedAt = new Date().toISOString();
db.generatedAt = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
console.log(`${dry ? '(점검) ' : ''}기관 "${from}" → "${to}"${type ? ` · 업권 ${type}` : ''} · 약칭 ${o.aliases.join(', ')}`);
console.log(`  미팅 ${n.meetings}건 · 인물 ${n.people}명 · 태핑 플랜 ${n.tap}곳 · 약칭표 ${n.spec} · 지분 ${n.own} (원문·요약정리·메모 글자는 그대로)`);
if (!dry) writeFileSync(file, JSON.stringify(db, null, 1) + '\n');
