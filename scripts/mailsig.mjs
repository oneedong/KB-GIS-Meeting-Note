#!/usr/bin/env node
// 메일 서명 → 인물·조직도(사용자 요청 2026-12-17: '메일에 이런 정보들(서명) — 메일 실시간으로 반영해서 국내 LP나 GP 조직도에').
// 메일 서명·머리글('이름 <주소>')에서 옮겨 적은 사람 정보를 평문 DB(data.json)의 people 에 넣거나 고친다. 순서·원칙은 docs/MAILSIG.md.
//
//   node scripts/mailsig.mjs <평문 data.json> <sig.json> [--dry-run]
//
// sig.json = { "mails": [ { id, date(YYYY-MM-DD), from, subject, body?(메일 글자 전체 — 있으면 서명이 본문에 있는지 대조),
//              sigs: [ { raw(서명 글자 그대로), name, en?, orgText(서명에 적힌 기관 이름), org?(앱 기관 이름), dept?, team?, title?, role?,
//                        phone?, ext?, mobile?, email? } ] } ] }
// - 모든 값은 raw 에 글자 그대로 있어야 한다(띄어쓰기·* 표시만 무시, 전화는 숫자. 메일 주소는 보낸 사람 주소 from 이어도 됨). 없으면 오류 — 지어내지 않게.
// - 기관: 서명의 기관 이름(앱 기관 이름·약칭) + 메일 주소 도메인(orgs[].domains — 처음 맞춘 기관에 배움). 앱에 없는 기관은 넣지 않고 알린다.
// - 사람: 메일 주소 → 같은 기관·같은 이름 순으로 찾고, 없으면 새로. 부서·팀 이름은 그 기관에서 이미 쓰는 표기가 있으면 그 표기(조직도에 두 부서로 뜨지 않게).
//   같은 부서를 다르게 적은 것('인프라' = '인프라투자실' — scripts/dept.mjs)도 기존 표기로. 비슷한 기존 표기가 여럿이면 서명 표기로 넣고 '확인'.
//   이번에 손댄 기관에 이미 갈라진 표기가 있으면 '확인'(하나로 맞출지).
// - 부서·팀이 바뀌었으면 기관 reorg 에 '이동', 직급이 오르면 '승진'(출처 '메일 서명' + 메일 날짜 — 실제 변동일은 그 전) → 조직도 이름 옆 'MM.DD 이동'.
//   직급이 내려간 것처럼 보이면 고치지 않고 알린다. 더 최근 메일 서명으로 이미 고친 사람은 예전 메일로 되돌리지 않는다(sigAt).
// - KB증권(당부서)·개인 메일 주소만 있고 기관 이름이 없는 서명은 건너뛴다.
// --card (명함, 2026-12-21 그 밖에 ⑤ — scripts/cards.mjs 가 부름): 같은 규칙으로 명함을 넣는다. mails[] 한 칸 = 명함 한 장(date = 명함 받은 날·등록일,
//   raw = 명함 글자). 출처·변동 기록은 '명함'. 앱에 그 날짜보다 최근 정보(미팅·메일 서명)가 있는 사람은 빈 칸만 채운다(이동·승진·직급은 건드리지 않음).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { deptBase as base, deptNear, deptSplits } from './dept.mjs';

const [dataPath, sigPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const DRY = process.argv.includes('--dry-run'), CARD = process.argv.includes('--card'), SRC = CARD ? '명함' : '메일 서명';
if (!dataPath || !sigPath) { console.error('사용법: node scripts/mailsig.mjs <평문 data.json> <sig.json> [--dry-run] [--card]'); process.exit(2); }
const db = JSON.parse(readFileSync(resolve(dataPath), 'utf8'));
const input = JSON.parse(readFileSync(resolve(sigPath), 'utf8'));
const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

const FREE = new Set(['gmail.com', 'naver.com', 'daum.net', 'hanmail.net', 'nate.com', 'kakao.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com', 'me.com']);
const SHARED = new Set(['kbfg.com', 'samsung.com', 'hanwha.com', 'shinhan.com', 'lotte.net']); // 그룹 계열사가 함께 쓰는 주소 — 도메인으로 기관을 정하지 않는다
const SELF = /KB\s*증권|KB\s*Securities/i, SELF_DOM = /(^|\.)kbsec\.(com|co\.kr)$/i;
const LPLIKE = /공제회|공제조합|연금|공단|보험|생명|화재|손해|은행|캐피탈|증권|자산운용|투자공사|중앙회|저축은행|재단|대학/;
const RANK = ['사원', '주임', '대리', '과장', '차장', '부장', '이사', '상무', '전무', '부사장', '사장'];

const sq = (s) => String(s || '').replace(/[\s*|_\u200b]/g, '');           // 띄어쓰기·굵게(*)·표(|) 무시
const digits = (s) => String(s || '').replace(/\D/g, '');
const telIn = (RD, D) => RD.includes(D) || (D[0] === '0' && RD.includes('82' + D.slice(1)));   // 서명의 '+82 10-…' = 010-…
const dom = (e) => (String(e || '').toLowerCase().match(/@([a-z0-9.-]+)$/) || [])[1] || '';
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const errors = [], warns = [], log = [], unknown = [], ask = [];
let changed = 0;

// 기관 이름표: 이름·괄호 밖·괄호 안·약칭
const ORGS = db.orgs.map((o) => {
  const names = new Set([o.name, o.name.replace(/\s*\(.*?\)\s*/g, ''), ...(o.name.match(/\(([^)]+)\)/g) || []).map((x) => x.slice(1, -1)), ...(o.aliases || [])]);
  return { o, names: [...names].map((s) => s.trim()).filter((s) => s.length >= 2) };
});
// 이미 있는 사람의 메일 주소로 도메인 → 기관(한 기관에만 쓰인 도메인)
const domOrg = new Map();
for (const o of db.orgs) for (const d of o.domains || []) domOrg.set(d, new Set([...(domOrg.get(d) || []), o.name]));
for (const p of db.people) { const d = dom(p.email); if (d && !FREE.has(d) && !SHARED.has(d)) domOrg.set(d, new Set([...(domOrg.get(d) || []), p.org])); }

// 업종 말이 없는 짧은 약칭(그룹 이름)이 맞았는데 바로 뒤에 다른 업종이 붙으면 같은 그룹의 다른 회사(약칭 '가상' = 가상화재인데 서명은 '가상증권') — 맞지 않은 것으로 본다.
const BIZ = /증권|생명|화재|손보|보험|은행|운용|캐피탈|카드|공사/, TAIL = /^(?:투자|신탁|손해|저축|연금|상호|자산)*(증권|생명|화재|손보|보험|은행|운용|캐피탈|카드|공사)/;
function sameBiz(T, n, names) {
  if (BIZ.test(n)) return true;
  const U = T.toLowerCase(), k = n.toLowerCase();
  for (let i = U.indexOf(k); i >= 0; i = U.indexOf(k, i + 1)) {
    const m = T.slice(i + k.length).match(TAIL);
    if (!m || names.some((x) => sq(x).includes(m[1]))) return true;
  }
  return false;
}

function textOrgs(t) {
  const T = sq(t);
  if (!T) return [];
  const hit = [];
  for (const { o, names } of ORGS) {
    let best = 0;
    for (const n of names) {
      const ascii = /^[\x20-\x7e]+$/.test(n);
      const ok = ascii ? new RegExp(`(^|[^A-Za-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9])`, n.length <= 4 ? '' : 'i').test(t) : T.includes(sq(n));
      if (ok && sq(n).length > best && sameBiz(T, sq(n), names)) best = sq(n).length;
    }
    if (best) hit.push({ o, len: best });
  }
  if (!hit.length) return [];
  const top = Math.max(...hit.map((h) => h.len));
  return hit.filter((h) => h.len === top).map((h) => h.o);       // 가장 길게 맞은 이름(예: 'KB자산운용 LDI' vs 'KB자산운용')
}

// 그 기관에서 이미 쓰는 부서·팀 표기 → { v, from?(서명 표기 — 기존 표기로 바꿨을 때), amb?(비슷한 기존 표기 여럿) }
// cur = 그 사람의 지금 표기(같은 부서를 다르게 적은 것이면 그대로 둠), dept = 팀을 찾을 때 그 부서(같은 부서 안의 팀만 비슷한지 봄)
function canon(org, field, v, cur, dept) {
  if (!v) return { v };
  if (cur && deptNear(cur, v)) return base(cur) === base(v) ? { v: cur } : { v: cur, from: v };
  const pool = db.people.filter((x) => x.org === org && x[field] && (field === 'dept' || !dept || base(x.dept) === base(dept)));
  const cnt = new Map(); for (const x of pool) cnt.set(x[field], (cnt.get(x[field]) || 0) + 1);
  const most = (a) => a.sort((x, y) => cnt.get(y) - cnt.get(x))[0];
  const same = [...cnt.keys()].filter((x) => base(x) === base(v));
  if (same.length) return { v: most(same) };
  if (field === 'team') { const t = db.people.find((x) => x.org === org && x.team && base(x.team) === base(v)); if (t) return { v: t.team }; }
  const near = [...cnt.keys()].filter((x) => deptNear(x, v));
  if (!near.length) return { v };
  return new Set(near.map(base)).size === 1 ? { v: most(near), from: v } : { v, amb: near };
}
const touched = new Set();

for (const m of input.mails || []) {
  if (!m.id || !isDate(m.date)) { errors.push(`메일 id·date(YYYY-MM-DD) 필요: ${JSON.stringify(m).slice(0, 80)}`); continue; }
  const body = m.body ? sq(m.body) : '';
  for (const s of m.sigs || []) {
    const tag = `[${m.date} ${s.name || '?'}]`;
    if (!s.raw || !s.name) { errors.push(`${tag} raw·name 필요`); continue; }
    if (body && !body.includes(sq(s.raw))) { errors.push(`${tag} 서명(raw)이 메일 본문에 없음 — 본문에서 글자 그대로 옮길 것`); continue; }
    if (!body && !CARD) warns.push(`${tag} 메일 본문(body)이 없어 서명을 본문과 대조하지 못함`);
    const R = sq(s.raw), RD = digits(s.raw);
    const hdr = (m.from || '').toLowerCase();                       // 메일 주소는 서명에 없어도 보낸 사람 주소(머리글)면 된다
    const bad = ['name', 'en', 'orgText', 'dept', 'team', 'title', 'role', 'email'].filter((f) => s[f] && !R.includes(sq(s[f])) && !(f === 'email' && s.email.trim().toLowerCase() === hdr))
      .concat(['phone', 'ext', 'mobile'].filter((f) => s[f] && !telIn(RD, digits(s[f]))));
    if (bad.length) { errors.push(`${tag} ${CARD ? '명함' : '서명'}에 없는 값: ${bad.map((f) => `${f} "${s[f]}"`).join(', ')}`); continue; }
    const email = (s.email || '').trim(), d = dom(email);
    if (SELF_DOM.test(d) || (SELF.test(s.orgText || '') && (!d || SHARED.has(d)))) { log.push(`${tag} KB증권 — 건너뜀`); continue; }

    // ── 기관 ──
    const byText = textOrgs(s.orgText || '');
    const byDom = d && !FREE.has(d) && !SHARED.has(d) ? [...(domOrg.get(d) || [])] : [];
    let org = null;
    if (s.org) {
      org = db.orgs.find((o) => o.name === s.org);
      if (!org) { errors.push(`${tag} org "${s.org}" 는 앱 기관 이름이 아님`); continue; }
      if ((byText.length && !byText.includes(org)) || (byDom.length && !byDom.includes(org.name))) { errors.push(`${tag} org "${s.org}" ↔ 서명 기관·메일 주소가 가리키는 기관(${[...byText.map((o) => o.name), ...byDom].join(', ')}) 다름`); continue; }
    } else if (byText.length === 1) {
      org = byText[0];
      if (byDom.length && !byDom.includes(org.name)) { ask.push(`${tag} 서명 기관 "${s.orgText}" → ${org.name} 인데 메일 주소(${d})는 ${byDom.join(', ')} — 확인 필요(반영 안 함)`); continue; }
    } else if (byText.length > 1) {
      const both = byText.filter((o) => byDom.includes(o.name));
      if (both.length === 1) org = both[0];
      else { ask.push(`${tag} 서명 기관 "${s.orgText}" 가 여러 기관(${byText.map((o) => o.name).join(', ')})에 맞음 — sig.org 로 정해 줄 것`); continue; }
    } else if (byDom.length === 1) org = db.orgs.find((o) => o.name === byDom[0]);
    if (!org) {
      const lp = LPLIKE.test(s.orgText || '') || /\.(or|go|ac)\.kr$/.test(d);
      unknown.push({ lp, t: `${s.orgText || '(기관 이름 없음)'}${d ? ` <${d}>` : ''} — ${s.name}${s.title ? ' ' + s.title : ''}` });
      continue;
    }
    if (d && !FREE.has(d) && !SHARED.has(d) && !(org.domains || []).includes(d)) { org.domains = [...(org.domains || []), d]; domOrg.set(d, new Set([org.name])); log.push(`기관 ${org.name}: 메일 주소 ${d} 기억`); changed++; }

    // ── 사람 ──
    const nm = s.name.replace(/\s+/g, ''), shown = /[가-힣]/.test(s.name) ? nm : s.name.trim().replace(/\s+/g, ' ');   // 한글 이름은 붙여 쓰고(김 성 윤 → 김성윤), 영문 이름은 띄어쓰기 그대로
    let q = (email && db.people.find((x) => (x.email || '').toLowerCase() === email.toLowerCase())) || db.people.find((x) => x.org === org.name && x.name.replace(/\s+/g, '') === nm);
    if (q && q.org !== org.name) { ask.push(`${tag} 메일 주소가 ${q.org} ${q.name} 의 것인데 서명 기관은 ${org.name} — 이동인지 확인(반영 안 함)`); continue; }
    const elsewhere = db.people.filter((x) => x.org !== org.name && x.name.replace(/\s+/g, '') === nm);
    const fresh = !q;
    if (fresh) {
      q = { id: 'p-' + createHash('sha1').update(`${org.name}|${nm}`).digest('hex').slice(0, 10), name: shown, org: org.name, dept: '', team: '', role: '', title: '', ext: '', phone: '', mobile: '', email: '', note: '', lastSeen: '', source: '', createdAt: now };
      if (elsewhere.length) ask.push(`${tag} 다른 기관에 같은 이름(${elsewhere.map((x) => x.org).join(', ')}) — 같은 사람(이동)이면 알려 줄 것. ${org.name} 에 새로 넣음`);
    }
    if (q.sigAt && q.sigAt > m.date && !CARD) { log.push(`${tag} ${org.name} ${q.name}: 더 최근 메일 서명(${q.sigAt})으로 이미 고침 — 건너뜀`); continue; }
    // 명함: 앱에 이 명함보다 최근 정보(메일 서명·미팅)가 있으면 빈 칸만 채운다 — 예전 명함으로 부서·직급을 되돌리지 않게
    const fill = CARD && !fresh && ((q.sigAt || '') > m.date || (q.lastSeen || '') > m.date);
    // 앱에 휴직·퇴사·이동으로 적힌 사람의 새 서명 — 돌아왔을 수 있다. 상태는 사람이 정한다(연락처 등은 그대로 반영)
    if (q.status && m.date >= (q.statusAt || '')) ask.push(`${tag} ${org.name} ${q.name}: 앱에는 '${q.status}'(${q.statusAt || '날짜 없음'})인데 새 ${CARD ? '명함' : '메일 서명'} — 돌아왔으면 재직으로 바꿀지(upsert 패치 status: "")`);
    const dc = canon(org.name, 'dept', s.dept, fresh ? '' : q.dept);
    const tc = canon(org.name, 'team', s.team, !fresh && (!dc.v || !q.dept || base(dc.v) === base(q.dept)) ? q.team : '', dc.v || (fresh ? '' : q.dept));
    for (const [w, c] of [['부서', dc], ['팀', tc]]) {
      if (c.from) log.push(`${tag} ${org.name} ${q.name}: ${w} 표기 '${c.from}' → 기존 '${c.v}'(같은 ${w}로 봄)`);
      if (c.amb) ask.push(`${tag} ${org.name} ${q.name}: 서명 ${w} '${c.v}' 가 기존 표기 여럿('${c.amb.join("', '")}')과 비슷 — 서명 표기로 넣음, 그중 하나면 알려 줄 것`);
    }
    touched.add(org);
    const v = { dept: dc.v, team: tc.v, title: s.title, role: s.role, phone: s.phone, ext: s.ext, mobile: s.mobile, email };
    if (fill) for (const f of Object.keys(v)) if (q[f] && v[f] && v[f] !== q[f]) { log.push(`${tag} ${org.name} ${q.name}: ${f} '${q[f]}' 그대로(앱 정보가 명함보다 최근 — 명함 '${v[f]}')`); v[f] = ''; }
    const diff = [];
    // 부서·팀: 비어 있던 칸은 채우고, 다르면 '이동'
    const from = [q.dept, q.team].filter(Boolean).join(' · '), moved = !fresh && ((v.dept && q.dept && base(v.dept) !== base(q.dept)) || (v.team && q.team && base(v.team) !== base(q.team)));
    for (const f of ['dept', 'team']) if (v[f] && v[f] !== q[f]) { diff.push(`${f} ${q[f] || '(빈칸)'} → ${v[f]}`); q[f] = v[f]; }
    if (moved && !v.team && v.dept && q.team) { diff.push(`team ${q.team} → (빈칸)`); q.team = ''; }   // 부서를 옮겼는데 새 서명에 팀이 없으면 예전 팀은 지움
    // 직급
    let promo = false; const t0 = q.title;
    if (v.title && v.title !== q.title) {
      const a = RANK.indexOf(q.title), b = RANK.indexOf(v.title);
      if (!fresh && q.title && a >= 0 && b >= 0 && b < a) ask.push(`${tag} ${org.name} ${q.name}: 직급 ${q.title} → ${v.title}(내려감) — 확인 필요(직급은 그대로 둠)`);
      else { promo = !fresh && a >= 0 && b > a; diff.push(`title ${q.title || '(빈칸)'} → ${v.title}`); q.title = v.title; }
    }
    for (const f of ['role', 'phone', 'ext', 'mobile', 'email']) if (v[f] && v[f] !== q[f]) { diff.push(`${f} ${q[f] || '(빈칸)'} → ${v[f]}`); q[f] = v[f]; }
    const src = `${SRC} ${m.date}`;
    if (fresh) { db.people.push(q); log.push(`인물 추가 ${org.name} ${q.name} (${[q.dept, q.team, q.title].filter(Boolean).join(' · ')})`); changed++; }
    else if (diff.length) { log.push(`인물 수정 ${org.name} ${q.name}: ${diff.join(', ')}`); changed++; }
    else log.push(`${tag} ${org.name} ${q.name}: 바뀐 것 없음`);
    if (fresh || diff.length) {
      // 바뀐 칸은 화면 위 칸(전화·이메일·직급)에 그대로 보이므로 note 에 변경 기록을 남기지 않는다(사용자 요청 2026-12-18: 중복 제거). 이동·승진은 아래 조직·인사 변동으로
      if (!(q.source || '').includes(src)) q.source = ((q.source || '') + '; ' + src).replace(/^; /, '');
      q.updatedAt = now;
    }
    if (!fill) q.sigAt = m.date;
    if (m.date > (q.lastSeen || '')) q.lastSeen = m.date;
    // 조직도 표시용 변동(이름 옆 'MM.DD 이동·승진')
    const ev = [];
    if (moved) ev.push({ d: m.date, k: '이동', who: q.name, from, to: [q.dept, q.team].filter(Boolean).join(' · '), unit: q.dept || undefined, t: `${q.name} ${q.title || ''} 부서 이동`.replace(/\s+/g, ' ') });
    if (promo) ev.push({ d: m.date, k: '승진', who: q.name, from: t0, to: q.title, unit: q.dept || undefined, t: `${q.name} ${q.title} 승진` });
    for (const e of ev) {
      Object.assign(e, { note: CARD ? '명함으로 확인 — 실제 변동일은 명함 받은 날 이전' : '메일 서명으로 확인 — 실제 변동일은 메일 날짜 이전', src: [{ t: SRC, date: m.date }] });
      const cur = Array.isArray(org.reorg) ? org.reorg : [];
      if (!cur.some((x) => x.who === e.who && x.k === e.k && x.t === e.t)) { org.reorg = [...cur, e].sort((a, b) => b.d.localeCompare(a.d)); log.push(`기관 ${org.name}: 조직·인사 변동 ${e.k} — ${e.t}`); }
    }
  }
}

// 이번에 손댄 기관에 이미 갈라진 부서·팀 표기(같은 부서로 보이는데 다르게 적힘) — 하나로 맞출지 묻는다(자동으로 고치지 않음)
for (const org of touched) {
  const ps = db.people.filter((x) => x.org === org.name), n = (f, v) => ps.filter((x) => x[f] === v).length;
  for (const [a, b] of deptSplits(ps.map((x) => x.dept))) ask.push(`기관 ${org.name}: 부서 표기 '${a}'(${n('dept', a)}명)·'${b}'(${n('dept', b)}명) — 같은 부서로 보임, 하나로 맞출지`);
  for (const d of new Set(ps.map((x) => base(x.dept))))
    for (const [a, b] of deptSplits(ps.filter((x) => base(x.dept) === d).map((x) => x.team))) ask.push(`기관 ${org.name}: 팀 표기 '${a}'(${n('team', a)}명)·'${b}'(${n('team', b)}명) — 같은 팀으로 보임, 하나로 맞출지`);
}

if (changed) db.generatedAt = now;
log.forEach((l) => console.log('  ' + l));
warns.forEach((w) => console.log('경고  ' + w));
ask.forEach((w) => console.log('확인  ' + w));
const lp = unknown.filter((u) => u.lp), other = unknown.filter((u) => !u.lp);
if (lp.length) console.log('앱에 없는 기관(국내 LP 같음 — 넣을지 물을 것)\n' + lp.map((u) => '  ' + u.t).join('\n'));
if (other.length) console.log('앱에 없는 기관(GP·기타 — 참고)\n' + other.map((u) => '  ' + u.t).join('\n'));
if (errors.length) { errors.forEach((e) => console.error('오류  ' + e)); console.error('오류가 있어 저장하지 않았습니다.'); process.exit(1); }
console.log(`바뀜 ${changed} · 인물 ${db.people.length}${DRY ? ' (dry-run — 저장 안 함)' : ''}`);
if (!DRY && changed) writeFileSync(resolve(dataPath), JSON.stringify(db, null, 1) + '\n');
